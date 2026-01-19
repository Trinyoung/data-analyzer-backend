# 美团订单详情数据保存使用说明

## 概述

新增了一个精简的订单详情数据集合 `meituan_order_details`，只保留必要字段，方便查询和分析。

## 数据库集合

### 集合名称
`meituan_order_details`

### Schema 文件
`src/meituan-sync/schemas/meituan-order-detail.schema.ts`

## 保存的字段

### 1. 基础信息字段（6个）
- `orderId`: 订单ID (wm_order_id_view)
- `wmOrderId`: 订单号 (内部订单号)
- `storeId`: 门店ID
- `storeName`: 门店名称
- `orderStatus`: 订单状态
- `daySeq`: 订单序号

### 2. 时间字段（12个）
- `orderTime`: 下单时间
- `orderTimeFmt`: 下单时间格式化
- `confirmTime`: 商家接单时间
- `sendTime`: 商家发起配送时间
- `assignTime`: 骑手接单时间
- `foodDoneTime`: 出餐完成时间
- `foodDoneDuration`: 出餐用时
- `fetchTime`: 骑手取餐时间
- `deliveredTimeFmt`: 订单送达时间格式化
- `updateTime`: 订单更新时间
- `estimateArrivalTime`: 预计到达时间
- `estimateArrivalTimeFmt`: 预计到达时间格式化

### 3. 金额字段（11个）
- `expectedIncome`: 预计收入
- `customerPaid`: 顾客实付金额
- `discountedTotal`: 商品折后总价
- `deliveryFee`: 配送服务费
- `merchantDiscount`: 商家给顾客的订单优惠
- `deliverySubsidy`: 配送补贴
- `commission`: 佣金
- `packagingFee`: 打包费
- `foodAmount`: 商品金额
- `shippingFee`: 配送费
- `activityAmount`: 活动优惠金额

### 4. 商品信息字段（3个）
- `products`: 商品列表（数组，包含商品名称、价格、数量、折扣等）
- `foodKindsAndNum`: 商品种类和数量
- `remark`: 顾客备注

### 5. 配送信息字段（5个）
- `deliveryStatus`: 配送状态
- `riderInfo`: 配送员信息（嵌套对象，包含姓名、电话、角色、类型）
- `dispatchOrderId`: 配送订单ID
- `deliveryType`: 配送类型
- `deliveryTag`: 配送标签

### 6. 用户信息字段（5个）
- `userId`: 用户ID
- `recipientName`: 收货人姓名
- `recipientPhone`: 收货人电话
- `orderDistance`: 配送距离（米）
- `distanceText`: 配送距离文本

### 7. 其他字段（6个）
- `serverTime`: 服务器时间
- `payStatus`: 支付状态
- `payType`: 支付方式
- `shippingService`: 配送方式
- `isPreOrder`: 是否预订单
- `isSla`: 是否SLA订单

### 8. 同步信息（2个）
- `syncConfigId`: 同步配置ID
- `syncedAt`: 同步时间

## 使用方法

### 1. 在 Service 中使用

```typescript
import { MeituanSyncService } from './services/meituan-sync.service';

// 保存订单详情
const result = await this.meituanSyncService.saveOrderDetails(
  orders,      // 订单数据数组
  configId     // 配置ID
);

console.log(`成功: ${result.savedCount}, 跳过: ${result.skippedCount}, 失败: ${result.errorCount}`);
```

### 2. 集成到现有同步流程

在 `syncOrderByDate` 方法中，保存完整订单数据后，再保存精简订单详情：

```typescript
// 保存订单数据
await this.saveOrderData(orders, date, config._id.toString());

// 同时保存精简的订单详情
await this.saveOrderDetails(orders, config._id.toString());
```

### 3. 查询示例

```typescript
// 查询某个门店的订单
const orders = await this.meituanOrderDetailModel
  .find({ storeId: '26595393' })
  .sort({ orderTime: -1 })
  .limit(10)
  .exec();

// 查询某个时间段的订单
const orders = await this.meituanOrderDetailModel
  .find({
    orderTime: {
      $gte: new Date('2026-01-01'),
      $lt: new Date('2026-01-31')
    }
  })
  .exec();

// 统计某个门店的收入
const result = await this.meituanOrderDetailModel.aggregate([
  { $match: { storeId: '26595393' } },
  { $group: {
    _id: null,
    totalIncome: { $sum: '$expectedIncome' },
    totalOrders: { $sum: 1 }
  }}
]);
```

## 索引

已创建以下索引以优化查询性能：

1. `orderId`: 唯一索引（自动）
2. `{ storeId: 1, orderTime: -1 }`: 复合索引，用于按门店查询订单
3. `{ orderTime: -1 }`: 单字段索引，用于按时间查询
4. `{ syncedAt: -1 }`: 单字段索引，用于按同步时间查询

## 数据转换

数据转换由 `convertToOrderDetailModel` 函数完成，该函数：

1. 解析 `commonInfo` 和 `orderInfo`
2. 提取所有必要字段
3. 转换时间戳为 Date 对象
4. 格式化数据为数据库模型格式

## 注意事项

1. **去重机制**: 使用 `orderId` 作为唯一标识，已存在的订单会跳过
2. **错误处理**: 单个订单保存失败不影响其他订单
3. **日志记录**: 保存过程会记录详细日志，包括成功、跳过、失败的数量
4. **时间处理**: 所有时间戳都转换为 Date 对象（UTC）
5. **数据完整性**: 所有字段都有默认值，避免空值问题

## 与原订单集合的区别

| 特性 | meituan_orders | meituan_order_details |
|------|----------------|----------------------|
| 数据结构 | 保存完整的原始JSON | 只保存必要字段 |
| 查询性能 | 较慢 | 快速 |
| 存储空间 | 大 | 小 |
| 字段访问 | 需要深层访问 | 直接访问 |
| 适用场景 | 备份、调试 | 查询、统计、分析 |

## 推荐使用场景

使用 `meituan_order_details` 进行：
- 订单查询和列表展示
- 数据统计和报表生成
- 订单金额计算
- 配送信息查询
- 用户订单历史

使用 `meituan_orders` 进行：
- 数据备份
- 问题调试
- 完整数据导出
- 字段扩展和迁移
