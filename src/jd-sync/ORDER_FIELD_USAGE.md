# 京东订单数据字段使用说明

## ⚠️ 重要说明

**本文档已根据真实的京东订单数据更新！**

京东订单的真实数据结构与最初理解有较大差异：

- ✅ 数据结构更丰富：包含 `basicVo`、`feeVo`、`productVo`、`deliveryVo`、`userVo`、`statisticsVo`、`overviewVo` 等多个对象
- ✅ 字段数量更多：40+个可提取字段（vs 最初理解的16个）
- ⚠️ 时间格式特殊：时间以字符串形式出现（如"01-12 20:58"），需要解析
- ✅ 金额格式统一：所有金额带¥符号（如"¥14.78"），需要解析
- ✅ 包含完整的配送时间轴、商品列表、用户信息等

## 概述

京东订单数据集合 `jd_orders` 用于存储从京东商家后台同步的订单数据。使用配置化的curl命令方案获取订单数据。

**数据特点**：

- 📊 字段丰富：40+个可提取字段
- 💰 金额详细：预计收入、佣金、配送费、打包费、补贴等
- ⏰ 时间完整：下单、接单、取餐、送达等完整时间轴
- 🍔 商品详细：包含商品列表、价格、数量、规格等
- 🚴 配送详细：骑手信息、配送标签、配送时间轴

## 数据库集合

### 集合名称

`jd_orders`

### Schema 文件

`src/jd-sync/schemas/jd-order.schema.ts`

## 保存的字段

### 1. 基础信息字段（6个）

- `orderId`: **订单ID**（唯一标识，从 `basicVo.orderId` 或 `basicVo.jdOrderId` 提取）
- `orderNo`: **订单序号**（门店内订单号，如"8号单"，从 `basicVo.orderNo` 提取）
- `storeId`: 门店ID（从 `basicVo.stationNo` 提取）
- `storeName`: 门店名称（从 `overviewVo.orderDescList` 解析）
- `status`: 订单状态文本（从 `basicVo.orderStatusText` 提取）
- `statusCode`: 订单状态码（从 `basicVo.orderStatus` 提取，如90000）

### 2. 时间字段（5个）⭐ 重要

- `orderDate`: **订单日期**（从 `overviewVo.orderDescList` 或 `deliveryVo.deliverList` 解析下单时间）
- `createTime`: **下单时间**（从配送时间轴的"商家已接单"时间提取）
- `deliveryTime`: **送达时间**（从 `deliveryVo.deliverList` 找"骑手已送达"）
- `pickupTime`: **取餐时间**（从 `deliveryVo.deliverList` 找"骑手已取餐"）
- `acceptTime`: **接单时间**（从 `deliveryVo.deliverList` 找"商家已接单"）

### 3. 金额字段（7个）⭐ 关键

- `estimatedIncome`: **预计收入**（商家实际到手金额，从 `feeVo.estimatedAmount` 或 `statisticsVo.amount` 提取）
- `discountedPrice`: **商品优惠后金额**（从 `feeVo.discountedPrice` 提取，如"¥19.30"）
- `deliveryFee`: **配送服务费**（从 `feeVo.feeDetailVoList` 找"配送服务费"，如"-¥3.30"）
- `commission`: **佣金**（从 `feeVo.feeDetailVoList` 找"佣金"，如"-¥1.22"）
- `packagingFee`: **打包费**（从 `productVo.skuFeeVoList` 找"打包费"）
- `merchantDiscount`: **商家对顾客的活动补贴**（从 `productVo.skuFeeVoList` 提取）
- `actualAmount`: **顾客实付金额**（从 `feeVo.actualPaymentBubble` 或通过计算得出）

### 4. 商品信息字段（2个）

- `products`: **商品列表**（从 `productVo.skuVoList` 提取，包含商品名称、价格、数量、小计）
  ```typescript
  {
    name: string;        // 商品名称
    price: string;       // 单价，如"¥46.80"
    count: string;       // 数量，如"x1"
    totalCount: string;  // 小计，如"¥46.80"
    skuCostumeProperty?: string; // 规格属性（如口味选项）
  }[]
  ```
- `productStatistics`: **商品统计**（如"3种商品，共3件"，从 `statisticsVo.productStatistics` 提取）

### 5. 配送信息字段（4个）

- `deliveryTag`: **配送标签**（如"达达专送"，从 `deliveryVo.deliverTag` 提取）
- `riderName`: **骑手姓名**（从 `deliveryVo.deliverManName` 提取）
- `riderPhone`: **骑手电话**（从 `deliveryVo.deliverManPhone` 提取）
- `deliveryTimeline`: **配送时间轴**（从 `deliveryVo.deliverList` 提取完整配送过程）
  ```typescript
  {
    time: string; // 时间，如"01-12 21:10"
    desc: string; // 描述，如"骑手已送达"
  }
  [];
  ```

### 6. 用户信息字段（3个）

- `userName`: **顾客姓名**（从 `userVo.userName` 提取）
- `userPhone`: **顾客电话**（从 `userVo.lastDigit` 提取，如"手机尾号0822"）
- `userAddress`: **配送地址**（从 `userVo.appAddress` 提取）
- `distance`: **配送距离**（从 `userVo.distance` 提取，如"距离2.86km"）

### 7. 数据对象字段（6个）

- `basicVo`: **基础信息对象**（保存完整的 basicVo 对象）
- `feeVo`: **费用信息对象**（保存完整的 feeVo 对象，包含收入、佣金、配送费等）
- `productVo`: **商品信息对象**（保存完整的 productVo 对象，包含商品列表和费用）
- `deliveryVo`: **配送信息对象**（保存完整的 deliveryVo 对象，包含骑手和配送时间轴）
- `userVo`: **用户信息对象**（保存完整的 userVo 对象）
- `orderData`: **完整订单JSON**（保存原始API返回的完整订单数据，用于备份和调试）

### 8. 其他信息字段（2个）

- `userRemark`: **顾客备注**（从 `statisticsVo.userRemark` 提取）
- `tablewareCount`: **餐具数量**（从 `statisticsVo.tablewareCount` 提取）

### 9. 同步信息（2个）

- `syncConfigId`: 同步配置ID（记录使用哪个配置同步的）
- `syncedAt`: 同步时间（记录数据同步到数据库的时间）

## 数据来源

### API接口

根据配置的curl命令，通常为：

```
POST https://jd.api.com/order/query
```

### 请求体示例

```json
{
  "orderStartTimeBegin": "2026-01-12",
  "orderStartTimeEnd": "2026-01-12",
  "pageNo": 1,
  "pageSize": 100
}
```

### 响应数据结构示例

```json
{
  "result": {
    "orderPage": {
      "resultList": [
        {
          "basicVo": {
            "orderId": "3376429003348309",
            "jdOrderId": "3376429003348309",
            "orderNo": "8",
            "orderStatusText": "用户已收餐",
            "orderStatus": 90000,
            "stationNo": "15863649",
            "orgCode": "475060"
          },
          "userVo": {
            "userName": "胡",
            "lastDigit": "手机尾号0822",
            "distance": "距离2.86km",
            "appAddress": "江苏苏州市昆山市巴城镇龙辰紫园-西门门卫"
          },
          "deliveryVo": {
            "title": "骑手已送达",
            "deliverManName": "袁飞",
            "deliverManPhone": "17612044242",
            "deliverTag": "达达专送",
            "deliverList": [
              { "time": "01-12 21:10", "desc": "骑手已送达" },
              { "time": "01-12 21:04", "desc": "骑手已取餐" },
              { "time": "01-12 21:02", "desc": "骑手已到店" },
              { "time": "01-12 21:00", "desc": "骑手已接单" },
              { "time": "01-12 20:58", "desc": "商家已接单" }
            ]
          },
          "feeVo": {
            "discountedPrice": "¥19.30",
            "estimatedAmount": "¥14.78",
            "feeDetailVoList": [
              {
                "name": "佣金",
                "totalCount": { "text": "-¥1.22" }
              },
              {
                "name": "配送服务费",
                "totalCount": { "text": "-¥3.30" }
              }
            ]
          },
          "productVo": {
            "skuVoList": [
              {
                "name": "一起拌·猪头肉40g+猪耳朵40g+大红肠40g+随机素拼+米饭 1人份",
                "price": { "text": "¥46.80" },
                "count": { "text": "x1" },
                "totalCount": { "text": "¥46.80" }
              },
              {
                "name": "【米饭 米饭 米饭】 1碗",
                "price": { "text": "¥3.00" },
                "count": { "text": "x1" },
                "totalCount": { "text": "¥3.00" }
              }
            ],
            "skuFeeVoList": [
              {
                "name": "打包费",
                "totalCount": { "text": "¥2.00" }
              },
              {
                "name": "商家对顾客的活动补贴",
                "totalCount": { "text": "-¥32.50" }
              }
            ]
          },
          "statisticsVo": {
            "userRemark": "【JD3376429003348309】",
            "productStatistics": "3种商品，共3件",
            "amount": "¥14.78",
            "amountDesc": "预计收入",
            "tablewareCount": "商家按餐量提供"
          },
          "overviewVo": {
            "orderDescList": [
              "所属门店：苏州市 渝拌川重庆凉拌菜（湖滨花园店）",
              "01-12 20:58下单",
              "订单编号：3376429003348309"
            ]
          }
        }
      ],
      "totalCount": 1,
      "pageNo": 1,
      "pageSize": 100
    }
  }
}
```

## 字段提取逻辑

### 订单ID提取优先级

1. `basicVo.orderId` ✅ 推荐
2. `basicVo.jdOrderId` ✅ 推荐（与orderId相同）
3. 从 `overviewVo.orderDescList` 解析订单编号

### 订单序号提取

- `basicVo.orderNo` - 门店内订单序号（如"8"表示8号单）

### 门店信息提取优先级

- **门店ID**:
  1. `basicVo.stationNo` ✅ 推荐（如"15863649"）
  2. `basicVo.orgCode`（组织代码）
- **门店名称**:
  1. 从 `overviewVo.orderDescList[0]` 解析 ✅ 推荐
     - 格式："所属门店：苏州市 渝拌川重庆凉拌菜（湖滨花园店）"
     - 提取"所属门店："后面的内容

### 订单时间提取逻辑 ⭐ 关键改进

真实数据中**没有直接的时间戳字段**，需要从以下位置解析：

#### 1. 下单时间（orderDate/createTime）

**优先级**:

1. 从 `overviewVo.orderDescList[1]` 解析 ✅ 最准确
   - 格式："01-12 20:58下单"
   - 解析为：2026-01-12 20:58:00
2. 从 `deliveryVo.deliverList` 找"商家已接单"的时间
   - 格式：{ "time": "01-12 20:58", "desc": "商家已接单" }

#### 2. 配送时间轴（从 deliveryVo.deliverList 提取）

```typescript
// 配送时间轴数组
deliveryVo.deliverList.forEach((item) => {
  if (item.desc === '商家已接单') acceptTime = parseTime(item.time);
  if (item.desc === '骑手已接单') riderAcceptTime = parseTime(item.time);
  if (item.desc === '骑手已到店') arrivedTime = parseTime(item.time);
  if (item.desc === '骑手已取餐') pickupTime = parseTime(item.time);
  if (item.desc === '骑手已送达') deliveryTime = parseTime(item.time);
});

// 时间格式："01-12 21:10" -> 2026-01-12 21:10:00
```

#### 3. 时间解析函数示例

```typescript
function parseJdTime(timeStr: string): Date {
  // timeStr 格式："01-12 21:10"
  const year = new Date().getFullYear(); // 使用当前年份
  const [monthDay, time] = timeStr.split(' ');
  const [month, day] = monthDay.split('-');
  const [hour, minute] = time.split(':');

  return new Date(`${year}-${month}-${day} ${hour}:${minute}:00`);
}
```

### 订单状态提取

- **状态文本**: `basicVo.orderStatusText` ✅ 推荐（如"用户已收餐"）
- **状态码**: `basicVo.orderStatus`（如90000）

### 金额信息提取逻辑 ⭐ 核心

真实数据中金额在 `feeVo`、`productVo`、`statisticsVo` 中：

#### 1. 预计收入（商家实际到手）

```typescript
feeVo.estimatedAmount; // "¥14.78" ✅ 推荐
// 或
statisticsVo.amount; // "¥14.78"
```

#### 2. 商品优惠后金额

```typescript
feeVo.discountedPrice; // "¥19.30"
```

#### 3. 佣金和配送费

```typescript
// 从 feeVo.feeDetailVoList 提取
feeVo.feeDetailVoList.forEach((item) => {
  if (item.name === '佣金') {
    commission = item.totalCount.text; // "-¥1.22"
  }
  if (item.name === '配送服务费') {
    deliveryFee = item.totalCount.text; // "-¥3.30"
  }
});
```

#### 4. 打包费和商家补贴

```typescript
// 从 productVo.skuFeeVoList 提取
productVo.skuFeeVoList.forEach((item) => {
  if (item.name === '打包费') {
    packagingFee = item.totalCount.text; // "¥2.00"
  }
  if (item.name === '商家对顾客的活动补贴') {
    merchantDiscount = item.totalCount.text; // "-¥32.50"
  }
});
```

#### 5. 金额字符串解析

```typescript
// 京东金额格式："¥14.78" 或 "-¥1.22"
function parseAmount(amountStr: string): number {
  // 移除 ¥ 符号，转换为数字
  return parseFloat(amountStr.replace('¥', '').replace('￥', ''));
}
```

### 商品信息提取

#### 商品列表（从 productVo.skuVoList）

```typescript
productVo.skuVoList.map((sku) => ({
  name: sku.name, // 商品名称
  price: sku.price.text, // 单价 "¥46.80"
  count: sku.count.text, // 数量 "x1"
  totalCount: sku.totalCount.text, // 小计 "¥46.80"
  property: sku.skuCostumeProperty, // 规格属性（可选）
}));
```

#### 商品统计

```typescript
statisticsVo.productStatistics; // "3种商品，共3件"
```

### 配送信息提取

```typescript
// 骑手信息
deliveryVo.deliverManName; // "袁飞"
deliveryVo.deliverManPhone; // "17612044242"
deliveryVo.deliverTag; // "达达专送"

// 配送时间轴
deliveryVo.deliverList; // 完整的配送过程数组
```

### 用户信息提取

```typescript
userVo.userName; // "胡"
userVo.lastDigit; // "手机尾号0822"
userVo.appAddress; // 完整地址
userVo.distance; // "距离2.86km"
```

### 其他信息提取

```typescript
statisticsVo.userRemark; // 顾客备注
statisticsVo.tablewareCount; // 餐具数量
```

## 使用方法

### 1. 配置curl命令

```bash
# 通过API配置
curl -X POST http://localhost:3000/jd-sync/config \
  -H "Content-Type: application/json" \
  -d '{
    "name": "default",
    "curlCommand": "curl '\'https://jd.api.com/order/query...\'' ..."
  }'
```

### 2. 在 Service 中使用

```typescript
import { JdSyncService } from './services/jd-sync.service';

// 同步指定日期的订单
const result = await this.jdSyncService.syncOrderByDate(
  '2026-01-12', // 日期
  'default', // 配置名称
);

console.log(`成功: ${result.success}, 消息: ${result.message}`);

// 同步今天的订单
await this.jdSyncService.syncTodayOrders('default');

// 重试失败的任务
await this.jdSyncService.retryFailedTasks('default');
```

### 3. 查询示例

```typescript
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { JdOrder, JdOrderDocument } from './schemas/jd-order.schema';

// 注入模型
constructor(
  @InjectModel(JdOrder.name)
  private jdOrderModel: Model<JdOrderDocument>
) {}

// 查询某个门店的订单
const orders = await this.jdOrderModel
  .find({ storeId: '100001' })
  .sort({ orderDate: -1 })
  .limit(10)
  .exec();

// 查询某个时间段的订单
const orders = await this.jdOrderModel
  .find({
    orderDate: {
      $gte: new Date('2026-01-01'),
      $lt: new Date('2026-01-31')
    }
  })
  .exec();

// 统计某个门店的收入
const result = await this.jdOrderModel.aggregate([
  { $match: { storeId: '100001' } },
  {
    $group: {
      _id: null,
      totalAmount: { $sum: '$actualAmount' },
      totalOrders: { $sum: 1 },
      avgAmount: { $avg: '$actualAmount' }
    }
  }
]);

// 按日期统计订单数量和金额
const dailyStats = await this.jdOrderModel.aggregate([
  {
    $group: {
      _id: {
        $dateToString: { format: '%Y-%m-%d', date: '$orderDate' }
      },
      count: { $sum: 1 },
      totalAmount: { $sum: '$actualAmount' },
      avgAmount: { $avg: '$actualAmount' }
    }
  },
  { $sort: { _id: -1 } }
]);

// 查询某个状态的订单
const completedOrders = await this.jdOrderModel
  .find({ status: '已完成' })
  .exec();
```

### 4. 访问完整订单数据

```typescript
// 获取订单的完整原始数据
const order = await this.jdOrderModel.findOne({ orderId: '1234567890' });

// 访问basicVo对象
const basicVo = order.basicVo;
const orderTime = basicVo?.orderTime;
const stationName = basicVo?.stationName;

// 访问chargeInfo对象
const chargeInfo = order.chargeInfo;
const orderAmount = chargeInfo?.orderAmount;
const payAmount = chargeInfo?.payAmount;

// 访问完整的订单数据
const fullOrderData = order.orderData;
```

## 索引

已创建以下索引以优化查询性能：

1. `orderId`: **唯一索引**（防止重复，加速查询）
2. `orderDate`: 单字段索引（按日期查询）
3. `storeId`: 单字段索引（按门店查询）
4. `{ storeId: 1, orderDate: -1 }`: 复合索引（推荐，用于门店+时间的组合查询）

## 数据同步流程

### Curl配置方案

```
1. 配置curl命令（通过API）
   ↓
2. 解析curl命令提取URL、headers、参数
   ↓
3. 构建axios请求配置
   ↓
4. 发送HTTP请求到京东API
   ↓
5. 解析响应数据（支持分页）
   ↓
6. 提取订单字段
   ↓
7. 保存到数据库（去重）
```

### 分页处理

- 自动检测总页数和总数量
- 循环获取所有分页数据
- 合并所有页的订单
- 最终一次性保存

### 去重机制

- 使用 `orderId` 作为唯一标识
- 保存前先检查订单是否已存在
- 已存在的订单直接跳过，不更新

### 失败重试

- 失败的同步任务会记录到 `jd_failed_tasks` 集合
- 包含失败日期、错误信息、重试次数
- 定时任务会自动重试失败的任务
- 最多重试5次

## 注意事项

### 1. Curl命令配置

- 必须先配置curl命令才能同步
- curl命令中的日期参数会被自动替换
- 支持JSON格式的请求体（--data-raw）
- Headers会被自动解析和应用

### 2. 时区处理

- 时间字段支持多种格式（时间戳、ISO字符串等）
- 存储时转换为 Date 对象（UTC）
- 查询时注意时区转换

### 3. 金额精度

- 所有金额字段使用 Number 类型
- 建议保留两位小数
- 计算时注意浮点数精度问题

### 4. 数据完整性

- `orderId` 和 `orderDate` 是必填字段
- 其他字段都有默认值或可选
- `basicVo`、`chargeInfo`、`orderData` 保存完整对象数据

### 5. 日期准确性问题 ⚠️

当前已添加详细的调试日志，如果发现orderDate不准确：

- 检查日志中的 `=== 第一条订单完整数据结构 ===`
- 查看 `订单 xxx 使用时间字段: xxx`
- 根据实际字段名调整提取优先级

### 6. 性能优化

- 使用索引加速查询
- 大量数据查询时使用分页
- 复杂统计使用聚合管道
- 必要时可以创建额外的复合索引

## 与其他平台订单的对比

| 特性         | 京东                                                              | 美团              | 饿了么             |
| ------------ | ----------------------------------------------------------------- | ----------------- | ------------------ |
| 数据获取方式 | curl配置                                                          | curl配置          | Playwright自动化   |
| 字段数量     | **40+个**（基础6+时间5+金额7+商品2+配送4+用户3+其他2+对象6）      | 50+个             | 12个               |
| 数据结构     | 详细字段+多个对象（basicVo/feeVo/productVo等）                    | 详细字段提取      | 扁平化存储         |
| 金额字段     | **7个**（预计收入、商品优惠后、配送费、佣金、打包费、补贴、实付） | 11个              | 3个                |
| 时间字段     | **5个**（下单、送达、取餐、接单、配送时间轴）                     | 12个              | 2个                |
| 商品信息     | ✅ 独立字段（商品列表+统计）                                      | ✅ 独立字段       | ❌ 仅在orderData中 |
| 配送信息     | ✅ 独立字段（骑手+时间轴）                                        | ✅ 独立字段       | ❌ 仅在orderData中 |
| 用户信息     | ✅ 独立字段（姓名+电话+地址+距离）                                | ✅ 独立字段       | ❌ 仅在orderData中 |
| 分页支持     | ✅ 自动处理                                                       | ✅ 自动处理       | ✅ 自动处理        |
| 失败重试     | ✅ 支持                                                           | ✅ 支持           | ❌ 暂无            |
| 时间解析难度 | ⚠️ 中等（需要解析字符串）                                         | ✅ 简单（时间戳） | ✅ 简单（时间戳）  |

## API接口

### 配置管理

```bash
# 更新配置
POST /jd-sync/config
Body: { "name": "default", "curlCommand": "..." }

# 获取配置
GET /jd-sync/config?name=default
```

### 同步任务

```bash
# 手动同步指定日期
POST /jd-sync/sync?date=2026-01-12&configName=default

# 获取失败任务
GET /jd-sync/failed-tasks?configName=default

# 重试失败任务
POST /jd-sync/retry-failed?configName=default
```

### 工具接口

```bash
# 生成curl命令（用于测试）
GET /jd-sync/generate-curl?name=default&date=2026-01-12
```

## 数据提取实现建议

### 1. 创建详情表 ⭐ 推荐

参考美团的双表设计，创建 `jd_order_details` 精简表：

```typescript
@Schema({ collection: 'jd_order_details' })
export class JdOrderDetail {
  // 基础信息（6个）
  orderId: string;
  orderNo: string;
  storeId: string;
  storeName: string;
  status: string;
  statusCode: number;

  // 时间信息（5个）
  orderDate: Date; // 下单时间
  acceptTime: Date; // 接单时间
  pickupTime: Date; // 取餐时间
  deliveryTime: Date; // 送达时间

  // 金额信息（7个）
  estimatedIncome: number; // 预计收入 ⭐ 核心
  discountedPrice: number; // 商品优惠后金额
  deliveryFee: number; // 配送费
  commission: number; // 佣金
  packagingFee: number; // 打包费
  merchantDiscount: number; // 商家补贴
  actualAmount: number; // 顾客实付

  // 商品信息（2个）
  products: Array<{
    name: string;
    price: number;
    count: number;
    totalCount: number;
  }>;
  productStatistics: string; // "3种商品，共3件"

  // 配送信息（4个）
  deliveryTag: string; // "达达专送"
  riderName: string;
  riderPhone: string;
  deliveryTimeline: Array<{
    time: Date;
    desc: string;
  }>;

  // 用户信息（4个）
  userName: string;
  userPhone: string;
  userAddress: string;
  distance: string; // "距离2.86km"

  // 其他（2个）
  userRemark: string;
  tablewareCount: string;

  // 同步信息
  syncConfigId: string;
  syncedAt: Date;
}
```

### 2. 实现字段提取服务

创建 `convertToJdOrderDetail` 函数：

```typescript
function convertToJdOrderDetail(order: any): JdOrderDetail {
  const {
    basicVo,
    feeVo,
    productVo,
    deliveryVo,
    userVo,
    statisticsVo,
    overviewVo,
  } = order;

  // 解析下单时间
  const orderDateStr = overviewVo.orderDescList[1]; // "01-12 20:58下单"
  const orderDate = parseJdTimeFromDesc(orderDateStr);

  // 解析门店名称
  const storeNameStr = overviewVo.orderDescList[0]; // "所属门店：..."
  const storeName = storeNameStr.replace('所属门店：', '').trim();

  // 解析配送时间轴
  const timeline = parseDeliveryTimeline(deliveryVo.deliverList);

  // 解析金额
  const estimatedIncome = parseAmount(feeVo.estimatedAmount);
  const discountedPrice = parseAmount(feeVo.discountedPrice);

  // 提取佣金和配送费
  const { commission, deliveryFee } = parseFeeDetails(feeVo.feeDetailVoList);

  // 提取打包费和补贴
  const { packagingFee, merchantDiscount } = parseSkuFees(
    productVo.skuFeeVoList,
  );

  // 解析商品列表
  const products = parseProducts(productVo.skuVoList);

  return {
    orderId: basicVo.orderId,
    orderNo: basicVo.orderNo,
    storeId: basicVo.stationNo,
    storeName,
    status: basicVo.orderStatusText,
    statusCode: basicVo.orderStatus,

    orderDate,
    acceptTime: timeline.acceptTime,
    pickupTime: timeline.pickupTime,
    deliveryTime: timeline.deliveryTime,

    estimatedIncome,
    discountedPrice,
    deliveryFee,
    commission,
    packagingFee,
    merchantDiscount,
    actualAmount: 0, // 需要从其他地方计算

    products,
    productStatistics: statisticsVo.productStatistics,

    deliveryTag: deliveryVo.deliverTag,
    riderName: deliveryVo.deliverManName,
    riderPhone: deliveryVo.deliverManPhone,
    deliveryTimeline: deliveryVo.deliverList,

    userName: userVo.userName,
    userPhone: userVo.lastDigit,
    userAddress: userVo.appAddress,
    distance: userVo.distance,

    userRemark: statisticsVo.userRemark,
    tablewareCount: statisticsVo.tablewareCount,

    syncConfigId: configId,
    syncedAt: new Date(),
  };
}
```

### 3. 增加索引

建议创建以下索引：

```typescript
// 订单详情表索引
{ orderId: 1 }                          // 唯一索引
{ storeId: 1, orderDate: -1 }          // 复合索引：门店+时间
{ orderDate: -1 }                       // 时间索引
{ statusCode: 1 }                       // 状态索引
{ estimatedIncome: -1 }                 // 收入排序
{ syncedAt: -1 }                        // 同步时间
```

### 4. 优化时间解析

创建统一的时间解析工具：

```typescript
// 解析京东时间格式："01-12 20:58"
function parseJdTime(timeStr: string, year?: number): Date {
  const currentYear = year || new Date().getFullYear();
  const [monthDay, time] = timeStr.split(' ');
  const [month, day] = monthDay.split('-');
  const [hour, minute] = time.split(':');

  return new Date(
    `${currentYear}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${hour}:${minute}:00`,
  );
}

// 从描述中解析时间："01-12 20:58下单"
function parseJdTimeFromDesc(desc: string): Date {
  const match = desc.match(/(\d{2}-\d{2}\s+\d{2}:\d{2})/);
  if (match) {
    return parseJdTime(match[1]);
  }
  return new Date();
}

// 解析配送时间轴
function parseDeliveryTimeline(deliverList: any[]): {
  acceptTime?: Date;
  pickupTime?: Date;
  deliveryTime?: Date;
} {
  const result = {};
  deliverList.forEach((item) => {
    const time = parseJdTime(item.time);
    if (item.desc === '商家已接单') result.acceptTime = time;
    if (item.desc === '骑手已取餐') result.pickupTime = time;
    if (item.desc === '骑手已送达') result.deliveryTime = time;
  });
  return result;
}
```

### 5. 金额解析工具

```typescript
// 解析京东金额格式："¥14.78" 或 "-¥1.22"
function parseAmount(amountStr: string): number {
  if (!amountStr) return 0;
  const cleaned = amountStr.replace(/[¥￥]/g, '').trim();
  return parseFloat(cleaned) || 0;
}

// 提取费用明细
function parseFeeDetails(feeDetailVoList: any[]): {
  commission: number;
  deliveryFee: number;
} {
  let commission = 0;
  let deliveryFee = 0;

  feeDetailVoList?.forEach((item) => {
    const amount = Math.abs(parseAmount(item.totalCount?.text));
    if (item.name === '佣金') commission = amount;
    if (item.name === '配送服务费') deliveryFee = amount;
  });

  return { commission, deliveryFee };
}
```

## 推荐使用场景

### 当前模型已支持 ✅

由于京东订单数据结构丰富，当前模型已经可以支持：

- ✅ **订单基础查询**：订单ID、状态、门店等
- ✅ **时间维度分析**：下单时间、配送时长、出餐时长等
- ✅ **金额统计分析**：
  - 预计收入统计
  - 佣金和配送费分析
  - 商家补贴统计
  - 打包费统计
- ✅ **商品销售分析**：
  - 商品销量排行
  - 商品价格分析
  - 套餐组合分析
- ✅ **配送效率统计**：
  - 配送时长分析
  - 骑手效率分析
  - 配送距离分析
- ✅ **用户行为分析**：
  - 用户分布
  - 配送距离分布
  - 订单备注分析

### 建议创建详情表后使用 ⭐ 更优

创建 `jd_order_details` 精简表后，查询性能会更好：

- 📊 **复杂报表生成**：多维度数据透视
- 📈 **实时数据监控**：门店运营看板
- 🎯 **精准营销分析**：用户画像、商品推荐
- 💹 **财务对账**：收入、佣金、配送费明细
- 📱 **移动端展示**：快速加载订单列表

### 查询示例

#### 1. 分析商家实际收入

```typescript
const result = await this.jdOrderModel.aggregate([
  {
    $project: {
      date: { $dateToString: { format: '%Y-%m-%d', date: '$orderDate' } },
      estimatedIncome: {
        $toDouble: {
          $substr: ['$feeVo.estimatedAmount', 1, -1], // "¥14.78" -> 14.78
        },
      },
    },
  },
  {
    $group: {
      _id: '$date',
      totalIncome: { $sum: '$estimatedIncome' },
      orderCount: { $sum: 1 },
    },
  },
  { $sort: { _id: -1 } },
]);
```

#### 2. 分析配送时长

```typescript
// 需要先解析 deliveryVo.deliverList
// 计算从"商家已接单"到"骑手已送达"的时长
```

#### 3. 商品销量统计

```typescript
// 需要先展开 productVo.skuVoList
const result = await this.jdOrderModel.aggregate([
  { $unwind: '$productVo.skuVoList' },
  {
    $group: {
      _id: '$productVo.skuVoList.name',
      totalSales: {
        $sum: {
          $toInt: {
            $substr: ['$productVo.skuVoList.count.text', 1, -1], // "x1" -> 1
          },
        },
      },
    },
  },
  { $sort: { totalSales: -1 } },
  { $limit: 10 },
]);
```

## 相关文件

- Schema: `src/jd-sync/schemas/jd-order.schema.ts`
- Service: `src/jd-sync/services/jd-sync.service.ts`
- SSE Service: `src/jd-sync/services/sse.service.ts`
- Scheduler: `src/jd-sync/services/sync-scheduler.service.ts`
- Controller: `src/jd-sync/jd-sync.controller.ts`
- Module: `src/jd-sync/jd-sync.module.ts`
- 调试文档: `京东订单日期问题诊断.md`

## 定时任务

### 当前配置

- 执行时间：每天 22:00
- Cron表达式：`0 22 * * *`
- 执行内容：同步当天订单 + 重试失败任务

### 修改执行时间

可以通过修改 `src/jd-sync/services/sync-scheduler.service.ts` 中的 `@Cron()` 装饰器：

```typescript
// 每天22点执行
@Cron('0 22 * * *')

// 每30秒执行（开发测试）
@Cron('*/30 * * * * *')

// 每小时执行
@Cron('0 * * * *')
```

## 附录：核心字段快速对照表

用户要求收集的10个核心字段与数据源对照：

| 序号 | 字段名称           | 数据源路径                               | 格式示例                                               | 解析说明                   |
| ---- | ------------------ | ---------------------------------------- | ------------------------------------------------------ | -------------------------- |
| 1    | **预计收入**       | `feeVo.estimatedAmount`                  | "¥14.78"                                               | 需要去除¥符号转数字        |
| 2    | **下单时间**       | `overviewVo.orderDescList[1]`            | "01-12 20:58下单"                                      | 解析为 2026-01-12 20:58:00 |
| 3    | **送达时间**       | `deliveryVo.deliverList` 找"骑手已送达"  | { time: "01-12 21:10", desc: "骑手已送达" }            | 解析time字段               |
| 4    | **取餐时间**       | `deliveryVo.deliverList` 找"骑手已取餐"  | { time: "01-12 21:04", desc: "骑手已取餐" }            | 解析time字段               |
| 5    | **商品列表**       | `productVo.skuVoList`                    | 见下方详细说明                                         | 数组，包含名称、价格、数量 |
| 6    | **商品优惠后价格** | `feeVo.discountedPrice`                  | "¥19.30"                                               | 需要去除¥符号转数字        |
| 7    | **配送费**         | `feeVo.feeDetailVoList` 找"配送服务费"   | { name: "配送服务费", totalCount: { text: "-¥3.30" } } | 提取totalCount.text        |
| 8    | **佣金**           | `feeVo.feeDetailVoList` 找"佣金"         | { name: "佣金", totalCount: { text: "-¥1.22" } }       | 提取totalCount.text        |
| 9    | **订单编号**       | `basicVo.orderId` 或 `basicVo.jdOrderId` | "3376429003348309"                                     | 直接使用                   |
| 10   | **商品数量**       | `statisticsVo.productStatistics`         | "3种商品，共3件"                                       | 直接使用或解析             |

### 商品列表（第5项）详细结构

```typescript
productVo.skuVoList: [
  {
    name: "一起拌·猪头肉40g+猪耳朵40g+大红肠40g+随机素拼+米饭 1人份",
    price: { text: "¥46.80" },      // 单价
    count: { text: "x1" },          // 数量
    totalCount: { text: "¥46.80" }, // 小计
    skuCostumeProperty: "[麻度]:特麻;[辣度]:特辣;..." // 规格属性（可选）
  },
  // ... 更多商品
]
```

### 额外有价值的字段

除了用户要求的10个字段外，以下字段也很有价值：

| 字段     | 数据源                                            | 说明                        |
| -------- | ------------------------------------------------- | --------------------------- |
| 打包费   | `productVo.skuFeeVoList` 找"打包费"               | 商家收入的一部分            |
| 商家补贴 | `productVo.skuFeeVoList` 找"商家对顾客的活动补贴" | 商家营销成本                |
| 门店名称 | `overviewVo.orderDescList[0]`                     | 解析"所属门店：..."后的内容 |
| 门店ID   | `basicVo.stationNo`                               | 用于门店维度统计            |
| 订单序号 | `basicVo.orderNo`                                 | 门店内订单号（如"8号单"）   |
| 骑手姓名 | `deliveryVo.deliverManName`                       | 配送分析                    |
| 配送标签 | `deliveryVo.deliverTag`                           | 配送方式（如"达达专送"）    |
| 顾客姓名 | `userVo.userName`                                 | 用户分析                    |
| 配送距离 | `userVo.distance`                                 | 距离分析                    |
| 顾客备注 | `statisticsVo.userRemark`                         | 特殊需求分析                |

---

**文档版本**: v2.0（根据真实数据更新）  
**最后更新**: 2026-01-12  
**数据来源**: 真实京东订单数据  
**维护者**: Data Analyzer Backend Team
