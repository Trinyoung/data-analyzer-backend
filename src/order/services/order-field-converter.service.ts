import { Injectable, Logger } from '@nestjs/common';
import { UnifiedOrderResponseDto } from '../dto/unified-order-response.dto';

/**
 * 订单字段转换服务
 * 将不同平台的订单数据转换为统一的响应格式
 * 参考文档：
 * - src/eleme-sync/ORDER_ESSENTIAL_FIELDS.md
 * - src/jd-sync/ORDER_ESSENTIAL_FIELDS.md
 * - src/meituan-sync/ORDER_ESSENTIAL_FIELDS.md
 */
@Injectable()
export class OrderFieldConverterService {
  private readonly logger = new Logger(OrderFieldConverterService.name);

  /**
   * 转换订单数据为统一格式
   */
  convertToUnifiedFormat(order: any, platform: string): UnifiedOrderResponseDto {
    switch (platform) {
      case 'eleme':
        return this.convertElemeOrder(order);
      case 'jd':
        return this.convertJdOrder(order);
      case 'meituan':
        return this.convertMeituanOrder(order);
      default:
        this.logger.warn(`未知平台: ${platform}`);
        return this.convertGenericOrder(order, platform);
    }
  }

  /**
   * 转换饿了么订单
   * 参考：src/eleme-sync/ORDER_ESSENTIAL_FIELDS.md
   */
  private convertElemeOrder(order: any): UnifiedOrderResponseDto {
    const orderData = order.orderData || {};
    const settlementInfo = orderData.settlementInfo || {};

    // 解析商品统计
    const productStatistics = this.extractElemeProductStatistics(orderData);

    // 解析配送距离
    const distance = this.extractElemeDistance(orderData);

    return {
      platform: 'eleme',
      platformName: '饿了么',
      // 订单标识
      orderId: order.orderId || '',
      // 时间信息
      orderDate: order.orderDate || new Date(),
      // 金额信息
      expectedIncome: this.parseNumber(
        settlementInfo.expectedIncomeInfo?.total || order.expectedIncome || 0,
      ),
      actualAmount: this.parseNumber(
        settlementInfo.customerPaidInfo?.total || order.actualAmount || 0,
      ),
      amount: this.parseNumber(
        settlementInfo.subTotalFeeInfo?.total || order.amount || 0,
      ),
      // 门店信息
      storeId: order.storeId || '',
      storeName: order.storeName || '',
      // 订单状态
      status: order.status || '',
      // 商品信息
      productStatistics,
      // 配送信息
      distance,
      // 其他
      syncedAt: order.syncedAt || new Date(),
    };
  }

  /**
   * 转换京东订单
   * 参考：src/jd-sync/ORDER_ESSENTIAL_FIELDS.md
   */
  private convertJdOrder(order: any): UnifiedOrderResponseDto {
    const orderData = order.orderData || {};
    const basicVo = orderData.basicVo || order.basicVo || {};
    const feeVo = orderData.feeVo || {};
    const deliveryVo = orderData.deliveryVo || {};
    const overviewVo = orderData.overviewVo || {};
    const statisticsVo = orderData.statisticsVo || {};

    // 解析下单时间
    const orderDate = this.parseJdOrderDate(order, overviewVo);

    // 解析配送时间
    const { pickupTime, deliveryTime } = this.parseJdDeliveryTime(deliveryVo);

    // 解析金额
    const expectedIncome = this.parseJdAmount(feeVo.estimatedAmount || statisticsVo.amount);
    const discountedPrice = this.parseJdAmount(feeVo.discountedPrice);
    const { commission, deliveryFee } = this.parseJdFeeDetails(feeVo.feeDetailVoList || []);

    // 解析门店名称
    const storeName = this.parseJdStoreName(overviewVo);

    return {
      platform: 'jd',
      platformName: '京东',
      // 订单标识
      orderId: basicVo.orderId || order.orderId || '',
      orderNo: basicVo.orderNo || order.orderNo,
      // 时间信息
      orderDate,
      pickupTime,
      deliveryTime,
      // 金额信息
      expectedIncome,
      actualAmount: this.parseJdAmount(feeVo.actualPaymentBubble) || discountedPrice,
      amount: discountedPrice,
      commission,
      deliveryFee,
      // 门店信息
      storeId: basicVo.stationNo || order.storeId || '',
      storeName: storeName || order.storeName || '',
      // 订单状态
      status: basicVo.orderStatusText || order.status || '',
      // 商品信息
      productStatistics: statisticsVo.productStatistics,
      // 配送信息
      deliveryTag: deliveryVo.deliverTag,
      distance: orderData.userVo?.distance,
      // 其他
      syncedAt: order.syncedAt || new Date(),
    };
  }

  /**
   * 转换美团订单
   * 参考：src/meituan-sync/ORDER_ESSENTIAL_FIELDS.md
   */
  private convertMeituanOrder(order: any): UnifiedOrderResponseDto {
    const orderData = order.orderData || {};
    const orderInfo = orderData.orderInfo || {};
    const commonInfo = orderData.commonInfo || {};
    const chargeInfo = orderInfo.chargeInfo || {};

    // 提取预计收入（从多个可能的位置）
    const expectedIncome = this.parseNumber(
      order.expectedIncome ||
      orderInfo.expectedIncome ||
      commonInfo.expectedIncome ||
      chargeInfo.expectedIncome ||
      0,
    );

    // 提取顾客实付
    const customerPaid = this.parseNumber(
      order.customerPaid ||
      orderInfo.customerPaid ||
      commonInfo.customerPaid ||
      chargeInfo.customerPaid ||
      order.actualAmount ||
      0,
    );

    // 提取佣金
    const commission = this.parseNumber(
      order.commission ||
      orderInfo.commission ||
      commonInfo.commission ||
      chargeInfo.commission ||
      0,
    );

    // 提取配送费
    const deliveryFee = this.parseNumber(
      order.deliveryFee ||
      orderInfo.deliveryFee ||
      commonInfo.deliveryFee ||
      chargeInfo.deliveryFee ||
      orderInfo.shippingFee ||
      0,
    );

    // 提取商品金额
    const foodAmount = this.parseNumber(
      order.foodAmount ||
      orderInfo.foodAmount ||
      commonInfo.foodAmount ||
      0,
    );

    // 提取送达时间
    let deliveryTime: Date | undefined;
    if (orderInfo.deliveredTimeFmt) {
      deliveryTime = this.parseMeituanTime(orderInfo.deliveredTimeFmt, order.orderDate);
    } else if (orderInfo.finishTime) {
      deliveryTime = new Date(orderInfo.finishTime);
    }

    return {
      platform: 'meituan',
      platformName: '美团',
      // 订单标识
      orderId: order.orderId || commonInfo.wm_order_id_view || '',
      orderNo: orderInfo.daySeq?.toString() || commonInfo.daySeq?.toString(),
      // 时间信息
      orderDate: order.orderDate || orderInfo.orderTime || new Date(),
      deliveryTime,
      // 金额信息
      expectedIncome,
      actualAmount: customerPaid,
      amount: foodAmount,
      commission,
      deliveryFee,
      // 门店信息
      storeId: order.storeId || orderInfo.storeId || commonInfo.storeId || '',
      storeName: order.storeName || orderInfo.storeName || commonInfo.storeName || '',
      // 订单状态
      status: order.status || orderInfo.orderStatus || commonInfo.orderStatus || '',
      // 商品信息
      productStatistics: orderInfo.foodKindsAndNum || commonInfo.foodKindsAndNum,
      // 配送信息
      deliveryTag: orderInfo.deliveryTag || orderInfo.deliveryType,
      distance: orderInfo.orderDistance?.toString() || orderInfo.distanceText,
      // 其他
      syncedAt: order.syncedAt || new Date(),
    };
  }

  /**
   * 解析美团时间格式："17:22" -> Date（需要结合订单日期）
   */
  private parseMeituanTime(timeStr: string, orderDate: Date | string): Date {
    try {
      const baseDate = orderDate instanceof Date ? orderDate : new Date(orderDate);
      const [hour, minute] = timeStr.split(':');
      const result = new Date(baseDate);
      result.setHours(parseInt(hour, 10), parseInt(minute, 10), 0, 0);
      return result;
    } catch (error: any) {
      this.logger.warn(`解析美团时间失败: ${timeStr}, ${error.message}`);
      return new Date();
    }
  }

  /**
   * 通用转换（兜底方案）
   */
  private convertGenericOrder(order: any, platform: string): UnifiedOrderResponseDto {
    return {
      platform,
      platformName: platform,
      orderId: order.orderId || '',
      orderDate: order.orderDate || new Date(),
      expectedIncome: order.expectedIncome || order.actualAmount || 0,
      actualAmount: order.actualAmount || 0,
      amount: order.amount || 0,
      storeId: order.storeId || '',
      storeName: order.storeName || '',
      status: order.status || '',
      syncedAt: order.syncedAt || new Date(),
    };
  }

  // ========== 饿了么专用提取方法 ==========

  /**
   * 提取饿了么商品统计
   */
  private extractElemeProductStatistics(orderData: any): string {
    try {
      const items = orderData.items || [];
      if (items.length === 0) return '';

      const kinds = items.length;
      const total = items.reduce((sum: number, item: any) => {
        return sum + (item.quantity || 0);
      }, 0);

      return `${kinds}种商品，共${total}件`;
    } catch (error: any) {
      this.logger.warn(`提取饿了么商品统计失败: ${error.message}`);
      return '';
    }
  }

  /**
   * 提取饿了么配送距离
   */
  private extractElemeDistance(orderData: any): string {
    try {
      return orderData.deliveryInfo?.distance || '';
    } catch (error: any) {
      this.logger.warn(`提取饿了么配送距离失败: ${error.message}`);
      return '';
    }
  }

  // ========== 京东专用提取方法 ==========

  /**
   * 解析京东下单时间
   */
  private parseJdOrderDate(order: any, overviewVo: any): Date {
    try {
      // 优先从 overviewVo.orderDescList 解析
      if (overviewVo?.orderDescList?.[1]) {
        const desc = overviewVo.orderDescList[1]; // "01-12 20:58下单"
        const match = desc.match(/(\d{2}-\d{2}\s+\d{2}:\d{2})/);
        if (match) {
          return this.parseJdTimeString(match[1]);
        }
      }

      // 从 order.orderDate 获取
      if (order.orderDate) {
        return new Date(order.orderDate);
      }

      return new Date();
    } catch (error: any) {
      this.logger.warn(`解析京东下单时间失败: ${error.message}`);
      return order.orderDate ? new Date(order.orderDate) : new Date();
    }
  }

  /**
   * 解析京东配送时间
   */
  private parseJdDeliveryTime(deliveryVo: any): {
    pickupTime?: Date;
    deliveryTime?: Date;
  } {
    const result: any = {};

    try {
      const deliverList = deliveryVo.deliverList || [];
      deliverList.forEach((item: any) => {
        if (item.desc === '骑手已取餐') {
          result.pickupTime = this.parseJdTimeString(item.time);
        }
        if (item.desc === '骑手已送达') {
          result.deliveryTime = this.parseJdTimeString(item.time);
        }
      });
    } catch (error: any) {
      this.logger.warn(`解析京东配送时间失败: ${error.message}`);
    }

    return result;
  }

  /**
   * 解析京东时间字符串："01-12 20:58" -> Date
   */
  private parseJdTimeString(timeStr: string): Date {
    try {
      const year = new Date().getFullYear();
      const [monthDay, time] = timeStr.split(' ');
      const [month, day] = monthDay.split('-');
      const [hour, minute] = time.split(':');

      return new Date(
        `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${hour}:${minute}:00`,
      );
    } catch (error: any) {
      this.logger.warn(`解析京东时间字符串失败: ${timeStr}, ${error.message}`);
      return new Date();
    }
  }

  /**
   * 解析京东金额字符串："¥14.78" -> 14.78
   */
  private parseJdAmount(amountStr: string | number | undefined): number {
    if (typeof amountStr === 'number') return amountStr;
    if (!amountStr) return 0;

    try {
      return parseFloat(amountStr.toString().replace(/[¥￥]/g, '')) || 0;
    } catch (error: any) {
      this.logger.warn(`解析京东金额失败: ${amountStr}, ${error.message}`);
      return 0;
    }
  }

  /**
   * 解析京东费用明细
   */
  private parseJdFeeDetails(feeDetailVoList: any[]): {
    commission: number;
    deliveryFee: number;
  } {
    let commission = 0;
    let deliveryFee = 0;

    try {
      feeDetailVoList.forEach((item: any) => {
        const amount = Math.abs(this.parseJdAmount(item.totalCount?.text));
        if (item.name === '佣金') {
          commission = amount;
        }
        if (item.name === '配送服务费') {
          deliveryFee = amount;
        }
      });
    } catch (error: any) {
      this.logger.warn(`解析京东费用明细失败: ${error.message}`);
    }

    return { commission, deliveryFee };
  }

  /**
   * 解析京东门店名称
   */
  private parseJdStoreName(overviewVo: any): string {
    try {
      const storeInfo = overviewVo?.orderDescList?.[0];
      if (storeInfo && typeof storeInfo === 'string') {
        return storeInfo.replace('所属门店：', '').trim();
      }
      return '';
    } catch (error: any) {
      this.logger.warn(`解析京东门店名称失败: ${error.message}`);
      return '';
    }
  }

  // ========== 通用工具方法 ==========

  /**
   * 解析数字
   */
  private parseNumber(value: any): number {
    if (typeof value === 'number') return value;
    if (!value) return 0;

    try {
      return parseFloat(value.toString()) || 0;
    } catch {
      return 0;
    }
  }
}
