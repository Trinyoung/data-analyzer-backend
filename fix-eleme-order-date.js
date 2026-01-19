/**
 * 饿了么订单日期修复脚本
 *
 * 功能：从 orderData.activeTime 中提取正确的下单时间，更新 orderDate 字段
 * 时间格式："2026-01-12T19:54:47"（北京时间，无时区标识）
 *
 * 使用方法：
 * 1. 连接到MongoDB数据库
 * 2. 切换到对应的数据库
 * 3. 执行：load('fix-eleme-order-date.js')
 *
 * 或者直接执行：
 * mongo your_database_name fix-eleme-order-date.js
 */

// 配置
const COLLECTION_NAME = 'eleme_orders';
const DRY_RUN = false; // true: 只查看，不实际更新；false: 执行更新

/**
 * 解析饿了么时间字符串
 * 格式："2026-01-12T19:54:47"（北京时间，无时区标识） -> Date对象（UTC）
 */
function parseElemeTime(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') {
    return null;
  }

  // 解析ISO格式时间字符串（无时区标识，当作北京时间）
  // 格式："2026-01-12T19:54:47" 或 "2026-01-12T19:54:47.000"
  const match = timeStr.match(/(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/);
  if (!match) {
    return null;
  }

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10) - 1; // 月份从0开始
  const day = parseInt(match[3], 10);
  const hour = parseInt(match[4], 10);
  const minute = parseInt(match[5], 10);
  const second = parseInt(match[6], 10);

  // 将北京时间转换为UTC时间（减去8小时）
  const beijingTimestamp = Date.UTC(year, month, day, hour, minute, second);
  const utcTimestamp = beijingTimestamp - 8 * 60 * 60 * 1000;
  return new Date(utcTimestamp);
}

/**
 * 从orderData中提取下单时间
 */
function extractOrderDate(orderData) {
  if (!orderData) {
    return null;
  }

  // 优先使用 activeTime（激活时间，即下单时间）
  if (orderData.activeTime) {
    const date = parseElemeTime(orderData.activeTime);
    if (date) {
      return date;
    }
  }

  // 备用：使用 createTime
  if (orderData.createTime) {
    const date = parseElemeTime(orderData.createTime);
    if (date) {
      return date;
    }
  }

  // 备用：使用 orderTime
  if (orderData.orderTime) {
    const date = parseElemeTime(orderData.orderTime);
    if (date) {
      return date;
    }
  }

  // 备用：如果 createTime 是时间戳（毫秒）
  if (orderData.createTime && typeof orderData.createTime === 'number') {
    return new Date(orderData.createTime);
  }

  return null;
}

// 主执行逻辑
print('========================================');
print('饿了么订单日期修复脚本');
print('========================================');
print(`集合名称: ${COLLECTION_NAME}`);
print(`模式: ${DRY_RUN ? 'DRY RUN (只查看，不更新)' : '执行更新'}`);
print('');

// 统计信息
let totalCount = 0;
let updatedCount = 0;
let skippedCount = 0;
let errorCount = 0;
const errors = [];

// 获取所有订单
const orders = db[COLLECTION_NAME].find({}).toArray();
totalCount = orders.length;

print(`找到 ${totalCount} 条订单记录`);
print('开始处理...');
print('');

// 批量更新数组
const bulkOps = [];

for (let i = 0; i < orders.length; i++) {
  const order = orders[i];
  const orderId = order.orderId || order._id;

  try {
    // 从orderData中提取正确的下单时间
    const newOrderDate = extractOrderDate(order.orderData);

    if (!newOrderDate) {
      skippedCount++;
      if (i < 10 || i % 100 === 0) {
        print(
          `[${i + 1}/${totalCount}] 跳过订单 ${orderId}: 无法从orderData中提取时间`,
        );
      }
      continue;
    }

    // 检查是否需要更新
    const currentOrderDate = order.orderDate;
    const needsUpdate =
      !currentOrderDate ||
      Math.abs(currentOrderDate.getTime() - newOrderDate.getTime()) > 1000; // 允许1秒误差

    if (needsUpdate) {
      if (DRY_RUN) {
        print(`[${i + 1}/${totalCount}] 将更新订单 ${orderId}:`);
        print(
          `  当前时间: ${currentOrderDate ? currentOrderDate.toISOString() : 'null'}`,
        );
        print(`  新时间: ${newOrderDate.toISOString()}`);
        if (order.orderData?.activeTime) {
          print(
            `  来源: orderData.activeTime = ${order.orderData.activeTime}`,
          );
        }
        updatedCount++;
      } else {
        // 添加到批量更新操作
        bulkOps.push({
          updateOne: {
            filter: { _id: order._id },
            update: { $set: { orderDate: newOrderDate } },
          },
        });

        // 每1000条执行一次批量更新
        if (bulkOps.length >= 1000) {
          const result = db[COLLECTION_NAME].bulkWrite(bulkOps);
          updatedCount += result.modifiedCount;
          print(
            `[进度] 已处理 ${i + 1}/${totalCount} 条，已更新 ${updatedCount} 条`,
          );
          bulkOps.length = 0; // 清空数组
        }
      }
    } else {
      skippedCount++;
      if (i < 10 || i % 1000 === 0) {
        print(
          `[${i + 1}/${totalCount}] 订单 ${orderId} 时间已正确，跳过`,
        );
      }
    }
  } catch (error) {
    errorCount++;
    const errorMsg = `订单 ${orderId} 处理失败: ${error.message || error}`;
    errors.push(errorMsg);
    print(`[错误] ${errorMsg}`);
  }

  // 进度提示
  if ((i + 1) % 100 === 0) {
    print(`[进度] 已处理 ${i + 1}/${totalCount} 条...`);
  }
}

// 执行剩余的批量更新
if (!DRY_RUN && bulkOps.length > 0) {
  const result = db[COLLECTION_NAME].bulkWrite(bulkOps);
  updatedCount += result.modifiedCount;
}

// 输出统计结果
print('');
print('========================================');
print('处理完成！');
print('========================================');
print(`总订单数: ${totalCount}`);
print(`成功更新: ${updatedCount}`);
print(`跳过: ${skippedCount}`);
print(`错误: ${errorCount}`);

if (errors.length > 0) {
  print('');
  print('错误详情:');
  errors.forEach((err, index) => {
    if (index < 20) {
      // 只显示前20个错误
      print(`  ${index + 1}. ${err}`);
    }
  });
  if (errors.length > 20) {
    print(`  ... 还有 ${errors.length - 20} 个错误未显示`);
  }
}

if (DRY_RUN) {
  print('');
  print('⚠️  这是 DRY RUN 模式，没有实际更新数据');
  print('如需执行更新，请将脚本中的 DRY_RUN 设置为 false');
}

print('');
print('脚本执行完成！');
