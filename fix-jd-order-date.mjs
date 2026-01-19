/**
 * 京东订单日期修复脚本 (Node.js版本)
 *
 * 功能：从 orderData.overviewVo.orderDescList 中提取正确的下单时间，更新 orderDate 字段
 *
 * 使用方法：
 * 1. 确保已安装依赖：npm install mongoose
 * 2. 配置数据库连接字符串
 * 3. 执行：node fix-jd-order-date.mjs
 *
 * 或者使用环境变量：
 * MONGODB_URI=mongodb://localhost:27017/your_database node fix-jd-order-date.mjs
 */

import mongoose from 'mongoose';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// 配置
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/test';
const COLLECTION_NAME = 'jd_orders';
const DRY_RUN = process.env.DRY_RUN === 'true' || false; // 设置为 true 只查看，不更新
const BATCH_SIZE = 1000; // 批量更新大小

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
      console.log(desc, ' ======================================》');
      const date = parseJdTimeFromDesc(desc);
      if (date) {
        return date;
      }
    }
  }

  return null;
}

/**
 * 主执行函数
 */
async function main() {
  console.log('========================================');
  console.log('京东订单日期修复脚本 (Node.js版本)');
  console.log('========================================');
  console.log(`数据库: ${MONGODB_URI}`);
  console.log(`集合名称: ${COLLECTION_NAME}`);
  console.log(`模式: ${DRY_RUN ? 'DRY RUN (只查看，不更新)' : '执行更新'}`);
  console.log('');

  try {
    // 连接数据库
    console.log('正在连接数据库...');
    await mongoose.connect(MONGODB_URI);
    console.log('数据库连接成功！');
    console.log('');

    // 获取集合
    const collection = mongoose.connection.db.collection(COLLECTION_NAME);

    // 统计信息
    const totalCount = await collection.countDocuments({});
    console.log(`找到 ${totalCount} 条订单记录`);
    console.log('开始处理...');
    console.log('');

    let processedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;
    const errors = [];

    // 批量更新操作数组
    const bulkOps = [];

    // 使用游标遍历所有订单
    const cursor = collection.find({});

    for await (const order of cursor) {
      const orderId = order.orderId || order._id.toString();

      try {
        // 从orderData中提取正确的下单时间
        const newOrderDate = extractOrderDate(order.orderData);
        console.log(newOrderDate, 'newOrderDate');
        if (!newOrderDate) {
          skippedCount++;
          if (processedCount < 10 || processedCount % 100 === 0) {
            console.log(
              `[${processedCount + 1}/${totalCount}] 跳过订单 ${orderId}: 无法从orderData中提取时间`,
            );
          }
          processedCount++;
          continue;
        }

        // 检查是否需要更新
        const currentOrderDate = order.orderDate
          ? new Date(order.orderDate)
          : null;
        const needsUpdate =
          !currentOrderDate ||
          currentOrderDate.getTime() !== newOrderDate.getTime();

        if (needsUpdate) {
          if (DRY_RUN) {
            console.log(
              `[${processedCount + 1}/${totalCount}] 将更新订单 ${orderId}:`,
            );
            console.log(
              `  当前时间: ${currentOrderDate ? currentOrderDate.toISOString() : 'null'}`,
            );
            console.log(`  新时间: ${newOrderDate.toISOString()}`);
            updatedCount++;
          } else {
            // 添加到批量更新操作
            bulkOps.push({
              updateOne: {
                filter: { _id: order._id },
                update: { $set: { orderDate: newOrderDate } },
              },
            });

            // 每BATCH_SIZE条执行一次批量更新
            if (bulkOps.length >= BATCH_SIZE) {
              const result = await collection.bulkWrite(bulkOps);
              updatedCount += result.modifiedCount;
              console.log(
                `[进度] 已处理 ${processedCount + 1}/${totalCount} 条，已更新 ${updatedCount} 条`,
              );
              bulkOps.length = 0; // 清空数组
            }
          }
        } else {
          skippedCount++;
          if (processedCount < 10 || processedCount % 1000 === 0) {
            console.log(
              `[${processedCount + 1}/${totalCount}] 订单 ${orderId} 时间已正确，跳过`,
            );
          }
        }
      } catch (error) {
        errorCount++;
        const errorMsg = `订单 ${orderId} 处理失败: ${error.message}`;
        errors.push(errorMsg);
        console.error(`[错误] ${errorMsg}`);
      }

      processedCount++;

      // 进度提示
      if (processedCount % 100 === 0) {
        console.log(`[进度] 已处理 ${processedCount}/${totalCount} 条...`);
      }
    }

    // 执行剩余的批量更新
    if (!DRY_RUN && bulkOps.length > 0) {
      const result = await collection.bulkWrite(bulkOps);
      updatedCount += result.modifiedCount;
    }

    // 输出统计结果
    console.log('');
    console.log('========================================');
    console.log('处理完成！');
    console.log('========================================');
    console.log(`总订单数: ${totalCount}`);
    console.log(`成功更新: ${updatedCount}`);
    console.log(`跳过: ${skippedCount}`);
    console.log(`错误: ${errorCount}`);

    if (errors.length > 0) {
      console.log('');
      console.log('错误详情:');
      errors.slice(0, 20).forEach((err, index) => {
        console.log(`  ${index + 1}. ${err}`);
      });
      if (errors.length > 20) {
        console.log(`  ... 还有 ${errors.length - 20} 个错误未显示`);
      }
    }

    if (DRY_RUN) {
      console.log('');
      console.log('⚠️  这是 DRY RUN 模式，没有实际更新数据');
      console.log('如需执行更新，请设置环境变量: DRY_RUN=false');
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
main().catch(console.error);
