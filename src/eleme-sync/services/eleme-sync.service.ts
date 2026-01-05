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
        const parsed = JSON.parse(bodyParams);
        // 如果解析后仍然是字符串，再次尝试解析（处理双重序列化的情况）
        if (typeof parsed === 'string') {
          return JSON.parse(parsed);
        }
        return parsed;
      } catch (error: any) {
        this.logger.warn(`解析bodyParams字符串失败: ${error.message}`);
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
    // 预处理：移除换行符和反斜杠，合并为单行
    // 处理多行curl命令（使用反斜杠换行的情况）
    const normalizedCommand = curlCommand
      .replace(/\\\s*\n\s*/g, ' ') // 移除反斜杠和换行
      .replace(/\s+/g, ' ') // 合并多个空格
      .trim();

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
        const firstChar = normalizedCommand[startPos];
        let jsonString = '';

        // 检查是否以引号开始
        if (firstChar === "'" || firstChar === '"') {
          const quote = firstChar;
          let pos = startPos + 1;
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
          let pos = startPos;
          while (pos < normalizedCommand.length) {
            // 如果遇到下一个参数（以 - 开头且前面是空格），停止
            if (
              pos > startPos &&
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
            console.log(jsonString, 'jsonString =================>');
            bodyParams = JSON.parse(jsonString);

            // 忽略日期参数（这些参数会在同步时自动使用当天日期）
            // 饿了么的日期参数在 params.condition 中：beginTime 和 endTime
            if (bodyParams.params && bodyParams.params.condition) {
              const condition = bodyParams.params.condition;
              const ignoredParams: string[] = [];

              if (condition.beginTime !== undefined) {
                ignoredParams.push(`beginTime=${condition.beginTime}`);
                delete condition.beginTime;
              }
              if (condition.endTime !== undefined) {
                ignoredParams.push(`endTime=${condition.endTime}`);
                delete condition.endTime;
              }

              // 也检查其他可能的日期参数
              const dateParamKeys = [
                'startDate',
                'endDate',
                'orderStartTime',
                'orderEndTime',
                'startTime',
                'beginDate',
              ];

              dateParamKeys.forEach((dateKey) => {
                if (condition[dateKey] !== undefined) {
                  ignoredParams.push(`${dateKey}=${condition[dateKey]}`);
                  delete condition[dateKey];
                }
              });

              if (ignoredParams.length > 0) {
                this.logger.log(
                  `忽略日期参数: ${ignoredParams.join(', ')}（将在同步时自动使用当天日期）`,
                );
              }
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
    const parsed = this.parseCurlCommand(curlCommand);

    // 确保 bodyParams 是对象而不是字符串
    const normalizedBodyParams = this.normalizeBodyParams(parsed.bodyParams);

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

    this.logger.log(`饿了么同步配置已更新: ${name}`);
    return config;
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
        if (existing) {
          this.logger.debug(`订单 ${orderId} 已存在，跳过`);
          skippedCount++;
          continue;
        }

        // 提取订单时间
        const orderTime = order.createTime
          ? new Date(order.createTime)
          : order.orderTime
            ? new Date(order.orderTime)
            : order.createdAt
              ? new Date(order.createdAt)
              : new Date(date);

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

        // 创建新订单记录
        await this.elemeOrderModel.create({
          orderId: orderId.toString(),
          orderDate: orderTime,
          storeId: storeId?.toString(),
          storeName,
          status: status.toString(),
          amount,
          actualAmount,
          orderData: order,
          syncConfigId: configId,
          syncedAt: new Date(),
        });

        savedCount++;
        this.logger.debug(
          `成功保存订单: ${orderId}, 门店: ${storeName}, 金额: ${actualAmount}`,
        );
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
}
