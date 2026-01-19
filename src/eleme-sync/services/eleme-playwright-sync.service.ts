import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { chromium, Browser, BrowserContext } from 'playwright';
import { ElemeOrder, ElemeOrderDocument } from '../schemas/eleme-order.schema';
import {
  ElemeSyncConfig,
  ElemeSyncConfigDocument,
} from '../schemas/sync-config.schema';

/**
 * 使用 Playwright 实现的饿了么订单同步服务
 */
@Injectable()
export class ElemePlaywrightSyncService {
  private readonly logger = new Logger(ElemePlaywrightSyncService.name);
  private browser: Browser | null = null;

  constructor(
    @InjectModel(ElemeOrder.name)
    private elemeOrderModel: Model<ElemeOrderDocument>,
    @InjectModel(ElemeSyncConfig.name)
    private syncConfigModel: Model<ElemeSyncConfigDocument>,
  ) {}

  /**
   * 生成请求ID（格式：UUID|时间戳）
   */
  private generateRequestId(): string {
    const uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(
      /[xy]/g,
      function (c) {
        const r = (Math.random() * 16) | 0;
        const v = c == 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16).toUpperCase();
      },
    );
    const timestamp = Date.now();
    return `${uuid.replace(/-/g, '')}|${timestamp}`;
  }

  /**
   * 初始化浏览器
   */
  async initBrowser(headless: boolean = true): Promise<void> {
    if (this.browser) {
      return;
    }

    this.logger.log('正在启动浏览器...');
    this.browser = await chromium.launch({
      headless: headless,
      slowMo: 100,
    });
    this.logger.log('浏览器启动成功');
  }

  /**
   * 关闭浏览器
   */
  async closeBrowser(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.logger.log('浏览器已关闭');
    }
  }

  /**
   * 解析Cookie字符串并设置到浏览器上下文
   */
  private async setCookiesFromConfig(
    context: BrowserContext,
    cookieString: string,
  ): Promise<void> {
    if (!cookieString) {
      this.logger.warn('配置中没有Cookie，跳过Cookie设置');
      return;
    }

    try {
      // 解析Cookie字符串（格式：key1=value1; key2=value2; ...）
      const cookiePairs = cookieString.split(';');
      const cookies: Array<{
        name: string;
        value: string;
        domain: string;
        path: string;
      }> = [];

      for (const cookiePair of cookiePairs) {
        const trimmed = cookiePair.trim();
        if (!trimmed) continue;

        const equalIndex = trimmed.indexOf('=');
        if (equalIndex <= 0) continue; // 跳过无效的cookie

        const name = trimmed.substring(0, equalIndex).trim();
        const value = trimmed.substring(equalIndex + 1).trim();

        if (!name || !value) continue;

        // 为不同的域名设置Cookie
        // 主要域名
        cookies.push({
          name,
          value,
          domain: 'app-api.shop.ele.me',
          path: '/',
        });

        // 商家后台域名（如果需要）
        cookies.push({
          name,
          value,
          domain: 'napos-order-pc.faas.ele.me',
          path: '/',
        });

        // 根域名（如果需要）
        cookies.push({
          name,
          value,
          domain: '.ele.me',
          path: '/',
        });
      }

      if (cookies.length > 0) {
        await context.addCookies(cookies);
        const uniqueCookies = new Set(cookies.map((c) => c.name));
        this.logger.log(
          `已从配置中设置 ${uniqueCookies.size} 个Cookie（共 ${cookies.length} 条记录）到浏览器上下文`,
        );
      } else {
        this.logger.warn('Cookie字符串解析后没有有效的Cookie');
      }
    } catch (error: any) {
      this.logger.error(`设置Cookie失败: ${error.message}`);
      this.logger.error(`错误堆栈: ${error.stack}`);
    }
  }

  /**
   * 从配置中获取同步配置
   */
  private async getSyncConfig(
    configName: string = 'default',
  ): Promise<ElemeSyncConfigDocument | null> {
    return this.syncConfigModel
      .findOne({ name: configName, isActive: true })
      .exec();
  }

  /**
   * 使用 Playwright 获取订单数据
   */
  async fetchOrdersWithPlaywright(
    shopId: number,
    beginTime: string,
    endTime: string,
    offset: number = 0,
    limit: number = 20,
    configName: string = 'default',
  ): Promise<any> {
    if (!this.browser) {
      // 如果浏览器未初始化，默认使用无头模式
      await this.initBrowser(true);
    }

    // 从配置中获取headers和Cookie
    const config = await this.getSyncConfig(configName);
    const configHeaders = config?.headers || {};
    const cookieString = configHeaders.Cookie || configHeaders.cookie || '';

    // 创建浏览器上下文
    const context = await this.browser.newContext({
      userAgent:
        configHeaders['user-agent'] ||
        configHeaders['User-Agent'] ||
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      viewport: { width: 1920, height: 1080 },
    });

    // 从配置中设置Cookie（如果存在）
    if (cookieString) {
      await this.setCookiesFromConfig(context, cookieString);
    } else {
      this.logger.warn(`配置 ${configName} 中没有Cookie，可能需要手动登录`);
    }

    const page = await context.newPage();

    try {
      // 如果配置中有Cookie，可以跳过登录步骤
      // 否则访问商家后台等待登录
      if (!cookieString) {
        this.logger.log('配置中没有Cookie，访问商家后台等待登录...');
        await page.goto('https://napos-order-pc.faas.ele.me/', {
          waitUntil: 'networkidle',
          timeout: 30000,
        });
        await page.waitForTimeout(2000);
      } else {
        this.logger.log('已从配置中加载Cookie，跳过登录步骤');
      }

      // 生成请求参数
      const requestId = this.generateRequestId();

      // 从配置中获取请求体参数（如果有）
      const configBodyParams = config?.bodyParams || {};
      const requestBody = {
        service: configBodyParams.service || 'OrderWebService',
        method: configBodyParams.method || 'queryAllOrders',
        params: {
          shopId: shopId,
          condition: {
            offset: offset,
            limit: limit,
            beginTime: beginTime,
            endTime: endTime,
          },
          allOrderQueryType: 'ALL',
        },
        id: requestId,
        metas: {
          appVersion: configBodyParams.metas?.appVersion || '1.0.0',
          appName: configBodyParams.metas?.appName || 'melody',
          ksid:
            configBodyParams.metas?.ksid ||
            'ZJUWMWMTA1MzM0NTE3ODc2NjAxUUJNZmkvaDZQ',
          shopId: shopId,
        },
        ncp: configBodyParams.ncp || '2.0.0',
      };

      this.logger.debug(`请求订单数据: ${beginTime} 到 ${endTime}`);

      // 构建请求头（从配置中获取，并更新必要的字段）
      const requestHeaders: Record<string, string> = {
        accept: configHeaders.accept || 'application/json, text/plain, */*',
        'accept-language':
          configHeaders['accept-language'] ||
          configHeaders['Accept-Language'] ||
          'zh-CN',
        'content-type':
          configHeaders['content-type'] ||
          configHeaders['Content-Type'] ||
          'application/json;charset=UTF-8',
        'sec-fetch-dest': configHeaders['sec-fetch-dest'] || 'empty',
        'sec-fetch-mode': configHeaders['sec-fetch-mode'] || 'cors',
        'sec-fetch-site': configHeaders['sec-fetch-site'] || 'same-site',
        'x-eleme-requestid': requestId, // 每次生成新的
        'x-shard': configHeaders['x-shard'] || `shopid=${shopId}`,
        referer:
          configHeaders.referer ||
          configHeaders.referrer ||
          'https://napos-order-pc.faas.ele.me/',
        origin: configHeaders.origin || 'https://napos-order-pc.faas.ele.me',
      };

      // 从配置中添加 bx-et token（如果存在）
      if (configHeaders['bx-et']) {
        requestHeaders['bx-et'] = configHeaders['bx-et'];
        this.logger.debug('已从配置中加载 bx-et token');
      }

      // 从配置中添加其他重要header
      if (configHeaders['user-agent'] || configHeaders['User-Agent']) {
        // user-agent 已经在 context 中设置，不需要在请求头中重复
      }

      // 构建URL（从配置中获取）
      const baseUrl =
        config?.url ||
        'https://app-api.shop.ele.me/fulfill/weborder/queryAllOrders/';
      const queryParams = config?.queryParams || {};
      const url = new URL(baseUrl);
      Object.entries(queryParams).forEach(([key, value]) => {
        if (value) {
          url.searchParams.set(key, value);
        }
      });

      // 在浏览器环境中执行 fetch 请求
      const response = await page.evaluate(
        async ({ url, headers, body }) => {
          try {
            const response = await fetch(url, {
              method: 'POST',
              headers: headers,
              body: JSON.stringify(body),
            });

            const data = await response.json();
            return {
              success: true,
              status: response.status,
              statusText: response.statusText,
              data: data,
            };
          } catch (error: any) {
            return {
              success: false,
              error: error.message,
            };
          }
        },
        {
          url: url.toString(),
          headers: requestHeaders,
          body: requestBody,
        },
      );

      await context.close();

      if (response.success) {
        // 检查是否被拦截
        if (
          response.data &&
          typeof response.data === 'object' &&
          (response.data.rgv587_flag === 'sm' ||
            response.data.url?.includes('bixi.alicdn.com/punish'))
        ) {
          throw new Error('请求被防护系统拦截，请检查登录状态');
        }

        return response.data;
      } else {
        throw new Error(`请求失败: ${response.error}`);
      }
    } catch (error: any) {
      await context.close();
      this.logger.error(`获取订单数据失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 解析订单数据并提取关键信息
   */
  private parseOrderData(order: any): {
    orderId: string;
    orderDate: Date;
    storeId?: string;
    storeName?: string;
    status?: string;
    amount?: number;
    actualAmount?: number;
    expectedIncome?: number;
  } {
    // 提取订单ID（从实际数据结构中提取）
    // 根据实际返回的数据结构，订单ID可能在 orderIdView.orderId 中
    const orderId =
      order.orderIdView?.orderId?.toString() ||
      order.orderIdViewId?.toString() ||
      order.orderId?.toString() ||
      order.id?.toString() ||
      order.orderSn?.toString();

    if (!orderId) {
      this.logger.warn('订单数据缺少订单ID，尝试从其他字段提取');
      this.logger.warn(`订单数据键: ${Object.keys(order).join(', ')}`);
      // 如果还是找不到，尝试从 orderData 中查找
      if (order.orderData?.orderIdView?.orderId) {
        return this.parseOrderData(order.orderData);
      }
      throw new Error('订单数据缺少订单ID');
    }

    // 提取订单时间（下单时间）
    // activeTime 是饿了么订单的激活时间，即下单时间
    // 饿了么时间格式："2026-01-12T19:54:47"（北京时间，无时区标识）
    // 需要明确当作北京时间处理，然后转换为UTC存储
    const parseElemeTime = (timeStr: string): Date => {
      if (!timeStr) return new Date();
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
      return new Date(timeStr);
    };

    const orderTime = order.activeTime
      ? parseElemeTime(order.activeTime)
      : order.createTime
        ? parseElemeTime(order.createTime)
        : order.orderTime
          ? parseElemeTime(order.orderTime)
          : new Date();

    // 提取门店信息
    const storeId =
      order.shopId?.toString() ||
      order.metas?.shopId?.toString() ||
      order.params?.shopId?.toString();

    const storeName = order.shopName || order.storeName || '未知门店';

    // 提取订单状态
    const status =
      order.status?.toString() ||
      order.orderStatus?.toString() ||
      order.statusName ||
      '未知状态';

    // 提取金额信息（从结算信息中提取）
    const settlementInfo = order.settlementInfo || {};
    const customerPaidInfo = settlementInfo.customerPaidInfo || {};
    const expectedIncomeInfo = settlementInfo.expectedIncomeInfo || {};
    const subTotalFeeInfo = settlementInfo.subTotalFeeInfo || {};

    // 顾客实际支付金额
    const actualAmount = parseFloat(customerPaidInfo.total?.toString() || '0');

    // 商家优惠后金额（作为订单金额）
    const amount = parseFloat(subTotalFeeInfo.total?.toString() || '0');

    // 预计收入
    const expectedIncome = parseFloat(
      expectedIncomeInfo.total?.toString() || '0',
    );

    return {
      orderId: orderId.toString(),
      orderDate: orderTime,
      storeId: storeId?.toString(),
      storeName,
      status: status.toString(),
      amount,
      actualAmount,
      expectedIncome,
    };
  }

  /**
   * 保存订单数据到数据库
   */
  async saveOrderData(
    orders: any[],
    date: string,
    configId: string = 'playwright',
  ): Promise<{
    savedCount: number;
    skippedCount: number;
    errorCount: number;
  }> {
    if (!Array.isArray(orders) || orders.length === 0) {
      this.logger.warn(`日期 ${date} 没有订单数据`);
      return {
        savedCount: 0,
        skippedCount: 0,
        errorCount: 0,
      };
    }

    let savedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    for (const order of orders) {
      try {
        // 解析订单数据
        const parsed = this.parseOrderData(order);

        // 检查订单是否已存在
        const existing = await this.elemeOrderModel
          .findOne({ orderId: parsed.orderId })
          .exec();

        const now = new Date();
        const orderDataToSave = {
          orderId: parsed.orderId,
          orderDate: parsed.orderDate,
          storeId: parsed.storeId,
          storeName: parsed.storeName,
          status: parsed.status,
          amount: parsed.amount,
          actualAmount: parsed.actualAmount,
          expectedIncome: parsed.expectedIncome,
          orderData: order, // 保存完整的订单数据
          syncConfigId: configId,
          syncedAt: now,
        };

        if (existing) {
          // 订单已存在，更新数据（特别是状态可能会变化）
          const oldStatus = existing.status;
          Object.assign(existing, orderDataToSave);
          await existing.save();
          savedCount++; // 更新也算作保存
          const statusChanged = oldStatus !== parsed.status;
          this.logger.log(
            `🔄 订单已更新: ${parsed.orderId}, 状态: ${parsed.status}${statusChanged ? ` (原状态: ${oldStatus || '未知'})` : ''}`,
          );
        } else {
          // 创建新订单记录
          await this.elemeOrderModel.create(orderDataToSave);
          savedCount++;
          this.logger.log(
            `✅ 成功保存订单: ${parsed.orderId}, 门店: ${parsed.storeName}, 金额: ${parsed.actualAmount}, 预计收入: ${parsed.expectedIncome}`,
          );
        }
      } catch (error: any) {
        errorCount++;
        this.logger.error(
          `保存订单数据失败: ${error.message}, 订单ID: ${order.orderIdView?.orderId || order.orderId || '未知'}`,
        );
        this.logger.error(`错误堆栈: ${error.stack}`);
      }
    }

    this.logger.log(
      `日期 ${date} 订单数据保存完成 - 成功: ${savedCount}, 跳过: ${skippedCount}, 失败: ${errorCount}`,
    );

    return {
      savedCount,
      skippedCount,
      errorCount,
    };
  }

  /**
   * 同步指定日期的订单数据
   */
  async syncOrderByDate(
    date: string,
    shopId: number = 527005321,
    configId: string = 'playwright',
    configName: string = 'default',
  ): Promise<{
    success: boolean;
    message: string;
    data?: {
      date: string;
      orderCount: number;
      savedCount: number;
      skippedCount: number;
      errorCount: number;
    };
  }> {
    try {
      this.logger.log(`开始同步日期 ${date} 的订单数据`);

      // 检查配置是否存在
      const config = await this.getSyncConfig(configName);
      if (!config) {
        this.logger.warn(`配置 ${configName} 不存在或未激活，将使用默认配置`);
      } else {
        this.logger.log(`使用配置: ${configName}`);
        // 从配置中获取shopId（如果配置中有）
        if (config.bodyParams?.params?.shopId) {
          shopId = config.bodyParams.params.shopId;
          this.logger.log(`从配置中获取shopId: ${shopId}`);
        }
      }

      // 构建时间范围
      // const beginTime = `${new Date('2026-01-02').toISOString().split('T')[0]}T00:00:00`;
      // const beginTime = '2025-12-14T00:00:00';
      // const endTime = `2025-12-31T23:59:59`;
      const beginTime = `${date}T00:00:00`;
      const endTime = `${date}T23:59:59`;

      // 获取订单数据（分页获取）
      let allOrders: any[] = [];
      let offset = 0;
      const limit = 20;
      let hasMore = true;

      while (hasMore) {
        const response = await this.fetchOrdersWithPlaywright(
          shopId,
          beginTime,
          endTime,
          offset,
          limit,
          configName,
        );

        // 支持多种响应格式：优先使用 result.orders，兼容其他格式
        const orders =
          response?.result?.orders || // 优先使用 orders（饿了么实际返回格式）
          response?.result?.data || // 兼容 data 格式
          response?.result?.list || // 兼容 list 格式
          response?.data || // 兼容直接 data
          response?.orders || // 兼容直接 orders
          [];

        if (orders.length > 0) {
          allOrders = allOrders.concat(orders);
          this.logger.log(
            `获取到 ${orders.length} 条订单（当前总计: ${allOrders.length}）`,
          );

          // 检查是否还有更多数据
          if (orders.length < limit) {
            hasMore = false;
          } else {
            offset += limit;
          }
        } else {
          // 没有数据，停止分页
          hasMore = false;
          if (offset === 0) {
            // 记录响应结构以便调试
            const resultKeys = response?.result
              ? Object.keys(response.result)
              : [];
            this.logger.warn(
              `日期 ${date} 没有获取到订单数据。响应结构: result.${resultKeys.join(', result.')}`,
            );
            if (resultKeys.length > 0) {
              this.logger.debug(
                `响应示例: ${JSON.stringify(response?.result).substring(0, 300)}`,
              );
            }
          }
        }
      }

      this.logger.log(`获取到 ${allOrders.length} 条订单数据`);

      if (allOrders.length > 0) {
        // 显示第一条订单的结构，便于调试
        this.logger.debug(
          `第一条订单的键: ${Object.keys(allOrders[0]).join(', ')}`,
        );
        if (allOrders[0].orderIdView) {
          this.logger.debug(
            `订单ID位置: orderIdView.orderId = ${allOrders[0].orderIdView.orderId}`,
          );
        }
      }

      if (allOrders.length === 0) {
        // 检查数据库中是否已有该日期的订单
        const existingCount = await this.getOrderCountByDate(date);
        if (existingCount > 0) {
          this.logger.log(
            `数据库中已有 ${existingCount} 条该日期的订单，但API返回为空。可能是：1. 该日期确实没有新订单 2. 登录状态已过期`,
          );
        } else {
          this.logger.warn(
            `日期 ${date} 没有获取到订单数据，请检查：1. 该日期是否有订单 2. 登录状态是否有效 3. 门店ID是否正确`,
          );
        }
      }

      // 保存订单数据
      const saveResult = await this.saveOrderData(allOrders, date, configId);

      // 显示数据库中的订单总数
      const totalCount = await this.getOrderCountByDate(date);
      this.logger.log(`日期 ${date} 数据库中总共有 ${totalCount} 条订单`);

      return {
        success: true,
        message: `日期 ${date} 的订单数据同步成功，共 ${allOrders.length} 条订单`,
        data: {
          date,
          orderCount: allOrders.length,
          savedCount: saveResult.savedCount,
          skippedCount: saveResult.skippedCount,
          errorCount: saveResult.errorCount,
        },
      };
    } catch (error: any) {
      this.logger.error(`同步订单数据失败: ${error.message}`);
      return {
        success: false,
        message: `同步失败: ${error.message}`,
      };
    }
  }

  /**
   * 同步今天的订单数据（定时任务调用）
   */
  async syncTodayOrders(
    shopId: number = 527005321,
    configId: string = 'playwright',
  ): Promise<{
    success: boolean;
    message: string;
    data?: any;
  }> {
    const today = new Date();
    const dateStr = today.toISOString().split('T')[0];
    this.logger.log(`定时任务：开始同步日期 ${dateStr} 的订单数据`);
    return await this.syncOrderByDate(dateStr, shopId, configId);
  }

  /**
   * 同步昨天的订单数据
   */
  async syncYesterdayOrders(
    shopId: number = 527005321,
    configId: string = 'playwright',
  ): Promise<{
    success: boolean;
    message: string;
    data?: any;
  }> {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const dateStr = yesterday.toISOString().split('T')[0];
    this.logger.log(`开始同步昨天（${dateStr}）的订单数据`);
    return await this.syncOrderByDate(dateStr, shopId, configId);
  }

  /**
   * 查询指定日期的订单数量
   */
  async getOrderCountByDate(date: string): Promise<number> {
    const startDate = new Date(`${date}T00:00:00`);
    const endDate = new Date(`${date}T23:59:59`);
    const count = await this.elemeOrderModel
      .countDocuments({
        orderDate: {
          $gte: startDate,
          $lte: endDate,
        },
      })
      .exec();
    return count;
  }

  /**
   * 查询数据库中的订单（用于调试）
   */
  async getOrdersByDate(
    date: string,
    limit: number = 10,
  ): Promise<ElemeOrderDocument[]> {
    const startDate = new Date(`${date}T00:00:00`);
    const endDate = new Date(`${date}T23:59:59`);
    const orders = await this.elemeOrderModel
      .find({
        orderDate: {
          $gte: startDate,
          $lte: endDate,
        },
      })
      .limit(limit)
      .sort({ orderDate: -1 })
      .exec();
    return orders;
  }

  /**
   * 清理资源
   */
  async cleanup(): Promise<void> {
    await this.closeBrowser();
  }
}
