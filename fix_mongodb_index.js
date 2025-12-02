// MongoDB 索引修复脚本
// 在 MongoDB shell 中执行

// 1. 查看当前所有索引
print('=== 当前所有索引 ===');
db.getCollection('store_daily_metrics')
  .getIndexes()
  .forEach(function (index) {
    print(JSON.stringify(index, null, 2));
  });

// 2. 删除所有旧的唯一索引
print('\n=== 删除旧索引 ===');
try {
  db.getCollection('store_daily_metrics').dropIndex(
    'storeId_1_date_1_platform_1',
  );
  print('已删除索引: storeId_1_date_1_platform_1');
} catch (e) {
  print('索引 storeId_1_date_1_platform_1 不存在或已删除');
}

try {
  db.getCollection('store_daily_metrics').dropIndex('date_1_platform_1');
  print('已删除索引: date_1_platform_1');
} catch (e) {
  print('索引 date_1_platform_1 不存在或已删除');
}

try {
  db.getCollection('store_daily_metrics').dropIndex(
    'date_1_storeId_1_platform_1',
  );
  print('已删除索引: date_1_storeId_1_platform_1');
} catch (e) {
  print('索引 date_1_storeId_1_platform_1 不存在或已删除');
}

// 3. 创建新的唯一索引（日期 + 门店ID + 平台）
print('\n=== 创建新索引 ===');
try {
  db.getCollection('store_daily_metrics').createIndex(
    { date: 1, storeId: 1, platform: 1 },
    {
      unique: true,
      name: 'date_1_storeId_1_platform_1',
      background: true,
    },
  );
  print('✓ 成功创建唯一索引: date_1_storeId_1_platform_1');
} catch (e) {
  print('✗ 创建索引失败: ' + e.message);
}

// 4. 验证索引
print('\n=== 验证索引 ===');
db.getCollection('store_daily_metrics')
  .getIndexes()
  .forEach(function (index) {
    if (index.name === 'date_1_storeId_1_platform_1') {
      print('✓ 索引创建成功:');
      print(JSON.stringify(index, null, 2));
    }
  });

// 5. 检查是否有违反唯一索引的数据
print('\n=== 检查重复数据 ===');
var duplicates = db
  .getCollection('store_daily_metrics')
  .aggregate([
    {
      $group: {
        _id: {
          date: '$date',
          storeId: '$storeId',
          platform: '$platform',
        },
        count: { $sum: 1 },
        ids: { $push: '$_id' },
      },
    },
    {
      $match: { count: { $gt: 1 } },
    },
  ])
  .toArray();

if (duplicates.length === 0) {
  print('✓ 没有发现重复数据');
} else {
  print('✗ 发现 ' + duplicates.length + ' 组重复数据:');
  duplicates.forEach(function (dup) {
    print(
      '  日期: ' +
        dup._id.date +
        ', 门店: ' +
        dup._id.storeId +
        ', 平台: ' +
        dup._id.platform +
        ', 数量: ' +
        dup.count,
    );
  });
}

// 6. 检查 platform 字段值
print('\n=== 检查 platform 字段值 ===');
var platforms = db.getCollection('store_daily_metrics').distinct('platform');
print('现有的 platform 值: ' + platforms.join(', '));

// 7. 测试插入（可选）
print('\n=== 测试插入（可选）===');
print('可以执行以下命令测试:');
print('db.getCollection("store_daily_metrics").insertOne({');
print('  storeId: "TEST001",');
print('  date: ISODate("2025-11-15T00:00:00.000Z"),');
print('  platform: "美团",');
print('  storeName: "测试门店"');
print('})');
print('');
print('db.getCollection("store_daily_metrics").insertOne({');
print('  storeId: "TEST001",');
print('  date: ISODate("2025-11-15T00:00:00.000Z"),');
print('  platform: "饿了么",');
print('  storeName: "测试门店"');
print('})');
print('');
print('如果两条都能插入成功，说明索引正确！');
