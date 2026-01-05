# 订单查询API文档

## 概述

订单查询API支持多平台订单数据的查询和统计，支持按平台、时间段、周几、小时等维度进行筛选。

## API接口

### 1. 查询订单列表

**接口地址：** `GET /order/query`

**查询参数：**

| 参数 | 类型 | 必填 | 说明 | 示例 |
|------|------|------|------|------|
| platform | string | 否 | 平台筛选：`meituan` \| `eleme` \| `jd` \| `all`（全部） | `all` |
| startDate | string | 否 | 开始日期（YYYY-MM-DD） | `2026-01-01` |
| endDate | string | 否 | 结束日期（YYYY-MM-DD） | `2026-01-31` |
| dayOfWeek | number[] | 否 | 周几筛选（0=周日, 1=周一, ..., 6=周六），可传多个 | `3` 或 `3,4,5` |
| hours | number[] | 否 | 小时筛选（0-23），可传多个 | `10` 或 `10,11,12` |
| storeId | string | 否 | 门店ID筛选 | `15863649` |
| page | number | 否 | 页码（默认1） | `1` |
| pageSize | number | 否 | 每页数量（默认20，最大1000） | `20` |
| sortBy | string | 否 | 排序字段：`orderDate` \| `amount` \| `actualAmount`（默认orderDate） | `orderDate` |
| sortOrder | string | 否 | 排序方向：`asc` \| `desc`（默认desc） | `desc` |

**响应格式：**

```json
{
  "success": true,
  "data": {
    "orders": [
      {
        "orderId": "订单ID",
        "orderDate": "2026-01-04T10:30:00.000Z",
        "storeId": "门店ID",
        "storeName": "门店名称",
        "status": "订单状态",
        "amount": 100.00,
        "actualAmount": 95.00,
        "platform": "meituan",
        "orderData": { /* 完整订单数据 */ }
      }
    ],
    "pagination": {
      "page": 1,
      "pageSize": 20,
      "total": 100,
      "totalPages": 5,
      "platformCounts": {
        "meituan": 50,
        "eleme": 30,
        "jd": 20
      }
    },
    "filters": {
      "platform": "all",
      "startDate": "2026-01-01",
      "endDate": "2026-01-31",
      "dayOfWeek": [3],
      "hours": [10, 11, 12],
      "storeId": "15863649"
    }
  }
}
```

### 2. 订单统计

**接口地址：** `GET /order/stats`

**查询参数：**

| 参数 | 类型 | 必填 | 说明 | 示例 |
|------|------|------|------|------|
| platform | string | 否 | 平台筛选：`meituan` \| `eleme` \| `jd` \| `all`（全部） | `all` |
| startDate | string | 否 | 开始日期（YYYY-MM-DD） | `2026-01-01` |
| endDate | string | 否 | 结束日期（YYYY-MM-DD） | `2026-01-31` |
| statsType | string | 否 | 统计类型：`dayOfWeek` \| `hour` \| `date`（默认date） | `dayOfWeek` |
| dayOfWeek | number[] | 否 | 周几筛选（0=周日, 1=周一, ..., 6=周六），可传多个 | `3` 或 `3,4,5` |
| hours | number[] | 否 | 小时筛选（0-23），可传多个 | `10` 或 `10,11,12` |
| storeId | string | 否 | 门店ID筛选 | `15863649` |

**响应格式：**

```json
{
  "success": true,
  "data": {
    "statsType": "dayOfWeek",
    "stats": {
      "meituan": {
        "dayOfWeek": [
          {
            "day": 0,
            "dayName": "周日",
            "count": 10,
            "amount": 1000.00,
            "actualAmount": 950.00
          },
          {
            "day": 1,
            "dayName": "周一",
            "count": 20,
            "amount": 2000.00,
            "actualAmount": 1900.00
          }
        ]
      }
    },
    "summary": {
      "totalCount": 100,
      "totalAmount": 10000.00,
      "totalActualAmount": 9500.00,
      "platformCounts": {
        "meituan": {
          "count": 50,
          "amount": 5000.00,
          "actualAmount": 4750.00
        }
      }
    }
  }
}
```

## 使用示例

### 示例1：查询所有平台在2026年1月的订单

```bash
GET /order/query?startDate=2026-01-01&endDate=2026-01-31&platform=all
```

### 示例2：查询每周三的订单

```bash
GET /order/query?dayOfWeek=3&platform=all
```

**说明：** `dayOfWeek=3` 表示周三（0=周日, 1=周一, 2=周二, 3=周三, ...）

### 示例3：查询每天10-12点的订单

```bash
GET /order/query?hours=10,11,12&platform=all
```

### 示例4：查询每周三10-12点的订单

```bash
GET /order/query?dayOfWeek=3&hours=10,11,12&platform=all
```

### 示例5：查询特定门店的订单

```bash
GET /order/query?storeId=15863649&platform=all
```

### 示例6：统计每周三的营业数据

```bash
GET /order/stats?statsType=dayOfWeek&dayOfWeek=3&platform=all&startDate=2026-01-01&endDate=2026-01-31
```

**说明：** 这会统计所有周三的数据，按周几分组显示（0-6分别对应周日到周六）

### 示例7：统计每天每个时段的订单数

```bash
GET /order/stats?statsType=hour&platform=all&startDate=2026-01-01&endDate=2026-01-31
```

**说明：** 这会统计每个小时（0-23点）的订单数、金额等数据

### 示例8：统计每周三10-12点的数据

```bash
GET /order/stats?statsType=hour&dayOfWeek=3&hours=10,11,12&platform=all&startDate=2026-01-01&endDate=2026-01-31
```

**说明：** 这会统计所有周三的10点、11点、12点的数据，按小时分组显示

### 示例9：按日期统计订单

```bash
GET /order/stats?statsType=date&platform=all&startDate=2026-01-01&endDate=2026-01-31
```

**说明：** 这会按日期分组统计每天的订单数、金额等数据

## 周几说明

- `0` = 周日
- `1` = 周一
- `2` = 周二
- `3` = 周三
- `4` = 周四
- `5` = 周五
- `6` = 周六

## 时间说明

- 所有时间筛选都基于订单的**下单时间**（`orderDate`字段）
- 日期格式：`YYYY-MM-DD`（如：`2026-01-04`）
- 小时范围：`0-23`（0表示00:00-00:59，23表示23:00-23:59）

## 注意事项

1. **分页**：当查询结果较多时，建议使用分页参数
2. **性能**：跨平台查询时，会查询所有平台的订单，然后合并排序，数据量大时可能较慢
3. **数组参数**：`dayOfWeek` 和 `hours` 可以传单个值（如：`3`）或多个值（如：`3,4,5`）
4. **排序**：默认按订单日期倒序排列（最新的在前）

