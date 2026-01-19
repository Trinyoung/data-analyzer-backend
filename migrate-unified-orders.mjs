/**
 * 统一订单数据迁移脚本
 *
 * 功能：
 * 1. 备份现有的 unified_orders 集合数据
 * 2. 清理 unified_orders 集合
 * 3. 从 jd_orders、meituan_orders、eleme_orders 读取订单数据
 * 4. 使用转换器统一化数据（基于订单字段提取文档）
 * 5. 批量写入 unified_orders 集合
 *
 * 使用方法：
 * 1. 确保已安装依赖：npm install mongoose
 * 2. 配置数据库连接字符串（环境变量或修改代码）
 * 3. 执行：node migrate-unified-orders.mjs
 *
 * 环境变量：
 * - MONGODB_URI: MongoDB连接字符串（默认：mongodb://localhost:27017/test）
 * - DRY_RUN: 设置为 'true' 只查看，不执行实际操作
 */

import mongoose from 'mongoose';

// 配置
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/test';
const DRY_RUN = process.env.DRY_RUN === 'true' || false;
const BATCH_SIZE = 1000; // 批量写入大小

// ==================== 转换器函数（从转换器类提取）====================

/**
 * 饿了么订单转换器
 */
function convertElemeOrder(order, syncConfigId) {
  // 1. 订单ID - id
  const orderId = String(order.id || order.orderId || '');

  // 2. 门店ID - shopId
  const storeId = String(order.shopId || '');

  // 3. 门店名称 - header.shopName
  const storeName = order.header?.shopName;

  // 4. 订单金额 - settlementInfo.orderTotalPrice
  const orderAmount = order.settlementInfo?.orderTotalPrice
    ? parseFloat(String(order.settlementInfo.orderTotalPrice))
    : undefined;

  // 5. 下单时间 - activeTime
  const orderTime = order.activeTime
    ? new Date(order.activeTime)
    : new Date();

  // 6. 送达时间 - settledTime 或 deliveryInfo.distTraceView.traceView.time
  let deliveryTime;
  if (order.settledTime) {
    deliveryTime = new Date(order.settledTime);
  } else if (order.deliveryInfo?.distTraceView?.traceView?.time) {
    const timeStr = order.deliveryInfo.distTraceView.traceView.time;
    const match = timeStr.match(/(\d{2}):(\d{2})/);
    if (match) {
      const [, hour, minute] = match;
      deliveryTime = new Date(orderTime);
      deliveryTime.setHours(parseInt(hour, 10), parseInt(minute, 10), 0, 0);
    }
  }

  // 7. userId - 无明确字段
  const userId = undefined;

  // 8. 手机尾号 - userInfo.consigneeSecretPhones[0] 或 userInfo.ticketCustomerPhones[0]
  let phoneTail;
  const phoneStr =
    order.userInfo?.consigneeSecretPhones?.[0] ||
    order.userInfo?.ticketCustomerPhones?.[0];
  if (phoneStr) {
    const cleaned = phoneStr.replace(/^收餐人\s+/, '');
    const match = cleaned.match(/(\d{4})$/);
    phoneTail = match ? match[1] : cleaned;
  }

  // 9. 收货人名称 - userInfo.consigneeName
  const recipientName = order.userInfo?.consigneeName;

  // 10. 顾客实付金额 - settlementInfo.customerPaidInfo.total
  const customerPaid = order.settlementInfo?.customerPaidInfo?.total
    ? parseFloat(String(order.settlementInfo.customerPaidInfo.total))
    : 0;

  // 11. 预计收入 - settlementInfo.expectedIncomeInfo.total
  const expectedIncome = order.settlementInfo?.expectedIncomeInfo?.total
    ? parseFloat(String(order.settlementInfo.expectedIncomeInfo.total))
    : 0;

  // 12. 优惠金额 - settlementInfo.merchantActivityInfo.total
  let discountAmount;
  if (order.settlementInfo?.merchantActivityInfo?.total) {
    const total = parseFloat(
      String(order.settlementInfo.merchantActivityInfo.total),
    );
    discountAmount =
      order.settlementInfo.merchantActivityInfo.totalSign === 'NEGATIVE'
        ? -Math.abs(total)
        : total;
  }

  // 13. 订单状态 - status 或 header.orderLatestStatus
  const status = order.header?.orderLatestStatus || order.status || undefined;

  // 14. 配送员名称 - deliveryInfo.distTraceView.traceView.traceDesc
  let deliveryPersonName;
  const traceDesc = order.deliveryInfo?.distTraceView?.traceView?.traceDesc;
  if (traceDesc) {
    const match = traceDesc.match(/骑士[：:]\s*(.+)/);
    deliveryPersonName = match ? match[1].trim() : traceDesc;
  }

  // 15. 商品信息 - foodInfo.groups[].items[]
  const items = [];
  const groups = order.foodInfo?.groups || [];
  for (const group of groups) {
    if (group.type === 'EXTRA') continue; // 过滤其他费用项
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

  // 16. 配送距离 - userInfo.distance
  const distance = order.userInfo?.distance;

  return {
    platform: 'eleme',
    syncConfigId,
    orderId,
    unifiedOrderId: `eleme-${orderId}`,
    storeId,
    storeName,
    orderAmount,
    orderTime,
    deliveryTime,
    userId,
    phoneTail,
    recipientName,
    customerPaid,
    expectedIncome,
    discountAmount,
    status,
    deliveryPersonName,
    distance,
    items,
    orderData: order,
    syncedAt: new Date(),
    dataVersion: '2.0',
  };
}

/**
 * 京东订单转换器
 */
function convertJdOrder(order, syncConfigId) {
  const { basicVo, feeVo, productVo, deliveryVo, userVo, overviewVo } = order;

  // 解析金额（"¥14.78" -> 14.78）
  const parseAmount = (amountStr) => {
    if (!amountStr) return 0;
    return parseFloat(amountStr.replace(/[¥￥]/g, '')) || 0;
  };

  // 解析时间（"01-15 19:50" -> Date）
  const parseJdTime = (timeStr) => {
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
  };

  // 从描述中解析时间（"01-15 19:41下单" -> Date）
  const parseJdTimeFromDesc = (desc) => {
    if (!desc) return undefined;
    const match = desc.match(/(\d{2}-\d{2}\s+\d{2}:\d{2})/);
    return match ? parseJdTime(match[1]) : undefined;
  };

  // 从门店描述中提取门店名称
  const extractStoreName = (storeDesc) => {
    if (!storeDesc) return undefined;
    let cleaned = storeDesc.replace(/^所属门店[：:]\s*/, '');
    const parts = cleaned.split(/\s+/);
    if (parts.length > 1) {
      cleaned = parts[parts.length - 1];
    }
    return cleaned || undefined;
  };

  // 从copyInfo中提取订单金额
  const extractOrderAmount = (copyInfo) => {
    if (!copyInfo) return undefined;
    const match = copyInfo.match(/合计[：:]\s*(\d+\.?\d*)\s*元/);
    return match ? parseFloat(match[1]) : undefined;
  };

  // 解析手机尾号
  const parsePhoneTail = (phoneStr) => {
    if (!phoneStr) return undefined;
    const match = phoneStr.match(/手机尾号(\d+)/);
    return match ? match[1] : phoneStr.replace(/手机尾号/, '').trim() || undefined;
  };

  // 1. 订单ID - basicVo.orderId 或 basicVo.jdOrderId
  const orderId = String(basicVo?.orderId || basicVo?.jdOrderId || '');

  // 2. 门店ID - basicVo.stationNo
  const storeId = String(basicVo?.stationNo || '');

  // 3. 门店名称 - overviewVo.orderDescList[0]
  const storeName = extractStoreName(overviewVo?.orderDescList?.[0]);

  // 4. 订单金额 - overviewVo.copyInfo (需提取)
  const orderAmount = extractOrderAmount(overviewVo?.copyInfo);

  // 5. 下单时间 - overviewVo.orderDescList[1]
  const orderTime = parseJdTimeFromDesc(overviewVo?.orderDescList?.[1]) || new Date();

  // 6. 送达时间 - deliveryVo.deliverList[0].time
  const deliveryTime = deliveryVo?.deliverList?.[0]?.time
    ? parseJdTime(deliveryVo.deliverList[0].time)
    : undefined;

  // 7. userId - 无明确字段
  const userId = undefined;

  // 8. 手机尾号 - userVo.lastDigit
  const phoneTail = parsePhoneTail(userVo?.lastDigit);

  // 9. 收货人名称 - userVo.userName
  const recipientName = userVo?.userName;

  // 10. 顾客实付金额 - feeVo.discountedPrice
  const customerPaid = parseAmount(feeVo?.discountedPrice || '0');

  // 11. 预计收入 - feeVo.estimatedAmount
  const expectedIncome = parseAmount(feeVo?.estimatedAmount || '0');

  // 12. 优惠金额 - productVo.skuFeeVoList[1].totalCount.text
  let discountAmount;
  const activitySubsidy = productVo?.skuFeeVoList?.find(
    (item) => item.name === '商家对顾客的活动补贴',
  );
  if (activitySubsidy?.totalCount?.text) {
    discountAmount = -Math.abs(parseAmount(activitySubsidy.totalCount.text));
  }

  // 13. 订单状态 - basicVo.orderStatusText
  const status = basicVo?.orderStatusText;

  // 14. 配送员名称 - deliveryVo.deliverManName
  const deliveryPersonName = deliveryVo?.deliverManName;

  // 15. 商品信息 - productVo.skuVoList[]
  const items = [];
  const skuList = productVo?.skuVoList || [];
  for (const sku of skuList) {
    if (!sku.name) continue;
    let quantity = 1;
    if (sku.count?.text) {
      const qtyMatch = sku.count.text.match(/x(\d+)/);
      if (qtyMatch) {
        quantity = parseInt(qtyMatch[1], 10);
      }
    }
    const price = parseAmount(sku.price?.text || '0');
    items.push({
      name: sku.name,
      quantity,
      price,
    });
  }

  // 16. 配送距离 - userVo.distance
  const distance = userVo?.distance;

  return {
    platform: 'jd',
    syncConfigId,
    orderId,
    unifiedOrderId: `jd-${orderId}`,
    storeId,
    storeName,
    orderAmount,
    orderTime,
    deliveryTime,
    userId,
    phoneTail,
    recipientName,
    customerPaid,
    expectedIncome,
    discountAmount,
    status,
    deliveryPersonName,
    distance,
    items,
    orderData: order,
    syncedAt: new Date(),
    dataVersion: '2.0',
  };
}

/**
 * 美团订单转换器
 */
function convertMeituanOrder(order, syncConfigId) {
  // 处理嵌套的订单数据结构
  const orderInfo = order.orderInfo || order;
  const commonInfo = order.commonInfo || {};
  const unifiedOrderInfo = orderInfo.unifiedOrderInfo || {};
  const chargeInfo = orderInfo.chargeInfo || {};
  const fixedSettlementInfo = chargeInfo.fixedSettlementInfo || {};
  const unifiedUserInfo = orderInfo.unifiedUserInfo || {};
  const unifiedLogisticsInfo = orderInfo.unifiedLogisticsInfo || {};
  const foodInfo = orderInfo.foodInfo || {};

  // 解析手机尾号
  const parsePhoneTail = (phoneStr) => {
    if (!phoneStr) return undefined;
    const match = phoneStr.match(/手机尾号(\d+)/);
    return match ? match[1] : phoneStr.replace(/手机尾号/, '').trim() || undefined;
  };

  // 解析送达时间
  const parseDeliveryTime = (timeStr, orderTime) => {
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
  };

  // 1. 订单ID - orderInfo.unifiedOrderInfo.wmOrderId 或 commonInfo.wm_order_id_view
  const orderId = String(
    unifiedOrderInfo.wmOrderId ||
      commonInfo.wm_order_id_view ||
      order.wmOrderId ||
      order.orderId ||
      '',
  );

  // 2. 门店ID - commonInfo.wmPoiId 或 orderInfo.unifiedOrderInfo.basicVo.wmPoiId
  const storeId = String(
    commonInfo.wmPoiId ||
      unifiedOrderInfo.basicVo?.wmPoiId ||
      order.wmPoiId ||
      order.poiId ||
      '',
  );

  // 3. 门店名称 - orderInfo.unifiedOrderInfo.poiName
  const storeName =
    unifiedOrderInfo.poiName || order.poiName || order.storeName;

  // 4. 订单金额 - orderInfo.chargeInfo.fixedSettlementInfo.foodAmount
  const orderAmount = fixedSettlementInfo.foodAmount
    ? parseFloat(String(fixedSettlementInfo.foodAmount))
    : undefined;

  // 5. 下单时间 - commonInfo.order_time 或 orderInfo.unifiedOrderInfo.orderTimeFmt
  let orderTime;
  if (commonInfo.order_time) {
    orderTime = new Date(commonInfo.order_time * 1000);
  } else if (unifiedOrderInfo.orderTimeFmt) {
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
  } else {
    orderTime = new Date();
  }

  // 6. 送达时间 - orderInfo.unifiedOrderInfo.expectTimeVo.expectTimeFmt 或 orderInfo.unifiedLogisticsInfo.logisticsProcessVo.formatTime
  const deliveryTime =
    parseDeliveryTime(
      unifiedOrderInfo.expectTimeVo?.expectTimeFmt ||
        unifiedLogisticsInfo.logisticsProcessVo?.formatTime,
      orderTime,
    ) || undefined;

  // 7. userId - commonInfo.wmUserId
  const userId = commonInfo.wmUserId ? String(commonInfo.wmUserId) : undefined;

  // 8. 手机尾号 - orderInfo.unifiedUserInfo.recipientPhoneVo.appRecipientPhoneVo.recipientPhoneShow
  const phoneTail = parsePhoneTail(
    unifiedUserInfo.recipientPhoneVo?.appRecipientPhoneVo?.recipientPhoneShow,
  );

  // 9. 收货人名称 - orderInfo.unifiedUserInfo.recipientName
  const recipientName = unifiedUserInfo.recipientName;

  // 10. 顾客实付金额 - orderInfo.chargeInfo.fixedSettlementInfo.userPayTotalAmount
  const customerPaid = fixedSettlementInfo.userPayTotalAmount
    ? parseFloat(String(fixedSettlementInfo.userPayTotalAmount))
    : 0;

  // 11. 预计收入 - orderInfo.chargeInfo.fixedSettlementInfo.orderSettleAmount 或 settleAmount
  const expectedIncome =
    fixedSettlementInfo.orderSettleAmount || fixedSettlementInfo.settleAmount
      ? parseFloat(
          String(
            fixedSettlementInfo.orderSettleAmount ||
              fixedSettlementInfo.settleAmount,
          ),
        )
      : 0;

  // 12. 优惠金额 - orderInfo.chargeInfo.fixedSettlementInfo.activityAmount
  const discountAmount = fixedSettlementInfo.activityAmount
    ? parseFloat(String(fixedSettlementInfo.activityAmount))
    : undefined;

  // 13. 订单状态 - orderInfo.unifiedOrderInfo.statusDesc
  const status = unifiedOrderInfo.statusDesc || order.status;

  // 14. 配送员名称 - orderInfo.unifiedLogisticsInfo.riderName
  const deliveryPersonName = unifiedLogisticsInfo.riderName;

  // 15. 商品信息 - orderInfo.foodInfo.cartDetailVos[].details[]
  const items = [];
  const cartDetailVos = foodInfo.cartDetailVos || [];
  for (const cart of cartDetailVos) {
    const details = cart.details || [];
    for (const detail of details) {
      if (
        detail.foodName &&
        detail.count &&
        detail.foodPrice !== undefined
      ) {
        items.push({
          name: detail.foodName,
          quantity: detail.count,
          price: detail.foodPrice,
        });
      }
    }
  }

  // 16. 配送距离 - orderInfo.unifiedUserInfo.customerAddressVo.distanceText
  const distance = unifiedUserInfo.customerAddressVo?.distanceText;

  return {
    platform: 'meituan',
    syncConfigId,
    orderId,
    unifiedOrderId: `meituan-${orderId}`,
    storeId,
    storeName,
    orderAmount,
    orderTime,
    deliveryTime,
    userId,
    phoneTail,
    recipientName,
    customerPaid,
    expectedIncome,
    discountAmount,
    status,
    deliveryPersonName,
    distance,
    items,
    orderData: order,
    syncedAt: new Date(),
    dataVersion: '2.0',
  };
}

// ==================== 主执行函数 ====================

/**
 * 备份 unified_orders 集合
 */
async function backupUnifiedOrders(db) {
  const timestamp = new Date()
    .toISOString()
    .replace(/[:.]/g, '-')
    .slice(0, 19);
  const backupCollectionName = `unified_orders_backup_${timestamp}`;

  console.log(`正在备份 unified_orders 到 ${backupCollectionName}...`);

  const sourceCollection = db.collection('unified_orders');
  const backupCollection = db.collection(backupCollectionName);

  const count = await sourceCollection.countDocuments({});
  console.log(`找到 ${count} 条订单记录`);

  if (count === 0) {
    console.log('unified_orders 集合为空，跳过备份');
    return { backupCollectionName, count: 0 };
  }

  if (DRY_RUN) {
    console.log(`[DRY RUN] 将备份 ${count} 条记录到 ${backupCollectionName}`);
    return { backupCollectionName, count };
  }

  // 使用 aggregate + $out 复制数据
  await sourceCollection.aggregate([
    { $match: {} },
    { $out: backupCollectionName },
  ]).toArray();

  console.log(`✓ 备份完成：${count} 条记录已备份到 ${backupCollectionName}`);
  return { backupCollectionName, count };
}

/**
 * 清理 unified_orders 集合
 */
async function clearUnifiedOrders(db) {
  const collection = db.collection('unified_orders');
  const count = await collection.countDocuments({});

  if (count === 0) {
    console.log('unified_orders 集合已为空，跳过清理');
    return 0;
  }

  if (DRY_RUN) {
    console.log(`[DRY RUN] 将清理 ${count} 条记录`);
    return count;
  }

  const result = await collection.deleteMany({});
  console.log(`✓ 清理完成：删除了 ${result.deletedCount} 条记录`);
  return result.deletedCount;
}

/**
 * 处理单个平台的订单
 */
async function processPlatformOrders(
  db,
  collectionName,
  platform,
  converter,
) {
  console.log(`\n处理 ${platform} 平台订单 (${collectionName})...`);

  const collection = db.collection(collectionName);
  const totalCount = await collection.countDocuments({});
  console.log(`找到 ${totalCount} 条订单`);

  if (totalCount === 0) {
    return { total: 0, converted: 0, errors: [] };
  }

  const unifiedCollection = db.collection('unified_orders');
  const convertedOrders = [];
  const errors = [];
  let processedCount = 0;
  let convertedCount = 0;

  // 使用游标遍历所有订单
  const cursor = collection.find({});

  for await (const order of cursor) {
    try {
      // 从 orderData 字段获取原始数据，如果没有则使用整个文档
      // 注意：对于京东订单，orderData 可能包含完整的订单JSON
      // 对于美团和饿了么，orderData 也是完整的订单JSON
      let orderData = order.orderData;
      
      // 如果没有 orderData，尝试使用整个文档（但需要转换为正确的格式）
      if (!orderData) {
        // 对于京东，可能需要从 basicVo, feeVo 等字段构建完整数据
        if (platform === '京东' && (order.basicVo || order.feeVo)) {
          orderData = {
            basicVo: order.basicVo,
            feeVo: order.feeVo,
            productVo: order.productVo,
            deliveryVo: order.deliveryVo,
            userVo: order.userVo,
            statisticsVo: order.statisticsVo,
            overviewVo: order.overviewVo,
            ...order, // 包含其他字段
          };
        } else {
          orderData = order;
        }
      }
      
      const syncConfigId = order.syncConfigId;

      // 转换订单
      const unifiedOrder = converter(orderData, syncConfigId);

      if (!unifiedOrder.orderId || !unifiedOrder.unifiedOrderId) {
        errors.push(
          `订单 ${order._id} 转换失败：缺少 orderId 或 unifiedOrderId`,
        );
        processedCount++;
        continue;
      }

      convertedOrders.push(unifiedOrder);
      convertedCount++;
      processedCount++;

      // 批量写入
      if (convertedOrders.length >= BATCH_SIZE) {
        if (!DRY_RUN) {
          try {
            // 使用 bulkWrite 进行 upsert 操作
            const bulkOps = convertedOrders.map((uo) => ({
              updateOne: {
                filter: { unifiedOrderId: uo.unifiedOrderId },
                update: { $set: uo },
                upsert: true,
              },
            }));
            await unifiedCollection.bulkWrite(bulkOps);
          } catch (error) {
            errors.push(`批量写入失败: ${error.message}`);
          }
        }
        console.log(
          `[进度] ${platform}: 已处理 ${processedCount}/${totalCount} 条，已转换 ${convertedCount} 条`,
        );
        convertedOrders.length = 0; // 清空数组
      }

      // 进度提示
      if (processedCount % 100 === 0 && processedCount % BATCH_SIZE !== 0) {
        console.log(
          `[进度] ${platform}: 已处理 ${processedCount}/${totalCount} 条...`,
        );
      }
    } catch (error) {
      errors.push(`订单 ${order._id} 处理失败: ${error.message}`);
      processedCount++;
    }
  }

  // 执行剩余的批量写入
  if (convertedOrders.length > 0) {
    if (!DRY_RUN) {
      try {
        const bulkOps = convertedOrders.map((uo) => ({
          updateOne: {
            filter: { unifiedOrderId: uo.unifiedOrderId },
            update: { $set: uo },
            upsert: true,
          },
        }));
        await unifiedCollection.bulkWrite(bulkOps);
      } catch (error) {
        errors.push(`批量写入失败: ${error.message}`);
      }
    }
  }

  console.log(
    `✓ ${platform} 平台处理完成：${processedCount}/${totalCount} 条，成功转换 ${convertedCount} 条`,
  );

  return {
    total: totalCount,
    converted: convertedCount,
    errors,
  };
}

/**
 * 主执行函数
 */
async function main() {
  console.log('========================================');
  console.log('统一订单数据迁移脚本');
  console.log('========================================');
  console.log(`数据库: ${MONGODB_URI}`);
  console.log(`模式: ${DRY_RUN ? 'DRY RUN (只查看，不执行)' : '执行迁移'}`);
  console.log('');

  try {
    // 连接数据库
    console.log('正在连接数据库...');
    await mongoose.connect(MONGODB_URI);
    console.log('数据库连接成功！');
    console.log('');

    const db = mongoose.connection.db;

    // 1. 备份 unified_orders
    console.log('========================================');
    console.log('步骤 1: 备份 unified_orders');
    console.log('========================================');
    const backupResult = await backupUnifiedOrders(db);
    console.log('');

    // 2. 清理 unified_orders
    console.log('========================================');
    console.log('步骤 2: 清理 unified_orders');
    console.log('========================================');
    const clearedCount = await clearUnifiedOrders(db);
    console.log('');

    // 3. 处理各平台订单
    console.log('========================================');
    console.log('步骤 3: 读取和转换订单');
    console.log('========================================');

    const results = {
      eleme: { total: 0, converted: 0, errors: [] },
      jd: { total: 0, converted: 0, errors: [] },
      meituan: { total: 0, converted: 0, errors: [] },
    };

    let convertedCount = 0;

    // 处理饿了么订单
    results.eleme = await processPlatformOrders(
      db,
      'eleme_orders',
      '饿了么',
      convertElemeOrder,
    );
    convertedCount += results.eleme.converted;

    // 处理京东订单
    results.jd = await processPlatformOrders(
      db,
      'jd_orders',
      '京东',
      convertJdOrder,
    );
    convertedCount += results.jd.converted;

    // 处理美团订单
    results.meituan = await processPlatformOrders(
      db,
      'meituan_orders',
      '美团',
      convertMeituanOrder,
    );
    convertedCount += results.meituan.converted;

    // 4. 统计结果
    console.log('');
    console.log('========================================');
    console.log('迁移完成！统计结果');
    console.log('========================================');
    console.log(`备份集合: ${backupResult.backupCollectionName}`);
    console.log(`备份记录数: ${backupResult.count}`);
    console.log(`清理记录数: ${clearedCount}`);
    console.log('');
    console.log('各平台处理结果:');
    console.log(`  饿了么: ${results.eleme.converted}/${results.eleme.total} 条`);
    console.log(`  京东: ${results.jd.converted}/${results.jd.total} 条`);
    console.log(`  美团: ${results.meituan.converted}/${results.meituan.total} 条`);
    console.log(`  总计转换: ${convertedCount} 条`);

    const totalErrors = [
      ...results.eleme.errors,
      ...results.jd.errors,
      ...results.meituan.errors,
    ];

    if (totalErrors.length > 0) {
      console.log('');
      console.log(`错误总数: ${totalErrors.length}`);
      console.log('错误详情（前20条）:');
      totalErrors.slice(0, 20).forEach((err, index) => {
        console.log(`  ${index + 1}. ${err}`);
      });
      if (totalErrors.length > 20) {
        console.log(`  ... 还有 ${totalErrors.length - 20} 个错误未显示`);
      }
    }

    // 验证结果
    if (!DRY_RUN) {
      const unifiedCollection = db.collection('unified_orders');
      const finalCount = await unifiedCollection.countDocuments({});
      console.log('');
      console.log(`✓ unified_orders 集合最终记录数: ${finalCount}`);
    }

    if (DRY_RUN) {
      console.log('');
      console.log('⚠️  这是 DRY RUN 模式，没有实际执行迁移');
      console.log('如需执行迁移，请设置环境变量: DRY_RUN=false');
    }
  } catch (error) {
    console.error('执行失败:', error);
    process.exit(1);
  } finally {
    // 关闭数据库连接
    await mongoose.connection.close();
    console.log('');
    console.log('数据库连接已关闭');
  }
}

// 执行主函数
main().catch((error) => {
  console.error('未处理的错误:', error);
  process.exit(1);
});
