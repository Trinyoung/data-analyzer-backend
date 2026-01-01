# 智能数据导入助手 API 文档

## 概述

智能数据导入助手为门店经营数据导入功能提供智能分析能力，包括：
- 自动识别平台类型（美团/饿了么/京东/线下）
- 智能字段映射（Excel 列名 → 数据库字段）
- 数据质量检查（格式验证、异常检测）
- 导入预览（展示映射结果和样本数据）

## 接口列表

### 1. 文件分析接口

**接口地址**: `POST /ai-import/analyze`

**功能**: 分析上传的文件，返回平台识别、字段映射、数据质量检查等结果

**请求方式**: `multipart/form-data`

**请求参数**:
- `file` (File, 必填): 要分析的 Excel 或 CSV 文件（最大 10MB）

**响应示例**:
```json
{
  "success": true,
  "data": {
    "platformDetection": {
      "platform": "美团",
      "confidence": 0.85,
      "reasons": [
        "表头包含关键词: 订单日期",
        "表头包含关键词: 有效订单",
        "数据内容包含关键词: 实付单均价"
      ]
    },
    "fieldMappings": {
      "date": "日期",
      "storeName": "门店名称",
      "revenue": "营业收入",
      "validOrders": "有效订单",
      "avgOrderPrice": "实付单均价"
    },
    "qualityIssues": [
      {
        "type": "empty_value",
        "severity": "warning",
        "message": "第 5 行：门店名称为空",
        "row": 5,
        "field": "storeName"
      }
    ],
    "preview": [
      {
        "date": "2025-01-01",
        "storeName": "测试门店",
        "revenue": 1000,
        "validOrders": 50,
        "avgOrderPrice": 20
      }
    ],
    "suggestions": [
      "数据质量良好，可以开始导入",
      "发现 1 个警告，建议检查数据质量"
    ],
    "fileInfo": {
      "rowCount": 100,
      "columnCount": 15,
      "columns": ["日期", "门店名称", "营业收入", "有效订单", "实付单均价", ...]
    }
  }
}
```

**错误响应**:
```json
{
  "statusCode": 400,
  "message": "文件格式不正确，请上传 CSV 或 Excel 文件"
}
```

### 2. 智能导入接口

**接口地址**: `POST /data-upload/store-metrics/smart`

**功能**: 先进行 AI 分析，然后执行数据导入

**请求方式**: `multipart/form-data`

**请求参数**:
- `file` (File, 必填): 要导入的 Excel 或 CSV 文件（最大 10MB）
- `storeId` (String, 必填): 门店ID
- `platform` (String, 可选): 覆盖 AI 识别结果的平台类型（美团/饿了么/京东/线下）
- `fieldMappings` (Object, 可选): 用户自定义字段映射，覆盖 AI 映射结果
  ```json
  {
    "date": "业务日期",
    "revenue": "实收"
  }
  ```

**响应示例**:
```json
{
  "success": true,
  "message": "美团门店日度经营数据智能导入成功",
  "analysis": {
    "platformDetection": {
      "platform": "美团",
      "confidence": 0.85,
      "reasons": [...]
    },
    "fieldMappings": {...},
    "qualityIssues": [...],
    "preview": [...],
    "suggestions": [...],
    "fileInfo": {...}
  },
  "import": {
    "total": 100,
    "success": 98,
    "failed": 2,
    "errors": [
      "第 5 行数据处理失败: ...",
      "第 10 行数据处理失败: ..."
    ]
  }
}
```

**错误响应**:
```json
{
  "statusCode": 400,
  "message": "数据质量检查发现错误，请修复后再导入",
  "analysis": {...},
  "errors": [
    "缺少必需字段：日期（date）",
    "缺少必需字段：门店名称（storeName）"
  ]
}
```

## 使用流程

### 方式一：仅分析文件

1. 调用 `POST /ai-import/analyze` 接口上传文件
2. 查看返回的分析结果：
   - 检查平台识别是否正确
   - 检查字段映射是否完整
   - 查看数据质量问题
   - 查看预览数据
3. 根据建议修复数据问题（如需要）
4. 使用分析结果手动调用导入接口

### 方式二：智能导入（推荐）

1. 调用 `POST /data-upload/store-metrics/smart` 接口上传文件
2. 系统自动进行 AI 分析
3. 如果发现严重错误，返回错误信息，不执行导入
4. 如果没有严重错误，自动执行导入并返回结果

### 方式三：覆盖 AI 识别结果

如果 AI 识别结果不准确，可以在智能导入时提供参数覆盖：

```bash
# 示例：强制指定平台为"线下"
POST /data-upload/store-metrics/smart
{
  "storeId": "store123",
  "platform": "线下",
  "fieldMappings": {
    "date": "业务日期",
    "revenue": "实收"
  }
}
```

## 平台识别规则

### 美团
- 关键词：订单日期、有效订单、实付单均价、高峰营业时长得分、商家活动支出、顾客配送费、下单人数、下单新客、下单老客、商责取消订单

### 饿了么
- 关键词：曝光人数、进店人数、转化率、城市名称、区县名称、商品销售额、打包费、商家应收配送费、平台技术服务费、活动补贴、代金券补贴、配送费补贴、商家活动成本、新客下单人数、老客下单人数、商责取消数

### 京东
- 关键词：收入、营业额、商家活动成本、配送服务费、实付单均价

### 线下
- 关键词：业务日期、营业、实收、客单量、客单价
- 特殊特征：包含"业务日期"字段

## 数据质量检查

系统会检查以下问题：

1. **必需字段检查**
   - 日期（date）字段必须存在
   - 门店名称（storeName）字段必须存在

2. **日期格式验证**
   - 支持格式：YYYY-MM-DD、YYYY/MM/DD、YYYY.MM.DD、MM/DD/YYYY、MM-DD-YYYY
   - 支持 Excel 日期序列号

3. **数值字段验证**
   - 检查 revenue、validOrders、avgOrderPrice 等字段是否为有效数字
   - 检测异常值（如营业收入为负数）

4. **空值检查**
   - 标记必需字段为空的行

## 性能说明

- 文件大小限制：10MB
- 预览数据行数：最多 5 行
- 样本数据行数：最多 5 行（用于平台识别）
- 数据质量检查行数：最多 100 行
- 预期响应时间：< 5 秒（1000 行数据）

## 错误码说明

- `400 Bad Request`: 请求参数错误（文件格式不正确、文件过大、缺少必需参数等）
- `500 Internal Server Error`: 服务器内部错误

## 注意事项

1. 文件格式支持：`.xlsx`、`.xls`、`.csv`
2. 文件编码：自动检测 UTF-8 和 GBK
3. 如果 AI 识别置信度较低（< 50%），建议手动指定平台类型
4. 如果字段映射不完整，建议手动提供 `fieldMappings` 参数
5. 如果数据质量检查发现错误，必须先修复数据才能导入

