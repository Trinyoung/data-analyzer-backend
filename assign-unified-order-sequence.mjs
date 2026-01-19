/**
 * 统一订单序号分配脚本
 *
 * 功能：
 * 为 unified_orders 集合中的所有订单按照平台和日期分组，
 * 按下单时间排序并分配当日序号（daySeq）
 *
 * 规则：
 * - 按照平台（meituan/jd/eleme）和日期（YYYY-MM-DD）分组
 * - 每个分组内按下单时间升序排序（时间越早，序号越小）
 * - 每天从1开始编号
 *
 * 使用方法：
 * 1. 确保已安装依赖：npm install mongoose
 * 2. 配置数据库连接字符串（环境变量或修改代码）
 * 3. 执行：node assign-unified-order-sequence.mjs
 *
 * 环境变量：
 * - MONGODB_URI: MongoDB连接字符串（默认：mongodb://localhost:27017/test）
 * - DRY_RUN: 设置为 'true' 只查看，不执行实际操作
 */

import mongoose from 'mongoose';

// 配置
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/test';
const DRY_RUN = process.env.DRY_RUN === 'true' || false;
const BATCH_SIZE = 1000; // 批量更新大小

/**
 * 获取日期字符串（YYYY-MM-DD）
 */
function getDateString(date) {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * 主执行函数
 */
async function main() {
  console.log('========================================');
  console.log('统一订单序号分配脚本');
  console.log('========================================');
  console.log(`数据库: ${MONGODB_URI}`);
  console.log(`模式: ${DRY_RUN ? 'DRY RUN (只查看，不执行)' : '执行更新'}`);
  console.log('');

  try {
    // 连接数据库
    console.log('正在连接数据库...');
    await mongoose.connect(MONGODB_URI);
    console.log('数据库连接成功！');
    console.log('');

    const db = mongoose.connection.db;
    const collection = db.collection('unified_orders');

    // 统计信息
    const totalCount = await collection.countDocuments({});
    console.log(`找到 ${totalCount} 条统一订单记录`);
    console.log('开始处理...');
    console.log('');

    if (totalCount === 0) {
      console.log('没有订单需要处理');
      await mongoose.connection.close();
      return;
    }

    // 查询所有订单
    console.log('正在查询所有订单...');
    const allOrders = await collection
      .find(
        {},
        {
          projection: { _id: 1, platform: 1, orderTime: 1, daySeq: 1 },
        },
      )
      .sort({ platform: 1, orderTime: 1 })
      .toArray();

    console.log(`查询到 ${allOrders.length} 条订单`);
    console.log('');

    // 按照平台和日期分组
    console.log('正在按照平台和日期分组...');
    const groupedOrders = new Map();

    for (const order of allOrders) {
      if (!order.platform || !order.orderTime) {
        continue;
      }

      const dateStr = getDateString(order.orderTime);
      const groupKey = `${order.platform}-${dateStr}`;

      if (!groupedOrders.has(groupKey)) {
        groupedOrders.set(groupKey, []);
      }

      groupedOrders.get(groupKey).push({
        _id: order._id,
        orderTime: order.orderTime,
        currentSeq: order.daySeq,
      });
    }

    console.log(`共 ${groupedOrders.size} 个分组`);
    console.log('');

    // 对每个分组内的订单按下单时间排序，并分配序号
    console.log('正在分配序号...');
    const bulkOps = [];
    let totalUpdated = 0;
    let totalSkipped = 0;

    for (const [groupKey, groupOrders] of groupedOrders.entries()) {
      // 按下单时间升序排序（时间越早，序号越小）
      const sortedOrders = groupOrders.sort((a, b) => {
        const timeA = a.orderTime ? new Date(a.orderTime).getTime() : 0;
        const timeB = b.orderTime ? new Date(b.orderTime).getTime() : 0;
        return timeA - timeB;
      });

      // 分配序号（从1开始）
      sortedOrders.forEach((order, index) => {
        const newSeq = index + 1;

        // 如果序号已经正确，跳过
        if (order.currentSeq === newSeq) {
          totalSkipped++;
          return;
        }

        // 添加到批量更新操作
        bulkOps.push({
          updateOne: {
            filter: { _id: order._id },
            update: { $set: { daySeq: newSeq } },
          },
        });

        totalUpdated++;

        // 每BATCH_SIZE条执行一次批量更新
        if (bulkOps.length >= BATCH_SIZE) {
          if (!DRY_RUN) {
            collection.bulkWrite(bulkOps).catch((err) => {
              console.error(`批量更新失败: ${err.message}`);
            });
          }
          console.log(
            `[进度] 已准备更新 ${bulkOps.length} 条订单，分组 ${groupKey}: ${sortedOrders.length} 条订单`,
          );
          bulkOps.length = 0; // 清空数组
        }
      });

      if (sortedOrders.length > 0) {
        console.log(
          `分组 ${groupKey}: ${sortedOrders.length} 条订单，序号范围: 1-${sortedOrders.length}`,
        );
      }
    }

    // 执行剩余的批量更新
    if (!DRY_RUN && bulkOps.length > 0) {
      console.log(`执行最后的批量更新: ${bulkOps.length} 条...`);
      const result = await collection.bulkWrite(bulkOps);
      console.log(`✓ 更新了 ${result.modifiedCount} 条订单`);
    }

    // 输出统计结果
    console.log('');
    console.log('========================================');
    console.log('处理完成！');
    console.log('========================================');
    console.log(`总订单数: ${totalCount}`);
    console.log(`分组数: ${groupedOrders.size}`);
    console.log(`需要更新: ${totalUpdated}`);
    console.log(`已跳过（序号正确）: ${totalSkipped}`);

    if (DRY_RUN) {
      console.log('');
      console.log('⚠️  这是 DRY RUN 模式，没有实际更新数据');
      console.log('如需执行更新，请设置环境变量: DRY_RUN=false');
    } else {
      // 验证结果
      const ordersWithSeq = await collection.countDocuments({
        daySeq: { $exists: true, $ne: null },
      });
      console.log('');
      console.log(`✓ 已分配序号的订单数: ${ordersWithSeq}`);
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
