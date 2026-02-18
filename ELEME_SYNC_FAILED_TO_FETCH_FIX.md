# 🔧 饿了么同步"Failed to fetch"错误修复

## 🔍 问题描述

登录成功后，同步订单时出现错误：

```
ERROR [ElemePlaywrightSyncService] 获取订单数据失败: 请求失败: Failed to fetch
ERROR [ElemePlaywrightSyncService] 同步订单数据失败: 请求失败: Failed to fetch
```

---

## 📊 错误分析

### 错误位置

在 `fetchOrdersWithPlaywright()` 方法中，使用 `page.evaluate()` 执行浏览器内 `fetch()` 请求时失败。

### 可能原因

1. **Cookie 未正确传递** - fetch 默认不携带跨域 Cookie
2. **页面上下文不正确** - 直接 evaluate 而没有先导航到目标域
3. **CORS 问题** - 跨域请求被阻止
4. **缺少 credentials** - fetch 需要明确指定 `credentials: 'include'`

---

## ✅ 已实施的修复

### 修复 1：添加预导航步骤

在发起 fetch 请求前，先导航到订单页面，确保 Cookie 和上下文正确：

```typescript
// 先导航到订单页面，确保Cookie和上下文正确
this.logger.debug('导航到订单页面，确保上下文正确...');
try {
  await page.goto('https://napos-order-pc.faas.ele.me/', {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });
  this.logger.debug('✅ 订单页面加载成功');
  
  // 检查是否有Cookie
  const cookies = await this.context!.cookies();
  this.logger.debug(`当前浏览器上下文中有 ${cookies.length} 个Cookie`);
  
  // 等待一下确保页面完全加载
  await page.waitForTimeout(2000);
} catch (error: any) {
  this.logger.warn(`导航到订单页面失败: ${error.message}，继续尝试请求`);
}
```

**作用：**
- ✅ 确保页面在正确的域名下
- ✅ Cookie 会自动应用到该域
- ✅ 建立正确的请求上下文

---

### 修复 2：fetch 添加 credentials

```typescript
const response = await fetch(url, {
  method: 'POST',
  headers: headers,
  body: JSON.stringify(body),
  credentials: 'include', // ← 确保携带 Cookie
});
```

**作用：**
- ✅ 明确告诉浏览器携带 Cookie
- ✅ 即使是跨域请求也会发送 Cookie

---

### 修复 3：增强错误处理和日志

**添加详细的调试日志：**
```typescript
console.log('开始 fetch 请求:', url);
console.log('请求头:', headers);

const response = await fetch(...);

console.log('fetch 响应状态:', response.status);

if (!response.ok) {
  const text = await response.text();
  console.error('响应错误:', text.substring(0, 500));
  return {
    success: false,
    status: response.status,
    statusText: response.statusText,
    error: `HTTP ${response.status}: ${text.substring(0, 200)}`,
  };
}
```

**作用：**
- ✅ 可以看到完整的请求和响应信息
- ✅ 即使请求失败，也能知道具体原因
- ✅ 区分网络错误和HTTP错误

---

## 🚀 现在重新测试

### 测试同步订单

```bash
POST http://localhost:3000/playwright/sync
{
  "platform": "eleme",
  "date": "2026-01-21"
}
```

### 预期日志

```
开始同步日期 2026-01-21 的订单数据
使用配置: default
从配置中获取shopId: 527005321
浏览器未初始化，正在启动...
✅ 浏览器启动成功（持久化上下文，已启用反检测）
使用持久化上下文，登录状态已自动加载
导航到订单页面，确保上下文正确...
✅ 订单页面加载成功
当前浏览器上下文中有 18 个Cookie  ← 确认 Cookie 存在
请求订单数据: 2026-01-21T00:00:00 到 2026-01-21T23:59:59
已从配置中加载 bx-et token
准备发起请求: https://app-api.shop.ele.me/fulfill/weborder/queryAllOrders/
请求头数量: 11

（浏览器控制台）
开始 fetch 请求: https://app-api.shop.ele.me/fulfill/weborder/queryAllOrders/
请求头: {...}
fetch 响应状态: 200
响应数据: {...}

fetch 响应: success=true, status=200
✅ 获取到 5 条订单数据
保存订单: 1234567890
```

---

## 🔑 关键改进

### 修改前的流程

```
创建新页面
  ↓
直接 page.evaluate() 执行 fetch
  ↓
❌ Failed to fetch (Cookie未传递，上下文不正确)
```

### 修改后的流程

```
创建新页面
  ↓
导航到订单页面（https://napos-order-pc.faas.ele.me/）
  ↓
确认 Cookie 已加载
  ↓
page.evaluate() 执行 fetch（携带 credentials: 'include'）
  ↓
✅ 请求成功
```

---

## 💡 为什么需要预导航？

### 问题根源

`page.evaluate()` 创建的是**独立的浏览器上下文**，如果没有先导航到目标域名：

1. **Cookie 不会自动应用** - 因为页面还在 `about:blank`
2. **同源策略限制** - 从 `about:blank` 发起的请求会被视为跨域
3. **上下文不正确** - fetch 不知道该使用哪个域的 Cookie

### 解决方案

先导航到目标域名（`https://napos-order-pc.faas.ele.me/`）：

1. ✅ Cookie 自动应用到该域
2. ✅ 同域请求，无 CORS 问题
3. ✅ 上下文正确，fetch 可以访问 Cookie

---

## 📋 其他可能的问题

如果修复后仍有问题，检查：

### 1. 配置是否正确

```bash
# 检查配置中的 URL 和 headers
GET http://localhost:3000/playwright/config/eleme
```

应该包含：
- `url`: `https://app-api.shop.ele.me/fulfill/weborder/queryAllOrders/`
- `headers.bx-et`: 有效的token
- `headers.Cookie`: 登录Cookie（可选）

### 2. shopId 是否正确

从日志中看到 shopId 是 `527005321`，确认这是你的店铺ID。

### 3. 日期格式是否正确

使用 `YYYY-MM-DD` 格式，例如 `2026-01-21`。

### 4. 登录是否过期

如果长时间没有同步，登录可能过期，需要重新登录：

```bash
POST http://localhost:3000/playwright/login
{ "platform": "eleme" }
```

---

## ✅ 修复总结

| 修改项 | 修改内容 | 状态 |
|--------|---------|------|
| **预导航** | 添加 `page.goto()` 到订单页面 | ✅ 完成 |
| **credentials** | fetch 添加 `credentials: 'include'` | ✅ 完成 |
| **调试日志** | 添加详细的请求/响应日志 | ✅ 完成 |
| **错误处理** | 区分网络错误和HTTP错误 | ✅ 完成 |
| **Cookie检查** | 记录Cookie数量 | ✅ 完成 |

---

**现在重新测试同步订单！** 🚀

```bash
POST http://localhost:3000/playwright/sync
{
  "platform": "eleme",
  "date": "2026-01-21"
}
```

应该可以成功同步了。如果还有问题，查看详细的日志信息，我可以进一步帮你诊断！
