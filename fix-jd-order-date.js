/**
 * 京东订单日期修复脚本
 *
 * 功能：从 orderData.overviewVo.orderDescList 中提取正确的下单时间，更新 orderDate 字段
 *
 * 使用方法：
 * 1. 连接到MongoDB数据库
 * 2. 切换到对应的数据库
 * 3. 执行：load('fix-jd-order-date.js')
 *
 * 或者直接执行：
 * mongo your_database_name fix-jd-order-date.js
 */

// 配置
const COLLECTION_NAME = 'jd_orders';
const DRY_RUN = false; // true: 只查看，不实际更新；false: 执行更新

/**
 * 解析京东时间字符串
 * 格式："01-15 19:41" -> Date对象
 */
function parseJdTime(timeStr) {
  if (!timeStr) {
    return null;
  }

  // 提取年月日时分
  // 格式："01-15 19:41"
  const match = timeStr.match(/(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/);
  if (!match) {
    return null;
  }

  const currentYear = new Date().getFullYear();
  const month = parseInt(match[1], 10) - 1; // 月份从0开始
  const day = parseInt(match[2], 10);
  const hour = parseInt(match[3], 10);
  const minute = parseInt(match[4], 10);

  // 京东订单时间是北京时间（UTC+8），需要转换为UTC时间存储
  // 北京时间 = UTC + 8小时，所以 UTC = 北京时间 - 8小时
  const beijingTimestamp = Date.UTC(currentYear, month, day, hour, minute, 0);
  const utcTimestamp = beijingTimestamp - 8 * 60 * 60 * 1000;
  const date = new Date(utcTimestamp);

  // 如果解析出的日期在未来（超过30天），可能是去年的数据
  const now = new Date();
  const daysDiff = (date - now) / (1000 * 60 * 60 * 24);
  if (daysDiff > 30) {
    // 使用去年
    const beijingTimestampLastYear = Date.UTC(
      currentYear - 1,
      month,
      day,
      hour,
      minute,
      0,
    );
    return new Date(beijingTimestampLastYear - 8 * 60 * 60 * 1000);
  }

  return date;
}

/**
 * 从订单描述中解析下单时间
 * 格式："01-15 19:41下单" -> Date对象
 */
function parseJdTimeFromDesc(desc) {
  if (!desc || typeof desc !== 'string') {
    return null;
  }

  // 从描述中提取时间部分，例如："01-15 19:41下单" -> "01-15 19:41"
  const match = desc.match(/(\d{2}-\d{2}\s+\d{2}:\d{2})/);
  if (match) {
    return parseJdTime(match[1]);
  }

  return null;
}

/**
 * 从orderData中提取下单时间
 */
function extractOrderDate(orderData) {
  if (
    !orderData ||
    !orderData.overviewVo ||
    !orderData.overviewVo.orderDescList
  ) {
    return null;
  }

  const orderDescList = orderData.overviewVo.orderDescList;

  // 查找包含"下单"的条目
  for (let i = 0; i < orderDescList.length; i++) {
    const desc = orderDescList[i];
    if (desc && typeof desc === 'string' && desc.includes('下单')) {
      const date = parseJdTimeFromDesc(desc);
      if (date) {
        return date;
      }
    }
  }

  return null;
}

// 主执行逻辑
print('========================================');
print('京东订单日期修复脚本');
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
      currentOrderDate.getTime() !== newOrderDate.getTime();

    if (needsUpdate) {
      if (DRY_RUN) {
        print(`[${i + 1}/${totalCount}] 将更新订单 ${orderId}:`);
        print(
          `  当前时间: ${currentOrderDate ? currentOrderDate.toISOString() : 'null'}`,
        );
        print(`  新时间: ${newOrderDate.toISOString()}`);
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
        print(`[${i + 1}/${totalCount}] 订单 ${orderId} 时间已正确，跳过`);
      }
    }
  } catch (error) {
    errorCount++;
    const errorMsg = `订单 ${orderId} 处理失败: ${error.message}`;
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
