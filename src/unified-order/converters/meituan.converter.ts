import { UnifiedOrder, OrderItem } from '../schemas/unified-order.schema';

/**
 * 美团订单数据转换器
 * 根据订单字段提取文档中的字段路径提取数据
 */
export class MeituanOrderConverter {
  /**
   * 解析手机尾号（"手机尾号4675" -> "4675"）
   */
  private static parsePhoneTail(phoneStr: string): string | undefined {
    if (!phoneStr) return undefined;
    const match = phoneStr.match(/手机尾号(\d+)/);
    return match ? match[1] : phoneStr.replace(/手机尾号/, '').trim() || undefined;
  }

  /**
   * 解析送达时间（"01-08 17:36" 或 "17:22" -> Date）
   */
  private static parseDeliveryTime(
    timeStr: string | undefined,
    orderTime: Date,
  ): Date | undefined {
    if (!timeStr) return undefined;
    try {
      // 格式1: "01-08 17:36" (完整日期时间)
      let match = timeStr.match(/(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/);
      if (match) {
        const [, month, day, hour, minute] = match;
        const year = orderTime.getFullYear();
        return new Date(
          `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${hour}:${minute}:00`,
        );
      }

      // 格式2: "17:22" (仅时间，使用下单日期)
      match = timeStr.match(/(\d{2}):(\d{2})/);
      if (match) {
        const [, hour, minute] = match;
        const deliveryTime = new Date(orderTime);
        deliveryTime.setHours(parseInt(hour, 10), parseInt(minute, 10), 0, 0);
        return deliveryTime;
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  /**
   * 提取商品信息
   */
  private static extractItems(order: any): OrderItem[] {
    const items: OrderItem[] = [];
    const cartDetailVos = order.foodInfo?.cartDetailVos || [];

    for (const cart of cartDetailVos) {
      const details = cart.details || [];
      for (const detail of details) {
        if (detail.foodName && detail.count && detail.foodPrice !== undefined) {
          items.push({
            name: detail.foodName,
            quantity: detail.count,
            price: detail.foodPrice,
          });
        }
      }
    }

    return items;
  }

  /**
   * 转换美团订单为统一格式
   * @param order 美团原始订单数据（可能是完整JSON或扁平化格式）
   * @param syncConfigId 同步配置ID
   * @returns 统一格式的订单数据
   */
  static convert(order: any, syncConfigId?: string): Partial<UnifiedOrder> {
    // 处理两种数据格式：
    // 1. 完整JSON格式（从API直接获取）：order.orderInfo, order.commonInfo 等
    // 2. 扁平化格式（从数据库查询）：order.orderData 包含完整数据，或从扁平化字段提取
    const orderData = order.orderData || order; // 优先使用 orderData，如果没有则使用 order 本身
    
    // 处理嵌套的订单数据结构
    const orderInfo = orderData.orderInfo || order.orderInfo || orderData;
    const commonInfo = orderData.commonInfo || order.commonInfo || {};
    const unifiedOrderInfo = orderInfo.unifiedOrderInfo || {};
    const chargeInfo = orderInfo.chargeInfo || {};
    const fixedSettlementInfo = chargeInfo.fixedSettlementInfo || {};
    const unifiedUserInfo = orderInfo.unifiedUserInfo || {};
    const unifiedLogisticsInfo = orderInfo.unifiedLogisticsInfo || {};
    const foodInfo = orderInfo.foodInfo || {};

    // 1. 订单ID - 优先从完整数据获取，否则从扁平化字段获取
    const orderId = String(
      unifiedOrderInfo.wmOrderId ||
        commonInfo.wm_order_id_view ||
        order.wmOrderId ||
        order.orderId ||
        '',
    ).trim();

    // 2. 门店ID - 优先从完整数据获取，否则从扁平化字段获取
    const storeId = String(
      commonInfo.wmPoiId ||
        unifiedOrderInfo.basicVo?.wmPoiId ||
        order.wmPoiId ||
        order.poiId ||
        order.storeId ||
        '',
    ).trim();

    // 验证必填字段
    if (!orderId) {
      throw new Error(
        `美团订单缺少 orderId，订单数据: ${JSON.stringify({
          hasOrderData: !!order.orderData,
          hasWmOrderId: !!unifiedOrderInfo.wmOrderId,
          hasOrderId: !!order.orderId,
          keys: Object.keys(order),
        }).substring(0, 200)}`,
      );
    }

    if (!storeId) {
      throw new Error(
        `美团订单缺少 storeId，订单ID: ${orderId}，订单数据: ${JSON.stringify({
          hasOrderData: !!order.orderData,
          hasWmPoiId: !!commonInfo.wmPoiId,
          hasStoreId: !!order.storeId,
          keys: Object.keys(order),
        }).substring(0, 200)}`,
      );
    }

    // 3. 门店名称 - 优先从完整数据获取，否则从扁平化字段获取
    const storeName =
      unifiedOrderInfo.poiName || order.poiName || order.storeName;

    // 4. 订单金额 - orderInfo.chargeInfo.fixedSettlementInfo.foodAmount
    const orderAmount = fixedSettlementInfo.foodAmount
      ? parseFloat(String(fixedSettlementInfo.foodAmount))
      : undefined;

    // 5. 下单时间 - 优先从完整数据获取，否则从扁平化字段获取
    let orderTime: Date;
    if (commonInfo.order_time) {
      // Unix时间戳（秒）
      orderTime = new Date(commonInfo.order_time * 1000);
    } else if (unifiedOrderInfo.orderTimeFmt) {
      // 格式字符串 "01-08 17:01"
      const match = unifiedOrderInfo.orderTimeFmt.match(
        /(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/,
      );
      if (match) {
        const [, month, day, hour, minute] = match;
        const year = new Date().getFullYear();
        orderTime = new Date(
          `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${hour}:${minute}:00`,
        );
      } else {
        orderTime = new Date();
      }
    } else if (order.orderDate) {
      orderTime = new Date(order.orderDate);
    } else {
      orderTime = new Date();
    }

    // 6. 送达时间 - orderInfo.unifiedOrderInfo.expectTimeVo.expectTimeFmt 或 orderInfo.unifiedLogisticsInfo.logisticsProcessVo.formatTime
    const deliveryTime =
      this.parseDeliveryTime(
        unifiedOrderInfo.expectTimeVo?.expectTimeFmt ||
          unifiedLogisticsInfo.logisticsProcessVo?.formatTime,
        orderTime,
      ) || undefined;

    // 7. userId - commonInfo.wmUserId
    const userId = commonInfo.wmUserId
      ? String(commonInfo.wmUserId)
      : undefined;

    // 8. 手机尾号 - orderInfo.unifiedUserInfo.recipientPhoneVo.appRecipientPhoneVo.recipientPhoneShow
    const phoneTail = this.parsePhoneTail(
      unifiedUserInfo.recipientPhoneVo?.appRecipientPhoneVo
        ?.recipientPhoneShow,
    );

    // 9. 收货人名称 - orderInfo.unifiedUserInfo.recipientName
    const recipientName = unifiedUserInfo.recipientName;

    // 10. 顾客实付金额 - 优先从完整数据获取，否则从扁平化字段获取
    const customerPaid = fixedSettlementInfo.userPayTotalAmount
      ? parseFloat(String(fixedSettlementInfo.userPayTotalAmount))
      : order.actualAmount
      ? parseFloat(String(order.actualAmount))
      : 0;

    // 11. 预计收入 - 优先从完整数据获取，否则从扁平化字段获取
    const expectedIncome =
      fixedSettlementInfo.orderSettleAmount ||
      fixedSettlementInfo.settleAmount
        ? parseFloat(
            String(
              fixedSettlementInfo.orderSettleAmount ||
                fixedSettlementInfo.settleAmount,
            ),
          )
        : order.actualAmount
        ? parseFloat(String(order.actualAmount))
        : 0;

    // 12. 优惠金额 - orderInfo.chargeInfo.fixedSettlementInfo.activityAmount
    const discountAmount = fixedSettlementInfo.activityAmount
      ? parseFloat(String(fixedSettlementInfo.activityAmount))
      : undefined;

    // 13. 订单状态 - 优先从完整数据获取，否则从扁平化字段获取
    const status = unifiedOrderInfo.statusDesc || order.status;

    // 14. 配送员名称 - orderInfo.unifiedLogisticsInfo.riderName
    const deliveryPersonName = unifiedLogisticsInfo.riderName;

    // 15. 商品信息 - orderInfo.foodInfo.cartDetailVos[].details[]
    const items = this.extractItems({ foodInfo });

    // 16. 配送距离 - orderInfo.unifiedUserInfo.customerAddressVo.distanceText
    const distance = unifiedUserInfo.customerAddressVo?.distanceText;

    return {
      // 平台标识
      platform: 'meituan',
      syncConfigId,

      // 订单标识
      orderId,
      unifiedOrderId: `meituan-${orderId}`,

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
      orderData: orderData,

      // 元数据
      syncedAt: new Date(),
      dataVersion: '2.0',
    };
  }

  /**
   * 批量转换美团订单
   */
  static convertBatch(
    orders: any[],
    syncConfigId?: string,
  ): Partial<UnifiedOrder>[] {
    return orders.map((order) => this.convert(order, syncConfigId));
  }
}
