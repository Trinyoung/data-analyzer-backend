# Excel 数据导入功能使用指南

## 功能概述

该数据分析平台支持从多个平台导入销售数据：

- **美团**
- **饿了么**
- **京东**
- **线下销售**

## API 接口

### 1. 单文件上传

**接口地址**：`POST /data-upload/excel`

**请求方式**：`multipart/form-data`

**请求参数**：

- `file`: Excel 文件
- `platform`: 平台类型（可选，默认为 'auto'）
  - `meituan`: 美团
  - `eleme`: 饿了么
  - `jd`: 京东
  - `offline`: 线下
  - `auto`: 自动识别

**示例请求**：

```bash
curl -X POST http://localhost:3000/data-upload/excel \
  -F "file=@meituan_data.xlsx" \
  -F "platform=meituan"
```

**响应示例**：

```json
{
  "success": true,
  "message": "文件上传成功",
  "data": {
    "total": 100,
    "success": 95,
    "failed": 5,
    "errors": []
  }
}
```

### 2. 批量文件上传

**接口地址**：`POST /data-upload/excel/batch`

**请求方式**：`multipart/form-data`

**请求参数**：

- `files`: Excel 文件数组

**示例请求**：

```bash
curl -X POST http://localhost:3000/data-upload/excel/batch \
  -F "files=@meituan_data.xlsx" \
  -F "files=@eleme_data.xlsx"
```

## 数据分析接口

### 1. 跨平台销售统计

**接口地址**：`GET /analytics/cross-platform`

**请求参数**：

- `startDate`: 开始日期（ISO 格式）
- `endDate`: 结束日期（ISO 格式）

**示例请求**：

```bash
GET /analytics/cross-platform?startDate=2024-01-01&endDate=2024-01-31
```

**响应示例**：

```json
{
  "meituan": {
    "totalSales": 5000,
    "totalAmount": 150000,
    "avgOrderValue": 30,
    "totalOrders": 5000,
    "productStats": [],
    "storeStats": [],
    "dateStats": []
  },
  "eleme": {
    "totalSales": 3000,
    "totalAmount": 90000,
    "avgOrderValue": 30,
    "totalOrders": 3000,
    "productStats": [],
    "storeStats": [],
    "dateStats": []
  }
}
```

### 2. 单平台销售统计

**接口地址**：`GET /analytics/platform/:platform`

**请求参数**：

- `platform`: 平台类型（meituan | eleme | jd | offline）
- `startDate`: 开始日期
- `endDate`: 结束日期

**示例请求**：

```bash
GET /analytics/platform/meituan?startDate=2024-01-01&endDate=2024-01-31
```

### 3. 综合统计

**接口地址**：`GET /analytics/overall`

**请求参数**：

- `startDate`: 开始日期
- `endDate`: 结束日期

### 4. 平台对比

**接口地址**：`GET /analytics/comparison`

**请求参数**：

- `startDate`: 开始日期
- `endDate`: 结束日期

## Excel 文件格式要求

### 美团数据格式

| 列名         | 说明     | 必填 |
| ------------ | -------- | ---- |
| 商品名称     | 商品名称 | 是   |
| 商品ID       | 商品ID   | 是   |
| 销售数量(件) | 销售数量 | 是   |
| 销售金额(元) | 销售金额 | 是   |
| 订单日期     | 订单日期 | 是   |
| 门店名称     | 门店名称 | 是   |

### 饿了么数据格式

| 列名     | 说明     | 必填 |
| -------- | -------- | ---- |
| 商品名称 | 商品名称 | 是   |
| 商品编码 | 商品编码 | 是   |
| 销售件数 | 销售数量 | 是   |
| 销售金额 | 销售金额 | 是   |
| 下单时间 | 下单时间 | 是   |
| 店铺名称 | 店铺名称 | 是   |

### 京东数据格式

| 列名     | 说明     | 必填 |
| -------- | -------- | ---- |
| 商品名称 | 商品名称 | 是   |
| 商品SKU  | 商品SKU  | 是   |
| 销售数量 | 销售数量 | 是   |
| 订单金额 | 订单金额 | 是   |
| 下单日期 | 下单日期 | 是   |
| 店铺名称 | 店铺名称 | 是   |

### 线下数据格式

| 列名     | 说明     | 必填 |
| -------- | -------- | ---- |
| 商品名称 | 商品名称 | 是   |
| 商品编码 | 商品编码 | 是   |
| 销售数量 | 销售数量 | 是   |
| 销售金额 | 销售金额 | 是   |
| 销售日期 | 销售日期 | 是   |
| 门店名称 | 门店名称 | 是   |

## 注意事项

1. **文件格式**：支持 `.xlsx`、`.xls` 和 `.csv` 格式
2. **日期格式**：订单日期可以是标准日期格式或 Excel 日期序列号
3. **金额格式**：金额字段必须是数字格式
4. **数据验证**：系统会自动验证数据格式和必需字段
5. **错误处理**：如果部分数据导入失败，会返回详细的错误信息

## 开发和扩展

### 添加新的平台支持

1. 在 `src/data-upload/data-upload.service.ts` 中添加新的处理方法
2. 定义对应的列映射关系
3. 在数据类型中添加新的平台类型

### 自定义列映射

修改 `src/common/utils/excel-parser.util.ts` 中的 `transformData` 方法来处理特定的列映射关系。




