const mongoose = require('mongoose');

// 连接MongoDB
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/data-analyzer';

async function fixMeituanSyncDate() {
  try {
    console.log('='.repeat(60));
    console.log('修复美团同步配置的 syncDate 字段');
    console.log('='.repeat(60));
    console.log();

    // 连接数据库
    console.log('正在连接数据库...');
    await mongoose.connect(MONGODB_URI);
    console.log('✅ 数据库连接成功\n');

    // 获取集合
    const MeituanSyncConfig = mongoose.connection.collection('meituan_sync_configs');
    
    // 查找所有没有 syncDate 字段的配置
    const configsWithoutSyncDate = await MeituanSyncConfig.find({
      syncDate: { $exists: false }
    }).toArray();

    if (configsWithoutSyncDate.length === 0) {
      console.log('✅ 没有需要修复的配置');
      return;
    }

    console.log(`找到 ${configsWithoutSyncDate.length} 个需要修复的配置\n`);

    const today = new Date().toISOString().split('T')[0];
    let successCount = 0;
    let failCount = 0;

    for (const config of configsWithoutSyncDate) {
      try {
        console.log(`处理配置: ${config.name || config._id}`);
        
        // 尝试从 bodyParams 提取日期
        let syncDate = null;
        
        if (config.bodyParams) {
          syncDate = config.bodyParams.startDate || config.bodyParams.endDate;
        }
        
        // 如果无法提取，使用今天的日期
        if (!syncDate) {
          syncDate = today;
          console.log(`  ⚠️  无法从 bodyParams 提取日期，使用默认日期: ${syncDate}`);
        } else {
          console.log(`  ✅ 从 bodyParams 提取到日期: ${syncDate}`);
        }

        // 更新配置
        const result = await MeituanSyncConfig.updateOne(
          { _id: config._id },
          { 
            $set: { 
              syncDate: syncDate,
              isActive: syncDate === today ? false : true // 使用默认日期的标记为未激活
            } 
          }
        );

        if (result.modifiedCount > 0) {
          console.log(`  ✅ 修复成功\n`);
          successCount++;
        } else {
          console.log(`  ⚠️  未修改（可能已存在）\n`);
        }
      } catch (error) {
        console.error(`  ❌ 修复失败: ${error.message}\n`);
        failCount++;
      }
    }

    console.log('='.repeat(60));
    console.log('修复完成');
    console.log(`成功: ${successCount} 个`);
    console.log(`失败: ${failCount} 个`);
    console.log('='.repeat(60));

    // 验证修复结果
    console.log('\n验证修复结果...');
    const remainingConfigs = await MeituanSyncConfig.find({
      syncDate: { $exists: false }
    }).toArray();

    if (remainingConfigs.length === 0) {
      console.log('✅ 所有配置都已修复');
    } else {
      console.log(`⚠️  还有 ${remainingConfigs.length} 个配置未修复`);
    }

  } catch (error) {
    console.error('\n❌ 修复失败:', error.message);
    console.error(error.stack);
  } finally {
    await mongoose.connection.close();
    console.log('\n数据库连接已关闭');
  }
}

// 运行修复
fixMeituanSyncDate().catch(console.error);
