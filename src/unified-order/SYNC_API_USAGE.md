# 统一订单同步接口使用指南

## 📋 接口说明

统一订单同步接口支持手动同步指定日期、指定平台的订单数据。

## 🔗 接口地址

```
POST /unified-order/sync
```

## 📝 请求参数

### Query 参数（可选）

| 参数名 | 类型 | 必填 | 说明 | 示例 |
|--------|------|------|------|------|
| `date` | String | 否 | 日期 (YYYY-MM-DD)，默认今天 | `2026-01-13` |
| `platform` | String | 否 | 平台 (meituan\|eleme\|jd)，默认同步所有平台 | `meituan` |
| `configName` | String | 否 | 配置名称，默认 'default' | `default` |

## 🎯 使用示例

### 1. 同步今天所有平台的订单

```bash
curl -X POST "http://localhost:3000/unified-order/sync" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**响应示例**：
```json
{
  "success": true,
  "message": "同步完成",
  "data": {
    "success": true,
    "results": {
      "meituan": {
        "success": true,
        "message": "成功同步 5 条订单",
        "count": 5
      },
      "eleme": {
        "success": true,
        "message": "成功同步 7 条订单",
        "count": 7
      },
      "jd": {
        "success": true,
        "message": "成功同步 16 条订单",
        "count": 16
      }
    },
    "totalCount": 28,
    "duration": 5234
  }
}
```

### 2. 同步指定日期的所有平台订单

```bash
curl -X POST "http://localhost:3000/unified-order/sync?date=2026-01-13" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

### 3. 同步指定平台今天的订单

```bash
# 只同步美团
curl -X POST "http://localhost:3000/unified-order/sync?platform=meituan" \
  -H "Authorization: Bearer YOUR_TOKEN"

# 只同步饿了么
curl -X POST "http://localhost:3000/unified-order/sync?platform=eleme" \
  -H "Authorization: Bearer YOUR_TOKEN"

# 只同步京东
curl -X POST "http://localhost:3000/unified-order/sync?platform=jd" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

### 4. 同步指定日期和平台的订单

```bash
# 同步美团 2026-01-13 的订单
curl -X POST "http://localhost:3000/unified-order/sync?date=2026-01-13&platform=meituan" \
  -H "Authorization: Bearer YOUR_TOKEN"

# 同步饿了么 2026-01-13 的订单
curl -X POST "http://localhost:3000/unified-order/sync?date=2026-01-13&platform=eleme" \
  -H "Authorization: Bearer YOUR_TOKEN"

# 同步京东 2026-01-13 的订单
curl -X POST "http://localhost:3000/unified-order/sync?date=2026-01-13&platform=jd" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

### 5. 使用指定配置名称

```bash
curl -X POST "http://localhost:3000/unified-order/sync?date=2026-01-13&platform=meituan&configName=my-config" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

## ⚠️ 注意事项

### 美团平台

- **限制**：美团受 `mtgsig` 签名限制，只能同步配置中已配置的日期
- **行为**：
  - 如果指定日期有配置，会先触发同步，然后查询数据库
  - 如果指定日期没有配置，只会从数据库查询已存在的订单
- **建议**：同步历史日期前，先通过 `POST /meituan-sync/config` 配置该日期的 curl

### 饿了么平台

- **支持**：可以同步任意日期（如果配置存在）
- **行为**：
  - 如果配置存在，会先触发同步，然后查询数据库
  - 如果配置不存在，只会从数据库查询已存在的订单

### 京东平台

- **支持**：可以同步任意日期（如果配置存在）
- **行为**：
  - 如果配置存在，会先触发同步，然后查询数据库
  - 如果配置不存在，只会从数据库查询已存在的订单

## 📊 响应格式

### 成功响应

```json
{
  "success": true,
  "message": "同步完成",
  "data": {
    "success": true,
    "results": {
      "meituan": {
        "success": true,
        "message": "成功同步 X 条订单",
        "count": X
      },
      "eleme": {
        "success": true,
        "message": "成功同步 X 条订单",
        "count": X
      },
      "jd": {
        "success": true,
        "message": "成功同步 X 条订单",
        "count": X
      }
    },
    "totalCount": 28,
    "duration": 5234
  }
}
```

### 单平台同步响应

```json
{
  "success": true,
  "message": "同步完成",
  "data": {
    "success": true,
    "results": {
      "meituan": {
        "success": true,
        "message": "成功同步 5 条订单",
        "count": 5
      }
    },
    "totalCount": 5,
    "duration": 1234
  }
}
```

### 失败响应

```json
{
  "success": false,
  "message": "错误信息"
}
```

## 🔍 常见场景

### 场景1：补同步昨天的订单

```bash
# 获取昨天的日期
YESTERDAY=$(date -d 'yesterday' +%Y-%m-%d)

# 同步所有平台
curl -X POST "http://localhost:3000/unified-order/sync?date=${YESTERDAY}" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

### 场景2：只补同步某个平台的订单

```bash
# 只补同步美团的订单
curl -X POST "http://localhost:3000/unified-order/sync?date=2026-01-13&platform=meituan" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

### 场景3：同步指定日期范围（需要循环调用）

```bash
# 同步 2026-01-01 到 2026-01-31 的所有订单
for date in {2026-01-01..2026-01-31}; do
  curl -X POST "http://localhost:3000/unified-order/sync?date=${date}" \
    -H "Authorization: Bearer YOUR_TOKEN"
  sleep 1  # 避免请求过快
done
```

## 📈 性能说明

- **单平台同步**：通常 1-3 秒
- **全平台同步**：通常 3-10 秒（取决于订单数量）
- **历史数据同步**：如果订单已存在，会更快（只查询数据库）

## 🐛 故障排查

### 问题1：美团同步返回 0 条订单

**原因**：该日期没有配置或配置已过期

**解决**：
1. 检查该日期是否有配置：`GET /meituan-sync/config?date=2026-01-13`
2. 如果没有，先配置：`POST /meituan-sync/config`
3. 或者只查询已存在的订单（不触发同步）

### 问题2：饿了么/京东同步失败

**原因**：配置不存在或配置无效

**解决**：
1. 检查配置是否存在：`GET /eleme-sync/config` 或 `GET /jd-sync/config`
2. 如果不存在，先配置：`POST /eleme-sync/config` 或 `POST /jd-sync/config`

### 问题3：时区问题

**说明**：所有日期都使用北京时区（Asia/Shanghai）

**示例**：
- `date=2026-01-13` 会查询 2026-01-13 00:00:00 到 23:59:59（北京时间）的订单

---

**版本**: v1.1  
**最后更新**: 2026-01-13  
**维护者**: Data Analyzer Backend Team
