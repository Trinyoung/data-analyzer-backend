# 饿了么订单日期修复脚本使用说明

## 问题描述

由于之前饿了么订单的下单时间提取逻辑不正确，导致数据库中存储的 `orderDate` 字段是脏数据。现在需要从 `orderData.activeTime` 中提取正确的下单时间并更新。

## 数据来源

正确的下单时间存储在：
```
orderData.activeTime = "2026-01-12T19:54:47"
```

这个时间是北京时间（UTC+8），但没有时区标识，需要解析并转换为UTC时间存储。

## 脚本说明

提供了两个版本的修复脚本：

### 1. MongoDB Shell 版本 (`fix-eleme-order-date.js`)

**适用场景**：直接在 MongoDB 数据库中执行

**使用方法**：

```bash
# 方法1：使用 mongo shell
mongo your_database_name fix-eleme-order-date.js

# 方法2：在 mongo shell 中加载
mongo
> use your_database_name
> load('fix-eleme-order-date.js')
```

**配置修改**：
- 打开 `fix-eleme-order-date.js`
- 修改 `COLLECTION_NAME` 变量（默认：`'eleme_orders'`）
- 修改 `DRY_RUN` 变量：
  - `true`: 只查看会更新哪些数据，不实际更新
  - `false`: 执行实际更新

### 2. Node.js 版本 (`fix-eleme-order-date.mjs`)（推荐）

**适用场景**：在 Node.js 环境中执行

**使用方法**：

```bash
# 1. 安装依赖（如果还没有）
npm install mongoose

# 2. 配置数据库连接
# 方法A：使用环境变量
export MONGODB_URI="mongodb://localhost:27017/your_database_name"
export DRY_RUN="false"  # true=只查看，false=执行更新
node fix-eleme-order-date.mjs

# 方法B：直接修改脚本中的 MONGODB_URI
# 编辑 fix-eleme-order-date.mjs，修改第15行的 MONGODB_URI
node fix-eleme-order-date.mjs
```

**配置说明**：
- `MONGODB_URI`: MongoDB 连接字符串（默认：`mongodb://localhost:27017/test`）
- `COLLECTION_NAME`: 集合名称（默认：`eleme_orders`）
- `DRY_RUN`: 是否只查看不更新（默认：`false`，可通过环境变量 `DRY_RUN=true` 设置）

## 执行步骤（推荐）

### 第一步：预览模式（安全）

```bash
# 使用 DRY RUN 模式，查看会更新多少数据
export DRY_RUN="true"
export MONGODB_URI="mongodb://localhost:27017/your_database_name"
node fix-eleme-order-date.mjs
```

**检查输出**：
- 查看会更新多少条记录
- 检查示例更新的时间是否正确
- 确认没有大量错误

### 第二步：备份数据（重要！）

```bash
# 使用 mongodump 备份集合
mongodump --db=your_database_name --collection=eleme_orders --out=./backup-$(date +%Y%m%d)
```

或者使用 MongoDB Compass 导出数据。

### 第三步：执行更新

```bash
# 确认 DRY_RUN 为 false
export DRY_RUN="false"
export MONGODB_URI="mongodb://localhost:27017/your_database_name"
node fix-eleme-order-date.mjs
```

### 第四步：验证结果

```javascript
// 在 MongoDB shell 中验证
use your_database_name

// 查看更新后的数据示例
db.eleme_orders.findOne({}, {
  orderId: 1,
  orderDate: 1,
  "orderData.activeTime": 1
})

// 统计更新情况
db.eleme_orders.countDocuments({ orderDate: { $exists: true } })
```

## 脚本功能

1. **自动提取时间**：从 `orderData.activeTime`、`orderData.createTime` 或 `orderData.orderTime` 中提取
2. **时区转换**：
   - 解析 ISO 格式时间字符串（无时区标识）
   - 明确当作北京时间（UTC+8）处理
   - 转换为 UTC 时间存储
3. **批量更新**：使用 MongoDB 的 `bulkWrite` 提高性能
4. **错误处理**：记录所有处理失败的数据
5. **进度显示**：实时显示处理进度

## 时间转换逻辑

### 输入格式
```
orderData.activeTime = "2026-01-12T19:54:47"
```
这是北京时间（UTC+8），但没有时区标识。

### 处理过程
1. 解析时间字符串，提取年月日时分秒
2. 使用 `Date.UTC()` 创建 UTC 时间戳
3. 减去 8 小时，得到真正的 UTC 时间
4. 存储到 MongoDB

### 输出格式
```
orderDate = 2026-01-12T11:54:47.000Z (UTC时间)
```
查询时会根据本地时区正确显示为北京时间 19:54:47。

## 输出示例

```
========================================
饿了么订单日期修复脚本 (Node.js版本)
========================================
数据库: mongodb://localhost:27017/data-analyzer
集合名称: eleme_orders
模式: 执行更新

正在连接数据库...
数据库连接成功！

找到 2345 条订单记录
开始处理...

[进度] 已处理 100/2345 条...
[进度] 已处理 200/2345 条...
[进度] 已处理 1000/2345 条，已更新 856 条
[进度] 已处理 2345/2345 条...

========================================
处理完成！
========================================
总订单数: 2345
成功更新: 2234
跳过: 89
错误: 22

数据库连接已关闭
```

## 注意事项

1. **备份数据**：执行更新前务必备份数据库
2. **测试环境**：建议先在测试环境执行
3. **DRY RUN**：首次执行时使用 `DRY_RUN=true` 预览
4. **网络稳定**：确保数据库连接稳定
5. **时间充足**：大量数据可能需要较长时间

## 故障排查

### 问题1：无法连接数据库

**解决**：
- 检查 MongoDB 服务是否运行
- 检查连接字符串是否正确
- 检查网络连接和防火墙设置

### 问题2：找不到 orderData.activeTime

**原因**：部分订单数据可能不完整

**解决**：脚本会自动尝试其他字段（createTime、orderTime），如果都找不到会跳过并在统计中显示

### 问题3：时间解析错误

**原因**：数据格式可能不符合预期

**解决**：
- 检查错误日志中的具体订单
- 手动验证该订单的 `orderData.activeTime` 格式
- 确认时间格式是否为 `"YYYY-MM-DDTHH:mm:ss"`

## 回滚方案

如果更新后发现问题，可以使用备份恢复：

```bash
# 使用 mongorestore 恢复
mongorestore --db=your_database_name --collection=eleme_orders ./backup-20260115/your_database_name/eleme_orders.bson
```

## 与京东修复脚本的区别

| 项目 | 京东 | 饿了么 |
|------|------|--------|
| 时间格式 | `"01-15 19:41"` | `"2026-01-12T19:54:47"` |
| 数据位置 | `orderData.overviewVo.orderDescList[1]` | `orderData.activeTime` |
| 解析方式 | 正则提取月-日 时:分 | 正则提取完整ISO格式 |
| 时区处理 | 明确当作北京时间 | 明确当作北京时间 |

## 联系支持

如有问题，请检查：
1. 脚本输出日志
2. MongoDB 日志
3. 数据库连接状态
