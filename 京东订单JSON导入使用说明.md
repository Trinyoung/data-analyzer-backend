# 京东订单JSON文件导入使用说明

## 功能说明

此功能允许您将京东订单列表的JSON文件直接导入到数据库中，无需通过API同步。

## API端点

**POST** `/jd-sync/import-from-file`

> **注意**：此接口已设置为公开接口，无需鉴权即可访问。

## 请求格式

### 请求体（JSON）

```json
{
  "filePath": "jd-order-list.json",
  "configId": "json-import",
  "date": "2026-01-15"
}
```

### 参数说明

- **filePath** (必需): JSON文件路径
  - 可以是相对路径（相对于项目根目录），如：`"jd-order-list.json"`
  - 也可以是绝对路径，如：`"d:\\my_projects\\data-analyzer-backend\\jd-order-list.json"`
  
- **configId** (可选): 同步配置ID，默认为 `"json-import"`
  - 用于标识这批订单是从JSON文件导入的
  
- **date** (可选): 订单日期，格式：`YYYY-MM-DD`
  - 如果不提供，系统会尝试从订单数据中自动提取日期
  - 如果无法提取，则使用当前日期

## JSON文件格式

支持以下格式的JSON文件：

### 格式1：订单数组（推荐）

```json
[
  {
    "basicVo": {
      "orderId": "123456789",
      "orderTime": "2026-01-15T10:30:00",
      "stationNo": "001",
      "stationName": "测试门店",
      "orderStatus": "已完成",
      "orderAmount": 100.00,
      "payAmount": 95.00
    },
    "overviewVo": {
      "orderDescList": ["01-15 10:30下单", "其他描述"]
    },
    "chargeInfo": {
      "orderAmount": 100.00,
      "payAmount": 95.00
    }
  }
]
```

### 格式2：包含data字段的对象

```json
{
  "data": [
    {
      "basicVo": { ... },
      ...
    }
  ]
}
```

### 格式3：包含orders字段的对象

```json
{
  "orders": [
    {
      "basicVo": { ... },
      ...
    }
  ]
}
```

### 格式4：包含list或result字段的对象

```json
{
  "list": [ ... ]
}
```

或

```json
{
  "result": [ ... ]
}
```

## 使用示例

### 使用curl命令

```bash
curl -X POST http://localhost:3000/jd-sync/import-from-file \
  -H "Content-Type: application/json" \
  -d '{
    "filePath": "jd-order-list.json",
    "configId": "json-import",
    "date": "2026-01-15"
  }'
```

### 使用Postman

1. 方法：POST
2. URL：`http://localhost:3000/jd-sync/import-from-file`
3. Headers：`Content-Type: application/json`
4. Body（raw JSON）：
```json
{
  "filePath": "jd-order-list.json",
  "configId": "json-import"
}
```

## 响应格式

### 成功响应

```json
{
  "success": true,
  "message": "成功从文件导入订单数据",
  "data": {
    "total": 10,
    "saved": 8,
    "skipped": 2,
    "failed": 0
  }
}
```

### 失败响应

```json
{
  "success": false,
  "message": "导入失败: 文件不存在: jd-order-list.json"
}
```

## 响应字段说明

- **total**: 文件中订单总数
- **saved**: 成功保存到数据库的订单数
- **skipped**: 跳过的订单数（通常是已存在的订单或缺少orderId的订单）
- **failed**: 保存失败的订单数

## 注意事项

1. **文件路径**：确保文件路径正确，相对路径是相对于项目根目录（`data-analyzer-backend`）
2. **JSON格式**：确保JSON文件格式正确，可以是一个订单数组或包含订单数组的对象
3. **订单去重**：如果订单已存在于数据库中（根据orderId判断），会自动跳过，不会重复保存
4. **日期提取**：如果未提供date参数，系统会尝试从订单的`overviewVo.orderDescList`中提取下单时间
5. **日志记录**：导入过程会记录详细的日志，包括每条订单的处理结果

## 常见问题

### Q: 文件路径找不到怎么办？

A: 检查文件路径是否正确。可以使用绝对路径，或者确保相对路径是相对于项目根目录的。

### Q: JSON解析失败怎么办？

A: 检查JSON文件格式是否正确，可以使用在线JSON验证工具验证。

### Q: 订单没有保存成功？

A: 查看服务器日志，通常会记录详细的错误信息。常见原因：
- 订单缺少orderId
- 订单已存在（会被跳过）
- 数据库连接问题

### Q: 如何查看导入的订单？

A: 可以通过数据库查询或使用其他查询接口查看导入的订单。订单会使用指定的`configId`标识。
