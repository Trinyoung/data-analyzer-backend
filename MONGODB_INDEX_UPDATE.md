# MongoDB 索引更新指南

## 问题描述
同一时间和同一门店不同平台的数据无法导入成功，需要更新唯一索引。

## 解决步骤

### 1. 查看当前所有索引
```javascript
db.getCollection("store_daily_metrics").getIndexes()
```

### 2. 删除所有旧的唯一索引
```javascript
// 删除可能存在的旧索引（根据实际索引名称调整）
db.getCollection("store_daily_metrics").dropIndex("storeId_1_date_1_platform_1")
db.getCollection("store_daily_metrics").dropIndex("date_1_platform_1")
db.getCollection("store_daily_metrics").dropIndex("date_1_storeId_1_platform_1")

// 或者删除所有索引（除了 _id）
db.getCollection("store_daily_metrics").getIndexes().forEach(function(index) {
  if (index.name !== "_id_") {
    db.getCollection("store_daily_metrics").dropIndex(index.name);
  }
});
```

### 3. 创建新的唯一索引（日期 + 门店ID + 平台）
```javascript
db.getCollection("store_daily_metrics").createIndex(
  { date: 1, storeId: 1, platform: 1 },
  { 
    unique: true, 
    name: "date_1_storeId_1_platform_1",
    background: true  // 后台创建，不阻塞其他操作
  }
)
```

### 4. 验证索引创建成功
```javascript
// 查看索引
db.getCollection("store_daily_metrics").getIndexes()

// 应该看到类似这样的索引：
// {
//   "v": 2,
//   "key": { "date": 1, "storeId": 1, "platform": 1 },
//   "name": "date_1_storeId_1_platform_1",
//   "unique": true
// }
```

### 5. 测试数据导入
```javascript
// 测试：同一门店、同一日期、不同平台应该可以同时存在
db.getCollection("store_daily_metrics").insertMany([
  {
    storeId: "STORE001",
    date: ISODate("2025-11-15T00:00:00.000Z"),
    platform: "美团",
    storeName: "测试门店",
    revenue: 1000
  },
  {
    storeId: "STORE001",
    date: ISODate("2025-11-15T00:00:00.000Z"),
    platform: "饿了么",
    storeName: "测试门店",
    revenue: 2000
  }
])

// 如果成功插入两条记录，说明索引正确
```

## 注意事项

1. **索引字段顺序**：虽然 MongoDB 中索引字段顺序不影响唯一性约束，但为了保持一致，我们使用 `{ date: 1, storeId: 1, platform: 1 }`

2. **数据覆盖**：代码中使用 `findOneAndUpdate` 配合 `upsert: true`，如果存在相同 `date + storeId + platform` 的记录，新数据会覆盖老数据

3. **平台值**：确保 platform 字段的值是：`'美团'`、`'饿了么'`、`'京东'`、`'线下'`（中文），不能是其他值

4. **日期格式**：确保 date 字段是 Date 类型，且使用 UTC 时区

## 如果仍然无法导入

检查以下几点：

1. **检查 platform 字段值**：
```javascript
// 查看现有数据的 platform 字段值
db.getCollection("store_daily_metrics").distinct("platform")
```

2. **检查是否有重复数据**：
```javascript
// 查找违反唯一索引的数据
db.getCollection("store_daily_metrics").aggregate([
  {
    $group: {
      _id: { date: "$date", storeId: "$storeId", platform: "$platform" },
      count: { $sum: 1 },
      ids: { $push: "$_id" }
    }
  },
  {
    $match: { count: { $gt: 1 } }
  }
])
```

3. **检查日期格式**：
```javascript
// 查看日期字段的格式
db.getCollection("store_daily_metrics").findOne({}, { date: 1 })
```

