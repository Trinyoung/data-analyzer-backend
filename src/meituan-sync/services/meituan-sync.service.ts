import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios, { AxiosRequestConfig } from 'axios';
import {
  MeituanSyncConfig,
  MeituanSyncConfigDocument,
} from '../schemas/sync-config.schema';
import { FailedTask, FailedTaskDocument } from '../schemas/failed-task.schema';
import {
  MeituanOrder,
  MeituanOrderDocument,
} from '../schemas/meituan-order.schema';
import {
  MeituanOrderDetail,
  MeituanOrderDetailDocument,
} from '../schemas/meituan-order-detail.schema';
import { SseService } from './sse.service';
import {
  parseMeituanOrder,
  convertToOrderDetailModel,
} from '../utils/meituan-order-parser.util';

@Injectable()
export class MeituanSyncService {
  private readonly logger = new Logger(MeituanSyncService.name);
  private readonly MAX_RETRY_COUNT = 5;

  constructor(
    @InjectModel(MeituanSyncConfig.name)
    private syncConfigModel: Model<MeituanSyncConfigDocument>,
    @InjectModel(FailedTask.name)
    private failedTaskModel: Model<FailedTaskDocument>,
    @InjectModel(MeituanOrder.name)
    private meituanOrderModel: Model<MeituanOrderDocument>,
    @InjectModel(MeituanOrderDetail.name)
    private meituanOrderDetailModel: Model<MeituanOrderDetailDocument>,
    private sseService: SseService,
  ) {
    // 启动时自动迁移旧配置
    this.migrateOldConfigs().catch((error) => {
      this.logger.error(`迁移旧配置失败: ${error.message}`, error.stack);
    });
  }

  /**
   * 迁移旧配置：为没有 syncDate 的配置添加 syncDate 字段
   *
   * 自动迁移：
   * - 服务启动时自动执行
   *
   * 手动迁移：
   * - 通过 POST /meituan-sync/migrate-configs 接口手动触发
   */
  async migrateOldConfigs(): Promise<void> {
    try {
      // 查找所有没有 syncDate 或 syncDate 为 null/undefined 的配置
      const oldConfigs = await this.syncConfigModel
        .find({
          $or: [{ syncDate: { $exists: false } }, { syncDate: null }],
        })
        .exec();

      if (oldConfigs.length === 0) {
        this.logger.log('没有需要迁移的旧配置');
        return;
      }

      this.logger.log(`发现 ${oldConfigs.length} 个旧配置需要迁移`);

      for (const config of oldConfigs) {
        try {
          // 从 bodyParams 中提取日期
          const syncDate =
            config.bodyParams?.startDate || config.bodyParams?.endDate;

          if (syncDate) {
            // 检查是否已存在相同的 name + syncDate 组合
            const existing = await this.syncConfigModel
              .findOne({
                name: config.name,
                syncDate: syncDate,
                _id: { $ne: config._id }, // 排除自己
              })
              .exec();

            if (existing) {
              // 如果已存在，删除当前重复的配置
              await this.syncConfigModel.deleteOne({ _id: config._id }).exec();
              this.logger.log(
                `🗑️ 删除重复配置: ${config.name} (syncDate: ${syncDate})`,
              );
            } else {
              // 如果不存在重复，更新配置
              config.syncDate = syncDate;
              await config.save();
              this.logger.log(
                `✅ 迁移成功: ${config.name} → syncDate: ${syncDate}`,
              );
            }
          } else {
            // 如果无法提取日期，使用今天的日期作为默认值
            const today = new Date().toISOString().split('T')[0];

            // 检查是否已存在
            const existing = await this.syncConfigModel
              .findOne({
                name: config.name,
                syncDate: today,
                _id: { $ne: config._id },
              })
              .exec();

            if (existing) {
              // 删除重复配置
              await this.syncConfigModel.deleteOne({ _id: config._id }).exec();
              this.logger.log(
                `🗑️ 删除重复配置: ${config.name} (无日期，使用默认 ${today})`,
              );
            } else {
              config.syncDate = today;
              config.isActive = false; // 标记为未激活
              await config.save();
              this.logger.warn(
                `⚠️ 配置 ${config.name} 无法提取日期，使用默认日期 ${today}，已标记为未激活`,
              );
            }
          }
        } catch (error: any) {
          // 如果是重复键错误，尝试删除该配置
          if (error.code === 11000) {
            try {
              await this.syncConfigModel.deleteOne({ _id: config._id }).exec();
              this.logger.log(`🗑️ 删除重复配置: ${config.name} (E11000错误)`);
            } catch (deleteError: any) {
              this.logger.error(
                `删除重复配置失败 ${config.name}: ${deleteError.message}`,
              );
            }
          } else {
            this.logger.error(`迁移配置 ${config.name} 失败: ${error.message}`);
          }
        }
      }

      this.logger.log('旧配置迁移完成');
    } catch (error: any) {
      this.logger.error(`迁移旧配置失败: ${error.message}`, error.stack);
      throw error;
    }
  }

  /**
   * 解析curl命令，提取URL、headers、参数等信息
   */
  parseCurlCommand(curlCommand: string): {
    url: string;
    method: string;
    headers: Record<string, string>;
    queryParams: Record<string, string>;
    bodyParams: Record<string, any>;
  } {
    // 预处理：移除多余的转义换行符
    // 将 \\\\\\n, \\\\n, \\n 等替换为空格
    curlCommand = curlCommand
      .replace(/\\\\\\\\\\\\n/g, ' ') // 6个反斜杠 + n
      .replace(/\\\\\\\\n/g, ' ') // 4个反斜杠 + n
      .replace(/\\\\n/g, ' ') // 2个反斜杠 + n
      .replace(/\\n/g, ' ') // 反斜杠 + n
      .replace(/\s+/g, ' ') // 多个空格合并为一个
      .trim();

    this.logger.debug(`预处理后的curl命令长度: ${curlCommand.length}`);

    // 提取URL（在单引号或双引号之间）
    const urlMatch = curlCommand.match(/curl\s+['"]([^'"]+)['"]/);
    if (!urlMatch) {
      throw new Error('无法解析curl命令中的URL');
    }
    const fullUrl = urlMatch[1];

    // 分离URL和查询参数
    const [url, queryString] = fullUrl.split('?');
    const queryParams: Record<string, string> = {};
    if (queryString) {
      queryString.split('&').forEach((param) => {
        const equalIndex = param.indexOf('=');
        if (equalIndex > 0) {
          const key = param.substring(0, equalIndex);
          const value = param.substring(equalIndex + 1);
          // 解码参数名和参数值（URL编码）
          queryParams[decodeURIComponent(key)] = decodeURIComponent(value);
        } else if (param) {
          // 处理没有值的参数
          queryParams[decodeURIComponent(param)] = '';
        }
      });
    }

    // 提取headers
    const headers: Record<string, string> = {};

    // 首先尝试匹配 $'...' 格式（bash转义格式，需要特殊处理）
    // 这个格式用于处理包含特殊字符的Cookie等header
    // 改进正则：匹配 $' 到对应的结束单引号，正确处理转义字符
    // 使用更精确的匹配模式，确保能匹配到完整的Cookie值
    const dollarQuotePattern = /-H\s+\$'((?:[^'\\]|\\.|'')*?)'/g;
    let dollarMatch;
    let dollarMatchCount = 0;
    while ((dollarMatch = dollarQuotePattern.exec(curlCommand)) !== null) {
      dollarMatchCount++;
      let headerLine = dollarMatch[1];
      this.logger.debug(`匹配到 $'...' 格式，原始长度: ${headerLine.length}`);

      // 处理 $'...' 格式中的转义字符
      // 注意：需要按照转义顺序处理
      headerLine = headerLine
        .replace(/\\\\/g, '\x00') // 先处理双反斜杠，临时替换
        .replace(/\\'/g, "'") // \' -> '
        .replace(/\\u0021/g, '!') // \u0021 -> !
        .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
          String.fromCharCode(parseInt(hex, 16)),
        )
        .replace(/\x00/g, '\\'); // 恢复双反斜杠

      const colonIndex = headerLine.indexOf(':');
      if (colonIndex > 0) {
        const key = headerLine.substring(0, colonIndex).trim();
        const value = headerLine.substring(colonIndex + 1).trim();
        headers[key] = value;
        this.logger.log(
          `提取到 $'...' 格式的header: ${key}, 值长度: ${value.length}`,
        );
        if (key === 'Cookie') {
          this.logger.log(`Cookie值前50字符: ${value.substring(0, 50)}...`);
        }
      } else {
        this.logger.warn(
          `$'...' 格式的header格式不正确: ${headerLine.substring(0, 50)}`,
        );
      }
    }
    this.logger.log(`共匹配到 ${dollarMatchCount} 个 $'...' 格式的header`);

    // 然后匹配普通单引号格式（排除已经匹配的 $'...' 格式）
    // 使用负向前瞻确保不匹配 $'...' 格式
    const singleQuotePattern = /-H\s+(?!\$')'([^']+)'/g;
    let singleMatch;
    while ((singleMatch = singleQuotePattern.exec(curlCommand)) !== null) {
      const headerLine = singleMatch[1];
      const colonIndex = headerLine.indexOf(':');
      if (colonIndex > 0) {
        const key = headerLine.substring(0, colonIndex).trim();
        const value = headerLine.substring(colonIndex + 1).trim();
        // 如果这个header还没有被 $'...' 格式匹配过，才添加
        if (!headers[key]) {
          headers[key] = value;
        }
      }
    }

    // 最后匹配双引号格式
    const doubleQuotePattern = /-H\s+"([^"]+)"/g;
    let doubleMatch;
    while ((doubleMatch = doubleQuotePattern.exec(curlCommand)) !== null) {
      const headerLine = doubleMatch[1];
      const colonIndex = headerLine.indexOf(':');
      if (colonIndex > 0) {
        const key = headerLine.substring(0, colonIndex).trim();
        const value = headerLine.substring(colonIndex + 1).trim();
        // 如果这个header还没有被匹配过，才添加
        if (!headers[key]) {
          headers[key] = value;
        }
      }
    }

    // 记录提取的headers，特别是Cookie
    this.logger.log(`提取到的Headers数量: ${Object.keys(headers).length}`);
    this.logger.log(`提取到的Headers: ${Object.keys(headers).join(', ')}`);
    if (headers['Cookie']) {
      this.logger.log(`Cookie已提取，长度: ${headers['Cookie'].length}`);
      const hasWmPoiId = headers['Cookie'].includes('wmPoiId=');
      this.logger.log(`Cookie包含wmPoiId: ${hasWmPoiId}`);
      if (!hasWmPoiId) {
        this.logger.warn('警告：Cookie中未找到wmPoiId参数！');
      }
      // 记录Cookie的前100个字符用于调试
      this.logger.debug(
        `Cookie前100字符: ${headers['Cookie'].substring(0, 100)}...`,
      );
    } else {
      this.logger.error('错误：未提取到Cookie header！请检查curl命令格式。');
    }

    // 提取请求体（--data-raw）
    const bodyParams: Record<string, any> = {};

    // 改进的 --data-raw 解析逻辑
    // 先尝试找到 --data-raw 的位置
    const dataRawIndex = curlCommand.indexOf('--data-raw');
    let dataRaw: string | null = null;

    if (dataRawIndex !== -1) {
      // 从 --data-raw 后面开始查找引号包裹的内容
      const afterDataRaw = curlCommand
        .substring(dataRawIndex + '--data-raw'.length)
        .trim();

      // 尝试多种引号格式
      const dataRawPatterns = [
        /^\$'((?:[^'\\]|\\.)*)'/, // $'...'
        /^'([^']*(?:\\'[^']*)*)'/, // '...' (包含转义单引号)
        /^"([^"]*)"/, // "..."
      ];

      for (const pattern of dataRawPatterns) {
        const match = afterDataRaw.match(pattern);
        if (match) {
          dataRaw = match[1];
          this.logger.debug(
            `使用模式 ${pattern.source} 提取到 data-raw，长度: ${dataRaw.length}`,
          );

          // 处理 $'...' 格式中的转义字符
          if (pattern.source.startsWith("^\\$'")) {
            dataRaw = dataRaw
              .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
                String.fromCharCode(parseInt(hex, 16)),
              )
              .replace(/\\'/g, "'")
              .replace(/\\\\/g, '\\');
          }
          // 处理普通单引号中的转义
          else if (pattern.source.startsWith("^'")) {
            dataRaw = dataRaw.replace(/\\'/g, "'");
          }

          break;
        }
      }

      if (!dataRaw) {
        this.logger.warn('无法从 --data-raw 提取内容，尝试直接查找参数');
        this.logger.debug(
          `--data-raw 后的内容: ${afterDataRaw.substring(0, 200)}`,
        );
      }
    }

    if (dataRaw) {
      this.logger.debug(
        `成功提取 data-raw 内容: ${dataRaw.substring(0, 200)}...`,
      );

      // 解析URL编码的表单数据
      dataRaw.split('&').forEach((param) => {
        const equalIndex = param.indexOf('=');
        if (equalIndex > 0) {
          const key = param.substring(0, equalIndex);
          const value = param.substring(equalIndex + 1);
          const decodedKey = decodeURIComponent(key);
          const decodedValue = decodeURIComponent(value);

          // ⭐ 保留所有参数，包括日期参数
          // 日期参数对于新的配置策略至关重要（用于确定 syncDate）

          // 尝试解析JSON值
          try {
            bodyParams[decodedKey] = JSON.parse(decodedValue);
          } catch {
            bodyParams[decodedKey] = decodedValue;
          }
        }
      });
    }

    // 判断请求方法（如果有--data-raw，默认是POST）
    const method = dataRaw ? 'POST' : 'GET';

    return {
      url,
      method,
      headers,
      queryParams,
      bodyParams,
    };
  }

  /**
   * 更新同步配置
   */
  async updateSyncConfig(
    name: string,
    curlCommand: string,
  ): Promise<MeituanSyncConfigDocument> {
    try {
      this.logger.debug(`开始解析curl命令，长度: ${curlCommand.length}`);
      const parsed = this.parseCurlCommand(curlCommand);

      // 从 bodyParams 提取日期
      this.logger.debug(
        `解析后的 bodyParams: ${JSON.stringify(Object.keys(parsed.bodyParams))}`,
      );
      this.logger.debug(
        `startDate: ${parsed.bodyParams?.startDate}, endDate: ${parsed.bodyParams?.endDate}`,
      );

      const syncDate =
        parsed.bodyParams?.startDate || parsed.bodyParams?.endDate;
      if (!syncDate) {
        this.logger.error('无法提取日期参数！');
        this.logger.error(
          `bodyParams 内容: ${JSON.stringify(parsed.bodyParams, null, 2)}`,
        );
        throw new Error(
          '无法从curl命令中提取日期参数（startDate或endDate），请确保curl命令包含日期信息',
        );
      }

      // 验证日期格式 (YYYY-MM-DD)
      const datePattern = /^\d{4}-\d{2}-\d{2}$/;
      if (!datePattern.test(syncDate)) {
        throw new Error(`日期格式不正确: ${syncDate}，期望格式为 YYYY-MM-DD`);
      }

      // 提取 mtgsig 时间戳信息
      let mtgsigGeneratedAt: Date | undefined;
      let mtgsigExpiresAt: Date | undefined;
      try {
        const mtgsigParam = parsed.queryParams?.mtgsig;
        if (mtgsigParam) {
          const mtgsig = JSON.parse(decodeURIComponent(mtgsigParam));
          if (mtgsig.a2) {
            mtgsigGeneratedAt = new Date(mtgsig.a2);
            // 假设签名有效期为30分钟
            mtgsigExpiresAt = new Date(mtgsig.a2 + 30 * 60 * 1000);
          }
        }
      } catch (e) {
        this.logger.warn('无法解析 mtgsig 时间戳信息');
      }

      // 记录解析结果，便于调试
      this.logger.log(`解析配置 - URL: ${parsed.url}`);
      this.logger.log(`解析配置 - 方法: ${parsed.method}`);
      this.logger.log(`解析配置 - 同步日期: ${syncDate}`);
      this.logger.log(
        `解析配置 - 查询参数数量: ${Object.keys(parsed.queryParams).length}`,
      );
      this.logger.log(
        `解析配置 - Body参数数量: ${Object.keys(parsed.bodyParams).length}`,
      );
      this.logger.log(
        `解析配置 - Headers数量: ${Object.keys(parsed.headers).length}`,
      );
      if (mtgsigGeneratedAt) {
        this.logger.log(
          `解析配置 - mtgsig生成时间: ${mtgsigGeneratedAt.toLocaleString('zh-CN')}`,
        );
        this.logger.log(
          `解析配置 - mtgsig预计过期时间: ${mtgsigExpiresAt?.toLocaleString('zh-CN')}`,
        );
      }
      // 检查关键header
      if (parsed.headers['Cookie']) {
        const hasWmPoiId = parsed.headers['Cookie'].includes('wmPoiId=');
        this.logger.log(`解析配置 - Cookie中包含wmPoiId: ${hasWmPoiId}`);
      }

      // 按 name + syncDate 查找配置
      let config = await this.syncConfigModel
        .findOne({ name, syncDate })
        .exec();

      if (config) {
        // 日期相同 → 更新配置（刷新签名）
        config.url = parsed.url;
        config.method = parsed.method;
        config.headers = parsed.headers;
        config.queryParams = parsed.queryParams;
        config.bodyParams = parsed.bodyParams;
        config.isActive = true;
        config.mtgsigGeneratedAt = mtgsigGeneratedAt;
        config.mtgsigExpiresAt = mtgsigExpiresAt;
        await config.save();
        this.logger.log(
          `✅ 同步配置已更新: ${name} (日期: ${syncDate}) - 签名已刷新`,
        );
        this.sseService.sendInfo(`配置已更新: ${name} (${syncDate})`, {
          action: 'update',
          name,
          syncDate,
        });
      } else {
        // 日期不同 → 新增配置
        config = new this.syncConfigModel({
          name,
          syncDate,
          ...parsed,
          isActive: true,
          mtgsigGeneratedAt,
          mtgsigExpiresAt,
        });
        await config.save();
        this.logger.log(`✅ 新配置已创建: ${name} (日期: ${syncDate})`);
        this.sseService.sendInfo(`新配置已创建: ${name} (${syncDate})`, {
          action: 'create',
          name,
          syncDate,
        });
      }

      // 配置更新后，异步执行该日期的失败任务（不阻塞响应）
      // 使用 setImmediate 将任务放到下一个事件循环
      setImmediate(() => {
        this.retryFailedTasks(name).catch((error) => {
          this.logger.error(
            `配置更新后重试失败任务出错: ${error.message}`,
            error.stack,
          );
        });
      });

      return config;
    } catch (error: any) {
      this.logger.error(`配置保存失败: ${error.message}`, error.stack);
      throw new Error(`配置保存失败: ${error.message}`);
    }
  }

  /**
   * 获取同步配置
   */
  async getSyncConfig(
    name: string = 'default',
    syncDate?: string,
  ): Promise<MeituanSyncConfigDocument | null> {
    let config: MeituanSyncConfigDocument | null;

    if (syncDate) {
      // 如果提供了日期，查找该日期的配置
      config = await this.syncConfigModel
        .findOne({ name, syncDate, isActive: true })
        .exec();

      if (!config) {
        this.logger.warn(
          `未找到激活的同步配置: ${name} (日期: ${syncDate})，请先通过 POST /meituan-sync/config 接口配置`,
        );
      }
    } else {
      // 如果没提供日期，查找最新的配置（按 syncDate 降序）
      config = await this.syncConfigModel
        .findOne({ name, isActive: true })
        .sort({ syncDate: -1 })
        .exec();

      if (!config) {
        this.logger.warn(
          `未找到激活的同步配置: ${name}，请先通过 POST /meituan-sync/config 接口配置`,
        );
      } else {
        this.logger.debug(`找到最新配置: ${name} (日期: ${config.syncDate})`);
      }
    }

    return config;
  }

  /**
   * 获取配置信息（不要求激活状态）
   */
  async getConfigInfo(name: string = 'default'): Promise<{
    exists: boolean;
    isActive: boolean;
    name: string;
    url?: string;
  }> {
    const config = await this.syncConfigModel.findOne({ name }).exec();
    if (!config) {
      return {
        exists: false,
        isActive: false,
        name,
      };
    }
    return {
      exists: true,
      isActive: config.isActive || false,
      name: config.name,
      url: config.url,
    };
  }

  /**
   * 生成curl命令（用于Postman测试）
   * @param configName 配置名称
   * @param date 日期（可选，不传则使用当前日期）
   * @returns curl命令字符串
   */
  async generateCurlCommand(
    configName: string = 'default',
    date?: string,
  ): Promise<string> {
    const config = await this.getSyncConfig(configName);
    if (!config) {
      throw new Error(`未找到同步配置: ${configName}`);
    }

    // 记录配置中的headers信息
    this.logger.log(
      `生成curl命令 - 配置中的Headers数量: ${Object.keys(config.headers || {}).length}`,
    );
    this.logger.log(
      `生成curl命令 - Headers列表: ${Object.keys(config.headers || {}).join(', ')}`,
    );
    if (config.headers?.['Cookie']) {
      this.logger.log(
        `生成curl命令 - Cookie存在，长度: ${config.headers['Cookie'].length}`,
      );
      this.logger.log(
        `生成curl命令 - Cookie包含wmPoiId: ${config.headers['Cookie'].includes('wmPoiId=')}`,
      );
    } else {
      this.logger.error('生成curl命令 - 警告：配置中未找到Cookie！');
    }

    const targetDate = date || new Date().toISOString().split('T')[0];

    // 构建URL（包含查询参数）
    let url: URL;
    try {
      url = new URL(config.url);
    } catch (error: any) {
      // 如果URL格式不正确，尝试添加协议
      try {
        url = new URL(`https://${config.url}`);
      } catch {
        throw new Error(`无效的URL格式: ${config.url}`);
      }
    }

    // 添加查询参数
    Object.entries(config.queryParams || {}).forEach(([key, value]) => {
      if (value) {
        url.searchParams.set(key, value);
      }
    });

    // 构建body参数（更新日期）
    const bodyParams = { ...config.bodyParams };
    if (bodyParams?.startDate) {
      bodyParams.startDate = targetDate;
    }
    if (bodyParams?.endDate) {
      bodyParams.endDate = targetDate;
    }

    // 构建curl命令
    let curlCommand = `curl '${url.toString()}' \\\n`;

    // 添加headers
    const headersCount = Object.keys(config.headers || {}).length;
    this.logger.log(`开始添加 ${headersCount} 个headers到curl命令`);

    Object.entries(config.headers || {}).forEach(([key, value]) => {
      if (!value) {
        this.logger.warn(`跳过空的header: ${key}`);
        return;
      }

      // 对于Cookie header，始终使用 $'...' 格式（因为Cookie通常包含特殊字符）
      if (key === 'Cookie') {
        // Cookie包含特殊字符，使用 $'...' 格式
        // 需要转义特殊字符：! -> \u0021, ' -> \', \ -> \\
        const escapedValue = value
          .replace(/\\/g, '\\\\') // 反斜杠转义（先处理，避免后续替换影响）
          .replace(/'/g, "\\'") // 单引号转义
          .replace(/!/g, '\\u0021'); // 感叹号转义为\u0021
        curlCommand += `  -H $'${key}: ${escapedValue}' \\\n`;
        this.logger.debug(`已添加Cookie header，长度: ${escapedValue.length}`);
      } else if (value.includes('!') || value.includes('\\')) {
        // 其他包含特殊字符的header，也使用 $'...' 格式
        const escapedValue = value
          .replace(/\\/g, '\\\\')
          .replace(/'/g, "\\'")
          .replace(/!/g, '\\u0021');
        curlCommand += `  -H $'${key}: ${escapedValue}' \\\n`;
      } else {
        // 普通header，转义单引号
        const escapedValue = value.replace(/'/g, "'\\''");
        curlCommand += `  -H '${key}: ${escapedValue}' \\\n`;
      }
    });

    // 添加body（如果是POST请求）
    if (
      config.method === 'POST' &&
      bodyParams &&
      Object.keys(bodyParams).length > 0
    ) {
      const formData = new URLSearchParams();
      Object.entries(bodyParams).forEach(([key, value]) => {
        if (typeof value === 'string') {
          formData.append(key, value);
        } else {
          formData.append(key, JSON.stringify(value));
        }
      });
      const dataRaw = formData.toString();
      // 转义单引号（用于bash，Postman可以直接使用）
      const escapedData = dataRaw.replace(/'/g, "'\\''");
      curlCommand += `  --data-raw '${escapedData}'`;
    } else {
      // 移除最后的反斜杠和换行
      curlCommand = curlCommand.trimEnd().replace(/\\\s*$/, '');
    }

    // 移除最后的反斜杠和换行（如果有）
    curlCommand = curlCommand.trimEnd().replace(/\\\s*$/, '');

    this.logger.log(`生成的curl命令长度: ${curlCommand.length}`);
    this.logger.debug(
      `生成的curl命令前200字符: ${curlCommand.substring(0, 200)}...`,
    );

    return curlCommand;
  }

  /**
   * 调用美团接口获取订单数据
   */
  async fetchOrderData(
    config: MeituanSyncConfigDocument,
    date: string,
  ): Promise<any> {
    // 构建URL
    // 如果config.url已经包含查询参数，new URL()会自动解析
    // 如果config.url不包含查询参数，我们需要手动添加
    let url: URL;
    try {
      url = new URL(config.url);
    } catch (error: any) {
      // 如果URL格式不正确，尝试添加协议
      this.logger.warn(
        `URL格式不正确，尝试添加协议: ${config.url}, 错误: ${error?.message || '未知错误'}`,
      );
      try {
        url = new URL(`https://${config.url}`);
      } catch (secondError: any) {
        this.logger.error(
          `无法构建有效URL: ${config.url}, 错误: ${secondError?.message || '未知错误'}`,
        );
        throw new Error(`无效的URL格式: ${config.url}`);
      }
    }

    // 添加或更新查询参数（从curl解析出来的查询参数）
    // 如果URL中已有相同参数，会被覆盖；如果不存在，会被添加
    Object.entries(config.queryParams || {}).forEach(([key, value]) => {
      if (value) {
        url.searchParams.set(key, value);
      }
    });

    // ⚠️ 重要：不要修改日期参数！
    // 美团的 mtgsig 签名与请求参数绑定，修改日期会导致签名失效
    // 我们只能使用 curl 中原始的日期参数
    const bodyParams = { ...config.bodyParams };

    // 记录警告：如果请求的日期与配置中的日期不一致
    if (bodyParams.startDate && bodyParams.startDate !== date) {
      this.logger.warn(
        `⚠️ 警告：尝试同步日期 ${date}，但配置中的日期是 ${bodyParams.startDate}。` +
          `由于 mtgsig 签名限制，只能同步配置中的日期。` +
          `如需同步其他日期，请重新抓取该日期的 curl 命令并更新配置。`,
      );
    }

    const axiosConfig: AxiosRequestConfig = {
      method: config.method as any,
      url: url.toString(),
      headers: { ...config.headers }, // 复制headers，避免修改原对象
    };

    if (config.method === 'POST' && bodyParams) {
      // 如果是POST请求，将bodyParams转换为URL编码格式
      const formData = new URLSearchParams();
      Object.entries(bodyParams).forEach(([key, value]) => {
        if (typeof value === 'string') {
          formData.append(key, value);
        } else {
          formData.append(key, JSON.stringify(value));
        }
      });
      axiosConfig.data = formData.toString();
      axiosConfig.headers = {
        ...axiosConfig.headers,
        'Content-Type': 'application/x-www-form-urlencoded',
      };
    }

    this.logger.debug(`请求URL: ${axiosConfig.url}`);
    this.logger.debug(`请求方法: ${axiosConfig.method}`);
    this.logger.debug(
      `请求头: ${JSON.stringify(axiosConfig.headers, null, 2)}`,
    );
    if (axiosConfig.data) {
      this.logger.debug(`请求体: ${axiosConfig.data}`);
    }

    try {
      const response = await axios(axiosConfig);
      this.logger.debug(`响应状态: ${response.status}`);
      this.logger.debug(
        `响应数据: ${JSON.stringify(response.data, null, 2).substring(0, 500)}...`,
      );

      // 检查业务错误响应（即使HTTP状态码是200，也可能包含业务错误）
      const responseData = response.data;
      if (responseData && typeof responseData === 'object') {
        // 检测美团接口的错误响应格式：{ code: 30000, msg: "..." }
        if (
          responseData.code &&
          responseData.code !== 0 &&
          responseData.code !== 200
        ) {
          const errorMsg =
            responseData.msg || responseData.message || '业务错误';
          this.logger.error(
            `美团接口返回业务错误 - 错误码: ${responseData.code}, 错误信息: ${errorMsg}`,
          );
          this.logger.error(
            `完整错误响应: ${JSON.stringify(responseData, null, 2)}`,
          );

          // 创建业务错误对象，包含响应数据
          const businessError: any = new Error(
            `业务错误 [${responseData.code}]: ${errorMsg}`,
          );
          businessError.isBusinessError = true;
          businessError.code = responseData.code;
          businessError.msg = errorMsg;
          businessError.response = responseData;
          businessError.responseStatus = response.status;

          throw businessError;
        }

        // 检测特定的错误信息（如 wmPoiId 为 null）
        if (responseData.msg && responseData.msg.includes('wmPoiId')) {
          this.logger.error(`检测到 wmPoiId 参数异常: ${responseData.msg}`);
          this.logger.error(
            `完整错误响应: ${JSON.stringify(responseData, null, 2)}`,
          );

          const businessError: any = new Error(`参数异常: ${responseData.msg}`);
          businessError.isBusinessError = true;
          businessError.code = responseData.code || 'PARAM_ERROR';
          businessError.msg = responseData.msg;
          businessError.response = responseData;
          businessError.responseStatus = response.status;
          businessError.isParamError = true;

          throw businessError;
        }
      }

      return response.data;
    } catch (error: any) {
      // 详细记录错误信息
      if (error.response) {
        // 服务器返回了错误响应
        this.logger.error(
          `请求失败 - 状态码: ${error.response.status}, URL: ${axiosConfig.url}`,
        );
        this.logger.error(
          `错误响应数据: ${JSON.stringify(error.response.data, null, 2)}`,
        );
        throw new Error(
          `请求失败: ${error.response.status} - ${JSON.stringify(error.response.data)}`,
        );
      } else if (error.request) {
        // 请求已发出但没有收到响应
        this.logger.error(`请求超时或网络错误 - URL: ${axiosConfig.url}`);
        this.logger.error(`错误详情: ${error.message}`);
        throw new Error(`请求超时或网络错误: ${error.message}`);
      } else {
        // 请求配置错误
        this.logger.error(`请求配置错误: ${error.message}`);
        throw new Error(`请求配置错误: ${error.message}`);
      }
    }
  }

  /**
   * 保存订单数据到数据库
   * 处理美团订单列表数据，解析 commonInfo 和 orderInfo 字段
   */
  async saveOrderData(
    orders: any[],
    date: string,
    configId: string,
  ): Promise<void> {
    if (!Array.isArray(orders) || orders.length === 0) {
      this.logger.warn(`日期 ${date} 没有订单数据`);
      return;
    }

    let savedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    for (const order of orders) {
      try {
        // 解析 commonInfo 和 orderInfo 字段（它们是 JSON 字符串）
        let commonInfo: any = {};
        let orderInfo: any = {};

        try {
          if (order.commonInfo && typeof order.commonInfo === 'string') {
            commonInfo = JSON.parse(order.commonInfo);
          } else if (order.commonInfo && typeof order.commonInfo === 'object') {
            commonInfo = order.commonInfo;
          }
        } catch (error: any) {
          this.logger.warn(
            `解析 commonInfo 失败: ${error.message}, 订单数据: ${JSON.stringify(order).substring(0, 100)}`,
          );
        }

        try {
          if (order.orderInfo && typeof order.orderInfo === 'string') {
            orderInfo = JSON.parse(order.orderInfo);
          } else if (order.orderInfo && typeof order.orderInfo === 'object') {
            orderInfo = order.orderInfo;
          }
        } catch (error: any) {
          this.logger.warn(
            `解析 orderInfo 失败: ${error.message}, 订单数据: ${JSON.stringify(order).substring(0, 100)}`,
          );
        }

        // 从 commonInfo 中提取订单基本信息
        const wmOrderViewId =
          commonInfo.wm_order_id_view ||
          commonInfo.wmOrderViewId ||
          order.wmOrderViewId;
        const orderId =
          wmOrderViewId?.toString() ||
          order.orderId ||
          order.id ||
          order.order_id;

        if (!orderId) {
          this.logger.warn('订单数据缺少orderId，跳过');
          skippedCount++;
          continue;
        }

        // 检查订单是否已存在
        const existing = await this.meituanOrderModel
          .findOne({ orderId })
          .exec();

        // 从 commonInfo 中提取订单时间
        const orderTime = commonInfo.order_time
          ? new Date(commonInfo.order_time * 1000) // 时间戳转换为日期
          : commonInfo.order_time_fmt
            ? new Date(`${date} ${commonInfo.order_time_fmt}`)
            : new Date(date);

        // 从 orderInfo 中提取订单详情
        const unifiedOrderInfo = orderInfo.unifiedOrderInfo || {};
        const basicVo = unifiedOrderInfo.basicVo || {};
        const chargeInfo = orderInfo.chargeInfo || {};
        const fixedSettlementInfo = chargeInfo.fixedSettlementInfo || {};

        // 提取门店信息
        const storeId =
          commonInfo.wmPoiId?.toString() || basicVo.wmPoiId?.toString();
        const storeName =
          unifiedOrderInfo.poiName || orderInfo.poiName || '未知门店';

        // 提取订单状态
        const statusDesc = unifiedOrderInfo.statusDesc || '未知状态';
        const status = basicVo.status?.toString() || statusDesc;

        // 提取金额信息
        const settleAmount =
          fixedSettlementInfo.settleAmount ||
          fixedSettlementInfo.orderSettleAmount ||
          0;
        const userPayTotalAmount = fixedSettlementInfo.userPayTotalAmount || 0;
        const actualAmount = userPayTotalAmount || settleAmount || 0;

        // 构建完整的订单数据对象
        const fullOrderData = {
          ...order,
          commonInfo,
          orderInfo,
          parsed: {
            commonInfo,
            orderInfo,
          },
        };

        const now = new Date();
        const orderDataToSave = {
          orderId: orderId.toString(),
          orderDate: orderTime,
          storeId: storeId?.toString(),
          storeName,
          status: status.toString(),
          amount: settleAmount,
          actualAmount,
          orderData: fullOrderData,
          syncConfigId: configId,
          syncedAt: now,
        };

        if (existing) {
          // 订单已存在，更新数据（特别是状态可能会变化）
          const oldStatus = existing.status;
          Object.assign(existing, orderDataToSave);
          await existing.save();
          savedCount++; // 更新也算作保存
          const statusChanged = oldStatus !== status;
          this.logger.debug(
            `🔄 订单已更新: ${orderId}, 状态: ${status}${statusChanged ? ` (原状态: ${oldStatus || '未知'})` : ''}`,
          );
        } else {
          // 创建新订单记录
          await this.meituanOrderModel.create(orderDataToSave);
          savedCount++;
          this.logger.debug(
            `成功保存订单: ${orderId}, 门店: ${storeName}, 金额: ${actualAmount}`,
          );
        }
      } catch (error: any) {
        errorCount++;
        this.logger.error(
          `保存订单数据失败: ${error.message}, 订单数据: ${JSON.stringify(order).substring(0, 200)}`,
        );
        this.logger.error(`错误堆栈: ${error.stack}`);
      }
    }

    this.logger.log(
      `日期 ${date} 订单数据保存完成 - 成功: ${savedCount}, 跳过: ${skippedCount}, 失败: ${errorCount}`,
    );
  }

  /**
   * 同步指定日期的订单数据
   */
  async syncOrderByDate(
    date: string,
    configName: string = 'default',
  ): Promise<{
    success: boolean;
    message: string;
    data?: any;
  }> {
    // 按日期查找配置
    const config = await this.getSyncConfig(configName, date);
    if (!config) {
      const errorMsg = `未找到日期 ${date} 的同步配置: ${configName}。请先通过 POST /meituan-sync/config 接口配置该日期的curl命令。`;
      this.logger.error(errorMsg);
      this.sseService.sendError(errorMsg, {
        configName,
        syncDate: date,
        hint: `请先调用 POST /meituan-sync/config 接口配置日期 ${date} 的curl命令`,
      });
      throw new Error(errorMsg);
    }

    // 验证配置中的日期与请求日期是否匹配
    if (config.syncDate !== date) {
      this.logger.warn(
        `⚠️ 警告：请求同步日期 ${date}，但找到的配置日期是 ${config.syncDate}`,
      );
    }

    let lastError: any = null;
    let retryCount = 0;

    // 重试逻辑
    while (retryCount < this.MAX_RETRY_COUNT) {
      try {
        this.logger.log(
          `开始同步日期 ${date} 的订单数据（尝试 ${retryCount + 1}/${this.MAX_RETRY_COUNT}）`,
        );
        this.sseService.sendInfo(
          `正在同步日期 ${date} 的订单数据（尝试 ${retryCount + 1}/${this.MAX_RETRY_COUNT}）`,
        );

        // 调用接口获取数据
        const responseData = await this.fetchOrderData(config, date);

        // 检查响应数据是否为空或无效
        if (!responseData) {
          throw new Error('接口返回数据为空');
        }

        // 解析响应数据（根据实际API响应结构调整）
        // 美团订单接口返回格式: { code: 0, msg: "success", data: { orderList: [...] } }
        const orders =
          responseData?.data?.orderList ||
          responseData?.data?.list ||
          responseData?.orderList ||
          responseData?.list ||
          responseData?.data ||
          [];

        // 保存数据到订单表（meituan_orders）
        await this.saveOrderData(orders, date, config._id.toString());
        this.logger.log(`日期 ${date} 订单数据保存完成`);

        // 同步成功，清除失败任务记录
        await this.failedTaskModel
          .updateMany({ date, configName }, { isResolved: true })
          .exec();

        const successMsg = `日期 ${date} 的订单数据同步成功，共 ${orders.length} 条订单`;
        this.logger.log(successMsg);
        this.sseService.sendSuccess(successMsg, {
          date,
          orderCount: orders.length,
        });

        return {
          success: true,
          message: successMsg,
          data: { date, orderCount: orders.length },
        };
      } catch (error: any) {
        lastError = error;
        retryCount++;

        // 判断错误类型
        const isBusinessError = error.isBusinessError || false;
        const isParamError = error.isParamError || false;
        const errorCode = error.code || 'UNKNOWN';

        if (isParamError) {
          // 参数错误（如 wmPoiId 为 null），通常不需要重试，直接失败
          this.logger.error(
            `日期 ${date} 同步失败 - 参数错误（${errorCode}）: ${error.message}`,
          );
          this.sseService.sendError(`参数错误: ${error.msg || error.message}`, {
            date,
            errorCode,
            error: error.message,
            isParamError: true,
            hint: '请检查配置中的 Cookie 参数，确保 wmPoiId 正确',
          });
          // 参数错误不重试，直接跳出循环
          break;
        } else if (isBusinessError) {
          // 业务错误，记录详细信息
          this.logger.error(
            `日期 ${date} 同步失败 - 业务错误（${errorCode}）: ${error.message}`,
          );
          this.sseService.sendError(
            `业务错误 [${errorCode}]: ${error.msg || error.message}`,
            {
              date,
              errorCode,
              error: error.message,
              isBusinessError: true,
            },
          );
        } else {
          // 其他错误（网络错误等）
          this.logger.warn(
            `日期 ${date} 同步失败（尝试 ${retryCount}/${this.MAX_RETRY_COUNT}）: ${error.message}`,
          );
        }

        if (retryCount < this.MAX_RETRY_COUNT && !isParamError) {
          // 等待一段时间后重试（指数退避），但参数错误不重试
          const waitTime = Math.min(1000 * Math.pow(2, retryCount - 1), 10000);
          await new Promise((resolve) => setTimeout(resolve, waitTime));
        } else if (isParamError) {
          // 参数错误，不重试，直接跳出
          break;
        }
      }
    }

    // 所有重试都失败或参数错误，保存失败任务
    const errorMessage = lastError?.message || '未知错误';
    const isParamError = lastError?.isParamError || false;
    const errorCode = lastError?.code || 'UNKNOWN';

    await this.failedTaskModel.create({
      configId: config._id.toString(),
      configName,
      date,
      errorMessage: isParamError
        ? `[参数错误 ${errorCode}] ${errorMessage}`
        : errorMessage,
      errorDetails: {
        error: lastError?.toString(),
        stack: lastError?.stack,
        response: lastError?.response || lastError?.responseData,
        code: errorCode,
        isBusinessError: lastError?.isBusinessError || false,
        isParamError: isParamError,
        msg: lastError?.msg || lastError?.message,
      },
      retryCount: isParamError ? 0 : this.MAX_RETRY_COUNT, // 参数错误不重试，所以重试次数为0
      lastRetryAt: new Date(),
    });

    const failMsg = `日期 ${date} 的订单数据同步失败，已重试 ${this.MAX_RETRY_COUNT} 次: ${errorMessage}`;
    this.logger.error(failMsg);
    this.sseService.sendError(failMsg, {
      date,
      error: errorMessage,
      retryCount: this.MAX_RETRY_COUNT,
    });

    return {
      success: false,
      message: failMsg,
      data: { date, error: errorMessage },
    };
  }

  /**
   * 获取失败任务列表
   */
  async getFailedTasks(configName?: string): Promise<FailedTaskDocument[]> {
    const query: any = { isResolved: false };
    if (configName) {
      query.configName = configName;
    }
    return this.failedTaskModel.find(query).sort({ date: 1 }).exec();
  }

  /**
   * 重试失败的任务
   */
  async retryFailedTasks(configName: string = 'default'): Promise<void> {
    const failedTasks = await this.getFailedTasks(configName);
    if (failedTasks.length === 0) {
      this.logger.log('没有需要重试的失败任务');
      return;
    }

    this.logger.log(`开始重试 ${failedTasks.length} 个失败任务`);
    this.sseService.sendInfo(`开始重试 ${failedTasks.length} 个失败任务`);

    for (const task of failedTasks) {
      const result = await this.syncOrderByDate(task.date, configName);
      if (result.success) {
        this.logger.log(`失败任务 ${task.date} 重试成功`);
      } else {
        this.logger.warn(`失败任务 ${task.date} 重试仍然失败`);
      }
    }
  }

  /**
   * 同步当天的订单数据（定时任务调用）
   * 每天晚上10点执行，同步当天的订单数据
   */
  async syncTodayOrders(configName: string = 'default'): Promise<void> {
    // ⚠️ 注意：由于美团 mtgsig 签名的限制，我们只能同步配置中指定的日期
    // 不能动态修改日期，否则签名会失效
    this.logger.log(`定时任务：准备同步配置中的最新日期`);

    // 查找该 name 下最新的配置（按 syncDate 降序）
    const config = await this.syncConfigModel
      .findOne({ name: configName, isActive: true })
      .sort({ syncDate: -1 })
      .exec();

    if (!config) {
      const errorMsg = `配置 ${configName} 不存在或未激活`;
      this.logger.warn(errorMsg);
      this.sseService.sendWarning(errorMsg, { configName });
      throw new Error(errorMsg);
    }

    const configDate = config.syncDate;

    // 检查签名是否即将过期
    if (config.mtgsigExpiresAt) {
      const now = new Date();
      const minutesUntilExpire =
        (config.mtgsigExpiresAt.getTime() - now.getTime()) / 1000 / 60;

      if (minutesUntilExpire < 0) {
        this.logger.warn(
          `⚠️ 配置 ${configName} (${configDate}) 的签名已过期！请重新抓取 curl 并更新配置。`,
        );
        this.sseService.sendWarning(`配置签名已过期，请更新配置`, {
          configName,
          syncDate: configDate,
        });
      } else if (minutesUntilExpire < 5) {
        this.logger.warn(
          `⚠️ 配置 ${configName} (${configDate}) 的签名即将在 ${Math.floor(minutesUntilExpire)} 分钟后过期！`,
        );
      }
    }

    this.logger.log(`同步配置中的日期：${configDate} (配置ID: ${config._id})`);
    await this.syncOrderByDate(configDate, configName);
  }

  /**
   * 同步昨天的订单数据（兼容方法）
   */
  async syncYesterdayOrders(configName: string = 'default'): Promise<void> {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const dateStr = yesterday.toISOString().split('T')[0];

    this.logger.log(`定时任务：开始同步日期 ${dateStr} 的订单数据`);
    await this.syncOrderByDate(dateStr, configName);
  }

  /**
   * 保存精简的订单详情数据到数据库
   * 处理美团订单列表数据，解析并保存到 meituan_order_details 集合
   */
  async saveOrderDetails(
    orders: any[],
    configId: string,
  ): Promise<{
    savedCount: number;
    skippedCount: number;
    errorCount: number;
  }> {
    if (!Array.isArray(orders) || orders.length === 0) {
      this.logger.warn('没有订单数据需要保存');
      return { savedCount: 0, skippedCount: 0, errorCount: 0 };
    }

    let savedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    for (const order of orders) {
      try {
        // 解析订单数据
        const parsedOrder = parseMeituanOrder(order);

        // 提取订单ID
        const orderId =
          parsedOrder.commonInfo?.wm_order_id_view?.toString() ||
          parsedOrder.orderInfo?.unifiedOrderInfo?.wmOrderViewId?.toString();

        if (!orderId) {
          this.logger.warn('订单数据缺少orderId，跳过');
          skippedCount++;
          continue;
        }

        // 检查订单是否已存在
        const existing = await this.meituanOrderDetailModel
          .findOne({ orderId })
          .exec();

        if (existing) {
          this.logger.debug(`订单详情 ${orderId} 已存在，跳过`);
          skippedCount++;
          continue;
        }

        // 转换为数据库模型格式
        const orderDetailData = convertToOrderDetailModel(
          parsedOrder,
          configId,
        );

        // 保存到数据库
        await this.meituanOrderDetailModel.create(orderDetailData);

        savedCount++;
        this.logger.debug(
          `✅ 成功保存订单详情: ${orderId}, 门店: ${orderDetailData.storeName}, 预计收入: ￥${orderDetailData.expectedIncome}`,
        );
      } catch (error: any) {
        errorCount++;
        this.logger.error(
          `保存订单详情失败: ${error.message}, 订单数据: ${JSON.stringify(order).substring(0, 200)}`,
        );
        this.logger.error(`错误堆栈: ${error.stack}`);
      }
    }

    this.logger.log(
      `订单详情保存完成 - 成功: ${savedCount}, 跳过: ${skippedCount}, 失败: ${errorCount}`,
    );

    return { savedCount, skippedCount, errorCount };
  }
}
