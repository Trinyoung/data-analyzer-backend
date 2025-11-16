# MongoDB 查询示例

## 问题分析

在 MongoDB shell 中，`Date()` 函数的使用方式不正确。应该使用 `ISODate()` 或 `new Date()`。

## 正确的查询方式

### 方式 1：使用 ISODate（推荐）

```javascript
db.getCollection("store_daily_metrics").find({
    storeId: '26595393',
    date: {
        $gte: ISODate('2025-11-07T00:00:00.000Z'),
        $lte: ISODate('2025-11-12T23:59:59.999Z')
    }
})
```

### 方式 2：使用 new Date()

```javascript
db.getCollection("store_daily_metrics").find({
    storeId: '26595393',
    date: {
        $gte: new Date('2025-11-07T00:00:00.000Z'),
        $lte: new Date('2025-11-12T23:59:59.999Z')
    }
})
```

### 方式 3：使用日期字符串匹配（避免时区问题，最可靠）

由于导入时可能使用本地时区创建日期，使用日期字符串匹配更可靠：

```javascript
// 先查看实际存储的日期格式
db.getCollection("store_daily_metrics").find({
    storeId: '26595393'
}).limit(1).pretty()

// 使用聚合查询，通过日期字符串匹配
db.getCollection("store_daily_metrics").aggregate([
    {
        $match: {
            storeId: '26595393'
        }
    },
    {
        $addFields: {
            dateStr: {
                $dateToString: { format: '%Y-%m-%d', date: '$date' }
            }
        }
    },
    {
        $match: {
            dateStr: {
                $gte: '2025-11-07',
                $lte: '2025-11-12'
            }
        }
    }
])
```

### 方式 4：查看所有数据，确认日期格式

```javascript
// 查看该门店的所有数据
db.getCollection("store_daily_metrics").find({
    storeId: '26595393'
}).sort({ date: 1 }).pretty()

// 查看日期字段的实际值
db.getCollection("store_daily_metrics").find({
    storeId: '26595393'
}, {
    storeId: 1,
    storeName: 1,
    date: 1,
    platform: 1,
    revenue: 1
}).sort({ date: 1 })
```

## 常见问题

### 1. 时区问题

如果导入时使用 `new Date('2025-11-07')`（不带时区），会根据本地时区创建日期。
- 在中国（UTC+8），`new Date('2025-11-07')` 实际是 `2025-11-07T00:00:00+08:00`
- 存储到 MongoDB 时会转换为 UTC：`2025-11-06T16:00:00.000Z`

**解决方案**：使用日期字符串匹配（方式 3）

### 2. 日期范围查询

如果要查询 2025-11-07 到 2025-11-12 的数据，需要考虑时区偏移：

```javascript
// 如果数据是按本地时区存储的，需要扩大查询范围
db.getCollection("store_daily_metrics").find({
    storeId: '26595393',
    date: {
        $gte: ISODate('2025-11-06T16:00:00.000Z'),  // 考虑时区偏移
        $lte: ISODate('2025-11-12T15:59:59.999Z')
    }
})
```

### 3. 最简单的查询方式

```javascript
// 直接查询该门店的所有数据
db.getCollection("store_daily_metrics").find({
    storeId: '26595393'
})

// 然后在前端或应用层过滤日期
```

## 推荐的查询方式

**最可靠的方式**：使用聚合查询进行日期字符串匹配

```javascript
db.getCollection("store_daily_metrics").aggregate([
    {
        $match: {
            storeId: '26595393'
        }
    },
    {
        $addFields: {
            dateStr: {
                $dateToString: { format: '%Y-%m-%d', date: '$date' }
            }
        }
    },
    {
        $match: {
            dateStr: {
                $gte: '2025-11-07',
                $lte: '2025-11-12'
            }
        }
    },
    {
        $sort: { date: 1 }
    }
])
```

这样可以避免所有时区问题，直接通过日期字符串进行匹配。
