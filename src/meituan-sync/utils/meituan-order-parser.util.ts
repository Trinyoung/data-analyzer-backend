/**
 * 美团订单数据解析工具
 * 用于解析从美团API获取的订单数据，将 commonInfo 和 orderInfo 字符串解析为完整的 JSON 对象
 * 并提取订单关键信息、时间线、金额等数据
 */

export interface ParsedMeituanOrder {
  businessType: number;
  commonInfo: any;
  orderInfo: any;
  parsed: {
    commonInfo: any;
    orderInfo: any;
  };
}

export interface OrderKeyInfo {
  orderId: string;
  orderTime: Date;
  storeId?: string;
  storeName?: string;
  status?: string;
  amount?: number;
  actualAmount?: number;
  expectedIncome?: number;
}

export interface OrderTimeline {
  // 下单时间
  orderTime: Date;
  orderTimeFmt: string;
  // 商家已接单
  confirmTime: Date;
  // 商家已发起配送
  sendTime: Date;
  // 骑手已接单
  assignTime: Date;
  // 出餐完成
  foodDoneTime: Date;
  foodDoneDuration: string;
  // 骑手已取餐
  fetchTime: Date;
  // 订单已送达
  deliveredTimeFmt: string;
  updateTime: Date;
  // 预计到达时间
  estimateArrivalTime: Date;
  estimateArrivalTimeFmt: string;
}

export interface OrderFinancialInfo {
  // 预计收入
  expectedIncome: number;
  // 顾客实付金额
  customerPaid: number;
  // 商品折后总价
  discountedTotal: string;
  // 配送服务费
  deliveryFee: string;
  // 商家给顾客的订单优惠
  merchantDiscount: string;
  // 佣金
  commission: number;
  // 打包费
  packagingFee: number;
  // 商品列表
  products: Array<{
    foodName: string;
    foodPrice: number;
    count: number;
    originFoodPrice: number;
    foodDiscountPrice: number;
    discountPoint: string;
  }>;
}

/**
 * 解析美团订单数据
 * @param rawOrder 原始订单数据，包含 businessType、commonInfo（JSON字符串）、orderInfo（JSON字符串）
 * @returns 解析后的完整订单数据对象
 * @throws Error 如果解析失败
 */
export function parseMeituanOrder(rawOrder: {
  businessType?: number;
  commonInfo?: string | object;
  orderInfo?: string | object;
  [key: string]: any;
}): ParsedMeituanOrder {
  // 解析 commonInfo
  let commonInfo: any = {};
  if (rawOrder.commonInfo) {
    if (typeof rawOrder.commonInfo === 'string') {
      try {
        commonInfo = JSON.parse(rawOrder.commonInfo);
      } catch (error: any) {
        throw new Error(
          `解析 commonInfo 失败: ${error.message}. 原始数据: ${rawOrder.commonInfo.substring(0, 100)}`,
        );
      }
    } else if (typeof rawOrder.commonInfo === 'object') {
      commonInfo = rawOrder.commonInfo;
    }
  }

  // 解析 orderInfo
  let orderInfo: any = {};
  if (rawOrder.orderInfo) {
    if (typeof rawOrder.orderInfo === 'string') {
      try {
        orderInfo = JSON.parse(rawOrder.orderInfo);
      } catch (error: any) {
        throw new Error(
          `解析 orderInfo 失败: ${error.message}. 原始数据: ${rawOrder.orderInfo.substring(0, 100)}`,
        );
      }
    } else if (typeof rawOrder.orderInfo === 'object') {
      orderInfo = rawOrder.orderInfo;
    }
  }

  // 构建完整的订单数据对象
  const parsedOrder: ParsedMeituanOrder = {
    businessType: rawOrder.businessType ?? 1,
    commonInfo,
    orderInfo,
    parsed: {
      commonInfo,
      orderInfo,
    },
    // 保留原始数据中的其他字段
    ...Object.keys(rawOrder)
      .filter(
        (key) =>
          key !== 'commonInfo' && key !== 'orderInfo' && key !== 'businessType',
      )
      .reduce((acc, key) => {
        acc[key] = rawOrder[key];
        return acc;
      }, {} as any),
  };

  return parsedOrder;
}

/**
 * 批量解析美团订单数据
 * @param rawOrders 原始订单数据数组
 * @returns 解析后的订单数据数组和错误信息
 */
export function parseMeituanOrders(rawOrders: any[]): {
  success: ParsedMeituanOrder[];
  failed: Array<{ order: any; error: string }>;
} {
  const success: ParsedMeituanOrder[] = [];
  const failed: Array<{ order: any; error: string }> = [];

  for (const order of rawOrders) {
    try {
      const parsed = parseMeituanOrder(order);
      success.push(parsed);
    } catch (error: any) {
      failed.push({
        order,
        error: error.message,
      });
    }
  }

  return { success, failed };
}

/**
 * 从解析后的订单数据中提取关键信息
 * @param parsedOrder 解析后的订单数据
 * @returns 提取的关键信息
 */
export function extractOrderKeyInfo(
  parsedOrder: ParsedMeituanOrder,
): OrderKeyInfo {
  const { commonInfo, orderInfo } = parsedOrder;

  // 提取订单ID
  const wmOrderViewId =
    commonInfo?.wm_order_id_view ||
    commonInfo?.wmOrderViewId ||
    orderInfo?.unifiedOrderInfo?.wmOrderViewId;
  const orderId = wmOrderViewId?.toString() || '';

  // 提取订单时间
  let orderTime: Date;
  if (commonInfo?.order_time) {
    orderTime = new Date(commonInfo.order_time * 1000); // 时间戳转换为日期
  } else if (commonInfo?.order_time_fmt) {
    // 尝试解析格式化的时间字符串
    const dateStr = commonInfo.order_time_fmt;
    orderTime = new Date(dateStr);
  } else {
    orderTime = new Date();
  }

  // 提取门店信息
  const unifiedOrderInfo = orderInfo?.unifiedOrderInfo || {};
  const basicVo = unifiedOrderInfo?.basicVo || {};
  const storeId =
    commonInfo?.wmPoiId?.toString() || basicVo?.wmPoiId?.toString();
  const storeName =
    unifiedOrderInfo?.poiName || orderInfo?.poiName || '未知门店';

  // 提取订单状态
  const statusDesc = unifiedOrderInfo?.statusDesc || '未知状态';
  const status = basicVo?.status?.toString() || statusDesc;

  // 提取金额信息
  const chargeInfo = orderInfo?.chargeInfo || {};
  const fixedSettlementInfo = chargeInfo?.fixedSettlementInfo || {};
  const settleAmount =
    fixedSettlementInfo?.settleAmount ||
    fixedSettlementInfo?.orderSettleAmount ||
    0;
  const userPayTotalAmount = fixedSettlementInfo?.userPayTotalAmount || 0;
  const actualAmount = userPayTotalAmount || settleAmount || 0;
  const expectedIncome = settleAmount;

  return {
    orderId,
    orderTime,
    storeId,
    storeName,
    status,
    amount: settleAmount,
    actualAmount,
    expectedIncome,
  };
}

/**
 * 提取订单时间线信息
 * @param parsedOrder 解析后的订单数据
 * @returns 订单时间线信息
 */
export function extractOrderTimeline(
  parsedOrder: ParsedMeituanOrder,
): OrderTimeline {
  const { orderInfo } = parsedOrder;

  const basicVo = orderInfo?.unifiedOrderInfo?.basicVo || {};
  const logisticsVo = orderInfo?.unifiedLogisticsInfo?.basicVo || {};
  const mealVo = orderInfo?.unifiedMealInfo?.mealBasicVo || {};
  const processVo = orderInfo?.unifiedLogisticsInfo?.logisticsProcessVo || {};
  const unifiedOrderInfo = orderInfo?.unifiedOrderInfo || {};
  const countDownTimerVo = orderInfo?.unifiedMealInfo?.countDownTimerVo || {};

  return {
    // 下单时间
    orderTime: new Date((basicVo.orderTime || 0) * 1000),
    orderTimeFmt: unifiedOrderInfo.orderTimeFmt || '',

    // 商家已接单
    confirmTime: new Date((basicVo.confirmTime || 0) * 1000),

    // 商家已发起配送
    sendTime: new Date((logisticsVo.sendTime || 0) * 1000),

    // 骑手已接单
    assignTime: new Date((logisticsVo.assignTime || 0) * 1000),

    // 出餐完成
    foodDoneTime: new Date((mealVo.foodDoneTime || 0) * 1000),
    foodDoneDuration:
      countDownTimerVo.timerShowVo?.preMealTimeIntervalFmt || '',

    // 骑手已取餐
    fetchTime: new Date((logisticsVo.fetchTime || 0) * 1000),

    // 订单已送达
    deliveredTimeFmt: processVo.formatTime || '',
    updateTime: new Date((basicVo.utime || 0) * 1000),

    // 预计到达时间
    estimateArrivalTime: new Date((basicVo.estimateArrivalTime || 0) * 1000),
    estimateArrivalTimeFmt: unifiedOrderInfo.expectTimeVo?.expectTimeFmt || '',
  };
}

/**
 * 提取订单财务信息
 * @param parsedOrder 解析后的订单数据
 * @returns 订单财务信息
 */
export function extractOrderFinancialInfo(
  parsedOrder: ParsedMeituanOrder,
): OrderFinancialInfo {
  const { orderInfo } = parsedOrder;

  const chargeInfo = orderInfo?.chargeInfo || {};
  const fixedSettlementInfo = chargeInfo.fixedSettlementInfo || {};
  const settleDynamic = chargeInfo.settleDynamic || [];
  const foodInfo = orderInfo?.foodInfo || {};

  // 提取商品列表
  const products =
    foodInfo.cartDetailVos?.flatMap((cart: any) =>
      cart.details?.map((detail: any) => ({
        foodName: detail.foodName || '',
        foodPrice: detail.foodPrice || 0,
        count: detail.count || 0,
        originFoodPrice: detail.originFoodPrice || 0,
        foodDiscountPrice: detail.foodDiscountPrice || 0,
        discountPoint: detail.discountPoint || '',
      })),
    ) || [];

  // 查找特定的费用项
  const customerPaidItem = settleDynamic.find(
    (item: any) => item.chargeName === '顾客商品实付',
  );
  const deliveryFeeItem = settleDynamic.find(
    (item: any) => item.chargeName === '配送服务费',
  );
  const merchantDiscountItem = settleDynamic.find(
    (item: any) => item.chargeName === '商家给顾客的订单优惠',
  );

  // 从顾客商品实付中提取商品折后总价
  const discountedTotalItem = customerPaidItem?.item?.find(
    (item: any) => item.chargeDetailName === '商品折后总价',
  );

  return {
    // 预计收入
    expectedIncome: fixedSettlementInfo.settleAmount || 0,

    // 顾客实付金额
    customerPaid: fixedSettlementInfo.userPayTotalAmount || 0,

    // 商品折后总价
    discountedTotal: discountedTotalItem?.chargeDetailMoney || '￥0',

    // 配送服务费
    deliveryFee: deliveryFeeItem?.totalCharge || '￥0',

    // 商家给顾客的订单优惠
    merchantDiscount: merchantDiscountItem?.totalCharge || '￥0',

    // 佣金
    commission: fixedSettlementInfo.commisionAmount || 0,

    // 打包费
    packagingFee: fixedSettlementInfo.boxpriceTotal || 0,

    // 商品列表
    products,
  };
}

/**
 * 提取订单完整信息（包含关键信息、时间线、财务信息）
 * @param parsedOrder 解析后的订单数据
 * @returns 订单完整信息
 */
export function extractOrderFullInfo(parsedOrder: ParsedMeituanOrder): {
  keyInfo: OrderKeyInfo;
  timeline: OrderTimeline;
  financialInfo: OrderFinancialInfo;
} {
  return {
    keyInfo: extractOrderKeyInfo(parsedOrder),
    timeline: extractOrderTimeline(parsedOrder),
    financialInfo: extractOrderFinancialInfo(parsedOrder),
  };
}

/**
 * 将解析后的订单数据转换为数据库模型格式
 * @param parsedOrder 解析后的订单数据
 * @param syncConfigId 同步配置ID
 * @returns 数据库模型格式的订单数据
 */
export function convertToOrderDetailModel(
  parsedOrder: ParsedMeituanOrder,
  syncConfigId: string,
): any {
  const { orderInfo } = parsedOrder;

  // 提取所有信息
  const keyInfo = extractOrderKeyInfo(parsedOrder);
  const timeline = extractOrderTimeline(parsedOrder);
  const financialInfo = extractOrderFinancialInfo(parsedOrder);

  // 提取其他必要信息
  const basicVo = orderInfo?.unifiedOrderInfo?.basicVo || {};
  const unifiedOrderInfo = orderInfo?.unifiedOrderInfo || {};
  const logisticsVo = orderInfo?.unifiedLogisticsInfo?.basicVo || {};
  const dispatcherVo = logisticsVo.dispatcherVo || {};
  const userInfo = orderInfo?.unifiedUserInfo || {};
  const addressVo = userInfo.customerAddressVo?.distanceAndAddressVo || {};
  const chargeInfo = orderInfo?.chargeInfo || {};
  const fixedSettlementInfo = chargeInfo.fixedSettlementInfo || {};
  const settleDynamic = chargeInfo.settleDynamic || [];
  const foodInfo = orderInfo?.foodInfo || {};
  const tagList = orderInfo?.unifiedLogisticsInfo?.tagList || [];

  // 查找配送补贴
  const deliverySubsidyItem = settleDynamic.find(
    (item: any) => item.chargeName === '商家给顾客的配送补贴',
  );

  return {
    // 1. 基础信息
    orderId: keyInfo.orderId,
    wmOrderId: unifiedOrderInfo.wmOrderId?.toString() || '',
    storeId: keyInfo.storeId,
    storeName: keyInfo.storeName,
    orderStatus: keyInfo.status,
    daySeq: unifiedOrderInfo.dayseq || 0,

    // 2. 时间字段
    orderTime: timeline.orderTime,
    orderTimeFmt: timeline.orderTimeFmt,
    confirmTime: timeline.confirmTime,
    sendTime: timeline.sendTime,
    assignTime: timeline.assignTime,
    foodDoneTime: timeline.foodDoneTime,
    foodDoneDuration: timeline.foodDoneDuration,
    fetchTime: timeline.fetchTime,
    deliveredTimeFmt: timeline.deliveredTimeFmt,
    updateTime: timeline.updateTime,
    estimateArrivalTime: timeline.estimateArrivalTime,
    estimateArrivalTimeFmt: timeline.estimateArrivalTimeFmt,

    // 3. 金额字段
    expectedIncome: financialInfo.expectedIncome,
    customerPaid: financialInfo.customerPaid,
    discountedTotal: financialInfo.discountedTotal,
    deliveryFee: financialInfo.deliveryFee,
    merchantDiscount: financialInfo.merchantDiscount,
    deliverySubsidy: deliverySubsidyItem?.totalCharge || '￥0',
    commission: financialInfo.commission,
    packagingFee: financialInfo.packagingFee,
    foodAmount: fixedSettlementInfo.foodAmount || 0,
    shippingFee: fixedSettlementInfo.shippingFee || 0,
    activityAmount: fixedSettlementInfo.activityAmount || 0,

    // 4. 商品信息
    products: financialInfo.products,
    foodKindsAndNum: foodInfo.foodKindsAndNum || '',
    remark: foodInfo.remark || '',

    // 5. 配送信息
    deliveryStatus: logisticsVo.status || 0,
    riderInfo: {
      name: dispatcherVo.name || '',
      mobile: dispatcherVo.mobile || '',
      role: dispatcherVo.role || '',
      typeName: dispatcherVo.typeName || '',
    },
    dispatchOrderId: logisticsVo.dispatchOrderId || '',
    deliveryType: logisticsVo.code || '',
    deliveryTag: tagList[0]?.name || '',

    // 6. 用户信息
    userId: userInfo.wmUserId?.toString() || '',
    recipientName: userInfo.recipientName || '',
    recipientPhone:
      userInfo.recipientPhoneVo?.appRecipientPhoneVo?.recipientPhoneShow || '',
    orderDistance: addressVo.orderDistance || 0,
    distanceText: userInfo.customerAddressVo?.distanceText || '',

    // 7. 其他字段
    serverTime: new Date((basicVo.serverTime || 0) * 1000),
    payStatus: basicVo.payStatus || 0,
    payType: basicVo.payType || 0,
    shippingService: basicVo.shippingService || 0,
    isPreOrder: basicVo.isPreOrder || false,
    isSla: basicVo.isSla || false,

    // 同步信息
    syncConfigId,
    syncedAt: new Date(),
  };
}

/**
 * ============================================
 * 美团订单字段路径总结
 * ============================================
 *
 * 以下是美团订单数据中各个关键字段的完整路径映射，方便快速查找和使用。
 *
 * 1. 基础信息字段
 * ----------------
 * - 订单ID: commonInfo.wm_order_id_view 或 orderInfo.unifiedOrderInfo.wmOrderViewId
 * - 订单号: orderInfo.unifiedOrderInfo.wmOrderId
 * - 门店ID: commonInfo.wmPoiId 或 orderInfo.unifiedOrderInfo.basicVo.wmPoiId
 * - 门店名称: orderInfo.unifiedOrderInfo.poiName
 * - 订单状态: orderInfo.unifiedOrderInfo.statusDesc 或 orderInfo.unifiedOrderInfo.basicVo.status
 * - 订单序号: orderInfo.unifiedOrderInfo.dayseq
 *
 * 2. 时间字段
 * -----------
 * - 下单时间: commonInfo.order_time 或 orderInfo.unifiedOrderInfo.basicVo.orderTime (时间戳，秒)
 * - 下单时间格式化: commonInfo.order_time_fmt 或 orderInfo.unifiedOrderInfo.orderTimeFmt ("01-08 17:01")
 * - 商家接单时间: commonInfo.confirmTime 或 orderInfo.unifiedOrderInfo.basicVo.confirmTime (时间戳，秒)
 * - 商家发起配送: orderInfo.unifiedLogisticsInfo.basicVo.sendTime (时间戳，秒)
 * - 骑手接单时间: orderInfo.unifiedLogisticsInfo.basicVo.assignTime (时间戳，秒)
 * - 出餐完成时间: orderInfo.unifiedMealInfo.mealBasicVo.foodDoneTime (时间戳，秒)
 * - 出餐用时: orderInfo.unifiedMealInfo.countDownTimerVo.timerShowVo.preMealTimeIntervalFmt ("00:08:04")
 * - 骑手取餐时间: orderInfo.unifiedLogisticsInfo.basicVo.fetchTime (时间戳，秒)
 * - 订单送达时间: orderInfo.unifiedLogisticsInfo.logisticsProcessVo.formatTime ("17:22")
 * - 订单更新时间: orderInfo.unifiedOrderInfo.basicVo.utime (时间戳，秒)
 * - 预计到达时间: commonInfo.estimateArrivalTime 或 orderInfo.unifiedOrderInfo.basicVo.estimateArrivalTime (时间戳，秒)
 * - 预计到达格式化: orderInfo.unifiedOrderInfo.expectTimeVo.expectTimeFmt ("01-08 17:36")
 *
 * 3. 金额字段
 * -----------
 * - 预计收入: orderInfo.chargeInfo.fixedSettlementInfo.settleAmount (数字)
 * - 顾客实付金额: orderInfo.chargeInfo.fixedSettlementInfo.userPayTotalAmount (数字)
 * - 商品折后总价: orderInfo.chargeInfo.settleDynamic[] → chargeName === "顾客商品实付" → item[] → chargeDetailName === "商品折后总价" → chargeDetailMoney ("￥23.42")
 * - 配送服务费: orderInfo.chargeInfo.settleDynamic[] → chargeName === "配送服务费" → totalCharge ("-￥4.9")
 * - 商家给顾客的订单优惠: orderInfo.chargeInfo.settleDynamic[] → chargeName === "商家给顾客的订单优惠" → totalCharge ("-￥8.0")
 * - 商家给顾客的配送补贴: orderInfo.chargeInfo.settleDynamic[] → chargeName === "商家给顾客的配送补贴" → totalCharge ("-￥4.4")
 * - 佣金: orderInfo.chargeInfo.fixedSettlementInfo.commisionAmount (数字)
 * - 打包费: orderInfo.chargeInfo.fixedSettlementInfo.boxpriceTotal (数字)
 * - 商品金额: orderInfo.chargeInfo.fixedSettlementInfo.foodAmount (数字)
 * - 配送费: orderInfo.chargeInfo.fixedSettlementInfo.shippingFee (数字)
 * - 活动优惠金额: orderInfo.chargeInfo.fixedSettlementInfo.activityAmount (数字)
 *
 * 4. 商品信息字段
 * ---------------
 * - 商品列表: orderInfo.foodInfo.cartDetailVos[].details[]
 *   - 商品名称: details[].foodName
 *   - 商品价格: details[].foodPrice (数字)
 *   - 数量: details[].count (数字)
 *   - 原价: details[].originFoodPrice (数字)
 *   - 折扣价: details[].foodDiscountPrice (数字)
 *   - 折扣说明: details[].discountPoint ("5.0折")
 *   - 商品ID: details[].foodId
 *   - 详情ID: details[].detailId
 * - 商品种类和数量: orderInfo.foodInfo.foodKindsAndNum ("9种商品，共9件")
 * - 顾客备注: orderInfo.foodInfo.remark ("顾客需要餐具；")
 *
 * 5. 配送信息字段
 * ---------------
 * - 配送状态: orderInfo.unifiedLogisticsInfo.basicVo.status (40 = 已送达)
 * - 配送员姓名: orderInfo.unifiedLogisticsInfo.riderName
 * - 配送员信息: orderInfo.unifiedLogisticsInfo.basicVo.dispatcherVo
 *   - 姓名: dispatcherVo.name
 *   - 电话: dispatcherVo.mobile
 *   - 角色: dispatcherVo.role ("配送员")
 *   - 类型: dispatcherVo.typeName ("专送骑手")
 * - 配送订单ID: orderInfo.unifiedLogisticsInfo.basicVo.dispatchOrderId
 * - 配送类型: orderInfo.unifiedLogisticsInfo.basicVo.code ("10061001")
 * - 配送标签: orderInfo.unifiedLogisticsInfo.tagList[].name ("美团配送")
 *
 * 6. 用户信息字段
 * ---------------
 * - 用户ID: orderInfo.unifiedUserInfo.wmUserId
 * - 收货人姓名: orderInfo.unifiedUserInfo.recipientName
 * - 收货人电话: orderInfo.unifiedUserInfo.recipientPhoneVo.appRecipientPhoneVo.recipientPhoneShow ("手机尾号4675")
 * - 配送距离: orderInfo.unifiedUserInfo.customerAddressVo.distanceAndAddressVo.orderDistance (米)
 * - 配送距离文本: orderInfo.unifiedUserInfo.customerAddressVo.distanceText ("4.93km")
 * - 用户标签: orderInfo.unifiedUserInfo.customerAddressVo.distanceAndAddressVo (包含坐标等)
 *
 * 7. 其他字段
 * -----------
 * - 服务器时间: orderInfo.unifiedOrderInfo.basicVo.serverTime (时间戳，秒)
 * - 支付状态: orderInfo.unifiedOrderInfo.basicVo.payStatus (3 = 已支付)
 * - 支付方式: orderInfo.unifiedOrderInfo.basicVo.payType (2 = 在线支付)
 * - 配送方式: orderInfo.unifiedOrderInfo.basicVo.shippingService (1006 = 美团配送)
 * - 是否预订单: orderInfo.unifiedOrderInfo.basicVo.isPreOrder (false)
 * - 是否SLA订单: orderInfo.unifiedOrderInfo.basicVo.isSla (true)
 *
 * 注意事项：
 * ---------
 * 1. 时间戳都是 Unix 时间戳（秒级），需要乘以 1000 转换为 JavaScript Date 对象
 * 2. settleDynamic 是数组，需要通过 chargeName 查找对应的项
 * 3. 金额字段在 fixedSettlementInfo 中是 number 类型，在 settleDynamic 中是 string 类型（包含货币符号）
 * 4. 负号（-）表示商家需要支付的费用或承担的优惠
 * 5. 时区为中国时区（UTC+8）
 */
