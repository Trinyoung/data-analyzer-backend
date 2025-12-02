# 删除旧索引命令

## 问题
错误信息显示存在旧索引 `storeId_1_date_1`，这个索引只包含 `storeId` 和 `date`，没有 `platform`，导致不同平台的数据无法同时存在。

## 解决步骤

### 1. 查看所有索引
```javascript
db.getCollection("store_daily_metrics").getIndexes()
```

### 2. 删除旧的唯一索引（必须执行）
```javascript
// 删除 storeId_1_date_1 索引（这是导致问题的旧索引）
db.getCollection("store_daily_metrics").dropIndex("storeId_1_date_1")

// 删除其他可能存在的旧索引
db.getCollection("store_daily_metrics").dropIndex("storeId_1_date_1_platform_1")
db.getCollection("store_daily_metrics").dropIndex("date_1_platform_1")
```

### 3. 创建新的唯一索引（日期 + 门店ID + 平台）
```javascript
db.getCollection("store_daily_metrics").createIndex(
  { date: 1, storeId: 1, platform: 1 },
  { 
    unique: true, 
    name: "date_1_storeId_1_platform_1"
  }
)
```

### 4. 验证索引
```javascript
// 应该只看到两个索引：
// 1. _id_ (默认索引)
// 2. date_1_storeId_1_platform_1 (唯一索引)
db.getCollection("store_daily_metrics").getIndexes()
```

### 5. 测试导入
导入后，同一门店、同一日期、不同平台的数据应该可以同时存在。

