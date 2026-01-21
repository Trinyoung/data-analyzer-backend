# Playwright自动化 - 快速启动指南

## 🚀 5分钟快速上手

本指南将帮助你在5分钟内完成Playwright自动化的设置和首次使用。

---

## 📋 前提条件

- ✅ Node.js已安装（>= 16）
- ✅ 项目已启动：`npm run start:dev`
- ✅ MongoDB已运行

---

## 🔧 第一步：安装Playwright

```bash
# 1. 安装依赖
npm install

# 2. 安装Chromium浏览器
npx playwright install chromium

# 3. (Linux用户) 安装系统依赖
npx playwright install-deps
```

**Windows用户注意：** 如果遇到权限问题，以管理员身份运行终端。

---

## 🌟 第二步：登录三个平台（一次性操作）

### ⚠️ 重要提示：登录过程说明

在调用登录API后，您会看到以下情况：

1. **浏览器自动打开** - 系统会启动一个Chromium浏览器窗口
2. **页面加载或跳转** - 浏览器会访问平台的商家后台
3. **可能出现空白页** - 这是正常的！程序正在等待您完成登录
4. **扫码登录** - 在浏览器中使用手机扫码完成登录
5. **自动保存状态** - 登录成功后，状态会永久保存在 `playwright-data/` 目录
6. **自动关闭** - 登录成功后，浏览器会在5秒后自动关闭

**耐心等待：** 程序会等待最多120秒供您完成登录，请保持浏览器窗口打开。

---

### 1. 登录美团

```bash
# 使用curl或Postman发送请求
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"meituan"}'
```

**操作步骤：**
1. 发送请求后，会自动打开浏览器
2. 浏览器会访问美团商家后台订单页面
3. 如果未登录，页面会跳转到登录页
4. **⚠️ 重要：点击"扫码登录"，不要使用账号密码登录！**
5. 使用美团APP扫描页面上的二维码
6. 在手机上确认登录
7. 登录成功后，浏览器在5秒后自动关闭
8. 登录状态会永久保存，下次无需重新登录

**⚠️ 关于账号密码登录的警告：**
- ❌ 美团有反爬机制，账号密码登录会触发滑动验证码
- ❌ 验证码很难通过，容易失败
- ❌ 验证失败会导致页面变成空白
- ✅ 强烈建议使用扫码登录，安全快速且不会触发验证码

**预期行为（已优化）：**

✅ **登录流程已改进，现在有充足的时间完成登录：**
1. 浏览器打开，访问平台订单页面
2. 如果已登录：显示订单页面，2秒后自动关闭，显示 "✅ 检测到已登录状态"
3. 如果未登录：页面跳转到登录页，控制台显示：
   ```
   ╔═══════════════════════════════════════╗
   ║   请在浏览器中扫码登录（等待120秒）   ║
   ║   登录成功后，程序会自动继续...       ║
   ╚═══════════════════════════════════════╝
   ```
4. 您有 **完整的120秒** 完成扫码登录
5. 程序每秒自动检查登录状态，成功后立即继续
6. 登录成功后，显示 "✅ 登录成功"，5秒后自动关闭浏览器

**常见问题：**

❓ **浏览器页面变成空白怎么办？**
- ✅ **这是正常的！** 程序正在等待您完成登录（最多等待120秒）
- **操作：** 保持浏览器窗口打开，在手机上完成扫码登录
- **提示：** 控制台会显示倒计时提示框，告诉您程序正在等待

❓ **页面一直显示"加载中"？**
- ✅ **这是正常的！** 程序正在等待登录完成
- **操作：** 使用手机扫描页面上的二维码登录
- **时间：** 您有完整的120秒（2分钟）来完成登录

❓ **登录超时怎么办？**
- **重试：** 重新运行登录命令，120秒内完成扫码
- **清理：** 如果多次失败，删除 `playwright-data/meituan/` 目录后重试
- **网络：** 确保网络连接正常，页面能正常加载

❓ **控制台显示"✅ 登录成功"但浏览器还没关闭？**
- ✅ **这是正常的！** 浏览器会在5秒后自动关闭，让您确认登录状态

❓ **账号密码登录出现滑动验证码怎么办？**
- ⚠️ **这是美团的反爬机制**
- **解决方案：** 切换到扫码登录
  1. 如果已经触发验证码，可以尝试手动完成验证
  2. 或者关闭当前浏览器，重新调用登录API
  3. 在新打开的页面中点击"扫码登录"
- **预防措施：** 不要使用账号密码登录，直接使用扫码登录

❓ **为什么强烈推荐扫码登录？**
- ✅ 扫码登录几乎不会触发验证码
- ✅ 更安全，不需要输入密码
- ✅ 登录速度更快
- ✅ 不会被平台标记为异常登录
- ❌ 账号密码登录95%会触发滑动验证码

### 2. 登录饿了么

```bash
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"eleme"}'
```

**操作步骤：**
1. 浏览器打开饿了么商家后台
2. 使用手机扫码登录（推荐）
3. 登录成功后自动保存状态

### 3. 登录京东

```bash
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"jd"}'
```

**操作步骤：**
1. 浏览器打开京东商家后台
2. 使用京东APP扫码登录（推荐）
3. 登录成功后自动保存状态

---

**💡 重要提示：**
- ✅ **三个平台都建议使用扫码登录**
- ✅ 登录是一次性操作，状态会保存在 `playwright-data/` 目录中
- ✅ 下次同步时会自动使用保存的登录状态，无需重新登录
- ⚠️ 避免使用账号密码登录，容易触发验证码
- 📖 更多反爬机制说明，请查看 `ANTI_DETECTION_README.md`

---

## 📊 第三步：验证登录状态

```bash
curl http://localhost:3000/playwright/status
```

**期望输出：**

```json
{
  "platforms": [
    {
      "platform": "meituan",
      "loginStatus": true,  ✅ 已登录
      "lastLoginTime": "2026-01-19 10:30:00",
      "needsUpdate": false,
      "enabled": true
    },
    {
      "platform": "eleme",
      "loginStatus": true,  ✅ 已登录
      ...
    },
    {
      "platform": "jd",
      "loginStatus": true,  ✅ 已登录
      ...
    }
  ],
  "summary": {
    "total": 3,
    "loggedIn": 3  ✅ 3个平台都已登录
  }
}
```

---

## 🎯 第四步：开始同步订单

### 方式1：一键同步今天的订单（推荐）

```bash
curl -X POST http://localhost:3000/playwright/sync-today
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
      "data": { "orderCount": 25, "savedCount": 25 }
    },
    "eleme": {
      "success": true,
      "data": { "orderCount": 18, "savedCount": 18 }
    },
    "jd": {
      "success": true,
      "data": { "orderCount": 12, "savedCount": 12 }
    }
  }
}
```

### 方式2：同步指定日期

```bash
curl -X POST http://localhost:3000/playwright/sync-all \
  -H "Content-Type: application/json" \
  -d '{"date":"2026-01-18"}'
```

### 方式3：补录历史数据（批量）

```bash
curl -X POST http://localhost:3000/playwright/sync-all-range \
  -H "Content-Type: application/json" \
  -d '{"startDate":"2026-01-10","endDate":"2026-01-19"}'
```

---

## ⚙️ 第五步：设置自动同步（可选）

### 方式1：通过定时任务（推荐）

代码已经包含定时任务配置，每天23点自动同步。

查看 `src/unified-order/services/unified-order-scheduler.service.ts`：

```typescript
@Cron('0 0 23 * * *')  // 每天23点执行
async dailySync() {
  // 调用Playwright自动同步
  await this.playwrightController.syncToday();
}
```

### 方式2：手动启用自动同步

```bash
# 美团
curl -X POST http://localhost:3000/playwright/platform/meituan/auto-sync \
  -H "Content-Type: application/json" \
  -d '{"autoSync":true}'

# 饿了么
curl -X POST http://localhost:3000/playwright/platform/eleme/auto-sync \
  -H "Content-Type: application/json" \
  -d '{"autoSync":true}'

# 京东
curl -X POST http://localhost:3000/playwright/platform/jd/auto-sync \
  -H "Content-Type: application/json" \
  -d '{"autoSync":true}'
```

---

## ✅ 完成！

恭喜你已经完成所有设置！现在：

1. ✅ 三个平台都已登录
2. ✅ 可以随时同步订单
3. ✅ 定时任务会每天自动同步
4. ✅ **不再需要手动抓取curl命令**

---

## 📱 使用Postman测试（推荐）

### 1. 导入Postman Collection

创建新的Collection，添加以下请求：

#### GET 查看状态
```
GET http://localhost:3000/playwright/status
```

#### POST 登录美团
```
POST http://localhost:3000/playwright/login
Content-Type: application/json

{
  "platform": "meituan"
}
```

#### POST 同步今天
```
POST http://localhost:3000/playwright/sync-today
```

#### POST 同步指定日期
```
POST http://localhost:3000/playwright/sync
Content-Type: application/json

{
  "platform": "meituan",
  "date": "2026-01-19"
}
```

#### POST 批量同步
```
POST http://localhost:3000/playwright/sync-all-range
Content-Type: application/json

{
  "startDate": "2026-01-01",
  "endDate": "2026-01-19"
}
```

---

## 🔍 常见问题

### Q1: 浏览器无法启动？

```bash
# 解决方案：重新安装浏览器
npx playwright install chromium
npx playwright install-deps  # Linux用户
```

### Q2: 登录后显示"需要先登录"？

```bash
# 解决方案：检查登录状态
curl http://localhost:3000/playwright/status

# 如果loginStatus为false，重新登录
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"meituan"}'
```

### Q3: 同步速度慢？

**正常情况：**
- 单日同步：30-60秒
- 批量同步7天：5-10分钟

**如果更慢：**
- 检查网络连接
- 检查平台是否在维护
- 查看后端日志获取详细信息

### Q4: 订单重复？

**自动去重：** 系统会自动根据订单ID去重，不会重复保存。

### Q5: 如何重新登录？

```bash
# 方式1：重置平台配置
curl -X POST http://localhost:3000/playwright/platform/meituan/reset

# 方式2：手动删除登录数据
rm -rf playwright-data/meituan
```

---

## 📊 日常使用流程

### 每天的操作（自动化）

```bash
# 什么都不用做！定时任务会自动执行
# 每天23点自动同步当天订单
```

### 手动补录历史数据

```bash
# 补录最近7天
curl -X POST http://localhost:3000/playwright/sync-all-range \
  -H "Content-Type: application/json" \
  -d '{"startDate":"2026-01-12","endDate":"2026-01-19"}'
```

### 查看同步状态

```bash
# 查看总体状态
curl http://localhost:3000/playwright/status

# 检查是否需要同步
curl http://localhost:3000/playwright/check-sync-needed

# 健康检查
curl http://localhost:3000/playwright/health
```

---

## 🎉 优势总结

### 对比传统方式

| 项目 | 传统curl方式 | Playwright自动化 |
|------|-------------|-----------------|
| 配置更新 | 每天手动抓取 | ✅ 自动处理 |
| 美团签名 | 每次都要更新 | ✅ 自动生成 |
| 登录状态 | 经常过期 | ✅ 持久保存 |
| 批量同步 | 不支持 | ✅ 支持多日期 |
| 操作复杂度 | 高（需要技术知识） | ✅ 低（一键操作） |
| 维护成本 | 高 | ✅ 极低 |

### 节省时间

- **首次设置：** 5分钟
- **每日维护：** 0分钟（自动化）
- **历史数据补录：** 一条命令搞定

---

## 📚 进阶学习

- [完整API文档](./src/playwright/PLAYWRIGHT_API_GUIDE.md)
- [详细README](./src/playwright/README.md)
- [架构设计说明](./src/playwright/README.md#架构设计)

---

## 🆘 需要帮助？

1. 查看后端日志：`npm run start:dev`
2. 检查浏览器控制台
3. 查看配置文件：`config/playwright-config.json`
4. 查看登录数据：`playwright-data/`

---

**祝你使用愉快！** 🎊

现在你已经摆脱了手动配置管理的痛苦，可以专注于数据分析了！
