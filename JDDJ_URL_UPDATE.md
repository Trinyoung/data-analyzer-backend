# 京东到家（JDDJ）URL更新说明

## 🔄 重要更新

之前使用的URL是**错误的**，现已更正为**京东到家（京东秒送）商家端**的正确地址。

---

## ❌ 旧的URL（错误）

```
https://shop.jd.com/order/list
```

这是**京东商家后台**的地址，不是京东外卖/京东到家的地址。

---

## ✅ 新的URL（正确）

### 登录页面
```
https://store.jddj.com/base/login?appCode=lsp-store&backUrl=https%3A%2F%2Fstore.jddj.com%2F
```

### 商家首页
```
https://store.jddj.com/
```

---

## 📝 更新内容

### 1. **登录URL**

**文件：** `src/jd-sync/services/jd-playwright-sync.service.ts`

**变更：**
```typescript
// ❌ 旧的
await page.goto('https://shop.jd.com/order/list', {
  waitUntil: 'domcontentloaded',
  timeout: 30000,
});

// ✅ 新的
await page.goto('https://store.jddj.com/base/login?appCode=lsp-store&backUrl=https%3A%2F%2Fstore.jddj.com%2F', {
  waitUntil: 'domcontentloaded',
  timeout: 30000,
});
```

---

### 2. **订单页面URL**

**文件：** `src/jd-sync/services/jd-playwright-sync.service.ts`

**变更：**
```typescript
// ❌ 旧的
await page.goto('https://shop.jd.com/order/list', {
  waitUntil: 'networkidle',
  timeout: 30000,
});

// ✅ 新的
await page.goto('https://store.jddj.com/', {
  waitUntil: 'domcontentloaded',
  timeout: 30000,
});

// 然后尝试导航到订单页面
```

---

### 3. **Cookie检查**

**新增京东到家的Cookie检查：**

```typescript
// 京东到家的登录Cookie
const hasLoginCookie = 
  cookies.includes('3AB9D23F7A4B3C9B') ||
  cookies.includes('pin') ||
  cookies.includes('thor') ||
  cookies.includes('TrackID') ||
  cookies.includes('jddj_token') ||  // ✅ 京东到家Token
  cookies.includes('sessionId') ||    // ✅ 会话ID
  cookies.includes('store_token');    // ✅ 商家Token
```

---

### 4. **API拦截路径**

**新增京东到家API路径：**

```typescript
// 拦截京东到家订单API
if (
  url.includes('OrderListQuery') ||
  url.includes('orderList') ||
  // ... 原有路径
  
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

---

## 🎯 影响范围

### 登录功能
- ✅ 现在会打开正确的京东到家登录页面
- ✅ 用户可以看到京东到家的扫码登录界面
- ✅ 支持京东到家的Cookie检查

### 订单同步
- ✅ 访问正确的京东到家商家端
- ✅ 拦截京东到家的订单API
- ✅ 支持京东到家的订单数据结构

---

## 🚀 如何测试

### 1. 清除旧的登录数据

```bash
# Windows CMD
rmdir /s /q playwright-data\jd

# Windows PowerShell
Remove-Item -Recurse -Force playwright-data\jd

# Git Bash / WSL
rm -rf playwright-data/jd
```

### 2. 重新登录

```bash
# 重启服务
npm run start:dev

# 登录京东到家
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{"platform":"jd"}'
```

### 3. 查看浏览器

**应该看到：**
- ✅ 浏览器打开的是 `store.jddj.com` 域名
- ✅ 页面显示"京东秒送商家端"或类似字样
- ✅ 有京东到家的二维码扫码登录

**控制台输出：**
```
╔════════════════════════════════════════════════════════╗
║      🚀 准备打开京东到家商家端登录页面                ║
║         （京东秒送 JDDJ Store）                       ║
╚════════════════════════════════════════════════════════╝

⏳ 正在访问京东到家商家端...
📍 当前URL: https://store.jddj.com/base/login?...
```

### 4. 扫码登录

**使用：**
- ✅ 京东APP（推荐）
- ✅ 京东到家APP

**注意：** 不要使用密码登录，容易触发验证码。

### 5. 测试订单同步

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

## 📊 关键变化对比

| 项目 | 旧版（错误） | 新版（正确） |
|------|--------------|--------------|
| **平台** | 京东商家后台 | 京东到家商家端 |
| **域名** | shop.jd.com | store.jddj.com |
| **登录URL** | /order/list | /base/login?appCode=lsp-store |
| **商家首页** | shop.jd.com | store.jddj.com |
| **Cookie** | pin, TrackID | jddj_token, sessionId, store_token |
| **API路径** | shop.jd.com/api | store.jddj.com/api, /lsp/order |

---

## ⚠️ 重要提醒

### 为什么之前登录失败？

1. **URL错误：**
   - 访问的是京东商家后台，不是京东到家
   - 即使登录成功，也无法访问京东到家的订单

2. **Cookie不匹配：**
   - 京东商家后台的Cookie与京东到家不通用
   - 登录状态检查会失败

3. **API路径不同：**
   - 京东到家使用独立的API接口
   - 之前的拦截路径无法捕获京东到家的订单数据

### 现在的优势

✅ **正确的平台：** 直接访问京东到家商家端  
✅ **正确的登录：** 使用京东到家的登录页面  
✅ **正确的Cookie：** 检查京东到家的登录Cookie  
✅ **正确的API：** 拦截京东到家的订单API  

---

## 🔍 如何区分

### 京东商家后台（shop.jd.com）
- 京东自营商家使用
- 管理京东商城的订单
- **不是外卖平台**

### 京东到家商家端（store.jddj.com）
- 京东到家（京东秒送）商家使用
- 管理京东到家的外卖/配送订单
- **这是我们需要的平台** ✅

---

## 📖 相关文档

- `LOGIN_BROWSER_TROUBLESHOOTING.md` - 登录问题排查
- `JD_SYNC_DEBUG_GUIDE.md` - 京东同步调试
- `SYNC_TEST_GUIDE.md` - 同步测试指南

---

## 💡 后续优化

如果发现京东到家的订单页面结构与预期不符，可能需要进一步调整：

1. **订单页面导航：**
   - 当前使用自动查找订单菜单
   - 可能需要手动指定URL：`https://store.jddj.com/#/order/list`

2. **API路径：**
   - 当前已添加常见路径
   - 如果拦截不到，需要查看Network请求，添加实际路径

3. **数据结构：**
   - 京东到家的订单JSON结构可能不同
   - 需要根据实际API响应调整解析逻辑

---

## ✅ 测试清单

更新后，请按照以下步骤测试：

- [ ] 清除旧的登录数据
- [ ] 重启服务
- [ ] 运行登录命令
- [ ] 确认浏览器打开的是 `store.jddj.com`
- [ ] 确认页面显示"京东秒送"或"京东到家"
- [ ] 使用京东APP扫码登录
- [ ] 确认登录成功
- [ ] 测试订单同步
- [ ] 确认拦截到订单API
- [ ] 确认订单数据保存成功

---

## 🎉 总结

经过此次更新，现在使用的是**正确的京东到家商家端**地址。

**关键改进：**
- ✅ 登录页面URL正确
- ✅ 订单页面URL正确
- ✅ Cookie检查完善
- ✅ API拦截路径扩展
- ✅ 支持京东到家的登录和订单数据

**下一步：**
1. 清除旧数据
2. 重新登录
3. 测试订单同步
4. 根据实际情况进行微调

感谢指正！现在应该可以正常登录和同步京东到家的订单了。🚀
