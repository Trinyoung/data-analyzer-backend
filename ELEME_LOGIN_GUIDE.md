# 饿了么登录使用指南

## 前提条件

### 1. 安装 Playwright 浏览器

首次使用前，请确保已安装 Playwright 浏览器：

```bash
# 安装 Chromium 浏览器（推荐）
npx playwright install chromium

# 或者安装所有浏览器
npx playwright install
```

### 2. 运行诊断脚本

在登录前，建议先运行诊断脚本检查环境：

```bash
node check-playwright.js
```

该脚本会检查：
- ✓ Playwright 模块是否已安装
- ✓ Chromium 浏览器是否可用
- ✓ 持久化上下文目录状态
- ✓ 网络连接是否正常

## 登录步骤

### 步骤 1: 调用登录接口

使用 Postman 或其他工具发送请求：

```http
POST http://localhost:3000/playwright/login
Content-Type: application/json
Authorization: Bearer <your-jwt-token>

{
  "platform": "eleme"
}
```

### 步骤 2: 扫码登录

1. 后端会自动打开 Chrome 浏览器窗口
2. 浏览器会导航到饿了么商家后台登录页面
3. 使用 **饿了么商家版 App** 扫描页面上的二维码
4. 等待登录成功（最多等待 120 秒）

### 步骤 3: 登录成功

登录成功后：
- 浏览器会自动检测到登录状态
- 登录信息会保存到 `./playwright-data/eleme` 目录
- 下次登录时会自动使用保存的登录状态
- 浏览器窗口会在 5 秒后自动关闭

## 登录日志说明

### 成功的登录日志示例

```
[ElemePlaywrightSyncService] 开始饿了么登录流程...
[ElemePlaywrightSyncService] 正在初始化浏览器...
[ElemePlaywrightSyncService] ✅ 浏览器初始化成功
[ElemePlaywrightSyncService] ✅ 创建新页面成功
[ElemePlaywrightSyncService] 访问饿了么商家后台: https://napos-order-pc.faas.ele.me/
[ElemePlaywrightSyncService] ✅ 页面访问成功
[ElemePlaywrightSyncService] 等待页面加载完成...
[ElemePlaywrightSyncService] 检查当前登录状态...
[ElemePlaywrightSyncService] 当前URL: https://napos-order-pc.faas.ele.me/...
[ElemePlaywrightSyncService] 登录状态: ❌ 未登录
[ElemePlaywrightSyncService] ╔═══════════════════════════════════════╗
[ElemePlaywrightSyncService] ║   请在浏览器中扫码登录（等待120秒）   ║
[ElemePlaywrightSyncService] ║   登录成功后，程序会自动继续...       ║
[ElemePlaywrightSyncService] ║   提示：请使用饿了么商家版App扫码    ║
[ElemePlaywrightSyncService] ╚═══════════════════════════════════════╝
[ElemePlaywrightSyncService] ✅ 检测到登录成功！
[ElemePlaywrightSyncService] 正在验证登录状态...
[ElemePlaywrightSyncService] ╔═══════════════════════════════════════╗
[ElemePlaywrightSyncService] ║   ✅ 登录验证成功！                  ║
[ElemePlaywrightSyncService] ║   登录状态已保存到持久化上下文      ║
[ElemePlaywrightSyncService] ║   下次同步将自动使用保存的登录状态  ║
[ElemePlaywrightSyncService] ╚═══════════════════════════════════════╝
[ElemePlaywrightSyncService] 已保存 15 个 Cookie
[ElemePlaywrightSyncService] 提示：浏览器窗口将在5秒后自动关闭...
```

### 已登录状态的日志示例

如果之前已经登录过，下次会直接使用保存的登录状态：

```
[ElemePlaywrightSyncService] 开始饿了么登录流程...
[ElemePlaywrightSyncService] 浏览器已启动，跳过初始化
[ElemePlaywrightSyncService] ✅ 创建新页面成功
[ElemePlaywrightSyncService] 访问饿了么商家后台: https://napos-order-pc.faas.ele.me/
[ElemePlaywrightSyncService] ✅ 页面访问成功
[ElemePlaywrightSyncService] 等待页面加载完成...
[ElemePlaywrightSyncService] 检查当前登录状态...
[ElemePlaywrightSyncService] 当前URL: https://napos-order-pc.faas.ele.me/...
[ElemePlaywrightSyncService] 登录状态: ✅ 已登录
[ElemePlaywrightSyncService] ╔═══════════════════════════════════════╗
[ElemePlaywrightSyncService] ║   ✅ 检测到已登录状态！              ║
[ElemePlaywrightSyncService] ║   无需重新登录，可以直接同步订单    ║
[ElemePlaywrightSyncService] ╚═══════════════════════════════════════╝
```

## 常见问题

### 1. 浏览器启动失败

**错误信息：**
```
❌ 浏览器初始化失败: Executable doesn't exist
```

**解决方案：**
```bash
npx playwright install chromium
```

### 2. 页面访问超时

**错误信息：**
```
❌ 页面访问失败: Navigation timeout
```

**解决方案：**
- 检查网络连接
- 检查饿了么网站是否可访问
- 稍后重试

### 3. 登录超时（120秒）

**错误信息：**
```
❌ 登录超时（120秒），未检测到登录成功
```

**解决方案：**
1. 确保使用 **饿了么商家版 App** 扫码（不是用户版）
2. 扫码后等待页面跳转完成
3. 检查手机网络连接
4. 重试登录

### 4. 登录状态过期

如果登录状态过期，需要重新登录：

1. 重置平台配置：
```http
POST http://localhost:3000/playwright/platform/eleme/reset
Authorization: Bearer <your-jwt-token>
```

2. 重新登录：
```http
POST http://localhost:3000/playwright/login
Authorization: Bearer <your-jwt-token>

{
  "platform": "eleme"
}
```

## 登录后的操作

### 同步订单

登录成功后，即可同步订单：

```http
POST http://localhost:3000/playwright/sync
Content-Type: application/json
Authorization: Bearer <your-jwt-token>

{
  "platform": "eleme",
  "date": "2026-01-21"
}
```

### 查看平台状态

```http
GET http://localhost:3000/playwright/status
Authorization: Bearer <your-jwt-token>
```

### 检查登录状态

```http
GET http://localhost:3000/playwright/config/eleme
Authorization: Bearer <your-jwt-token>
```

## 技术细节

### 持久化上下文

- 登录信息保存在 `./playwright-data/eleme` 目录
- 包含所有 Cookie 和本地存储数据
- 下次启动时自动加载

### 登录检测机制

检测以下 Cookie 来判断登录状态：
- `USERID`
- `SID`
- `ELEME_KEY`
- `ubt_ssid`
- `track_id`

### 反检测配置

使用以下配置避免被检测为自动化：
- 禁用 `webdriver` 标识
- 注入 Chrome 运行时对象
- 设置真实的 User-Agent
- 禁用自动化特征

## 维护建议

1. **定期检查登录状态**：建议每天检查一次登录状态
2. **及时更新**：如果登录失败，及时重新登录
3. **备份配置**：可以导出配置进行备份
4. **清理旧数据**：定期清理 `playwright-data` 目录下的旧数据

## 相关命令

```bash
# 运行诊断脚本
node check-playwright.js

# 安装 Playwright 浏览器
npx playwright install chromium

# 启动开发服务器
pnpm start:dev

# 查看日志
# 日志在终端窗口实时显示
```

## 支持

如有问题，请查看：
1. 后端日志输出
2. 浏览器控制台错误
3. 网络请求状态
4. Playwright 官方文档：https://playwright.dev
