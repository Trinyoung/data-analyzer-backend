# 订单同步问题排查与修复

## 🐛 常见同步错误及解决方案

### 1. 错误：`browserContext.newPage: Target page, context or browser has been closed`

**问题原因：**
- 登录后浏览器被关闭，但程序仍持有已关闭的上下文引用
- 同步时尝试使用已关闭的上下文创建新页面

**已修复：**
✅ 在三个平台的同步服务中添加了自动检测和重新初始化逻辑：

```typescript
// 尝试创建新页面
try {
  page = await this.context!.newPage();
} catch (error: any) {
  // 如果失败，重新初始化浏览器上下文
  this.logger.warn(`浏览器上下文已失效: ${error.message}`);
  this.context = null;
  await this.initBrowser(true);
  page = await this.context!.newPage();
}
```

**无需手动操作，系统会自动恢复！**

---

### 2. 错误：`请求失败: Failed to fetch`（饿了么）

**问题原因：**
- 饿了么服务可能缺少有效的配置
- 或登录状态已失效

**解决方案：**

#### 方式1：重新登录（推荐）
```bash
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"eleme"}'
```

在浏览器中使用扫码登录，确保登录成功。

#### 方式2：检查登录状态
```bash
curl http://localhost:3000/playwright/status
```

查看饿了么的 `loginStatus` 是否为 `true`。

---

### 3. 同步成功但0条订单

**可能原因：**
1. 登录状态已失效
2. 选择的日期没有订单数据
3. 页面操作失败（日期选择器未正确设置）

**解决方案：**

#### 步骤1：验证登录状态
```bash
# 检查所有平台状态
curl http://localhost:3000/playwright/status

# 如果某平台未登录，重新登录
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"jd"}'  # 或 meituan/eleme
```

#### 步骤2：测试同步昨天的数据
```bash
# 使用昨天的日期测试
curl -X POST http://localhost:3000/playwright/sync-all \
  -H "Content-Type: application/json" \
  -d '{"date":"2026-01-19"}'
```

#### 步骤3：查看详细日志
启动服务时查看控制台输出，会显示详细的同步过程：
```
[JdPlaywrightSyncService] 开始同步京东订单 - 日期: 2026-01-20
[JdPlaywrightSyncService] 访问订单管理页面...
[JdPlaywrightSyncService] 选择日期: 2026-01-20
[JdPlaywrightSyncService] [请求1] 拦截到 15 条订单，累计: 15
```

如果没有看到"拦截到订单"的日志，说明：
- 页面访问失败
- 日期选择未生效
- 当天确实没有订单

---

## 🔧 预防措施

### 1. 保持登录状态有效

**登录后不要手动关闭浏览器数据：**
```bash
# 不要删除这个目录
playwright-data/
  ├── meituan/
  ├── eleme/
  └── jd/
```

这些目录保存了登录状态和Cookie。

### 2. 定期验证登录状态

建议每周验证一次：
```bash
curl http://localhost:3000/playwright/status
```

如果发现某个平台 `loginStatus: false`，立即重新登录。

### 3. 使用自动同步

不要频繁手动触发同步，让定时任务自动执行：
```typescript
// 系统已配置每天23点自动同步
@Cron('0 0 23 * * *')
async dailySync() {
  await this.playwrightController.syncToday();
}
```

---

## 📋 完整的故障排查流程

### 步骤1：检查登录状态
```bash
curl http://localhost:3000/playwright/status
```

**预期输出：**
```json
{
  "platforms": [
    {
      "platform": "meituan",
      "loginStatus": true,  // ✅ 应该是 true
      "enabled": true
    }
  ]
}
```

### 步骤2：如果登录状态为 false，重新登录
```bash
# 美团
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"meituan"}'

# 饿了么
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"eleme"}'

# 京东
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"jd"}'
```

**重要：使用扫码登录，不要用账号密码！**

### 步骤3：测试单平台同步
```bash
# 测试美团
curl -X POST http://localhost:3000/playwright/sync \
  -H "Content-Type: application/json" \
  -d '{
    "platform": "meituan",
    "date": "2026-01-19"
  }'
```

### 步骤4：如果单平台成功，同步所有平台
```bash
curl -X POST http://localhost:3000/playwright/sync-today
```

---

## 🚨 特殊情况处理

### 情况1：浏览器无法启动

**错误信息：**
```
browserType.launchPersistentContext: Executable doesn't exist
```

**解决方案：**
```bash
# 重新安装Chromium
npx playwright install chromium
```

### 情况2：端口冲突

**错误信息：**
```
Error: listen EADDRINUSE: address already in use :::3000
```

**解决方案：**
```bash
# Windows
netstat -ano | findstr :3000
taskkill /PID <PID> /F

# Linux/Mac
lsof -i :3000
kill -9 <PID>
```

### 情况3：持久化目录权限问题

**错误信息：**
```
Error: EACCES: permission denied, mkdir 'playwright-data'
```

**解决方案：**
```bash
# Windows（以管理员身份运行）
icacls playwright-data /grant Everyone:F

# Linux/Mac
chmod -R 755 playwright-data
```

### 情况4：登录状态频繁失效

**可能原因：**
- 平台检测到异常登录
- Cookie被清除

**解决方案：**
1. 清理持久化数据重新登录：
   ```bash
   # Windows
   rmdir /s /q playwright-data
   
   # Linux/Mac
   rm -rf playwright-data
   ```

2. 重新登录（使用扫码）

3. 等待24小时后再次使用（避免被平台限制）

---

## 💡 最佳实践

### 1. 首次使用完整流程

```bash
# 1. 安装依赖
npm install
npx playwright install chromium

# 2. 启动服务
npm run start:dev

# 3. 登录所有平台（使用扫码）
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"meituan"}'

curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"eleme"}'

curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"jd"}'

# 4. 验证登录
curl http://localhost:3000/playwright/status

# 5. 同步今天的订单
curl -X POST http://localhost:3000/playwright/sync-today

# 6. 补录历史数据（可选）
curl -X POST http://localhost:3000/playwright/sync-all-range \
  -H "Content-Type: application/json" \
  -d '{"startDate":"2026-01-01","endDate":"2026-01-19"}'
```

### 2. 日常使用

```bash
# 方式1：让定时任务自动运行（推荐）
# 无需操作，每天23点自动同步

# 方式2：手动触发
curl -X POST http://localhost:3000/playwright/sync-today
```

### 3. 监控和维护

```bash
# 每周检查一次登录状态
curl http://localhost:3000/playwright/status

# 如果有问题，查看服务日志
# 控制台会显示详细的同步过程和错误信息
```

---

## 📊 错误代码对照表

| 错误信息 | 原因 | 解决方案 |
|---------|------|---------|
| `browserContext.newPage: ... closed` | 浏览器上下文已关闭 | ✅ 已自动修复 |
| `Failed to fetch` | 网络请求失败/登录失效 | 重新登录 |
| `Target page ... closed` | 页面已关闭 | ✅ 已自动修复 |
| `需要先登录` | 登录状态失效 | 重新登录 |
| `同步成功但0条订单` | 日期无数据或页面操作失败 | 检查日期/重新登录 |
| `请求被防护系统拦截` | 触发反爬机制 | 使用扫码登录/等待后重试 |

---

## 🔗 相关文档

- `PLAYWRIGHT_QUICKSTART.md` - 快速开始指南
- `ANTI_DETECTION_README.md` - 反爬机制应对说明
- `LOGIN_FIX_README.md` - 登录超时问题修复

---

## 📞 获取帮助

如果按照以上步骤仍无法解决问题：

1. **查看服务日志** - 控制台会显示详细的错误信息
2. **检查网络连接** - 确保可以访问平台网站
3. **重启服务** - 有时简单的重启就能解决问题
4. **清理并重新开始** - 删除 `playwright-data/` 目录后重新登录

---

**记住：**
- ✅ **始终使用扫码登录**
- ✅ **保持 `playwright-data/` 目录完整**
- ✅ **定期检查登录状态**
- ✅ **让定时任务自动运行**
- ✅ **遇到问题先重新登录**
