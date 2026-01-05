import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios, { AxiosRequestConfig } from 'axios';
import {
  JdSyncConfig,
  JdSyncConfigDocument,
} from '../schemas/sync-config.schema';
import { FailedTask, FailedTaskDocument } from '../schemas/failed-task.schema';
import { JdOrder, JdOrderDocument } from '../schemas/jd-order.schema';
import { SseService } from './sse.service';

@Injectable()
export class JdSyncService {
  private readonly logger = new Logger(JdSyncService.name);
  private readonly MAX_RETRY_COUNT = 5;

  constructor(
    @InjectModel(JdSyncConfig.name)
    private syncConfigModel: Model<JdSyncConfigDocument>,
    @InjectModel(FailedTask.name)
    private failedTaskModel: Model<FailedTaskDocument>,
    @InjectModel(JdOrder.name)
    private jdOrderModel: Model<JdOrderDocument>,
    private sseService: SseService,
  ) {}

  /**
   * 解析curl命令，提取URL、headers、参数等信息
   * 京东API使用JSON格式的请求体
   */
  parseCurlCommand(curlCommand: string): {
    url: string;
    method: string;
    headers: Record<string, string>;
    queryParams: Record<string, string>;
    bodyParams: Record<string, any>;
  } {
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
          queryParams[decodeURIComponent(key)] = decodeURIComponent(value);
        } else if (param) {
          queryParams[decodeURIComponent(param)] = '';
        }
      });
    }

    // 提取headers
    const headers: Record<string, string> = {};

    // 匹配普通格式的header: -H 'Key: Value'
    const headerPattern = /-H\s+['"]([^'"]+)['"]/g;
    let headerMatch;
    while ((headerMatch = headerPattern.exec(curlCommand)) !== null) {
      const headerLine = headerMatch[1];
      const colonIndex = headerLine.indexOf(':');
      if (colonIndex > 0) {
        const key = headerLine.substring(0, colonIndex).trim();
        const value = headerLine.substring(colonIndex + 1).trim();
        headers[key] = value;
      }
    }

    // 提取请求体（--data-raw）
    // 注意：需要处理转义的引号，JSON中可能包含 \" 转义字符
    let bodyParams: Record<string, any> = {};

    // 找到 --data-raw 的位置
    const dataRawIndex = curlCommand.indexOf('--data-raw');
    if (dataRawIndex !== -1) {
      const afterDataRaw = curlCommand
        .substring(dataRawIndex + '--data-raw'.length)
        .trim();

      // 匹配引号（单引号或双引号）开始
      const quoteMatch = afterDataRaw.match(/^(['"])/);
      if (quoteMatch) {
        const quoteChar = quoteMatch[1];
        let jsonString = '';
        let i = 1; // 跳过第一个引号
        let escaped = false;

        // 手动解析引号内的内容，正确处理转义
        while (i < afterDataRaw.length) {
          const char = afterDataRaw[i];

          if (escaped) {
            // 处理转义字符
            if (char === quoteChar) {
              jsonString += quoteChar; // \" -> " 或 \' -> '
            } else if (char === '\\') {
              jsonString += '\\'; // \\ -> \
            } else {
              jsonString += '\\' + char; // 其他转义字符保持原样
            }
            escaped = false;
          } else if (char === '\\') {
            escaped = true;
          } else if (char === quoteChar) {
            // 遇到结束引号，停止
            break;
          } else {
            jsonString += char;
          }
          i++;
        }

        this.logger.debug(`解析到的JSON字符串: ${jsonString}`);

        try {
          // 京东API使用JSON格式的请求体
          bodyParams = JSON.parse(jsonString);

          // 忽略日期参数（这些参数会在同步时自动使用当天日期）
          const dateParamKeys = [
            'orderStartTimeBegin',
            'orderStartTimeEnd',
            'orderStartTime',
            'orderEndTime',
            'startDate',
            'endDate',
            'startTime',
            'endTime',
            'beginTime',
            'beginDate',
          ];

          const ignoredParams: string[] = [];
          dateParamKeys.forEach((dateKey) => {
            if (bodyParams[dateKey] !== undefined) {
              ignoredParams.push(`${dateKey}=${bodyParams[dateKey]}`);
              delete bodyParams[dateKey];
            }
          });

          if (ignoredParams.length > 0) {
            this.logger.log(
              `忽略日期参数: ${ignoredParams.join(', ')}（将在同步时自动使用当天日期）`,
            );
          }

          this.logger.debug(
            `成功解析bodyParams: ${JSON.stringify(bodyParams)}`,
          );
        } catch (error: any) {
          this.logger.error(`解析请求体失败: ${error.message}`);
          this.logger.error(`提取的JSON字符串: ${jsonString}`);

          // 尝试直接解析原始字符串（可能已经是正确的JSON格式）
          try {
            // 尝试去掉转义字符后解析
            const unescaped = jsonString
              .replace(/\\"/g, '"')
              .replace(/\\'/g, "'");
            bodyParams = JSON.parse(unescaped);
            this.logger.log(`使用转义处理后的解析成功`);
          } catch (secondError: any) {
            this.logger.warn(
              `直接解析也失败，尝试作为URL编码格式处理: ${secondError.message}`,
            );
            // 如果不是JSON，尝试作为URL编码格式解析
            try {
              const params = new URLSearchParams(jsonString);
              bodyParams = Object.fromEntries(params);
            } catch (thirdError: any) {
              this.logger.error(`所有解析方式都失败: ${thirdError.message}`);
              throw new Error(
                `无法解析请求体: ${error.message}, ${secondError.message}, ${thirdError.message}`,
              );
            }
          }
        }
      } else {
        // 尝试匹配不带引号的情况（虽然不常见）
        const dataRawNoQuoteMatch = afterDataRaw.match(/^(\S+)/);
        if (dataRawNoQuoteMatch) {
          try {
            bodyParams = JSON.parse(dataRawNoQuoteMatch[1]);
          } catch (error: any) {
            this.logger.warn(
              `未找到--data-raw参数或解析失败: ${error.message}`,
            );
          }
        } else {
          this.logger.warn('未找到--data-raw参数');
        }
      }
    } else {
      this.logger.warn('未找到--data-raw参数');
    }

    return {
      url,
      method: 'POST', // 京东订单接口通常是POST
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
  ): Promise<JdSyncConfigDocument> {
    const parsed = this.parseCurlCommand(curlCommand);

    this.logger.log(`解析curl命令结果:`);
    this.logger.log(`  URL: ${parsed.url}`);
    this.logger.log(`  Method: ${parsed.method}`);
    this.logger.log(`  Headers数量: ${Object.keys(parsed.headers).length}`);
    this.logger.log(`  QueryParams: ${JSON.stringify(parsed.queryParams)}`);
    this.logger.log(`  BodyParams: ${JSON.stringify(parsed.bodyParams)}`);

    const config = await this.syncConfigModel.findOneAndUpdate(
      { name },
      {
        name,
        url: parsed.url,
        method: parsed.method,
        headers: parsed.headers,
        queryParams: parsed.queryParams,
        bodyParams: parsed.bodyParams,
        isActive: true,
      },
      { upsert: true, new: true },
    );

    this.logger.log(`京东同步配置已更新: ${name}`);
    this.logger.log(`保存的bodyParams: ${JSON.stringify(config.bodyParams)}`);
    return config;
  }

  /**
   * 获取同步配置
   */
  async getSyncConfig(name: string): Promise<JdSyncConfigDocument | null> {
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

    // 构建body参数（更新日期 - 京东使用 YYYY-MM-DD 格式）
    // 注意：只有API需要日期参数时才更新（如pcAllOrderListQuery），pcTodayOrderListQuery不需要日期参数
    const bodyParams = { ...config.bodyParams };
    if (bodyParams && 'orderStartTimeBegin' in bodyParams) {
      bodyParams.orderStartTimeBegin = targetDate;
    }
    if (bodyParams && 'orderStartTimeEnd' in bodyParams) {
      bodyParams.orderStartTimeEnd = targetDate;
    }

    // 构建curl命令
    let curlCommand = `curl '${url.toString()}' \\\n`;

    // 添加headers
    Object.entries(config.headers || {}).forEach(([key, value]) => {
      if (!value) {
        return;
      }

      // 对于包含特殊字符的header，使用 $'...' 格式
      if (value.includes('!') || value.includes('\\') || value.includes("'")) {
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
      // 京东API使用JSON格式的请求体
      const jsonData = JSON.stringify(bodyParams);
      // 转义单引号（用于bash）
      const escapedData = jsonData.replace(/'/g, "'\\''");
      curlCommand += `  --data-raw '${escapedData}'`;
    } else {
      // 移除最后的反斜杠和换行
      curlCommand = curlCommand.trimEnd().replace(/\\\s*$/, '');
    }

    // 移除最后的反斜杠和换行（如果有）
    curlCommand = curlCommand.trimEnd().replace(/\\\s*$/, '');

    this.logger.log(`生成的curl命令长度: ${curlCommand.length}`);

    return curlCommand;
  }

  /**
   * 调用京东接口获取单页订单数据
   */
  async fetchOrderDataPage(
    config: JdSyncConfigDocument,
    date: string,
    pageNo: number = 1,
    pageSize: number = 100,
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

    // 更新日期参数（京东API使用 orderStartTimeBegin 和 orderStartTimeEnd）
    // 注意：只有API需要日期参数时才更新（如pcAllOrderListQuery），pcTodayOrderListQuery不需要日期参数
    const bodyParams = { ...config.bodyParams };
    if (bodyParams && 'orderStartTimeBegin' in bodyParams) {
      bodyParams.orderStartTimeBegin = date;
    }
    if (bodyParams && 'orderStartTimeEnd' in bodyParams) {
      bodyParams.orderStartTimeEnd = date;
    }

    // 更新分页参数
    if (bodyParams && 'pageNo' in bodyParams) {
      bodyParams.pageNo = pageNo;
    }
    if (bodyParams && 'pageSize' in bodyParams) {
      bodyParams.pageSize = 100;
    }

    const axiosConfig: AxiosRequestConfig = {
      method: config.method as any,
      url: url.toString(),
      headers: { ...config.headers },
    };

    if (config.method === 'POST' && bodyParams) {
      // 京东API使用JSON格式的请求体
      axiosConfig.data = JSON.stringify(bodyParams);
      axiosConfig.headers = {
        ...axiosConfig.headers,
        'Content-Type': 'application/json;charset=UTF-8',
      };
    }

    this.logger.debug(`请求URL: ${axiosConfig.url}`);
    this.logger.debug(`请求方法: ${axiosConfig.method}`);
    this.logger.debug(`请求页码: ${pageNo}, 每页大小: ${pageSize}`);
    if (axiosConfig.data) {
      this.logger.debug(`请求体: ${axiosConfig.data}`);
    }

    try {
      console.log(
        axiosConfig,
        '================================================axos',
      );
      const response = await axios(axiosConfig);
      this.logger.debug(`响应状态: ${response.status}`);

      // 检查业务错误响应
      const responseData = response.data;
      if (responseData && typeof responseData === 'object') {
        // 检测京东接口的错误响应格式
        if (
          responseData.code &&
          responseData.code !== 0 &&
          responseData.code !== 200 &&
          responseData.code !== '0'
        ) {
          const errorMsg =
            responseData.msg ||
            responseData.message ||
            responseData.errorMsg ||
            '业务错误';
          this.logger.error(
            `京东接口返回业务错误 - 错误码: ${responseData.code}, 错误信息: ${errorMsg}`,
          );
          this.logger.error(
            `完整错误响应: ${JSON.stringify(responseData, null, 2)}`,
          );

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
   * 调用京东接口获取所有订单数据（支持分页）
   */
  async fetchOrderData(
    config: JdSyncConfigDocument,
    date: string,
  ): Promise<any> {
    const allOrders: any[] = [];
    let pageNo = 1;
    // 使用配置中的pageSize，如果没有则使用100
    // 为了获取更多数据，使用较大的pageSize（但不超过配置的限制）
    const configPageSize = config.bodyParams?.pageSize || 10;
    // 使用较大的pageSize来提高效率，减少请求次数
    const pageSize = Math.max(configPageSize, 100);
    let hasMore = true;
    let totalCount = 0;
    let totalPages = 0;
    let actualPageSize = pageSize; // 实际使用的pageSize（从响应中获取）

    this.logger.log(
      `开始分页获取订单数据，请求pageSize: ${pageSize}（配置中的pageSize: ${configPageSize}）`,
    );

    while (hasMore) {
      try {
        this.logger.log(`正在获取第 ${pageNo} 页订单数据...`);
        const responseData = await this.fetchOrderDataPage(
          config,
          date,
          pageNo,
          pageSize,
        );

        if (!responseData) {
          this.logger.warn(`第 ${pageNo} 页返回数据为空`);
          break;
        }

        // 从 response.result.orderPage.resultList 获取订单列表
        const orders =
          responseData?.result?.orderPage?.resultList ||
          responseData?.result?.orderPage?.list ||
          responseData?.result?.list ||
          [];

        // 获取分页信息（只在第一页获取，后续页使用相同信息）
        const orderPage = responseData?.result?.orderPage;
        if (pageNo === 1 && orderPage) {
          totalCount = orderPage.totalCount || orderPage.total || 0;
          actualPageSize = orderPage.pageSize || pageSize;
          totalPages =
            orderPage.totalPages || Math.ceil(totalCount / actualPageSize);
          this.logger.log(
            `分页信息 - 总数: ${totalCount}, 实际每页: ${actualPageSize}, 总页数: ${totalPages}`,
          );
          this.logger.log(
            `注意：如果实际每页大小(${actualPageSize})小于请求的pageSize(${pageSize})，可能是API限制了最大pageSize`,
          );
        }

        if (Array.isArray(orders) && orders.length > 0) {
          // 提取并记录所有订单ID
          const orderIds = orders.map((order) => {
            const basicVo = order.basicVo || {};
            return (
              basicVo.orderId ||
              basicVo.orderNo ||
              order.orderId ||
              order.orderNo ||
              '未知ID'
            );
          });
          this.logger.log(
            `第 ${pageNo} 页获取到 ${orders.length} 条订单，累计 ${allOrders.length} 条`,
          );
          this.logger.log(`第 ${pageNo} 页订单ID列表: ${orderIds.join(', ')}`);

          allOrders.push(...orders);

          // 判断是否还有更多页
          // 1. 如果已经获取的数量大于等于总数，说明已经获取完
          // 2. 如果当前页码大于等于总页数，说明没有更多页了
          // 3. 如果当前页数据量小于实际pageSize，说明是最后一页（但需要确保总数正确）
          const currentPageSize =
            orderPage?.pageSize || actualPageSize || pageSize;
          const isLastPage = orders.length < currentPageSize;
          const hasReachedTotal =
            totalCount > 0 && allOrders.length >= totalCount;
          const hasReachedTotalPages = totalPages > 0 && pageNo >= totalPages;

          this.logger.debug(
            `分页判断 - 当前页数据: ${orders.length}, 实际pageSize: ${currentPageSize}, 累计: ${allOrders.length}, 总数: ${totalCount}, 当前页: ${pageNo}, 总页数: ${totalPages}`,
          );
          this.logger.debug(
            `分页判断 - isLastPage: ${isLastPage}, hasReachedTotal: ${hasReachedTotal}, hasReachedTotalPages: ${hasReachedTotalPages}`,
          );

          if (
            hasReachedTotal ||
            hasReachedTotalPages ||
            (isLastPage && totalCount > 0 && allOrders.length >= totalCount)
          ) {
            hasMore = false;
            this.logger.log(
              `已获取所有订单数据，共 ${allOrders.length} 条（总数: ${totalCount || '未知'}，总页数: ${totalPages || '未知'}）`,
            );
          } else {
            pageNo++;
            this.logger.log(`继续获取第 ${pageNo} 页数据...`);
            // 添加短暂延迟，避免请求过快
            await new Promise((resolve) => setTimeout(resolve, 200));
          }
        } else {
          // 当前页没有数据，说明已经获取完所有数据
          hasMore = false;
          this.logger.log(
            `第 ${pageNo} 页没有数据，已获取所有订单，共 ${allOrders.length} 条`,
          );
        }
      } catch (error: any) {
        this.logger.error(`获取第 ${pageNo} 页订单数据失败: ${error.message}`);
        this.logger.error(`错误堆栈: ${error.stack}`);
        throw error;
      }
    }

    // 记录所有获取到的订单ID
    const allOrderIds = allOrders.map((order) => {
      const basicVo = order.basicVo || {};
      return (
        basicVo.orderId ||
        basicVo.orderNo ||
        order.orderId ||
        order.orderNo ||
        '未知ID'
      );
    });
    this.logger.log(
      `=== 所有获取到的订单ID列表（共 ${allOrders.length} 条）===`,
    );
    allOrderIds.forEach((orderId, index) => {
      this.logger.log(`  ${index + 1}. ${orderId}`);
    });
    this.logger.log(`=== 订单ID列表结束 ===`);

    // 返回格式化的数据，保持与原有接口兼容
    return {
      result: {
        orderPage: {
          resultList: allOrders,
          totalCount: allOrders.length,
        },
      },
    };
  }

  /**
   * 保存订单数据到数据库
   * 处理京东订单列表数据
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

    this.logger.log(`开始保存 ${orders.length} 条订单数据到数据库`);
    this.logger.debug(
      `第一条订单数据结构示例: ${JSON.stringify(orders[0], null, 2).substring(0, 500)}`,
    );

    // 记录所有要保存的订单ID
    const allOrderIdsToSave = orders.map((order) => {
      const basicVo = order.basicVo || {};
      return (
        basicVo.orderId ||
        basicVo.orderNo ||
        order.orderId ||
        order.orderNo ||
        '未知ID'
      );
    });
    this.logger.log(`=== 准备保存的订单ID列表（共 ${orders.length} 条）===`);
    allOrderIdsToSave.forEach((orderId, index) => {
      this.logger.log(`  ${index + 1}. ${orderId}`);
    });
    this.logger.log(`=== 订单ID列表结束 ===`);

    let savedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;
    const savedOrderIds: string[] = [];
    const skippedOrderIds: string[] = [];
    const errorOrderIds: string[] = [];

    for (const order of orders) {
      let orderIdStr = '未知ID';
      try {
        // 京东订单数据结构：orderId在basicVo中
        const basicVo = order.basicVo || {};

        // 从basicVo中提取订单ID（京东API响应格式）
        const orderId =
          basicVo.orderId ||
          basicVo.orderNo ||
          basicVo.order_id ||
          basicVo.order_no ||
          order.orderId ||
          order.orderNo ||
          order.order_id ||
          order.order_no ||
          order.id;

        if (!orderId) {
          this.logger.warn(
            `订单数据缺少orderId，跳过。订单数据: ${JSON.stringify(order).substring(0, 300)}`,
          );
          skippedCount++;
          skippedOrderIds.push('缺少orderId');
          continue;
        }

        orderIdStr = orderId.toString();

        // 检查订单是否已存在
        const existing = await this.jdOrderModel
          .findOne({ orderId: orderIdStr })
          .exec();
        if (existing) {
          this.logger.log(
            `订单 ${orderIdStr} 已存在，跳过（已存在记录的ID: ${existing._id}）`,
          );
          skippedCount++;
          skippedOrderIds.push(orderIdStr);
          continue;
        }

        // 提取订单时间（从basicVo或订单顶层）
        const orderTime = basicVo.orderTime
          ? new Date(basicVo.orderTime)
          : basicVo.createTime
            ? new Date(basicVo.createTime)
            : basicVo.orderStartTime
              ? new Date(basicVo.orderStartTime)
              : order.orderTime
                ? new Date(order.orderTime)
                : order.createTime
                  ? new Date(order.createTime)
                  : order.orderStartTime
                    ? new Date(order.orderStartTime)
                    : new Date(date);

        // 提取门店信息（从basicVo或订单顶层）
        const storeId =
          basicVo.stationNo?.toString() ||
          basicVo.stationId?.toString() ||
          basicVo.storeId?.toString() ||
          order.stationNo?.toString() ||
          order.stationId?.toString() ||
          order.storeId?.toString();

        const storeName =
          basicVo.stationName ||
          basicVo.storeName ||
          order.stationName ||
          order.storeName ||
          '未知门店';

        // 提取订单状态（从basicVo或订单顶层）
        const status =
          basicVo.orderStatus?.toString() ||
          basicVo.status?.toString() ||
          order.orderStatus?.toString() ||
          order.status?.toString() ||
          '未知状态';

        // 提取金额信息（从basicVo或订单顶层，或从chargeInfo等）
        const chargeInfo = order.chargeInfo || {};
        const amount =
          basicVo.orderAmount ||
          basicVo.totalAmount ||
          basicVo.amount ||
          chargeInfo.orderAmount ||
          chargeInfo.totalAmount ||
          order.orderAmount ||
          order.totalAmount ||
          order.amount ||
          0;

        const actualAmount =
          basicVo.payAmount ||
          basicVo.actualAmount ||
          basicVo.paidAmount ||
          chargeInfo.payAmount ||
          chargeInfo.actualAmount ||
          chargeInfo.paidAmount ||
          order.payAmount ||
          order.actualAmount ||
          order.paidAmount ||
          amount;

        // 提取更多信息
        const orderNo = basicVo.orderNo || order.orderNo;
        const statusCode = basicVo.orderStatus || basicVo.statusCode;
        const createTime = basicVo.createTime
          ? new Date(basicVo.createTime)
          : basicVo.orderTime
            ? new Date(basicVo.orderTime)
            : orderTime;
        const finishTime = basicVo.finishTime
          ? new Date(basicVo.finishTime)
          : undefined;

        // 创建新订单记录
        const orderDoc = {
          orderId: orderId.toString(),
          orderDate: orderTime,
          storeId: storeId?.toString(),
          storeName,
          status: status.toString(),
          statusCode: statusCode ? Number(statusCode) : undefined,
          amount,
          actualAmount,
          orderNo: orderNo?.toString(),
          createTime,
          finishTime,
          basicVo: basicVo, // 存储basicVo对象
          chargeInfo: chargeInfo, // 存储chargeInfo对象
          orderData: order, // 存储完整的订单数据
          syncConfigId: configId,
          syncedAt: new Date(),
        };

        this.logger.debug(
          `准备保存订单: ${orderId}, 数据: ${JSON.stringify(orderDoc).substring(0, 300)}`,
        );

        await this.jdOrderModel.create(orderDoc);

        savedCount++;
        savedOrderIds.push(orderIdStr);
        this.logger.log(
          `✓ 成功保存订单: ${orderIdStr}, 门店: ${storeName}, 金额: ${actualAmount}`,
        );
      } catch (error: any) {
        errorCount++;
        errorOrderIds.push(orderIdStr);
        const errorDetails = {
          message: error.message,
          name: error.name,
          code: error.code,
          keyPattern: error.keyPattern,
          keyValue: error.keyValue,
        };
        this.logger.error(
          `✗ 保存订单数据失败: ${orderIdStr}, 错误: ${error.message}`,
        );
        this.logger.error(`错误详情: ${JSON.stringify(errorDetails)}`);
        this.logger.error(
          `订单数据: ${JSON.stringify(order).substring(0, 300)}`,
        );
        if (error.stack) {
          this.logger.error(`错误堆栈: ${error.stack}`);
        }
      }
    }

    this.logger.log(
      `日期 ${date} 订单数据保存完成 - 成功: ${savedCount}, 跳过: ${skippedCount}, 失败: ${errorCount}`,
    );

    // 显示详细的保存结果
    this.logger.log(`=== 保存结果详情 ===`);
    this.logger.log(`成功保存的订单ID（${savedCount}条）:`);
    savedOrderIds.forEach((orderId, index) => {
      this.logger.log(`  ${index + 1}. ${orderId}`);
    });

    if (skippedOrderIds.length > 0) {
      this.logger.log(`跳过的订单ID（${skippedCount}条）:`);
      skippedOrderIds.forEach((orderId, index) => {
        this.logger.log(`  ${index + 1}. ${orderId}`);
      });
    }

    if (errorOrderIds.length > 0) {
      this.logger.log(`保存失败的订单ID（${errorCount}条）:`);
      errorOrderIds.forEach((orderId, index) => {
        this.logger.log(`  ${index + 1}. ${orderId}`);
      });
    }
    this.logger.log(`=== 保存结果详情结束 ===`);

    // 如果所有订单都失败或跳过，记录警告
    if (savedCount === 0 && orders.length > 0) {
      this.logger.warn(
        `警告：获取了 ${orders.length} 条订单，但没有成功保存任何一条到数据库！`,
      );
      this.logger.warn(
        `统计：成功 ${savedCount}, 跳过 ${skippedCount}, 失败 ${errorCount}`,
      );
    }

    // 如果保存的数量明显少于获取的数量，记录警告
    if (savedCount + skippedCount + errorCount < orders.length) {
      this.logger.warn(
        `警告：数据不一致！获取了 ${orders.length} 条订单，但只处理了 ${savedCount + skippedCount + errorCount} 条`,
      );
    }

    // 如果跳过的数量很多，可能是重复数据，记录信息
    if (skippedCount > 0) {
      this.logger.log(
        `提示：跳过了 ${skippedCount} 条订单（可能是重复数据或缺少orderId）`,
      );
    }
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
      const errorMsg = `未找到同步配置: ${configName}。请先通过 POST /jd-sync/config 接口配置curl命令。`;
      this.logger.error(errorMsg);
      this.sseService.sendError(errorMsg, {
        configName,
        hint: '请先调用 POST /jd-sync/config 接口配置curl命令',
      });
      throw new Error(errorMsg);
    }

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

        if (!responseData) {
          throw new Error('接口返回数据为空');
        }

        // 解析响应数据（根据京东API响应结构调整）
        // 京东API响应格式：{ result: { orderPage: { resultList: [...] } } }
        const orders =
          responseData?.result?.orderPage?.resultList ||
          responseData?.result?.orderPage?.list ||
          responseData?.result?.list ||
          responseData?.data?.list ||
          responseData?.data?.data ||
          responseData?.data ||
          responseData?.result?.data ||
          responseData?.list ||
          responseData?.result ||
          [];

        this.logger.log(`解析到 ${orders.length} 条订单数据`);
        if (orders.length > 0) {
          this.logger.debug(
            `第一条订单数据示例: ${JSON.stringify(orders[0], null, 2).substring(0, 500)}`,
          );
        }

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
   * 注意：对于pcTodayOrderListQuery API，会自动查询今天的订单，不需要日期参数
   */
  async syncTodayOrders(configName: string = 'default'): Promise<void> {
    const today = new Date();
    const dateStr = today.toISOString().split('T')[0];

    this.logger.log(`定时任务：开始同步今天的订单数据（日期：${dateStr}）`);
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
