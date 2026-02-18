import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios, { AxiosRequestConfig } from 'axios';
import {
  ElemeSyncConfig,
  ElemeSyncConfigDocument,
} from '../schemas/sync-config.schema';
import { FailedTask, FailedTaskDocument } from '../schemas/failed-task.schema';
import { ElemeOrder, ElemeOrderDocument } from '../schemas/eleme-order.schema';
import { SseService } from './sse.service';

@Injectable()
export class ElemeSyncService {
  private readonly logger = new Logger(ElemeSyncService.name);
  private readonly MAX_RETRY_COUNT = 5;

  constructor(
    @InjectModel(ElemeSyncConfig.name)
    private syncConfigModel: Model<ElemeSyncConfigDocument>,
    @InjectModel(FailedTask.name)
    private failedTaskModel: Model<FailedTaskDocument>,
    @InjectModel(ElemeOrder.name)
    private elemeOrderModel: Model<ElemeOrderDocument>,
    private sseService: SseService,
  ) {}

  /**
   * 规范化 bodyParams，确保它是对象而不是字符串
   */
  private normalizeBodyParams(bodyParams: any): Record<string, any> {
    if (!bodyParams) {
      return {};
    }

    // 如果已经是对象，直接返回深拷贝
    if (typeof bodyParams === 'object' && !Array.isArray(bodyParams)) {
      return JSON.parse(JSON.stringify(bodyParams));
    }

    // 如果是字符串，尝试解析
    if (typeof bodyParams === 'string') {
      try {
        let cleanedString = bodyParams.trim();

        // 处理 bash 的 $'...' 语法
        if (cleanedString.startsWith("$'") && cleanedString.endsWith("'")) {
          cleanedString = cleanedString.substring(2, cleanedString.length - 1);
          this.logger.debug("移除了 bodyParams 字符串的 bash $'...' 包裹");
        }

        this.logger.debug(
          `尝试解析bodyParams字符串，前200字符: ${cleanedString.substring(0, 200)}...`,
        );

        const parsed = JSON.parse(cleanedString);
        // 如果解析后仍然是字符串，再次尝试解析（处理双重序列化的情况）
        if (typeof parsed === 'string') {
          return JSON.parse(parsed);
        }
        return parsed;
      } catch (error: any) {
        this.logger.warn(
          `解析请求体JSON失败: ${error.message}, 原始数据前200字符: ${bodyParams.substring(0, 200)}...`,
        );
        return {};
      }
    }

    return {};
  }

  /**
   * 解析curl命令，提取URL、headers、参数等信息
   * 饿了么API使用JSON格式的请求体
   */
  parseCurlCommand(curlCommand: string): {
    url: string;
    method: string;
    headers: Record<string, string>;
    queryParams: Record<string, string>;
    bodyParams: Record<string, any>;
  } {
    // 预处理：移除多重转义的换行符和反斜杠，合并为单行
    // 处理多行curl命令（使用反斜杠换行的情况）
    const normalizedCommand = curlCommand
      .replace(/\\\\\\n/g, '') // 移除多重转义的换行符 \\\\\\n
      .replace(/\\\\n/g, '') // 移除双重转义的换行符 \\\\n
      .replace(/\\n/g, '') // 移除单重转义的换行符 \\n
      .replace(/\\\s*\n\s*/g, ' ') // 移除反斜杠和换行
      .replace(/\s+/g, ' ') // 合并多个空格
      .trim();

    this.logger.debug(
      `预处理后的curl命令: ${normalizedCommand.substring(0, 200)}...`,
    );

    // 提取URL（在单引号或双引号之间）
    const urlMatch = normalizedCommand.match(/curl\s+['"]([^'"]+)['"]/);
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
          queryParams[decodeURIComponent(key)] = decodeURIComponent(value);
        } else if (param) {
          queryParams[decodeURIComponent(param)] = '';
        }
      });
    }

    // 提取headers
    const headers: Record<string, string> = {};

    // 匹配普通格式的header: -H 'Key: Value' 或 -H "Key: Value"
    // 使用更灵活的正则，支持单引号和双引号，并处理转义
    const headerPattern = /-H\s+(['"])((?:(?<!\\)(?:\\\\)*\\\1|(?!\1).)*)\1/g;
    let headerMatch;
    while ((headerMatch = headerPattern.exec(normalizedCommand)) !== null) {
      const quote = headerMatch[1]; // 引号类型
      let headerLine = headerMatch[2];

      // 处理转义字符
      if (quote === "'") {
        headerLine = headerLine.replace(/\\'/g, "'");
      } else if (quote === '"') {
        headerLine = headerLine.replace(/\\"/g, '"');
      }
      headerLine = headerLine.replace(/\\\\/g, '\\');

      const colonIndex = headerLine.indexOf(':');
      if (colonIndex > 0) {
        const key = headerLine.substring(0, colonIndex).trim();
        const value = headerLine.substring(colonIndex + 1).trim();
        headers[key] = value;
      }
    }

    // 提取请求体（--data-raw）
    let bodyParams: Record<string, any> = {};

    // 找到 --data-raw 的位置
    const dataRawIndex = normalizedCommand.indexOf('--data-raw');
    if (dataRawIndex !== -1) {
      // 从 --data-raw 后面开始查找
      let startPos = dataRawIndex + '--data-raw'.length;

      // 跳过空白字符
      while (
        startPos < normalizedCommand.length &&
        /\s/.test(normalizedCommand[startPos])
      ) {
        startPos++;
      }

      if (startPos < normalizedCommand.length) {
        // 检查是否是 bash 的 $'...' 语法
        let actualStartPos = startPos;
        const hasBashDollarQuote =
          normalizedCommand[startPos] === '$' &&
          normalizedCommand[startPos + 1] === "'";
        if (hasBashDollarQuote) {
          // 跳过 $' 前缀
          actualStartPos = startPos + 1;
          this.logger.debug("检测到 bash $'...' 语法，已移除 $ 前缀");
        }

        const firstChar = normalizedCommand[actualStartPos];
        let jsonString = '';

        // 检查是否以引号开始
        if (firstChar === "'" || firstChar === '"') {
          const quote = firstChar;
          let pos = actualStartPos + 1;
          let escaped = false;

          // 手动解析引号内的内容，处理转义
          while (pos < normalizedCommand.length) {
            const char = normalizedCommand[pos];

            if (escaped) {
              // 处理转义字符
              if (char === '\\') {
                jsonString += '\\';
              } else if (char === quote) {
                jsonString += quote;
              } else if (char === 'n') {
                jsonString += '\n';
              } else if (char === 't') {
                jsonString += '\t';
              } else {
                jsonString += '\\' + char;
              }
              escaped = false;
            } else {
              if (char === '\\') {
                escaped = true;
              } else if (char === quote) {
                // 找到匹配的结束引号
                break;
              } else {
                jsonString += char;
              }
            }
            pos++;
          }
        } else {
          // 没有引号，直接提取到下一个参数或命令结束
          let pos = actualStartPos;
          while (pos < normalizedCommand.length) {
            // 如果遇到下一个参数（以 - 开头且前面是空格），停止
            if (
              pos > actualStartPos &&
              normalizedCommand[pos] === '-' &&
              /\s/.test(normalizedCommand[pos - 1])
            ) {
              break;
            }
            jsonString += normalizedCommand[pos];
            pos++;
          }
          jsonString = jsonString.trim();
        }

        // 解析 JSON
        if (jsonString) {
          try {
            // 移除可能的 bash $'...' 语法残留
            // 如果 JSON 字符串以 ${ 开头，说明是 $'{"...' 的情况
            if (jsonString.startsWith('${')) {
              jsonString = jsonString.substring(1); // 移除开头的 $
              this.logger.debug('移除了 JSON 字符串开头的 $ 字符');
            }

            this.logger.debug(
              `解析的JSON字符串: ${jsonString.substring(0, 500)}...`,
            );
            bodyParams = JSON.parse(jsonString);
            this.logger.log('✅ 成功解析请求体参数');

            // 饿了么不需要忽略日期参数，因为支持跨天同步
            // beginTime 和 endTime 是批量同步的关键参数
            if (bodyParams.params && bodyParams.params.condition) {
              const condition = bodyParams.params.condition;
              this.logger.log(
                `解析到日期参数: beginTime=${condition.beginTime}, endTime=${condition.endTime}`,
              );
            }

            // 也检查顶级日期参数
            const topLevelDateParams = [
              'startDate',
              'endDate',
              'orderStartTime',
              'orderEndTime',
              'startTime',
              'endTime',
              'beginTime',
              'beginDate',
            ];
            const ignoredTopLevel: string[] = [];
            topLevelDateParams.forEach((dateKey) => {
              if (bodyParams[dateKey] !== undefined) {
                ignoredTopLevel.push(`${dateKey}=${bodyParams[dateKey]}`);
                delete bodyParams[dateKey];
              }
            });
            if (ignoredTopLevel.length > 0) {
              this.logger.log(
                `忽略顶级日期参数: ${ignoredTopLevel.join(', ')}（将在同步时自动使用当天日期）`,
              );
            }

            this.logger.debug(
              `成功解析请求体，包含 ${Object.keys(bodyParams).length} 个顶级字段`,
            );
          } catch (error: any) {
            this.logger.warn(
              `解析请求体JSON失败: ${error.message}, 原始数据前200字符: ${jsonString.substring(0, 200)}...`,
            );
            // 如果不是JSON，尝试作为URL编码格式解析
            try {
              const params = new URLSearchParams(jsonString);
              bodyParams = Object.fromEntries(params);
            } catch (urlError: any) {
              this.logger.error(
                `解析请求体失败（JSON和URL编码都失败）: ${urlError.message}`,
              );
              throw new Error(
                `无法解析请求体: ${error.message}, URL编码解析也失败: ${urlError.message}`,
              );
            }
          }
        }
      }
    }

    return {
      url,
      method: 'POST', // 饿了么订单接口通常是POST
      headers,
      queryParams,
      bodyParams,
    };
  }

  /**
   * 更新或创建同步配置
   */
  async updateSyncConfig(
    name: string,
    curlCommand: string,
  ): Promise<ElemeSyncConfigDocument> {
    try {
      this.logger.log(`开始更新饿了么同步配置: ${name}`);
      this.logger.debug(`curl命令长度: ${curlCommand.length}`);

      const parsed = this.parseCurlCommand(curlCommand);

      this.logger.log(`解析结果 - URL: ${parsed.url}`);
      this.logger.log(`解析结果 - Method: ${parsed.method}`);
      this.logger.log(
        `解析结果 - Headers数量: ${Object.keys(parsed.headers).length}`,
      );
      this.logger.log(
        `解析结果 - QueryParams数量: ${Object.keys(parsed.queryParams).length}`,
      );

      // 确保 bodyParams 是对象而不是字符串
      const normalizedBodyParams = this.normalizeBodyParams(parsed.bodyParams);

      this.logger.log(
        `规范化后的bodyParams: ${JSON.stringify(normalizedBodyParams).substring(0, 200)}...`,
      );

      const config = await this.syncConfigModel.findOneAndUpdate(
        { name },
        {
          name,
          url: parsed.url,
          method: parsed.method,
          headers: parsed.headers,
          queryParams: parsed.queryParams,
          bodyParams: normalizedBodyParams,
          isActive: true,
        },
        { upsert: true, new: true },
      );

      this.logger.log(
        `✅ 饿了么同步配置已保存到数据库: ${name} (ID: ${config._id})`,
      );
      this.sseService.sendInfo(`饿了么同步配置已更新: ${name}`);

      return config;
    } catch (error: any) {
      this.logger.error(`配置保存失败: ${error.message}`, error.stack);
      this.sseService.sendError(`饿了么配置保存失败: ${error.message}`);
      throw new Error(`配置保存失败: ${error.message}`);
    }
  }

  /**
   * 获取同步配置
   */
  async getSyncConfig(name: string): Promise<ElemeSyncConfigDocument | null> {
    return this.syncConfigModel.findOne({ name, isActive: true }).exec();
  }

  /**
   * 获取配置信息
   */
  async getConfigInfo(name: string) {
    const config = await this.getSyncConfig(name);
    return {
      exists: !!config,
      isActive: config?.isActive || false,
      name: config?.name || name,
      url: config?.url || null,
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

    const targetDate = date || new Date().toISOString().split('T')[0];

    // 构建URL（包含查询参数）
    let url: URL;
    try {
      url = new URL(config.url);
    } catch (error: any) {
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

    // 构建body参数（更新日期 - 饿了么使用ISO格式）
    // 规范化 bodyParams，确保它是对象
    const bodyParams = this.normalizeBodyParams(config.bodyParams);
    const beginTime = `${targetDate}T00:00:00`;
    const endTime = `${targetDate}T23:59:59`;

    // 更新 params.condition 中的日期
    if (bodyParams.params && bodyParams.params.condition) {
      bodyParams.params.condition.beginTime = beginTime;
      bodyParams.params.condition.endTime = endTime;
    }

    // 构建curl命令（多行格式，使用反斜杠换行）
    // 确保格式完全符合标准，以便 Postman 能正确解析
    let curlCommand = `curl '${url.toString()}' \\\n`;

    // 添加headers（确保使用 -H 而不是 --header）
    Object.entries(config.headers || {}).forEach(([key, value]) => {
      if (!value) {
        return;
      }

      // 转义单引号（用于bash单引号字符串）
      // 在单引号字符串中，单引号需要转义为 '\''
      const escapedValue = value.replace(/'/g, "'\\''");
      curlCommand += `  -H '${key}: ${escapedValue}' \\\n`;
    });

    // 添加body（如果是POST请求，使用 --data-raw 而不是 --data）
    if (
      config.method === 'POST' &&
      bodyParams &&
      Object.keys(bodyParams).length > 0
    ) {
      // 饿了么API使用JSON格式的请求体
      const jsonData = JSON.stringify(bodyParams);
      // 使用双引号包裹 JSON，并转义其中的双引号和反斜杠
      // 这样 Postman 能正确识别为 JSON 格式，而不是字符串
      const escapedData = jsonData
        .replace(/\\/g, '\\\\') // 转义反斜杠
        .replace(/"/g, '\\"'); // 转义双引号
      // 使用双引号包裹，确保 Postman 识别为 JSON
      curlCommand += `  --data-raw "${escapedData}" \\\n`;
    }

    // 添加 --compressed 选项（最后一行，不需要反斜杠）
    curlCommand += `  --compressed`;

    // 移除最后的反斜杠和换行（如果有）
    curlCommand = curlCommand.replace(/\\\n\s*$/, '');

    this.logger.log(`生成的curl命令长度: ${curlCommand.length}`);

    return curlCommand;
  }

  /**
   * 调用饿了么接口获取订单数据
   */
  async fetchOrderData(
    config: ElemeSyncConfigDocument,
    date: string,
  ): Promise<any> {
    let url: URL;
    try {
      url = new URL(config.url);
    } catch (error: any) {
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

    // 添加或更新查询参数
    Object.entries(config.queryParams || {}).forEach(([key, value]) => {
      if (value) {
        url.searchParams.set(key, value);
      }
    });

    // 更新日期参数（饿了么API使用 beginTime 和 endTime，ISO格式）
    // 规范化 bodyParams，确保它是对象
    const bodyParams = this.normalizeBodyParams(config.bodyParams);

    // 饿了么的日期格式：2026-01-01T00:00:00
    const beginTime = `${date}T00:00:00`;
    const endTime = `${date}T23:59:59`;

    // 更新 params.condition 中的日期
    if (bodyParams.params && bodyParams.params.condition) {
      bodyParams.params.condition.beginTime = beginTime;
      bodyParams.params.condition.endTime = endTime;
    }

    // ⚠️ 重要：设置分页参数，规避分页问题
    // offset: 0（从第一条开始）
    // limit: 1023（每次获取1023条，足够覆盖绝大多数单日订单）
    // 这样可以避免复杂的分页逻辑，在一次请求中获取当天的所有订单
    if (bodyParams.params && bodyParams.params.condition) {
      bodyParams.params.condition.offset = 0;
      bodyParams.params.condition.limit = 1023;
      this.logger.debug(`设置分页参数: offset=0, limit=1023（规避分页风险）`);
    }

    const axiosConfig: AxiosRequestConfig = {
      method: config.method as any,
      url: url.toString(),
      headers: { ...config.headers },
    };

    if (config.method === 'POST' && bodyParams) {
      // 饿了么API使用JSON格式的请求体
      axiosConfig.data = bodyParams;
      axiosConfig.headers = {
        ...axiosConfig.headers,
        'Content-Type': 'application/json;charset=UTF-8',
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
    console.log(
      axiosConfig?.data?.params?.condition,
      'axiosConfig ======================>',
    );
    try {
      const response = await axios(axiosConfig);
      // console.log(response, 'response is ddddddddd');
      this.logger.debug(`响应状态: ${response.status}`);
      this.logger.debug(
        `响应数据: ${JSON.stringify(response.data, null, 2).substring(0, 500)}...`,
      );

      // 检查业务错误响应
      const responseData = response.data;

      if (responseData && typeof responseData === 'object') {
        // 检测饿了么接口的错误响应格式
        if (
          responseData.error ||
          (responseData.result && responseData.result.error) ||
          (responseData.code &&
            responseData.code !== 0 &&
            responseData.code !== 200 &&
            responseData.code !== '0')
        ) {
          const errorMsg =
            responseData.error?.message ||
            responseData.result?.error?.message ||
            responseData.msg ||
            responseData.message ||
            '业务错误';
          this.logger.error(`饿了么接口返回业务错误 - 错误信息: ${errorMsg}`);
          this.logger.error(
            `完整错误响应: ${JSON.stringify(responseData, null, 2)}`,
          );

          const businessError: any = new Error(`业务错误: ${errorMsg}`);
          businessError.isBusinessError = true;
          businessError.code = responseData.code || responseData.error?.code;
          businessError.msg = errorMsg;
          businessError.response = responseData;
          businessError.responseStatus = response.status;

          throw businessError;
        }
      }

      return response.data;
    } catch (error: any) {
      if (error.response) {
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
        this.logger.error(`请求超时或网络错误 - URL: ${axiosConfig.url}`);
        this.logger.error(`错误详情: ${error.message}`);
        throw new Error(`请求超时或网络错误: ${error.message}`);
      } else {
        this.logger.error(`请求配置错误: ${error.message}`);
        throw new Error(`请求配置错误: ${error.message}`);
      }
    }
  }

  /**
   * 保证返回有效的 Date，避免 Mongoose orderDate Cast 报错
   */
  private toValidOrderDate(value: any, syncDateStr: string): Date {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return value;
    }
    const s = String(syncDateStr || '').trim().slice(0, 10);
    const d = new Date(s + 'T12:00:00.000Z');
    return Number.isNaN(d.getTime()) ? new Date() : d;
  }

  /**
   * 保存订单数据到数据库
   * 处理饿了么订单列表数据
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
        // 从订单数据中提取订单ID（根据饿了么API响应格式调整）
        const orderId =
          order.orderId ||
          order.id ||
          order.order_id ||
          order.orderIdView ||
          order.orderIdViewId;

        if (!orderId) {
          this.logger.warn('订单数据缺少orderId，跳过');
          skippedCount++;
          continue;
        }

        // 检查订单是否已存在
        const existing = await this.elemeOrderModel
          .findOne({ orderId: orderId.toString() })
          .exec();

        // 提取订单时间（下单时间）
        // activeTime 是饿了么订单的激活时间，即下单时间
        // 饿了么时间格式："2026-01-12T19:54:47"（北京时间，无时区标识）
        // 需要明确当作北京时间处理，然后转换为UTC存储
        const parseElemeTime = (timeStr: string): Date | null => {
          if (!timeStr || typeof timeStr !== 'string') return null;
          // 解析ISO格式时间字符串（无时区标识，当作北京时间）
          const match = timeStr.match(/(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/);
          if (match) {
            const year = parseInt(match[1], 10);
            const month = parseInt(match[2], 10) - 1;
            const day = parseInt(match[3], 10);
            const hour = parseInt(match[4], 10);
            const minute = parseInt(match[5], 10);
            const second = parseInt(match[6], 10);
            // 将北京时间转换为UTC时间（减去8小时）
            const beijingTimestamp = Date.UTC(year, month, day, hour, minute, second);
            return new Date(beijingTimestamp - 8 * 60 * 60 * 1000);
          }
          // 如果不是标准格式，尝试直接解析（向后兼容）
          const d = new Date(timeStr);
          return Number.isNaN(d.getTime()) ? null : d;
        };

        const parsedTime = order.activeTime
          ? parseElemeTime(String(order.activeTime))
          : order.createTime
            ? parseElemeTime(String(order.createTime))
            : order.orderTime
              ? parseElemeTime(String(order.orderTime))
              : order.createdAt
                ? parseElemeTime(String(order.createdAt))
                : null;
        // 强制有效 orderDate，避免 Mongoose Cast to date failed for "Invalid Date"
        const orderTime = this.toValidOrderDate(parsedTime, date);

        // 提取门店信息
        const storeId =
          order.shopId?.toString() ||
          order.storeId?.toString() ||
          order.shop_id?.toString();
        const storeName = order.shopName || order.storeName || '未知门店';

        // 提取订单状态
        const status =
          order.status?.toString() ||
          order.orderStatus?.toString() ||
          order.statusName ||
          '未知状态';

        // 提取金额信息
        const amount =
          order.totalPrice ||
          order.orderAmount ||
          order.totalAmount ||
          order.amount ||
          0;
        const actualAmount =
          order.payAmount ||
          order.actualAmount ||
          order.paidAmount ||
          order.userPayMoney ||
          amount;

        const now = new Date();
        const orderDataToSave = {
          orderId: orderId.toString(),
          orderDate: orderTime,
          storeId: storeId?.toString(),
          storeName,
          status: status.toString(),
          amount,
          actualAmount,
          orderData: order,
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
          await this.elemeOrderModel.create(orderDataToSave);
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
    const config = await this.getSyncConfig(configName);
    if (!config) {
      const errorMsg = `未找到同步配置: ${configName}。请先通过 POST /eleme-sync/config 接口配置curl命令。`;
      this.logger.error(errorMsg);
      this.sseService.sendError(errorMsg, {
        configName,
        hint: '请先调用 POST /eleme-sync/config 接口配置curl命令',
      });
      throw new Error(errorMsg);
    }
    // console.log(config, 'config is bbbbbbbb');
    let lastError: any = null;
    let retryCount = 0;

    while (retryCount < this.MAX_RETRY_COUNT) {
      try {
        this.logger.log(
          `开始同步日期 ${date} 的订单数据（尝试 ${retryCount + 1}/${this.MAX_RETRY_COUNT}）`,
        );
        this.sseService.sendInfo(
          `正在同步日期 ${date} 的订单数据（尝试 ${retryCount + 1}/${this.MAX_RETRY_COUNT}）`,
        );

        const responseData = await this.fetchOrderData(config, date);
        // console.log(responseData, 'responseData is ccccccccc');
        if (!responseData) {
          throw new Error('接口返回数据为空');
        }

        // 解析响应数据（根据饿了么API响应结构调整）
        // 饿了么API可能的响应格式：{ result: { data: [...] } } 或 { data: [...] }
        const orders =
          responseData?.result?.data ||
          responseData?.result?.list ||
          responseData?.data?.list ||
          responseData?.data ||
          responseData?.list ||
          responseData?.result ||
          [];

        await this.saveOrderData(orders, date, config._id.toString());

        await this.failedTaskModel
          .updateMany({ date, configName }, { isResolved: true })
          .exec();

        const successMsg = `日期 ${date} 的订单数据同步成功，共 ${orders.length} 条订单`;
        this.logger.log(successMsg);

        // ⚠️ 检查订单数量是否接近限制（1023）
        // 如果订单数 >= 1000，可能存在数据遗漏风险
        if (orders.length >= 1000) {
          const warningMsg = `⚠️ 警告：日期 ${date} 获取到 ${orders.length} 条订单，接近分页限制（1023），可能存在数据遗漏！建议检查饿了么后台该日期的实际订单总数。`;
          this.logger.warn(warningMsg);
          this.sseService.sendWarning(warningMsg, {
            date,
            orderCount: orders.length,
            limit: 1023,
            risk: '可能有订单未同步',
          });
        }

        this.sseService.sendSuccess(successMsg, {
          date,
          orderCount: orders.length,
        });

        return {
          success: true,
          message: successMsg,
          data: { date, orderCount: orders.length, totalOrders: orders.length },
        };
      } catch (error: any) {
        lastError = error;
        retryCount++;

        const isBusinessError = error.isBusinessError || false;
        const isParamError = error.isParamError || false;
        const errorCode = error.code || 'UNKNOWN';

        if (isParamError) {
          this.logger.error(
            `日期 ${date} 同步失败 - 参数错误（${errorCode}）: ${error.message}`,
          );
          this.sseService.sendError(`参数错误: ${error.msg || error.message}`, {
            date,
            errorCode,
            error: error.message,
            isParamError: true,
          });
          break;
        } else if (isBusinessError) {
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
          this.logger.warn(
            `日期 ${date} 同步失败（尝试 ${retryCount}/${this.MAX_RETRY_COUNT}）: ${error.message}`,
          );
        }

        if (retryCount < this.MAX_RETRY_COUNT && !isParamError) {
          const waitTime = Math.min(1000 * Math.pow(2, retryCount - 1), 10000);
          await new Promise((resolve) => setTimeout(resolve, waitTime));
        } else if (isParamError) {
          break;
        }
      }
    }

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
      retryCount: isParamError ? 0 : this.MAX_RETRY_COUNT,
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
   */
  async syncTodayOrders(configName: string = 'default'): Promise<void> {
    const today = new Date();
    const dateStr = today.toISOString().split('T')[0];

    this.logger.log(`定时任务：开始同步日期 ${dateStr} 的订单数据`);
    await this.syncOrderByDate(dateStr, configName);
  }

  /**
   * 同步昨天的订单数据
   */
  async syncYesterdayOrders(configName: string = 'default'): Promise<void> {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const dateStr = yesterday.toISOString().split('T')[0];

    this.logger.log(`定时任务：开始同步日期 ${dateStr} 的订单数据`);
    await this.syncOrderByDate(dateStr, configName);
  }

  /**
   * 批量同步日期范围内的订单数据
   *
   * ⭐ 饿了么优势：可以用同一个配置同步多个日期的数据
   * 只需要动态修改 bodyParams.params.condition.beginTime 和 endTime
   *
   * @param startDate 开始日期 (YYYY-MM-DD)
   * @param endDate 结束日期 (YYYY-MM-DD)
   * @param configName 配置名称
   * @param options 可选配置
   * @returns 同步结果
   */
  async syncDateRange(
    startDate: string,
    endDate: string,
    configName: string = 'default',
    options?: {
      delayBetweenDays?: number; // 每天之间的延迟（毫秒），避免请求过快
      stopOnError?: boolean; // 遇到错误是否停止
    },
  ): Promise<{
    success: boolean;
    message: string;
    data: {
      total: number;
      succeeded: number;
      failed: number;
      details: Array<{
        date: string;
        success: boolean;
        message: string;
        orderCount?: number;
      }>;
    };
  }> {
    const delayBetweenDays = options?.delayBetweenDays || 1000; // 默认1秒
    const stopOnError = options?.stopOnError || false;

    // 验证日期格式
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    if (!datePattern.test(startDate) || !datePattern.test(endDate)) {
      throw new Error('日期格式不正确，应为 YYYY-MM-DD');
    }

    // 生成日期列表
    const dates: string[] = [];
    const start = new Date(startDate);
    const end = new Date(endDate);

    if (start > end) {
      throw new Error('开始日期不能晚于结束日期');
    }

    const current = new Date(start);
    while (current <= end) {
      dates.push(current.toISOString().split('T')[0]);
      current.setDate(current.getDate() + 1);
    }

    this.logger.log(
      `开始批量同步日期范围：${startDate} 至 ${endDate}，共 ${dates.length} 天`,
    );
    this.sseService.sendInfo(
      `开始批量同步：${startDate} 至 ${endDate}（${dates.length}天）`,
      { startDate, endDate, totalDays: dates.length },
    );

    const results: Array<{
      date: string;
      success: boolean;
      message: string;
      orderCount?: number;
    }> = [];

    let succeeded = 0;
    let failed = 0;

    for (let i = 0; i < dates.length; i++) {
      const date = dates[i];
      const progress = `${i + 1}/${dates.length}`;

      try {
        this.logger.log(`[${progress}] 同步日期: ${date}`);
        this.sseService.sendInfo(`[${progress}] 正在同步: ${date}`);

        const result = await this.syncOrderByDate(date, configName);

        if (result.success) {
          succeeded++;
          const orderCount = result.data?.totalOrders || 0;
          results.push({
            date,
            success: true,
            message: result.message,
            orderCount,
          });

          this.logger.log(
            `[${progress}] ✅ ${date} 同步成功，获取 ${orderCount} 条订单`,
          );
          this.sseService.sendInfo(
            `[${progress}] ✅ ${date} 成功（${orderCount}条）`,
          );
        } else {
          failed++;
          results.push({
            date,
            success: false,
            message: result.message,
          });

          this.logger.warn(
            `[${progress}] ❌ ${date} 同步失败: ${result.message}`,
          );
          this.sseService.sendWarning(`[${progress}] ❌ ${date} 失败`, {
            date,
            error: result.message,
          });

          if (stopOnError) {
            this.logger.warn('stopOnError=true，停止批量同步');
            break;
          }
        }

        // 延迟（除了最后一天）
        if (i < dates.length - 1 && delayBetweenDays > 0) {
          this.logger.debug(`等待 ${delayBetweenDays}ms 后继续...`);
          await new Promise((resolve) => setTimeout(resolve, delayBetweenDays));
        }
      } catch (error: any) {
        failed++;
        const errorMsg = error.message || '未知错误';

        results.push({
          date,
          success: false,
          message: errorMsg,
        });

        this.logger.error(
          `[${progress}] ❌ ${date} 同步异常: ${errorMsg}`,
          error.stack,
        );
        this.sseService.sendError(`[${progress}] ❌ ${date} 异常`, {
          date,
          error: errorMsg,
        });

        if (stopOnError) {
          this.logger.warn('stopOnError=true，停止批量同步');
          break;
        }

        // 出错后也要延迟，避免连续错误
        if (i < dates.length - 1 && delayBetweenDays > 0) {
          await new Promise((resolve) => setTimeout(resolve, delayBetweenDays));
        }
      }
    }

    const summary = {
      total: dates.length,
      succeeded,
      failed,
      details: results,
    };

    const successRate = ((succeeded / dates.length) * 100).toFixed(1);
    const message = `批量同步完成：成功 ${succeeded}/${dates.length} (${successRate}%)，失败 ${failed}`;

    this.logger.log(message);
    this.sseService.sendInfo(message, summary);

    return {
      success: succeeded > 0,
      message,
      data: summary,
    };
  }
}
