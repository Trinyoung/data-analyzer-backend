import { UnifiedOrder, OrderItem } from '../schemas/unified-order.schema';

/**
 * 饿了么订单数据转换器
 * 根据订单字段提取文档中的字段路径提取数据
 */
export class ElemeOrderConverter {
  /**
   * 解析手机尾号（"收餐人 151****0552" -> "151****0552" 或 "151****0552" -> "0552"）
   */
  private static parsePhoneTail(phoneStr: string): string | undefined {
    if (!phoneStr) return undefined;
    // 去除"收餐人 "前缀
    const cleaned = phoneStr.replace(/^收餐人\s+/, '');
    // 提取尾号（最后4位数字）
    const match = cleaned.match(/(\d{4})$/);
    return match ? match[1] : cleaned;
  }

  /**
   * 解析配送员名称（"骑士:田程礼" -> "田程礼"）
   */
  private static parseDeliveryPersonName(desc: string): string | undefined {
    if (!desc) return undefined;
    const match = desc.match(/骑士[：:]\s*(.+)/);
    return match ? match[1].trim() : desc;
  }

  /**
   * 解析送达时间（"20:19" -> Date，需要结合下单日期）
   */
  private static parseDeliveryTime(
    timeStr: string | undefined,
    orderTime: Date,
  ): Date | undefined {
    if (!timeStr) return undefined;
    try {
      const match = timeStr.match(/(\d{2}):(\d{2})/);
      if (!match) return undefined;
      const [, hour, minute] = match;
      const deliveryTime = new Date(orderTime);
      deliveryTime.setHours(parseInt(hour, 10), parseInt(minute, 10), 0, 0);
      return deliveryTime;
    } catch {
      return undefined;
    }
  }

  /**
   * 提取商品信息
   */
  private static extractItems(order: any): OrderItem[] {
    const items: OrderItem[] = [];
    const groups = order.foodInfo?.groups || [];
    
    for (const group of groups) {
      // 过滤掉其他费用项（type: "EXTRA"）
      if (group.type === 'EXTRA') continue;
      
      const groupItems = group.items || [];
      for (const item of groupItems) {
        if (item.name && item.quantity && item.price !== undefined) {
          items.push({
            name: item.name,
            quantity: item.quantity,
            price: item.price,
          });
        }
      }
    }
    
    return items;
  }

  /**
   * 转换饿了么订单为统一格式
   * @param order 饿了么原始订单数据（可能是完整JSON或扁平化格式）
   * @param syncConfigId 同步配置ID
   * @returns 统一格式的订单数据
   */
  static convert(order: any, syncConfigId?: string): Partial<UnifiedOrder> {
    // 处理两种数据格式：
    // 1. 完整JSON格式（从API直接获取）：order.id, order.shopId
    // 2. 扁平化格式（从数据库查询）：order.orderId, order.storeId，完整数据在 order.orderData
    const orderData = order.orderData || order; // 优先使用 orderData，如果没有则使用 order 本身
    
    // 1. 订单ID - 优先从完整数据获取，否则从扁平化字段获取
    const orderId = String(
      orderData.id || 
      order.orderId || 
      orderData.orderId || 
      ''
    ).trim();

    // 2. 门店ID - 优先从完整数据获取，否则从扁平化字段获取
    const storeId = String(
      orderData.shopId || 
      order.shopId || 
      order.storeId || 
      orderData.storeId || 
      ''
    ).trim();

    // 验证必填字段
    if (!orderId) {
      throw new Error(
        `饿了么订单缺少 orderId，订单数据: ${JSON.stringify({
          hasOrderData: !!order.orderData,
          hasId: !!orderData.id,
          hasOrderId: !!order.orderId,
          keys: Object.keys(order),
        }).substring(0, 200)}`,
      );
    }

    if (!storeId) {
      throw new Error(
        `饿了么订单缺少 storeId，订单ID: ${orderId}，订单数据: ${JSON.stringify({
          hasOrderData: !!order.orderData,
          hasShopId: !!orderData.shopId,
          hasStoreId: !!order.storeId,
          keys: Object.keys(order),
        }).substring(0, 200)}`,
      );
    }

    // 3. 门店名称 - header.shopName 或扁平化字段
    const storeName = orderData.header?.shopName || order.storeName;

    // 4. 订单金额 - settlementInfo.orderTotalPrice 或扁平化字段
    const orderAmount = orderData.settlementInfo?.orderTotalPrice
      ? parseFloat(String(orderData.settlementInfo.orderTotalPrice))
      : order.amount
      ? parseFloat(String(order.amount))
      : undefined;

    // 5. 下单时间 - activeTime 或 orderDate
    let orderTime: Date;
    if (orderData.activeTime) {
      orderTime = new Date(orderData.activeTime);
    } else if (order.orderDate) {
      orderTime = new Date(order.orderDate);
    } else {
      orderTime = new Date();
    }

    // 6. 送达时间 - settledTime 或 deliveryInfo.distTraceView.traceView.time
    let deliveryTime: Date | undefined;
    if (orderData.settledTime) {
      deliveryTime = new Date(orderData.settledTime);
    } else if (orderData.deliveryInfo?.distTraceView?.traceView?.time) {
      deliveryTime = this.parseDeliveryTime(
        orderData.deliveryInfo.distTraceView.traceView.time,
        orderTime,
      );
    }

    // 7. userId - 无明确字段
    const userId = undefined;

    // 8. 手机尾号 - userInfo.consigneeSecretPhones[0] 或 userInfo.ticketCustomerPhones[0]
    const phoneTail =
      this.parsePhoneTail(
        orderData.userInfo?.consigneeSecretPhones?.[0] ||
          orderData.userInfo?.ticketCustomerPhones?.[0],
      ) || undefined;

    // 9. 收货人名称 - userInfo.consigneeName
    const recipientName = orderData.userInfo?.consigneeName;

    // 10. 顾客实付金额 - settlementInfo.customerPaidInfo.total 或扁平化字段
    const customerPaid = orderData.settlementInfo?.customerPaidInfo?.total
      ? parseFloat(String(orderData.settlementInfo.customerPaidInfo.total))
      : order.actualAmount
      ? parseFloat(String(order.actualAmount))
      : 0;

    // 11. 预计收入 - settlementInfo.expectedIncomeInfo.total 或扁平化字段
    const expectedIncome = orderData.settlementInfo?.expectedIncomeInfo?.total
      ? parseFloat(String(orderData.settlementInfo.expectedIncomeInfo.total))
      : order.expectedIncome
      ? parseFloat(String(order.expectedIncome))
      : 0;

    // 12. 优惠金额 - settlementInfo.merchantActivityInfo.total
    // 注意：totalSign 为 "NEGATIVE" 表示负数
    let discountAmount: number | undefined;
    if (orderData.settlementInfo?.merchantActivityInfo?.total) {
      const total = parseFloat(
        String(orderData.settlementInfo.merchantActivityInfo.total),
      );
      discountAmount =
        orderData.settlementInfo.merchantActivityInfo.totalSign === 'NEGATIVE'
          ? -Math.abs(total)
          : total;
    }

    // 13. 订单状态 - status 或 header.orderLatestStatus
    const status =
      orderData.header?.orderLatestStatus || 
      orderData.status || 
      order.status || 
      undefined;

    // 14. 配送员名称 - deliveryInfo.distTraceView.traceView.traceDesc
    const deliveryPersonName = this.parseDeliveryPersonName(
      orderData.deliveryInfo?.distTraceView?.traceView?.traceDesc,
    );

    // 15. 商品信息 - foodInfo.groups[].items[]
    const items = this.extractItems(orderData);

    // 16. 配送距离 - userInfo.distance
    const distance = orderData.userInfo?.distance;

    return {
      // 平台标识
      platform: 'eleme',
      syncConfigId,

      // 订单标识
      orderId,
      unifiedOrderId: `eleme-${orderId}`,

      // 门店信息
      storeId,
      storeName,

      // 订单金额
      orderAmount,

      // 时间信息
      orderTime,
      deliveryTime,

      // 顾客信息
      userId,
      phoneTail,
      recipientName,

      // 金额信息
      customerPaid,
      expectedIncome,
      discountAmount,

      // 订单状态
      status,

      // 配送信息
      deliveryPersonName,
      distance,

      // 商品信息
      items,

      // 完整备份（保存完整的原始数据，优先使用 order.orderData，否则使用 order 本身）
      orderData: order.orderData || order,

      // 元数据
      syncedAt: new Date(),
      dataVersion: '2.0',
    };
  }

  /**
   * 批量转换饿了么订单
   */
  static convertBatch(
    orders: any[],
    syncConfigId?: string,
  ): Partial<UnifiedOrder>[] {
    return orders.map((order) => this.convert(order, syncConfigId));
  }
}
