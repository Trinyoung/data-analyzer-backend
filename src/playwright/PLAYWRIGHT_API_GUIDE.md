# Playwright自动化API使用指南

## 📖 概述

Playwright自动化模块通过浏览器自动化技术，彻底解决了手动抓取curl命令和配置管理的问题。

### 核心优势

- ✅ **无需手动抓取curl** - 完全自动化
- ✅ **自动处理验签** - 浏览器环境自动生成签名（解决美团mtgsig问题）
- ✅ **保持登录状态** - 使用持久化上下文，登录一次长期有效
- ✅ **批量同步** - 支持多日期、多平台批量同步
- ✅ **统一管理** - 一个接口管理三个平台
- ✅ **定时任务友好** - 支持自动定时同步

---

## 🚀 快速开始

### 1. 首次使用 - 登录各平台

#### 美团登录

```bash
POST http://localhost:3000/playwright/login
Content-Type: application/json

{
  "platform": "meituan"
}
```

**说明：** 
- 会打开浏览器窗口，需要手动扫码登录
- 登录成功后，状态会自动保存，下次无需重新登录
- 支持账号密码登录（可选）：`{ "platform": "meituan", "username": "手机号", "password": "密码" }`

#### 饿了么登录

```bash
POST http://localhost:3000/playwright/login
Content-Type: application/json

{
  "platform": "eleme"
}
```

#### 京东登录

```bash
POST http://localhost:3000/playwright/login
Content-Type: application/json

{
  "platform": "jd"
}
```

### 2. 查看平台状态

```bash
GET http://localhost:3000/playwright/status
```

**响应示例：**

```json
{
  "platforms": [
    {
      "platform": "meituan",
      "loginStatus": true,
      "lastLoginTime": "2026-01-19 10:30:00",
      "lastSyncTime": "2026-01-19 23:00:00",
      "needsUpdate": false,
      "autoSync": true,
      "enabled": true,
      "daysSinceLastSync": 0
    },
    {
      "platform": "eleme",
      "loginStatus": true,
      "lastLoginTime": "2026-01-19 10:35:00",
      "lastSyncTime": "2026-01-19 23:00:00",
      "needsUpdate": false,
      "autoSync": true,
      "enabled": true,
      "daysSinceLastSync": 0
    },
    {
      "platform": "jd",
      "loginStatus": true,
      "lastLoginTime": "2026-01-19 10:40:00",
      "lastSyncTime": "2026-01-19 23:00:00",
      "needsUpdate": false,
      "autoSync": true,
      "enabled": true,
      "daysSinceLastSync": 0
    }
  ],
  "summary": {
    "total": 3,
    "loggedIn": 3,
    "needsUpdate": 0,
    "autoSyncEnabled": 3
  }
}
```

---

## 📋 主要API接口

### 1. 同步单个平台的订单

#### 同步单日订单

```bash
POST http://localhost:3000/playwright/sync
Content-Type: application/json

{
  "platform": "meituan",
  "date": "2026-01-19"
}
```

#### 同步日期范围

```bash
POST http://localhost:3000/playwright/sync
Content-Type: application/json

{
  "platform": "meituan",
  "date": "2026-01-01",
  "endDate": "2026-01-19"
}
```

**响应示例：**

```json
{
  "success": true,
  "message": "成功同步 25 条订单，保存 25 条",
  "data": {
    "date": "2026-01-19",
    "orderCount": 25,
    "savedCount": 25
  },
  "platform": "meituan",
  "timestamp": "2026-01-19T15:30:00.000Z"
}
```

### 2. 一键同步所有平台

#### 同步今天的订单

```bash
POST http://localhost:3000/playwright/sync-today
```

#### 同步指定日期（所有平台）

```bash
POST http://localhost:3000/playwright/sync-all
Content-Type: application/json

{
  "date": "2026-01-19"
}
```

**响应示例：**

```json
{
  "success": true,
  "message": "所有平台同步成功",
  "results": {
    "date": "2026-01-19",
    "meituan": {
      "success": true,
      "message": "成功同步 25 条订单，保存 25 条",
      "data": { "date": "2026-01-19", "orderCount": 25, "savedCount": 25 }
    },
    "eleme": {
      "success": true,
      "message": "成功同步 18 条订单，保存 18 条",
      "data": { "date": "2026-01-19", "orderCount": 18, "savedCount": 18 }
    },
    "jd": {
      "success": true,
      "message": "成功同步 12 条订单，保存 12 条",
      "data": { "date": "2026-01-19", "orderCount": 12, "savedCount": 12 }
    }
  },
  "timestamp": "2026-01-19T15:30:00.000Z"
}
```

#### 批量同步日期范围（所有平台）

```bash
POST http://localhost:3000/playwright/sync-all-range
Content-Type: application/json

{
  "startDate": "2026-01-01",
  "endDate": "2026-01-19"
}
```

---

## 🔧 配置管理

### 1. 获取平台配置

```bash
GET http://localhost:3000/playwright/config/meituan
```

### 2. 启用/禁用平台

```bash
POST http://localhost:3000/playwright/platform/meituan/enable
Content-Type: application/json

{
  "enabled": false
}
```

### 3. 设置自动同步

```bash
POST http://localhost:3000/playwright/platform/meituan/auto-sync
Content-Type: application/json

{
  "autoSync": true
}
```

### 4. 重置平台配置

```bash
POST http://localhost:3000/playwright/platform/meituan/reset
```

**说明：** 
- 会清除登录状态和同步记录
- 关闭浏览器会话
- 需要重新登录

### 5. 导出/导入配置

#### 导出配置

```bash
GET http://localhost:3000/playwright/export-config
```

#### 导入配置

```bash
POST http://localhost:3000/playwright/import-config
Content-Type: application/json

{
  "config": "{ \"platform\": \"meituan\", ... }"
}
```

---

## 📊 监控与健康检查

### 1. 检查需要同步的平台

```bash
GET http://localhost:3000/playwright/check-sync-needed
```

**响应示例：**

```json
{
  "success": true,
  "needsSync": true,
  "platforms": ["meituan", "jd"],
  "message": "以下平台需要同步: meituan, jd"
}
```

### 2. 健康检查

```bash
GET http://localhost:3000/playwright/health
```

**响应示例：**

```json
{
  "success": true,
  "healthy": true,
  "status": {
    "platforms": [...],
    "summary": {
      "total": 3,
      "loggedIn": 3,
      "needsUpdate": 0,
      "autoSyncEnabled": 3
    }
  },
  "message": "3/3 个平台已登录",
  "timestamp": "2026-01-19T15:30:00.000Z"
}
```

---

## 📅 使用场景

### 场景1：每日定时同步（推荐）

**设置：** 在定时任务中每天23点自动执行

```typescript
// src/unified-order/services/unified-order-scheduler.service.ts

@Cron('0 0 23 * * *')
async dailyAutoSync() {
  // 使用Playwright自动同步今天的订单
  const response = await fetch('http://localhost:3000/playwright/sync-today', {
    method: 'POST'
  });
  
  const result = await response.json();
  this.logger.log(`自动同步完成: ${JSON.stringify(result)}`);
}
```

### 场景2：历史数据补录

```bash
# 补录最近7天的订单
POST http://localhost:3000/playwright/sync-all-range
Content-Type: application/json

{
  "startDate": "2026-01-12",
  "endDate": "2026-01-19"
}
```

### 场景3：单平台问题排查

```bash
# 只同步美团的订单进行测试
POST http://localhost:3000/playwright/sync
Content-Type: application/json

{
  "platform": "meituan",
  "date": "2026-01-19"
}
```

---

## 🛠️ 故障排查

### 问题1：提示"需要先登录"

**解决方案：**

```bash
# 重新登录该平台
POST http://localhost:3000/playwright/login
Content-Type: application/json

{
  "platform": "meituan"
}
```

### 问题2：同步失败或超时

**检查步骤：**

1. 查看平台状态：`GET /playwright/status`
2. 检查登录状态：`GET /playwright/config/meituan`
3. 查看后端日志：检查详细错误信息

**常见原因：**
- 登录过期 → 重新登录
- 网络问题 → 检查网络连接
- 平台维护 → 稍后重试

### 问题3：订单重复或遗漏

**解决方案：**

1. 检查去重逻辑是否正常
2. 重新同步该日期的订单（会自动去重）
3. 查看数据库确认数据完整性

### 问题4：浏览器无法启动

**解决方案：**

```bash
# 安装Playwright浏览器
npx playwright install chromium

# 如果还有问题，安装系统依赖
npx playwright install-deps
```

---

## 🔐 安全建议

1. **配置文件保护**
   - `./config/playwright-config.json` 包含敏感信息
   - 添加到 `.gitignore`
   - 定期备份

2. **登录状态保护**
   - `./playwright-data/` 目录包含登录会话
   - 不要提交到代码仓库
   - 服务器上设置适当的文件权限

3. **API访问控制**
   - 生产环境启用JWT认证
   - 限制API访问权限
   - 记录操作日志

---

## 📈 性能优化

### 1. 并发控制

- 同时同步多个平台时，API会自动并发处理
- 单平台内部是串行处理，避免请求过快

### 2. 浏览器资源管理

```typescript
// 长时间不使用时关闭浏览器
await meituanSync.closeBrowser();
await elemeSync.closeBrowser();
await jdSync.closeBrowser();
```

### 3. 批量同步建议

- 推荐每次批量同步不超过30天
- 大批量数据建议分批次处理
- 注意观察内存使用情况

---

## 📝 完整示例：完整工作流程

```bash
# 1. 首次登录（只需执行一次）
POST http://localhost:3000/playwright/login
{"platform": "meituan"}

POST http://localhost:3000/playwright/login
{"platform": "eleme"}

POST http://localhost:3000/playwright/login
{"platform": "jd"}

# 2. 查看状态
GET http://localhost:3000/playwright/status

# 3. 同步今天的订单
POST http://localhost:3000/playwright/sync-today

# 4. 补录历史数据（如果需要）
POST http://localhost:3000/playwright/sync-all-range
{
  "startDate": "2026-01-01",
  "endDate": "2026-01-18"
}

# 5. 设置自动同步（定时任务会自动执行）
POST http://localhost:3000/playwright/platform/meituan/auto-sync
{"autoSync": true}

# 完成！后续每天会自动同步
```

---

## 🎯 总结

通过Playwright自动化方案：

1. ✅ **不再需要手动抓取curl命令**
2. ✅ **美团的mtgsig签名问题自动解决**
3. ✅ **登录一次，长期有效**
4. ✅ **支持批量同步，效率更高**
5. ✅ **统一管理，操作简单**

**推荐使用流程：**
- 首次使用：登录所有平台
- 日常使用：定时任务自动同步
- 特殊需求：使用API手动同步特定日期

如有问题，请查看后端日志获取详细信息。
