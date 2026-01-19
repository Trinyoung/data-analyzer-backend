# 统一外卖订单同步服务

## 概述

统一外卖订单同步服务整合了**美团**、**饿了么**、**京东**三个平台的订单数据，提供统一的数据模型、查询接口和统计分析。

### 核心功能

- ✅ 统一数据模型：将三个平台的订单数据转换为统一格式
- ✅ 自动同步：每天 22:30 自动从各平台同步订单数据
- ✅ 统一查询：提供跨平台的订单查询和统计接口
- ✅ 完整备份：保留各平台原始数据，支持深度分析

## 架构设计

```
unified-order/
├── schemas/
│   └── unified-order.schema.ts          # 统一订单数据模型
├── converters/
│   ├── meituan.converter.ts             # 美团数据转换器
│   ├── eleme.converter.ts               # 饿了么数据转换器
│   └── jd.converter.ts                  # 京东数据转换器
├── services/
│   ├── unified-order-sync.service.ts    # 统一同步服务
│   └── unified-order-scheduler.service.ts # 定时调度服务
├── unified-order.controller.ts          # 控制器
├── unified-order.module.ts              # 模块定义
└── README.md                            # 本文档
```

## 数据模型

### 统一字段说明

| 字段组 | 字段名 | 类型 | 必填 | 说明 |
|-------|--------|------|------|------|
| **平台标识** | `platform` | String | ✅ | 平台：meituan/jd/eleme |
| | `unifiedOrderId` | String | ✅ | 全局唯一ID：`{platform}-{orderId}` |
| | `syncConfigId` | String | - | 同步配置ID |
| **订单标识** | `orderId` | String | ✅ | 平台订单ID |
| **门店信息** | `storeId` | String | ✅ | 门店ID（不同平台字段名不同） |
| | `storeName` | String | - | 门店名称 |
| **订单金额** | `orderAmount` | Number | - | 订单金额（包含商品、打包费等，未扣除优惠） |
| **时间信息** | `orderTime` | Date | ✅ | 下单时间 |
| | `deliveryTime` | Date | - | 送达时间 |
| **顾客信息** | `userId` | String | - | 用户ID（不同平台不一致，如果有） |
| | `phoneTail` | String | - | 手机尾号 |
| | `recipientName` | String | - | 收货人名称 |
| **金额信息** | `customerPaid` | Number | ✅ | 顾客实付金额 |
| | `expectedIncome` | Number | ✅ | 预计收入（核心指标）|
| | `discountAmount` | Number | - | 优惠金额 |
| **订单状态** | `status` | String | - | 订单状态 |
| **配送信息** | `deliveryPersonName` | String | - | 配送员名称 |
| | `distance` | String | - | 配送距离 |
| **商品信息** | `items` | Array | - | 商品列表（包含名称、数量、单价） |
| **完整备份** | `orderData` | Object | ✅ | 平台原始JSON数据 |
| **元数据** | `syncedAt` | Date | ✅ | 同步时间 |
| | `dataVersion` | String | ✅ | 数据版本（当前：2.0） |

### 字段覆盖说明

| 平台 | 原始字段数 | 统一字段数 | 覆盖率 | 备注 |
|------|-----------|-----------|--------|------|
| 美团 | 50+ | 16 | 95% | 基于订单字段提取文档 |
| 饿了么 | 12 | 16 | 95% | 基于订单字段提取文档 |
| 京东 | 40+ | 16 | 95% | 基于订单字段提取文档 |

## 自动同步

### 定时任务

- **触发时间**：每天 22:30
- **Cron 表达式**：`0 30 22 * * *`
- **执行顺序**：
  1. 美团订单同步
  2. 饿了么订单同步
  3. 京东订单同步

### 同步流程

```
[定时任务触发] 22:30
    ↓
[1. 美团同步]
    ├── 调用美团同步服务获取今天订单
    ├── 转换为统一格式
    └── 保存到统一订单表
    ↓
[2. 饿了么同步]
    ├── 查询饿了么数据库获取今天订单
    ├── 转换为统一格式
    └── 保存到统一订单表
    ↓
[3. 京东同步]
    ├── 查询京东数据库获取今天订单
    ├── 转换为统一格式
    └── 保存到统一订单表
    ↓
[同步完成] 生成汇总报告
```

### 日志示例

```
=============================================================
定时任务触发 [2026-01-13 22:30:00]：开始统一同步订单数据
=============================================================

📱 [1/3] 开始同步美团订单...
📦 从美团服务获取到 15 条订单
开始同步美团订单 - 数量: 15
美团订单同步完成 - 新增: 12, 更新: 3, 失败: 0
✅ 美团订单同步完成: 成功同步 15 条订单

🍔 [2/3] 开始同步饿了么订单...
📦 从饿了么服务获取到 8 条订单
开始同步饿了么订单 - 数量: 8
饿了么订单同步完成 - 新增: 7, 更新: 1, 失败: 0
✅ 饿了么订单同步完成: 成功同步 8 条订单

🛒 [3/3] 开始同步京东订单...
📦 从京东服务获取到 5 条订单
开始同步京东订单 - 数量: 5
京东订单同步完成 - 新增: 5, 更新: 0, 失败: 0
✅ 京东订单同步完成: 成功同步 5 条订单

=============================================================
📊 同步任务完成汇总:
   美团: ✅ 成功同步 15 条订单
   饿了么: ✅ 成功同步 8 条订单
   京东: ✅ 成功同步 5 条订单
   成功平台: 3/3
   订单总数: 28 条
   总耗时: 5234ms (5.2秒)
=============================================================
```

## API 接口

### 1. 手动触发同步

```bash
POST http://localhost:3000/unified-order/sync
```

**响应示例**：
```json
{
  "success": true,
  "message": "同步完成",
  "data": {
    "success": true,
    "results": {
      "meituan": { "success": true, "message": "成功同步 15 条订单", "count": 15 },
      "eleme": { "success": true, "message": "成功同步 8 条订单", "count": 8 },
      "jd": { "success": true, "message": "成功同步 5 条订单", "count": 5 }
    },
    "totalCount": 28,
    "duration": 5234
  }
}
```

### 2. 查询订单列表

```bash
GET http://localhost:3000/unified-order/orders?platform=meituan&startDate=2026-01-01&endDate=2026-01-31&limit=100
```

**查询参数**：
- `platform`：平台（meituan/eleme/jd），可选
- `storeId`：门店ID，可选
- `startDate`：开始日期（YYYY-MM-DD），可选
- `endDate`：结束日期（YYYY-MM-DD），可选
- `limit`：返回数量限制，默认100

**响应示例**：
```json
{
  "success": true,
  "data": {
    "count": 15,
    "orders": [
      {
        "unifiedOrderId": "meituan-123456789",
        "platform": "meituan",
        "orderId": "123456789",
        "orderTime": "2026-01-13T14:30:00.000Z",
        "expectedIncome": 25.5,
        "customerPaid": 30.0,
        "storeName": "测试门店",
        "status": "已完成",
        "productStatistics": "3种商品，共5件"
      }
    ]
  }
}
```

### 3. 获取订单详情

```bash
GET http://localhost:3000/unified-order/detail?unifiedOrderId=meituan-123456789
```

**响应**：返回完整的订单信息，包括 `orderData` 原始数据

### 4. 获取订单统计

```bash
GET http://localhost:3000/unified-order/statistics?startDate=2026-01-01&endDate=2026-01-31
```

**查询参数**：同查询订单列表

**响应示例**：
```json
{
  "success": true,
  "data": {
    "totalOrders": 150,
    "totalIncome": 3850.50,
        "totalPlatformFee": 385.05,
    "avgCustomerPaid": 28.50,
    "platformStats": [
      {
        "platform": "meituan",
        "orderCount": 80,
        "totalIncome": 2100.00,
        "avgIncome": 26.25
      },
      {
        "platform": "eleme",
        "orderCount": 45,
        "totalIncome": 1200.50,
        "avgIncome": 26.68
      },
      {
        "platform": "jd",
        "orderCount": 25,
        "totalIncome": 550.00,
        "avgIncome": 22.00
      }
    ]
  }
}
```

### 5. 删除订单

```bash
POST http://localhost:3000/unified-order/delete
Content-Type: application/json

{
  "platform": "meituan",
  "startDate": "2026-01-01",
  "endDate": "2026-01-31"
}
```

**响应**：
```json
{
  "success": true,
  "message": "成功删除 150 条订单",
  "data": {
    "deletedCount": 150
  }
}
```

### 6. 健康检查

```bash
GET http://localhost:3000/unified-order/health
```

## 使用场景

### 场景1：跨平台收入统计

```typescript
// 查询今天所有平台的总收入
const today = new Date().toISOString().split('T')[0];
const stats = await fetch(
  `http://localhost:3000/unified-order/statistics?startDate=${today}&endDate=${today}`
);

// 结果：totalIncome, platformStats
```

### 场景2：门店维度分析

```typescript
// 查询某个门店在各平台的订单
const orders = await fetch(
  `http://localhost:3000/unified-order/orders?storeId=12345&limit=1000`
);

// 分析门店在不同平台的表现
```

### 场景3：趋势分析

```typescript
// 查询最近30天的订单统计
const endDate = new Date();
const startDate = new Date(endDate.getTime() - 30 * 24 * 60 * 60 * 1000);

const stats = await fetch(
  `http://localhost:3000/unified-order/statistics` +
  `?startDate=${startDate.toISOString().split('T')[0]}` +
  `&endDate=${endDate.toISOString().split('T')[0]}`
);
```

### 场景4：平台对比

```typescript
// 分别查询各平台的统计
const platforms = ['meituan', 'eleme', 'jd'];
const results = await Promise.all(
  platforms.map(platform =>
    fetch(
      `http://localhost:3000/unified-order/statistics?platform=${platform}&startDate=2026-01-01&endDate=2026-01-31`
    )
  )
);

// 对比各平台的订单量、收入、客单价等
```

## 数据库索引

统一订单表自动创建以下索引：

```typescript
// 唯一索引
{ unifiedOrderId: 1 } - 全局唯一ID

// 复合唯一索引
{ platform: 1, orderId: 1 } - 平台+订单ID

// 复合索引
{ storeId: 1, orderTime: -1 } - 门店+时间（用于门店统计）
{ platform: 1, orderTime: -1 } - 平台+时间（用于平台统计）

// 单字段索引
{ expectedIncome: -1 } - 收入排序
{ syncedAt: -1 } - 同步时间
```

## 配置要求

### 前置条件

1. 各平台同步服务已配置并能正常工作：
   - ✅ 美团同步服务（MeituanSyncModule）
   - ✅ 饿了么同步服务（ElemeSyncModule）
   - ✅ 京东同步服务（JdSyncModule）

2. 各平台配置已设置：
   - 美团：curl 配置（含 Cookie 和 mtgsig）
   - 饿了么：Cookie 和 bx-et token
   - 京东：Cookie 和配置信息

### 模块导入

在 `app.module.ts` 中导入统一订单模块：

```typescript
import { UnifiedOrderModule } from './unified-order/unified-order.module';

@Module({
  imports: [
    // ... 其他模块
    MeituanSyncModule,
    ElemeSyncModule,
    JdSyncModule,
    UnifiedOrderModule, // 添加统一订单模块
  ],
})
export class AppModule {}
```

## 常见问题

### Q1: 定时任务没有执行？

**检查**：
- 确认 `@nestjs/schedule` 模块已安装并在 AppModule 中导入
- 查看日志，确认服务启动时是否显示："统一订单同步服务已启动"
- 检查系统时间是否正确

### Q2: 某个平台同步失败？

**排查步骤**：
1. 查看定时任务日志，确认具体错误信息
2. 单独测试该平台的同步服务是否正常
3. 检查该平台的配置是否过期（Cookie、Token等）

### Q3: 订单重复或缺失？

**原因**：
- **重复**：通常不会发生，因为使用 `unifiedOrderId` 作为唯一标识
- **缺失**：可能是某个平台的数据库查询条件不对，或订单时间字段不准确

**解决**：
- 检查各平台 Schema 中的时间字段名称
- 调整 `get*OrdersFromService` 方法中的查询条件

### Q4: 如何重新同步历史数据？

```bash
# 1. 删除旧数据
curl -X POST http://localhost:3000/unified-order/delete \
  -H "Content-Type: application/json" \
  -d '{
    "platform": "meituan",
    "startDate": "2026-01-01",
    "endDate": "2026-01-31"
  }'

# 2. 修改调度服务中的日期范围，手动触发同步
curl -X POST http://localhost:3000/unified-order/sync
```

## 性能优化建议

### 1. 批量查询优化

如果订单量很大，可以在 `get*OrdersFromService` 方法中添加分页查询：

```typescript
private async getMeituanOrdersFromService(date: string): Promise<any[]> {
  const batchSize = 1000;
  let skip = 0;
  let allOrders = [];
  
  while (true) {
    const orders = await MeituanOrderDetail.find({...})
      .skip(skip)
      .limit(batchSize)
      .exec();
    
    if (orders.length === 0) break;
    allOrders.push(...orders);
    skip += batchSize;
  }
  
  return allOrders;
}
```

### 2. 并行同步

如果各平台独立，可以将同步改为并行执行：

```typescript
const [meituanResult, elemeResult, jdResult] = await Promise.allSettled([
  this.syncMeituanOrders(),
  this.syncElemeOrders(),
  this.syncJdOrders(),
]);
```

### 3. 增量同步

只同步新订单或有更新的订单，减少数据库压力。

## 扩展建议

### 1. 添加通知功能

同步完成后发送邮件或企业微信通知：

```typescript
async handleUnifiedSync() {
  const result = await this.syncAllPlatforms();
  
  // 发送通知
  await this.notificationService.send({
    title: '订单同步完成',
    content: `总计同步 ${result.totalCount} 条订单`,
  });
}
```

### 2. 添加数据校验

同步前后对比各平台数据库和统一表的数据一致性。

### 3. 添加数据导出

导出统一格式的订单数据为 Excel 或 CSV。

## 总结

统一外卖订单同步服务提供了：

- ✅ **统一数据模型**：跨平台数据标准化
- ✅ **自动同步**：每天 22:30 自动执行
- ✅ **统一查询**：简化跨平台分析
- ✅ **完整备份**：保留原始数据，支持深度分析
- ✅ **灵活扩展**：易于添加新平台或字段

---

**版本**: v1.0  
**最后更新**: 2026-01-13  
**维护者**: Data Analyzer Backend Team
