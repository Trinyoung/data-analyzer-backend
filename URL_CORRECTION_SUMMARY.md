# 京东到家URL纠正总结

## 🎯 核心问题

之前使用了**错误的京东商家后台URL**（`shop.jd.com`），实际应该使用**京东到家商家端URL**（`store.jddj.com`）。

---

## ✅ 已完成的更新

### 文件修改

**`src/jd-sync/services/jd-playwright-sync.service.ts`**

#### 1. 登录URL更新

```typescript
// Line 133: 修改登录地址
// ❌ 旧: https://shop.jd.com/order/list
// ✅ 新: https://store.jddj.com/base/login?appCode=lsp-store&backUrl=https%3A%2F%2Fstore.jddj.com%2F

await page.goto('https://store.jddj.com/base/login?appCode=lsp-store&backUrl=https%3A%2F%2Fstore.jddj.com%2F', {
  waitUntil: 'domcontentloaded',
  timeout: 30000,
});
```

#### 2. Cookie检查增强

```typescript
// Line 87-98: 添加京东到家Cookie
private async checkLoginStatus(page: Page): Promise<boolean> {
  const isLoggedIn = await page.evaluate(() => {
    const cookies = document.cookie;
    return (
      cookies.includes('TrackID') ||
      cookies.includes('pin') ||
      cookies.includes('thor') ||
      cookies.includes('jddj_token') ||  // ✅ 新增
      cookies.includes('sessionId')      // ✅ 新增
    );
  });
  return isLoggedIn;
}
```

#### 3. 订单页面URL更新

```typescript
// Line 402-428: 更新订单页面访问逻辑
await page.goto('https://store.jddj.com/', {
  waitUntil: 'domcontentloaded',
  timeout: 30000,
});

// 自动查找并点击订单菜单
const orderMenuSelectors = [
  'a[href*="order"]',
  'a:has-text("订单")',
  '.order-menu',
  '[data-route*="order"]',
];
```

#### 4. API拦截路径扩展

```typescript
// Line 332-349: 添加京东到家API路径
if (
  // 原有路径...
  url.includes('shop.jd.com/api') ||
  
  // ✅ 新增京东到家路径
  url.includes('store.jddj.com/api') ||
  url.includes('jddj.com/api/order') ||
  url.includes('/api/lsp-store') ||
  url.includes('/lsp/order') ||
  url.includes('daojia')
) {
  // 拦截处理
}
```

#### 5. 登录状态检测更新

```typescript
// Line 212-242: 增强登录Cookie检测
await page.waitForFunction(() => {
  const cookies = document.cookie;
  const url = window.location.href;
  
  const hasLoginCookie = 
    cookies.includes('3AB9D23F7A4B3C9B') ||
    cookies.includes('pin') ||
    cookies.includes('thor') ||
    cookies.includes('TrackID') ||
    cookies.includes('jddj_token') ||   // ✅ 新增
    cookies.includes('sessionId') ||    // ✅ 新增
    cookies.includes('store_token');    // ✅ 新增
  
  const notInLoginPage = 
    !url.includes('/login') && 
    !url.includes('sso') &&
    (url.includes('store.jddj.com') && !url.includes('/base/login'));
  
  return hasLoginCookie && notInLoginPage;
}, {
  timeout: 120000,
  polling: 1000
});
```

#### 6. 日志信息更新

```typescript
// Line 108-110: 更新提示信息
this.logger.log('║      🚀 准备打开京东到家商家端登录页面                ║');
this.logger.log('║         （京东秒送 JDDJ Store）                       ║');
```

---

## 📊 变更对比表

| 项目 | 旧版 | 新版 |
|------|------|------|
| **平台名称** | 京东商家后台 | 京东到家商家端 |
| **域名** | shop.jd.com | store.jddj.com |
| **登录URL** | /order/list | /base/login?appCode=lsp-store |
| **首页URL** | shop.jd.com | store.jddj.com |
| **Cookie名称** | pin, TrackID | jddj_token, sessionId, store_token |
| **API域名** | shop.jd.com | store.jddj.com |
| **API路径** | /api/order | /api/lsp-store, /lsp/order |

---

## 🧪 测试步骤

### 1. 清除旧数据

```bash
# Windows CMD
rmdir /s /q playwright-data\jd

# Git Bash
rm -rf playwright-data/jd
```

### 2. 重启服务

```bash
npm run start:dev
```

### 3. 测试登录

```bash
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{"platform":"jd"}'
```

### 4. 验证浏览器

**应该看到：**
- ✅ 浏览器打开 `store.jddj.com` 域名
- ✅ 页面显示"京东秒送商家端"
- ✅ 有二维码扫码登录

### 5. 扫码登录

**使用：**
- 京东APP
- 京东到家APP

### 6. 测试同步

```bash
curl -X POST http://localhost:3000/playwright/sync \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{
    "platform": "jd",
    "date": "2026-01-19"
  }'
```

---

## 📖 新增文档

- `JDDJ_URL_UPDATE.md` - 详细的URL更新说明
- `URL_CORRECTION_SUMMARY.md` - 本文档

---

## ⚠️ 注意事项

### 为什么之前不工作？

1. **错误的平台：**
   - `shop.jd.com` 是京东商城商家后台
   - 不是京东到家（外卖配送）平台
   - 两个平台完全独立

2. **Cookie不通用：**
   - 京东商城的登录Cookie无法用于京东到家
   - 即使登录成功，也无法访问订单

3. **API完全不同：**
   - 两个平台使用不同的API接口
   - 拦截路径完全不匹配

### 现在的改进

✅ **正确的平台：** 京东到家商家端（store.jddj.com）  
✅ **正确的登录：** 京东到家登录页面  
✅ **正确的Cookie：** 支持京东到家的所有Cookie  
✅ **正确的API：** 扩展了京东到家的API路径  
✅ **智能导航：** 自动查找订单菜单  

---

## 🎉 预期效果

更新后，登录和同步应该能够正常工作：

### 登录流程
1. ✅ 打开京东到家登录页面
2. ✅ 显示二维码
3. ✅ 扫码成功
4. ✅ 检测到登录状态
5. ✅ 保存登录Cookie

### 同步流程
1. ✅ 访问京东到家首页
2. ✅ 导航到订单页面
3. ✅ 拦截订单API
4. ✅ 提取订单数据
5. ✅ 保存到数据库

---

## 🔍 如果还有问题

### 调试步骤

1. **查看浏览器URL：**
   - 确认是 `store.jddj.com`
   - 不是 `shop.jd.com`

2. **查看控制台日志：**
   - 是否输出"首次拦截到订单API"
   - API URL是否包含 `store.jddj.com`

3. **查看截图：**
   - `debug-screenshots` 目录
   - 确认页面显示正确

4. **手动测试：**
   - 手动访问 https://store.jddj.com
   - 确认可以登录和查看订单
   - 查看Network请求，找到实际的API路径

---

## 💡 可能需要的后续优化

如果订单同步仍然有问题，可能需要：

### 1. 订单页面URL

当前使用首页 + 自动导航，可能需要直接指定：

```typescript
await page.goto('https://store.jddj.com/#/order/list', {
  waitUntil: 'domcontentloaded',
  timeout: 30000,
});
```

### 2. API路径

如果拦截不到订单数据，需要：
1. 手动登录京东到家商家端
2. 打开开发者工具 Network 标签
3. 查看订单列表的实际API请求
4. 添加到拦截条件中

### 3. 数据结构

京东到家的订单JSON可能与预期不同，需要调整：

```typescript
const orders =
  data?.result?.orderPage?.resultList ||
  data?.result?.orderList ||
  data?.data?.orderList ||
  // 可能需要添加京东到家的特定路径
  data?.lsp?.orderList ||
  data?.daojia?.orders ||
  [];
```

---

## 📋 检查清单

更新完成后，请确认：

- [x] 登录URL已更新为 `store.jddj.com`
- [x] 订单页面URL已更新
- [x] Cookie检查已添加京东到家Cookie
- [x] API拦截已添加京东到家路径
- [x] 登录状态检测已更新
- [x] 日志提示已更新

测试前，请确认：

- [ ] 已清除旧的登录数据
- [ ] 服务已重启
- [ ] 准备好京东APP扫码

---

## 🚀 开始测试

现在可以按照测试步骤进行完整测试了！

如果遇到问题，请：
1. 查看控制台详细日志
2. 检查 `debug-screenshots` 目录的截图
3. 参考 `JDDJ_URL_UPDATE.md` 文档
4. 提供具体的错误信息或截图

祝测试顺利！🎉
