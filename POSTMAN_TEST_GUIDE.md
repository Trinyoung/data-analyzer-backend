# Postman 测试指南

## 准备工作

1. **启动服务**
   ```bash
   pnpm run start:dev
   ```
   服务将在 `http://localhost:3000` 启动

2. **确保 MongoDB 已启动**
   - MongoDB 应该运行在 `mongodb://localhost:27017/`

## 接口测试

### 1. 上传门店日度经营数据（推荐先测试这个）

**接口地址**：`POST http://localhost:3000/data-upload/store-metrics`

**Postman 设置步骤**：

1. **创建新请求**
   - 方法：`POST`
   - URL：`http://localhost:3000/data-upload/store-metrics`

2. **设置请求体**
   - 选择 `Body` 标签
   - 选择 `form-data` 类型
   - 添加一个 key，名称为 `file`
   - 将类型从 `Text` 改为 `File`
   - 点击 `Select Files` 选择你的 CSV 文件：
     - `门店_渝拌川重庆凉拌菜（湖滨花园店）_20251111_20251111_wmybcz699583_2025-11-12+22_59_30.csv`

3. **发送请求**
   - 点击 `Send` 按钮

**预期响应**：
```json
{
  "success": true,
  "message": "门店日度经营数据导入成功",
  "data": {
    "total": 1,
    "success": 1,
    "failed": 0,
    "errors": []
  }
}
```

**验证数据**：
- 检查 MongoDB 中的 `store_daily_metrics` 集合
- 或者使用下面的查询接口验证

---

### 2. 上传销售数据（Excel）

**接口地址**：`POST http://localhost:3000/data-upload/excel`

**Postman 设置步骤**：

1. **创建新请求**
   - 方法：`POST`
   - URL：`http://localhost:3000/data-upload/excel`

2. **设置请求体**
   - 选择 `Body` 标签
   - 选择 `form-data` 类型
   - 添加两个字段：
     - `file`（类型：File）- 选择 Excel 文件
     - `platform`（类型：Text）- 输入平台类型：
       - `meituan` - 美团
       - `eleme` - 饿了么
       - `jd` - 京东
       - `offline` - 线下
       - `auto` - 自动识别（默认）

3. **发送请求**

**示例**：
```
file: [选择你的 Excel 文件]
platform: meituan
```

---

### 3. 批量上传文件

**接口地址**：`POST http://localhost:3000/data-upload/excel/batch`

**Postman 设置步骤**：

1. **创建新请求**
   - 方法：`POST`
   - URL：`http://localhost:3000/data-upload/excel/batch`

2. **设置请求体**
   - 选择 `Body` 标签
   - 选择 `form-data` 类型
   - 添加多个 `files` 字段（类型：File）
   - 可以添加多个文件

3. **发送请求**

---

### 4. 查询门店日度数据

**接口地址**：`GET http://localhost:3000/store/metrics/daily`

**Postman 设置步骤**：

1. **创建新请求**
   - 方法：`GET`
   - URL：`http://localhost:3000/store/metrics/daily`

2. **设置查询参数**（在 `Params` 标签中）：
   - `storeId` - 门店ID（可选，例如：`26595393`）
   - `storeName` - 门店名称（可选，支持模糊搜索）
   - `startDate` - 开始日期（可选，格式：`2025-11-01`）
   - `endDate` - 结束日期（可选，格式：`2025-11-30`）
   - `limit` - 返回数量限制（可选，默认：100）
   - `skip` - 跳过数量（可选，用于分页）

3. **发送请求**

**示例请求**：
```
GET http://localhost:3000/store/metrics/daily?storeId=26595393&limit=10
```

**预期响应**：
```json
{
  "data": [
    {
      "_id": "...",
      "storeId": "26595393",
      "storeName": "渝拌川重庆凉拌菜（湖滨花园店）",
      "date": "2025-11-11T00:00:00.000Z",
      "revenue": 183.32,
      "validOrders": 8,
      ...
    }
  ],
  "total": 1,
  "limit": 10,
  "skip": 0
}
```

### 5. 根据门店ID查询

**接口地址**：`GET http://localhost:3000/store/metrics/store/:storeId`

**Postman 设置步骤**：

1. **创建新请求**
   - 方法：`GET`
   - URL：`http://localhost:3000/store/metrics/store/26595393`
   - 将 `26595393` 替换为实际的门店ID

2. **发送请求**

---

## Postman 详细操作步骤

### 步骤 1：创建 Collection

1. 打开 Postman
2. 点击左侧 `New` → `Collection`
3. 命名为 `Data Analyzer API`

### 步骤 2：创建请求 - 上传门店数据

1. 在 Collection 中点击 `Add Request`
2. 命名为 `上传门店日度数据`
3. 设置：
   - **Method**: `POST`
   - **URL**: `http://localhost:3000/data-upload/store-metrics`
   - **Body**:
     - 选择 `form-data`
     - Key: `file`，Type: `File`
     - Value: 点击 `Select Files` 选择 CSV 文件

### 步骤 3：创建请求 - 上传销售数据

1. 添加新请求，命名为 `上传销售数据`
2. 设置：
   - **Method**: `POST`
   - **URL**: `http://localhost:3000/data-upload/excel`
   - **Body**:
     - 选择 `form-data`
     - Key: `file`，Type: `File`
     - Key: `platform`，Type: `Text`，Value: `meituan`

### 步骤 4：测试响应

**成功响应示例**：
```json
{
  "success": true,
  "message": "门店日度经营数据导入成功",
  "data": {
    "total": 1,
    "success": 1,
    "failed": 0,
    "errors": []
  }
}
```

**错误响应示例**：
```json
{
  "statusCode": 400,
  "message": "文件处理失败: 缺少门店名称",
  "error": "Bad Request"
}
```

---

## 常见问题排查

### 1. 连接被拒绝
- 检查服务是否启动：`pnpm run start:dev`
- 检查端口是否正确：默认是 3000

### 2. 文件上传失败
- 检查文件格式：支持 `.csv`、`.xlsx`、`.xls`
- 检查文件编码：CSV 文件应该是 UTF-8 或 GBK 编码
- 检查文件大小：确保文件不是太大

### 3. 数据导入失败
- 检查 MongoDB 是否运行
- 检查数据库连接配置：`src/app.module.ts` 中的 MongoDB URI
- 查看服务日志中的错误信息

### 4. 中文乱码
- CSV 文件使用 GBK 编码时，系统会自动转换
- 如果仍有问题，尝试将文件转换为 UTF-8 编码

---

## 使用 Postman 环境变量（可选）

1. 点击右上角齿轮图标 → `Manage Environments`
2. 创建新环境：
   - `base_url`: `http://localhost:3000`
3. 在请求 URL 中使用：`{{base_url}}/data-upload/store-metrics`

---

## 快速测试脚本

你也可以在 Postman 的 `Tests` 标签中添加测试脚本：

```javascript
// 检查响应状态
pm.test("Status code is 200", function () {
    pm.response.to.have.status(200);
});

// 检查响应结构
pm.test("Response has success field", function () {
    var jsonData = pm.response.json();
    pm.expect(jsonData).to.have.property('success');
    pm.expect(jsonData.success).to.be.true;
});

// 检查数据导入结果
pm.test("Data imported successfully", function () {
    var jsonData = pm.response.json();
    if (jsonData.data) {
        pm.expect(jsonData.data.success).to.be.above(0);
    }
});
```

---

## 验证数据已入库

### 方法 1：使用 MongoDB Compass
1. 打开 MongoDB Compass
2. 连接到 `mongodb://localhost:27017/`
3. 查看数据库中的集合：
   - `store_daily_metrics` - 门店日度数据
   - `sales` - 销售数据

### 方法 2：使用命令行
```bash
# 连接 MongoDB
mongosh

# 切换到数据库
use data-analyzer-backend

# 查看门店数据
db.store_daily_metrics.find().pretty()

# 查看销售数据
db.sales.find().pretty()
```

---

## 测试检查清单

- [ ] 服务已启动（`pnpm run start:dev`）
- [ ] MongoDB 已启动
- [ ] Postman 已安装
- [ ] 测试文件已准备
- [ ] 成功上传门店数据
- [ ] 成功上传销售数据
- [ ] 数据已存入数据库
- [ ] 响应格式正确

---

## 下一步

测试成功后，你可以：
1. 使用分析接口查看统计数据
2. 创建更多测试用例
3. 集成到 CI/CD 流程中
