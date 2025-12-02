# rawData 字段使用说明

## 概述

`store-daily-metric.schema.ts` 中的 `rawData` 字段用于存储导入时的完整原始数据。由于不同平台（美团、饿了么、京东）的数据格式和字段数量不同，我们采用**核心字段 + rawData** 的方案：

- **核心字段**：映射到 Schema 的字段中，便于查询和分析
- **rawData**：保存完整的原始数据，包含所有详细字段

## 饿了么 rawData 包含的字段

饿了么 Excel 文件包含 100+ 个字段，除了已映射到 Schema 的核心字段外，以下详细数据都保存在 `rawData` 中：

### 订单相关

- `无效订单`
- `商户原因无效订单数`

### 收入明细

- `收入`
- `商品销售额`
- `打包费`
- `其他营业额`

### 支出明细

- `支出`
- `活动补贴`
- `代金券补贴`
- `配送费补贴`
- `智能满减补贴`
- `智能满减服务费`
- `履约技术服务费`
- `退单费用`
- `其他支出`

### 用户行为数据

- `曝光人数`、`新客曝光人数`、`老客曝光人数`
- `进店人数`、`新客进店人数`、`老客进店人数`
- `进店转化率`、`新客进店转化率`、`老客进店转化率`
- `下单转化率`、`新客下单转化率`、`老客下单转化率`
- `曝光次数`、`进店次数`、`下单次数`

### 活动相关

- `参与活动数`
- `活动订单数`
- `活动订单占比`
- `满减活动订单数`
- `超会活动订单数`
- `配送活动订单数`
- `投入产出比`
- `活动总补贴`
- `饿了么补贴`
- `代理商补贴`
- `商家活动成本（不含满减活动）`
- `营销力度（含满减活动）`
- `营销力度（不含满减活动）`

### 复购数据

- `近7日复购人数`、`近7日复购率`
- `近30日复购人数`、`近30日复购率`

### 商品数据

- `上架商品数`
- `有交易商品数`
- `库存不足商品数`
- `新上架商品数`
- `活动商品数`

### 服务质量

- `差评订单数`
- `投诉订单数`
- `出餐超时订单数`
- `单均出餐时长`
- `拒单数`
- `商责退单数`
- `商责取消率`
- `商责退单率`
- `自配送配送信息未上报订单数`
- `自配送送达超时订单数`
- `单均取餐时长`

### 营业数据

- `营业时长`
- `高峰期营业时长`
- `异常关店时长`

## 如何使用 rawData

### 1. 查询时访问 rawData

```typescript
// 在 Service 中
const metrics = await this.storeDailyMetricModel
  .find({ storeId: 'xxx' })
  .exec();

metrics.forEach((metric) => {
  // 访问原始数据
  const exposureCount = metric.rawData?.['曝光人数'];
  const conversionRate = metric.rawData?.['进店转化率'];
  const activityOrders = metric.rawData?.['活动订单数'];
  // ... 等等
});
```

### 2. 在聚合查询中使用 rawData

```typescript
// 使用 MongoDB 聚合查询 rawData 中的字段
const pipeline = [
  {
    $match: { storeId: 'xxx', platform: '饿了么' },
  },
  {
    $project: {
      date: 1,
      revenue: 1,
      validOrders: 1,
      // 从 rawData 中提取字段
      exposureCount: { $ifNull: ['$rawData.曝光人数', 0] },
      conversionRate: { $ifNull: ['$rawData.进店转化率', 0] },
      activityOrders: { $ifNull: ['$rawData.活动订单数', 0] },
    },
  },
];
```

### 3. 前端使用

```javascript
// 前端获取数据后，可以访问 rawData
const response = await fetch('/store/metrics/daily?storeId=xxx');
const data = await response.json();

data.forEach((item) => {
  // 访问核心字段
  console.log(item.revenue, item.validOrders);

  // 访问详细字段（如果存在）
  if (item.rawData) {
    console.log('曝光人数:', item.rawData['曝光人数']);
    console.log('进店转化率:', item.rawData['进店转化率']);
    console.log('活动订单数:', item.rawData['活动订单数']);
  }
});
```

## 注意事项

1. **字段名称**：rawData 中的字段名称与 Excel 文件中的列名完全一致（中文）
2. **数据类型**：rawData 中的数据类型可能与 Schema 字段不同，使用时需要注意类型转换
3. **空值处理**：某些字段可能为空，访问时需要使用可选链操作符 `?.` 或 `$ifNull`
4. **平台差异**：不同平台的 rawData 字段可能不同，访问前需要检查平台类型

## 扩展建议

如果需要频繁查询 rawData 中的某些字段，可以考虑：

1. **添加虚拟字段**：在 Schema 中添加虚拟字段，从 rawData 中提取
2. **添加计算字段**：在 Service 中添加方法，从 rawData 中提取并计算
3. **创建索引**：如果某个 rawData 字段经常用于查询，可以考虑将其提升为 Schema 字段
