# 饿了么"账号查询接口卡住"问题解决方案

## 🔍 问题描述

饿了么登录页面在加载时会调用一个接口来查询已登录的账号列表，但这个接口调用会卡住，导致页面一直显示"加载账号"，无法进入到扫码登录界面。

## 📊 登录流程分析

### 正常流程

```
访问登录页
  ↓
调用账号查询接口 ← 卡在这里！
  ↓
返回账号列表
  ↓
显示账号选择界面（或直接显示二维码）
  ↓
用户扫码登录
```

### 当前问题

```
访问登录页
  ↓
调用账号查询接口
  ↓
⏳ 接口一直没有响应...
  ↓
⏳ 页面卡在"加载账号"...
  ↓
❌ 超时或一直等待
```

## ✅ 已实施的修复

我已经对代码做了以下改进：

### 1. **添加网络请求监听**

```typescript
// 监听所有网络请求
page.on('request', (request) => {
  const url = request.url();
  if (url.includes('account') || url.includes('user') || url.includes('query')) {
    this.logger.debug(`📡 检测到请求: ${url}`);
    accountApiCalled = true;
  }
});

// 监听响应
page.on('response', (response) => {
  const url = response.url();
  if (url.includes('account') || url.includes('user')) {
    const status = response.status();
    if (status === 200) {
      accountApiCompleted = true;
      this.logger.log('✅ 账号查询接口调用成功');
    }
  }
});
```

### 2. **等待接口完成**

```typescript
// 如果检测到账号查询接口，等待其完成
if (accountApiCalled) {
  this.logger.log('📡 检测到账号查询接口已调用，等待响应...');
  
  // 最多等待60秒
  const startTime = Date.now();
  while (!accountApiCompleted && !accountApiError && Date.now() - startTime < 60000) {
    await page.waitForTimeout(1000);
    
    // 每5秒输出一次等待状态
    if ((Date.now() - startTime) % 5000 < 1000) {
      this.logger.log(`⏳ 等待账号查询接口响应... (${Math.floor((Date.now() - startTime) / 1000)}秒)`);
    }
  }
}
```

### 3. **增加账号选择界面检测**

```typescript
// 检测是否有账号选择界面
const hasAccountList = !!document.querySelector(
  '[class*="account"], [class*="shop"], .account-item, .shop-item'
);

const hasAccountText = 
  bodyText.includes('选择账号') || 
  bodyText.includes('切换账号') ||
  bodyText.includes('选择门店');
```

### 4. **自动选择账号**

```typescript
// 如果检测到账号选择界面，尝试自动点击
if (pageInfo.hasAccountList || pageInfo.hasAccountSelectButton) {
  this.logger.log('检测到账号选择界面，尝试自动选择第一个账号...');
  
  const clicked = await page.evaluate(() => {
    // 查找并点击账号选择按钮
    const buttons = document.querySelectorAll('button, a, [role="button"]');
    for (const btn of buttons) {
      if (btn.innerText.includes('选择') || btn.innerText.includes('账号')) {
        btn.click();
        return true;
      }
    }
    return false;
  });
  
  if (clicked) {
    this.logger.log('✅ 已点击账号选择按钮');
  }
}
```

### 5. **延长等待时间**

```typescript
// 从 45秒 增加到 60秒
{ timeout: 60000, polling: 1000 }
```

## 🛠️ 诊断工具

我创建了一个专门的诊断脚本来帮你找出问题：

### 运行诊断脚本

```bash
node test-eleme-account-api.js
```

**这个脚本会：**
1. ✅ 监听所有网络请求和响应
2. ✅ 特别关注账号查询相关的接口
3. ✅ 实时显示接口调用状态
4. ✅ 检测哪些接口卡住了（一直 pending）
5. ✅ 每5秒输出一次状态报告
6. ✅ 保存完整的诊断报告到 JSON 文件
7. ✅ 自动截图
8. ✅ 保持浏览器打开，方便你手动检查

### 预期输出

```
访问登录页: https://melody.shop.ele.me/logined?add=1

----------------------------------------
网络请求监听已启动
----------------------------------------

📡 [2026-01-21T06:00:01.000Z] 请求: GET https://melody.shop.ele.me/api/user/account/query
📥 [2026-01-21T06:00:03.000Z] 响应: 200 https://melody.shop.ele.me/api/user/account/query
   响应数据: {"success":true,"data":[{"accountId":"123","shopName":"我的门店"}]}

[5秒] 总请求: 15, 总响应: 14, 账号相关: 1
[10秒] 总请求: 18, 总响应: 18, 账号相关: 1

✅ [12秒] 检测到二维码，页面加载完成！

诊断结果:
账号相关接口详情:
1. GET https://melody.shop.ele.me/api/user/account/query
   状态: 200
   响应时间: 2026-01-21T06:00:03.000Z (耗时 2.15秒)
```

### 如果接口卡住，会显示：

```
📡 [2026-01-21T06:00:01.000Z] 请求: GET https://melody.shop.ele.me/api/user/account/query

[5秒] 总请求: 15, 总响应: 14, 账号相关: 1
   ⏳ 等待响应的账号接口: 1 个
      - https://melody.shop.ele.me/api/user/account/query... (等待 5秒)

[10秒] 总请求: 15, 总响应: 14, 账号相关: 1
   ⏳ 等待响应的账号接口: 1 个
      - https://melody.shop.ele.me/api/user/account/query... (等待 10秒)

⚠️  警告：以下接口可能卡住了（一直没有响应）:
   - https://melody.shop.ele.me/api/user/account/query
```

## 🔧 解决方案

### 方案 1：清除浏览器数据重试

```bash
# 删除持久化数据
rm -rf ./playwright-data/eleme

# 或者 Windows PowerShell
Remove-Item -Recurse -Force ./playwright-data/eleme

# 然后重新登录
node test-eleme-account-api.js
```

### 方案 2：使用无痕模式（临时）

修改 `login()` 方法中的初始化调用：

```typescript
// 不使用持久化上下文
await this.initBrowser(false, false);
```

这样每次都是全新的浏览器环境，不会受旧数据影响。

### 方案 3：添加接口拦截和模拟

如果账号查询接口一直卡住，可以拦截并模拟响应：

```typescript
// 拦截账号查询接口
await page.route('**/account/**', route => {
  // 返回模拟数据
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      success: true,
      data: []  // 空账号列表，让页面直接显示扫码界面
    })
  });
});
```

### 方案 4：跳过账号查询，直接访问订单页

如果登录一直有问题，可以尝试直接访问订单页面（需要已有 Cookie）：

```typescript
// 跳过登录页，直接访问订单页面
await page.goto('https://napos-order-pc.faas.ele.me/');
```

## 📋 诊断步骤

### 步骤 1：运行诊断脚本

```bash
node test-eleme-account-api.js
```

### 步骤 2：观察输出

**查看是否有卡住的接口：**
- 如果看到 "⏳ 等待响应的账号接口: X 个"
- 并且等待时间一直增加（10秒、15秒、20秒...）
- 说明接口确实卡住了

### 步骤 3：查看浏览器

在浏览器窗口中：
1. 打开开发者工具（F12）
2. 切换到 Network 标签
3. 查看是否有 pending 的请求（红色或一直转圈）
4. 记录这个接口的 URL

### 步骤 4：查看诊断报告

```bash
cat ./debug-screenshots/eleme-account-api-report.json
```

报告会包含：
- 所有账号相关接口的详细信息
- 卡住的接口 URL
- 等待时间

### 步骤 5：根据结果采取行动

#### 情况 A：接口确实卡住了

**告诉我接口的 URL**，我会：
1. 添加拦截规则跳过这个接口
2. 或者添加超时强制继续
3. 或者模拟响应

#### 情况 B：接口正常返回，但页面仍在加载

可能是前端 JavaScript 的问题，我会：
1. 调整等待策略
2. 添加强制跳过加载状态的逻辑

#### 情况 C：没有检测到账号查询接口

说明接口 URL 不包含我们监听的关键词，我会：
1. 根据你提供的实际 URL 更新监听规则
2. 或者使用通用的网络等待策略

## 💡 可能的根本原因

### 原因 1：网络问题或防火墙

账号查询接口可能被防火墙阻止或网络超时。

**检查：**
- 查看开发者工具 Network 标签
- 检查接口是否返回了 CORS 错误
- 检查是否有网络错误

### 原因 2：Cookie 或认证问题

接口需要特定的 Cookie 或 Token，但持久化上下文中的数据可能已过期。

**解决：**
```bash
# 清除旧数据
rm -rf ./playwright-data/eleme
```

### 原因 3：接口已废弃或变更

饿了么可能已经更改了账号查询的实现方式。

**检查：**
- 在普通浏览器中访问登录页，看是否正常
- 对比 Playwright 和普通浏览器的网络请求差异

### 原因 4：反爬虫检测

即使我们已添加反检测配置，饿了么可能检测到了自动化并阻止了接口调用。

**解决：**
- 使用真实的浏览器配置文件
- 增加随机延迟
- 模拟真实用户行为

## 🚀 解决方案汇总

### 方案 A：使用诊断脚本找出问题

```bash
node test-eleme-account-api.js
```

**目的：**
- 找出是哪个接口卡住了
- 了解接口的实际 URL
- 查看接口响应状态

**然后根据诊断结果：**
- 如果找到卡住的接口 URL → 告诉我，我添加拦截规则
- 如果接口正常但页面不更新 → 可能是前端逻辑问题
- 如果没有检测到接口 → 可能使用了不同的通信方式

---

### 方案 B：使用强制跳过脚本

```bash
node test-eleme-force-skip.js
```

**这个脚本会：**
1. ✅ 使用全新的数据目录（避免旧数据干扰）
2. ✅ 拦截可能卡住的账号查询接口
3. ✅ 返回模拟的空账号列表
4. ✅ 让页面直接显示登录界面

**适用场景：**
- 诊断确认是接口卡住
- 需要快速测试登录
- 临时绕过账号查询

---

### 方案 C：清除浏览器数据重新开始

```bash
# Windows PowerShell
Remove-Item -Recurse -Force ./playwright-data/eleme

# 或者 Git Bash
rm -rf ./playwright-data/eleme

# 然后重新登录
POST http://localhost:3000/playwright/login
{ "platform": "eleme" }
```

**原理：**
- 清除所有旧的 Cookie、缓存、LocalStorage
- 使用全新的浏览器环境
- 避免旧数据导致的接口异常

---

### 方案 D：修改代码添加接口拦截（永久解决）

如果通过诊断找到了卡住的接口 URL，可以在代码中添加拦截：

```typescript
// 在 login() 方法中添加
await page.route('**/account/query', route => {
  // 拦截卡住的接口，返回模拟数据
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data: [] })
  });
});
```

---

### 方案 E：使用不同的登录入口

如果当前登录页一直有问题，可以尝试其他登录入口：

```typescript
// 尝试不同的 URL
const urls = [
  'https://melody.shop.ele.me/logined?add=1',        // 当前使用的
  'https://napos-order-pc.faas.ele.me/',             // 订单页面直接登录
  'https://h5.ele.me/login/',                        // H5登录页
  'https://e.ele.me/login',                          // 备用登录
];
```

---

---

## 📊 已实施的代码改进

我已经在 `eleme-playwright-sync.service.ts` 中添加了以下改进：

### 1. 网络请求监听

```typescript
// 监听账号查询接口
page.on('request', (request) => {
  if (url.includes('account') || url.includes('user') || url.includes('query')) {
    this.logger.debug(`📡 检测到请求: ${url}`);
    accountApiCalled = true;
  }
});

// 监听响应
page.on('response', (response) => {
  if (url.includes('account')) {
    if (response.status() === 200) {
      accountApiCompleted = true;
      this.logger.log('✅ 账号查询接口调用成功');
    }
  }
});
```

### 2. 主动等待接口完成

```typescript
if (accountApiCalled) {
  // 等待接口完成，最多60秒
  while (!accountApiCompleted && Date.now() - startTime < 60000) {
    await page.waitForTimeout(1000);
    // 每5秒输出状态
  }
}
```

### 3. 账号选择界面检测

```typescript
const pageInfo = await page.evaluate(() => {
  // 检查是否有账号选择界面
  const hasAccountList = !!document.querySelector('[class*="account"]');
  const hasAccountText = bodyText.includes('选择账号');
  // ...
});
```

### 4. 自动选择账号

```typescript
if (pageInfo.hasAccountList) {
  // 尝试自动点击第一个账号
  const clicked = await page.evaluate(() => {
    const buttons = document.querySelectorAll('button, a');
    for (const btn of buttons) {
      if (btn.innerText.includes('选择') || btn.innerText.includes('账号')) {
        btn.click();
        return true;
      }
    }
  });
}
```

### 5. 延长最大等待时间

```typescript
// 从 45秒 → 60秒
{ timeout: 60000, polling: 1000 }
```

---

## 🎯 立即行动步骤

### 第一步：运行诊断（必做）

```bash
node test-eleme-account-api.js
```

**观察输出，找出：**
1. 是否有账号查询接口被调用？
2. 接口的 URL 是什么？
3. 接口是否返回了响应？
4. 如果卡住，等待了多久？

**然后把结果告诉我：**
- 📋 完整的控制台输出
- 🖼️ 截图文件
- 🌐 浏览器开发者工具 Network 标签的截图

---

### 第二步：尝试强制跳过

```bash
node test-eleme-force-skip.js
```

**这个脚本会：**
1. 使用全新的数据目录
2. 拦截可能卡住的接口
3. 返回模拟数据
4. 强制让页面继续

**如果成功：**
- 页面会显示登录界面或二维码
- 可以正常扫码登录
- 说明确实是接口问题

---

### 第三步：清除数据重试

```bash
# 删除旧的浏览器数据
rm -rf ./playwright-data/eleme

# 重新登录
POST http://localhost:3000/playwright/login
{ "platform": "eleme" }
```

---

## 🚀 临时解决方案（如果急用）

### 跳过策略：直接修改代码强制跳过

<function_calls>
<invoke name="StrReplace">
<parameter name="path">d:\my_projects\data-analyzer-backend\src\eleme-sync\services\eleme-playwright-sync.service.ts