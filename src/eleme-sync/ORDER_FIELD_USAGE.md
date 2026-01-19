# 饿了么订单数据字段使用说明

## 概述

饿了么订单数据集合 `eleme_orders` 用于存储从饿了么商家后台同步的订单数据。目前使用 Playwright 自动化方案获取订单数据。

## 数据库集合

### 集合名称

`eleme_orders`

### Schema 文件

`src/eleme-sync/schemas/eleme-order.schema.ts`

## 保存的字段

### 1. 基础信息字段（5个）

- `orderId`: **订单ID**（唯一标识，从 `orderIdView.orderId` 提取）
- `storeId`: 门店ID（从 `shopId` 或 `metas.shopId` 提取）
- `storeName`: 门店名称
- `status`: 订单状态
- `daySeq`: 当日订单序号（如果有）

### 2. 时间字段（2个）

- `orderDate`: **订单日期**（从 `createTime`、`orderTime` 或同步日期提取）
- `syncedAt`: 同步时间（记录数据同步到数据库的时间）

### 3. 金额字段（3个）

- `amount`: **订单金额**（商家优惠后金额，从 `settlementInfo.subTotalFeeInfo.total` 提取）
- `actualAmount`: **实付金额**（顾客实际支付，从 `settlementInfo.customerPaidInfo.total` 提取）
- `expectedIncome`: 预计收入（从 `settlementInfo.expectedIncomeInfo.total` 提取）

### 4. 完整数据字段（1个）

- `orderData`: **完整订单JSON**（保存原始API返回的完整订单数据，用于备份和调试）

### 5. 同步信息（1个）

- `syncConfigId`: 同步配置ID（记录使用哪个配置同步的，如 'playwright'）

## 数据来源

### API接口

```
POST https://app-api.shop.ele.me/fulfill/weborder/queryAllOrders/
```

### 请求参数

```json
{
  "shopId": 527005321,
  "beginTime": "2026-01-12",
  "endTime": "2026-01-12",
  "pageSize": 100,
  "pageNo": 1,
  "ncp": "2.0.0"
}
```

### 响应数据结构示例

```json
{
  "orderIdView": {
    "orderId": "1234567890"
  },
  "shopId": 527005321,
  "shopName": "测试门店",
  "createTime": 1705046400000,
  "status": "完成",
  "settlementInfo": {
    "customerPaidInfo": {
      "total": 50.0
    },
    "subTotalFeeInfo": {
      "total": 45.0
    },
    "expectedIncomeInfo": {
      "total": 42.0
    }
  }
}
```

## 字段提取逻辑

### 订单ID提取优先级

1. `order.orderIdView.orderId` ✅ 推荐
2. `order.orderIdViewId`
3. `order.orderId`
4. `order.id`
5. `order.orderSn`

### 门店ID提取优先级

1. `order.shopId` ✅ 推荐
2. `order.metas.shopId`
3. `order.params.shopId`

### 订单时间提取优先级

1. `order.createTime` ✅ 推荐（毫秒时间戳）
2. `order.orderTime`
3. 同步日期（fallback）

### 订单状态提取优先级

1. `order.status`
2. `order.orderStatus`
3. `order.statusName`

### 金额信息提取

- **实付金额**: `order.settlementInfo.customerPaidInfo.total`
- **订单金额**: `order.settlementInfo.subTotalFeeInfo.total`
- **预计收入**: `order.settlementInfo.expectedIncomeInfo.total`

## 使用方法

### 1. 在 Service 中使用

```typescript
import { ElemePlaywrightSyncService } from './services/eleme-playwright-sync.service';

// 同步指定日期的订单
const result = await this.elemePlaywrightSyncService.syncOrderByDate(
  '2026-01-12', // 日期
  527005321, // 门店ID
  'playwright', // 配置ID
  'default', // 配置名称
);

console.log(
  `成功: ${result.data.savedCount}, 跳过: ${result.data.skippedCount}`,
);
```

### 2. 查询示例

```typescript
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ElemeOrder, ElemeOrderDocument } from './schemas/eleme-order.schema';

// 注入模型
constructor(
  @InjectModel(ElemeOrder.name)
  private elemeOrderModel: Model<ElemeOrderDocument>
) {}

// 查询某个门店的订单
const orders = await this.elemeOrderModel
  .find({ storeId: '527005321' })
  .sort({ orderDate: -1 })
  .limit(10)
  .exec();

// 查询某个时间段的订单
const orders = await this.elemeOrderModel
  .find({
    orderDate: {
      $gte: new Date('2026-01-01'),
      $lt: new Date('2026-01-31')
    }
  })
  .exec();

// 统计某个门店的收入
const result = await this.elemeOrderModel.aggregate([
  { $match: { storeId: '527005321' } },
  {
    $group: {
      _id: null,
      totalAmount: { $sum: '$actualAmount' },
      totalOrders: { $sum: 1 },
      avgAmount: { $avg: '$actualAmount' }
    }
  }
]);

// 按日期统计订单数量
const dailyStats = await this.elemeOrderModel.aggregate([
  {
    $group: {
      _id: {
        $dateToString: { format: '%Y-%m-%d', date: '$orderDate' }
      },
      count: { $sum: 1 },
      totalAmount: { $sum: '$actualAmount' }
    }
  },
  { $sort: { _id: -1 } }
]);
```

### 3. 访问完整订单数据

```typescript
// 获取订单的完整原始数据
const order = await this.elemeOrderModel.findOne({ orderId: '1234567890' });
const fullOrderData = order.orderData; // 完整的JSON数据

// 访问结算信息
const settlementInfo = fullOrderData.settlementInfo;
const customerPaid = settlementInfo?.customerPaidInfo?.total;
const expectedIncome = settlementInfo?.expectedIncomeInfo?.total;
```

## 索引

已创建以下索引以优化查询性能：

1. `orderId`: **唯一索引**（防止重复，加速查询）
2. `orderDate`: 单字段索引（按日期查询）
3. `storeId`: 单字段索引（按门店查询）
4. `{ storeId: 1, orderDate: -1 }`: 复合索引（推荐，用于门店+时间的组合查询）

## 数据同步流程

### Playwright 自动化方案

```
1. 初始化浏览器
   ↓
2. 读取Cookie配置（如果有）
   ↓
3. 创建浏览器上下文并注入Cookie
   ↓
4. 在浏览器环境中执行fetch请求
   ↓
5. 解析响应数据
   ↓
6. 提取订单字段
   ↓
7. 保存到数据库（去重）
```

### 去重机制

- 使用 `orderId` 作为唯一标识
- 保存前先检查订单是否已存在
- 已存在的订单直接跳过，不更新

### 错误处理

- 单个订单保存失败不影响其他订单
- 记录详细的错误日志
- 返回统计信息（成功、跳过、失败数量）

## 注意事项

### 1. 登录状态

- 需要有效的Cookie才能获取订单数据
- Cookie过期会导致请求被拦截
- 建议定期更新Cookie配置

### 2. 时区处理

- `createTime` 是毫秒时间戳，需要转换为 Date 对象
- 存储时使用 UTC 时间
- 查询时注意时区转换

### 3. 金额精度

- 所有金额字段使用 Number 类型
- 建议保留两位小数
- 计算时注意浮点数精度问题

### 4. 数据完整性

- `orderId` 和 `orderDate` 是必填字段
- 其他字段都有默认值或可选
- `orderData` 保存完整原始数据，永远不会丢失信息

### 5. 性能优化

- 使用索引加速查询
- 大量数据查询时使用分页
- 复杂统计使用聚合管道
- 必要时可以创建额外的复合索引

## 与美团订单的对比

| 特性         | 饿了么                          | 美团           |
| ------------ | ------------------------------- | -------------- |
| 数据获取方式 | Playwright自动化                | curl配置       |
| 字段数量     | 12个                            | 50个           |
| 数据结构     | 扁平化存储                      | 详细字段提取   |
| 金额字段     | 3个（实付、订单金额、预计收入） | 11个（多维度） |
| 时间字段     | 2个                             | 12个           |
| 商品信息     | 仅在orderData中                 | 独立字段       |
| 配送信息     | 仅在orderData中                 | 5个独立字段    |

## 未来优化建议

### 1. 扩展字段提取

可以参考美团订单模型，提取更多有用字段：

- 商品列表（products）
- 配送信息（rider、deliveryTime等）
- 优惠信息（discount、coupon等）
- 用户信息（recipientName、phone、address等）

### 2. 创建详情表

类似美团的 `meituan_order_details`，创建 `eleme_order_details` 精简表：

- 提取核心字段到单独字段
- 优化查询性能
- 便于统计分析

### 3. 增加索引

根据实际查询需求增加索引：

- `{ orderDate: 1, status: 1 }`: 按日期和状态查询
- `{ syncedAt: -1 }`: 按同步时间查询
- `{ actualAmount: -1 }`: 按金额排序

## 推荐使用场景

### 适合当前模型

- 订单基础查询
- 简单统计分析
- 数据备份和导出
- 调试和问题排查

### 建议扩展后使用

- 详细的订单报表
- 多维度数据分析
- 配送效率统计
- 商品销售分析

## 相关文件

- Schema: `src/eleme-sync/schemas/eleme-order.schema.ts`
- Service: `src/eleme-sync/services/eleme-playwright-sync.service.ts`
- Controller: `src/eleme-sync/eleme-sync.controller.ts`
- Module: `src/eleme-sync/eleme-sync.module.ts`
