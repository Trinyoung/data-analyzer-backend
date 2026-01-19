import { UnifiedOrder, OrderItem } from '../schemas/unified-order.schema';

/**
 * 京东订单数据转换器
 * 根据订单字段提取文档中的字段路径提取数据
 */
export class JdOrderConverter {
  /**
   * 解析京东金额（"¥14.78" -> 14.78）
   */
  private static parseAmount(amountStr: string): number {
    if (!amountStr) return 0;
    return parseFloat(amountStr.replace(/[¥￥]/g, '')) || 0;
  }

  /**
   * 解析京东时间（"01-15 19:50" -> Date）
   */
  private static parseJdTime(timeStr: string): Date | undefined {
    if (!timeStr) return undefined;
    try {
      const year = new Date().getFullYear();
      const match = timeStr.match(/(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/);
      if (!match) return undefined;

      const [, month, day, hour, minute] = match;
      return new Date(
        `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${hour}:${minute}:00`,
      );
    } catch {
      return undefined;
    }
  }

  /**
   * 从描述中解析时间（"01-15 19:41下单" -> Date）
   */
  private static parseJdTimeFromDesc(desc: string): Date | undefined {
    if (!desc) return undefined;
    const match = desc.match(/(\d{2}-\d{2}\s+\d{2}:\d{2})/);
    return match ? this.parseJdTime(match[1]) : undefined;
  }

  /**
   * 从门店描述中提取门店名称（"所属门店：苏州市 渝拌川重庆凉拌菜（湖滨花园店）" -> "渝拌川重庆凉拌菜（湖滨花园店）"）
   */
  private static extractStoreName(storeDesc: string): string | undefined {
    if (!storeDesc) return undefined;
    // 去除"所属门店："前缀
    let cleaned = storeDesc.replace(/^所属门店[：:]\s*/, '');
    // 去除城市信息（假设城市在开头，格式：城市名 + 空格 + 门店名）
    // 简单处理：如果包含空格，取最后一个空格后的部分
    const parts = cleaned.split(/\s+/);
    if (parts.length > 1) {
      // 取最后一部分作为门店名称
      cleaned = parts[parts.length - 1];
    }
    return cleaned || undefined;
  }

  /**
   * 从copyInfo中提取订单金额（"...合计：33.80元..." -> 33.80）
   */
  private static extractOrderAmount(copyInfo: string): number | undefined {
    if (!copyInfo) return undefined;
    const match = copyInfo.match(/合计[：:]\s*(\d+\.?\d*)\s*元/);
    return match ? parseFloat(match[1]) : undefined;
  }

  /**
   * 解析手机尾号（"手机尾号6306" -> "6306"）
   */
  private static parsePhoneTail(phoneStr: string): string | undefined {
    if (!phoneStr) return undefined;
    const match = phoneStr.match(/手机尾号(\d+)/);
    return match ? match[1] : phoneStr.replace(/手机尾号/, '').trim() || undefined;
  }

  /**
   * 提取商品信息
   */
  private static extractItems(order: any): OrderItem[] {
    const items: OrderItem[] = [];
    const skuList = order.productVo?.skuVoList || [];

    for (const sku of skuList) {
      if (!sku.name) continue;

      // 解析数量（"x1" -> 1）
      let quantity = 1;
      if (sku.count?.text) {
        const qtyMatch = sku.count.text.match(/x(\d+)/);
        if (qtyMatch) {
          quantity = parseInt(qtyMatch[1], 10);
        }
      }

      // 解析单价（"¥46.80" -> 46.80）
      const price = this.parseAmount(sku.price?.text || '0');

      items.push({
        name: sku.name,
        quantity,
        price,
      });
    }

    return items;
  }

  /**
   * 转换京东订单为统一格式
   * @param order 京东原始订单数据（可能是完整JSON或扁平化格式）
   * @param syncConfigId 同步配置ID
   * @returns 统一格式的订单数据
   */
  static convert(order: any, syncConfigId?: string): Partial<UnifiedOrder> {
    // 处理两种数据格式：
    // 1. 完整JSON格式（从API直接获取）：order.basicVo, order.feeVo 等
    // 2. 扁平化格式（从数据库查询）：order.orderData 包含完整数据，或从扁平化字段提取
    const orderData = order.orderData || order; // 优先使用 orderData，如果没有则使用 order 本身
    
    // 从完整数据中提取各个对象
    const basicVo = orderData.basicVo || order.basicVo || {};
    const feeVo = orderData.feeVo || order.feeVo || {};
    const productVo = orderData.productVo || order.productVo || {};
    const deliveryVo = orderData.deliveryVo || order.deliveryVo || {};
    const userVo = orderData.userVo || order.userVo || {};
    const overviewVo = orderData.overviewVo || order.overviewVo || {};

    // 1. 订单ID - 优先从完整数据获取，否则从扁平化字段获取
    const orderId = String(
      basicVo?.orderId || 
      basicVo?.jdOrderId || 
      order.orderId || 
      ''
    ).trim();

    // 2. 门店ID - 优先从完整数据获取，否则从扁平化字段获取
    const storeId = String(
      basicVo?.stationNo || 
      order.storeId || 
      ''
    ).trim();

    // 验证必填字段
    if (!orderId) {
      throw new Error(
        `京东订单缺少 orderId，订单数据: ${JSON.stringify({
          hasOrderData: !!order.orderData,
          hasBasicVo: !!basicVo.orderId,
          hasOrderId: !!order.orderId,
          keys: Object.keys(order),
        }).substring(0, 200)}`,
      );
    }

    if (!storeId) {
      throw new Error(
        `京东订单缺少 storeId，订单ID: ${orderId}，订单数据: ${JSON.stringify({
          hasOrderData: !!order.orderData,
          hasStationNo: !!basicVo.stationNo,
          hasStoreId: !!order.storeId,
          keys: Object.keys(order),
        }).substring(0, 200)}`,
      );
    }

    // 3. 门店名称 - 优先从完整数据获取，否则从扁平化字段获取
    const storeName = 
      this.extractStoreName(overviewVo?.orderDescList?.[0]) || 
      order.storeName;

    // 4. 订单金额 - 优先从完整数据获取，否则从扁平化字段获取
    const orderAmount = 
      this.extractOrderAmount(overviewVo?.copyInfo) || 
      (order.amount ? parseFloat(String(order.amount)) : undefined);

    // 5. 下单时间 - 优先从完整数据获取，否则从扁平化字段获取
    let orderTime: Date;
    const parsedTime = this.parseJdTimeFromDesc(overviewVo?.orderDescList?.[1]);
    if (parsedTime) {
      orderTime = parsedTime;
    } else if (order.orderDate) {
      orderTime = new Date(order.orderDate);
    } else if (order.createTime) {
      orderTime = new Date(order.createTime);
    } else {
      orderTime = new Date();
    }

    // 6. 送达时间 - deliveryVo.deliverList[0].time
    const deliveryTime =
      deliveryVo?.deliverList?.[0]?.time
        ? this.parseJdTime(deliveryVo.deliverList[0].time)
        : undefined;

    // 7. userId - 无明确字段
    const userId = undefined;

    // 8. 手机尾号 - userVo.lastDigit
    const phoneTail = this.parsePhoneTail(userVo?.lastDigit);

    // 9. 收货人名称 - userVo.userName
    const recipientName = userVo?.userName;

    // 10. 顾客实付金额 - 优先从完整数据获取，否则从扁平化字段获取
    const customerPaid = feeVo?.discountedPrice
      ? this.parseAmount(feeVo.discountedPrice)
      : order.actualAmount
      ? parseFloat(String(order.actualAmount))
      : 0;

    // 11. 预计收入 - 优先从完整数据获取，否则从扁平化字段获取
    // 注意：京东的预计收入可能需要从 feeVo.estimatedAmount 或 chargeInfo 中提取
    const expectedIncome = feeVo?.estimatedAmount
      ? this.parseAmount(feeVo.estimatedAmount)
      : order.actualAmount // 如果数据库中没有单独的预计收入字段，使用 actualAmount
      ? parseFloat(String(order.actualAmount))
      : 0;

    // 12. 优惠金额 - productVo.skuFeeVoList[1].totalCount.text
    let discountAmount: number | undefined;
    const activitySubsidy = productVo?.skuFeeVoList?.find(
      (item: any) => item.name === '商家对顾客的活动补贴',
    );
    if (activitySubsidy?.totalCount?.text) {
      discountAmount = -Math.abs(
        this.parseAmount(activitySubsidy.totalCount.text),
      );
    }

    // 13. 订单状态 - 优先从完整数据获取，否则从扁平化字段获取
    const status = basicVo?.orderStatusText || order.status;

    // 14. 配送员名称 - deliveryVo.deliverManName
    const deliveryPersonName = deliveryVo?.deliverManName;

    // 15. 商品信息 - productVo.skuVoList[]
    // 需要传入包含 productVo 的完整数据
    const items = this.extractItems({ productVo });

    // 16. 配送距离 - userVo.distance
    const distance = userVo?.distance;

    return {
      // 平台标识
      platform: 'jd',
      syncConfigId,

      // 订单标识
      orderId,
      unifiedOrderId: `jd-${orderId}`,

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
   * 批量转换京东订单
   */
  static convertBatch(
    orders: any[],
    syncConfigId?: string,
  ): Partial<UnifiedOrder>[] {
    return orders.map((order) => this.convert(order, syncConfigId));
  }
}
