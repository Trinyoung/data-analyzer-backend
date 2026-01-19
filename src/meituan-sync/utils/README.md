# 美团订单数据解析工具

这个工具用于解析从美团 API 获取的订单数据，将 `commonInfo` 和 `orderInfo` 字符串解析为完整的 JSON 对象。

## 功能

- 解析单个订单数据
- 批量解析订单数据
- 提取订单关键信息（订单ID、时间、门店、金额等）

## 使用方法

### 1. 在代码中使用

```typescript
import {
  parseMeituanOrder,
  parseMeituanOrders,
  extractOrderKeyInfo,
} from './utils/meituan-order-parser.util';

// 解析单个订单
const rawOrder = {
  businessType: 1,
  commonInfo:
    '{"order_time":1767790732,"wm_order_id_view":"2001940933654949455",...}',
  orderInfo: '{"unifiedOrderInfo":{...}}',
};

const parsedOrder = parseMeituanOrder(rawOrder);
const keyInfo = extractOrderKeyInfo(parsedOrder);

// 批量解析
const rawOrders = [order1, order2, order3];
const { success, failed } = parseMeituanOrders(rawOrders);
```

### 2. 通过 API 使用

#### 解析单个订单

```bash
POST /meituan-sync/parse-order
Content-Type: application/json

{
  "businessType": 1,
  "commonInfo": "{\"order_time\":1767790732,\"wm_order_id_view\":\"2001940933654949455\",...}",
  "orderInfo": "{\"unifiedOrderInfo\":{...}}"
}
```

响应示例：

```json
{
  "success": true,
  "message": "订单数据解析成功",
  "data": {
    "parsed": {
      "businessType": 1,
      "commonInfo": { ... },
      "orderInfo": { ... },
      "parsed": {
        "commonInfo": { ... },
        "orderInfo": { ... }
      }
    },
    "keyInfo": {
      "orderId": "2001940933654949455",
      "orderTime": "2025-01-07T20:58:52.000Z",
      "storeId": "26595393",
      "storeName": "渝拌川重庆凉拌菜（湖滨花园店）",
      "status": "8",
      "amount": 19.63,
      "actualAmount": 24.8,
      "expectedIncome": 19.63
    }
  }
}
```

#### 批量解析订单

```bash
POST /meituan-sync/parse-orders
Content-Type: application/json

{
  "orders": [
    {
      "businessType": 1,
      "commonInfo": "...",
      "orderInfo": "..."
    },
    {
      "businessType": 1,
      "commonInfo": "...",
      "orderInfo": "..."
    }
  ]
}
```

## 数据格式说明

### 输入格式

原始订单数据包含以下字段：

- `businessType`: 业务类型（数字）
- `commonInfo`: 订单通用信息（JSON 字符串或对象）
- `orderInfo`: 订单详细信息（JSON 字符串或对象）

### 输出格式

解析后的订单数据包含：

- `businessType`: 业务类型
- `commonInfo`: 解析后的通用信息对象
- `orderInfo`: 解析后的订单信息对象
- `parsed`: 包含解析后的 `commonInfo` 和 `orderInfo`

### 关键信息提取

`extractOrderKeyInfo` 函数从解析后的订单中提取以下关键信息：

- `orderId`: 订单ID
- `orderTime`: 订单时间
- `storeId`: 门店ID
- `storeName`: 门店名称
- `status`: 订单状态
- `amount`: 订单金额
- `actualAmount`: 实付金额
- `expectedIncome`: 预计收入

## 错误处理

如果解析失败，函数会抛出错误，包含详细的错误信息。批量解析时，失败的订单会被收集到 `failed` 数组中，不会影响其他订单的解析。

## 示例数据

参考你提供的订单数据格式：

```json
{
  "businessType": 1,
  "commonInfo": "{\"confirmTime\":1767790761,\"delivery_btime\":0,...}",
  "orderInfo": "{\"unifiedOrderInfo\":{\"groupBuyingVo\":{...},...}}"
}
```

解析后，`commonInfo` 和 `orderInfo` 会被解析为完整的 JSON 对象，方便后续处理。
