# 美团新版页面适配更新

## 📋 更新背景

美团外卖商家后台已升级到新版界面，URL和页面结构发生了变化。

### 旧版 vs 新版

| 项目 | 旧版 | 新版 |
|------|------|------|
| **URL** | `https://e.waimai.meituan.com/v2/order/history` | `https://waimaie.meituan.com/#/new_fe/orderbusiness#/order/history` |
| **架构** | 传统后端渲染 | 单页应用 (SPA) |
| **路由** | 服务端路由 | 前端路由 (Hash路由) |
| **API** | `/v2/order/history/list` | `/gw/api/orderList` 或 `/new_fe/order` |

---

## ✅ 已完成的适配更新

### 1. **更新访问URL**

**登录页面：**
```typescript
// 旧版
await page.goto('https://e.waimai.meituan.com/v2/order/history');

// 新版 ✅
await page.goto('https://waimaie.meituan.com/#/new_fe/orderbusiness#/order/history');
```

**同步页面：**
```typescript
// 旧版
await page.goto('https://e.waimai.meituan.com/v2/order/history');

// 新版 ✅
await page.goto('https://waimaie.meituan.com/#/new_fe/orderbusiness#/order/history');
```

### 2. **优化日期选择器逻辑**

新版页面使用了更现代的日期选择器（可能是Element UI或自定义组件）。

**更新内容：**
- ✅ 支持多种输入框选择器
- ✅ 先点击输入框再输入
- ✅ 增加等待时间确保输入生效
- ✅ 支持JavaScript备用方案

```typescript
// 尝试多种选择器
const dateInputSelectors = [
  'input[type="text"]',
  '.el-date-editor input',
  '.el-input__inner',
  'input.el-input__inner',
];

// 清空并输入新日期
await inputs[0].click();
await inputs[0].fill('');
await inputs[0].type(date);
```

### 3. **增强查询按钮点击**

新版页面的按钮可能使用不同的class或文本。

**更新内容：**
- ✅ 尝试多种按钮选择器
- ✅ 支持JavaScript查找和点击
- ✅ 更好的日志输出

```typescript
const buttonSelectors = [
  'button:has-text("查询")',
  'button:has-text("搜索")',
  '.el-button--primary:has-text("查询")',
  '.search-btn',
  '.query-btn',
];
```

### 4. **扩展API拦截路径**

新版可能使用不同的API端点。

**更新内容：**
- ✅ 新增 `/gw/api/order`、`/waimaie/order`、`/new_fe/order` 等路径
- ✅ 支持更多响应数据结构（`wmOrderList`、`records` 等）
- ✅ 增强调试日志，显示API URL和响应结构

```typescript
if (
  url.includes('/orderList') ||
  url.includes('/order/history') ||
  url.includes('/gw/api/order') ||     // 新增
  url.includes('/waimaie/order') ||    // 新增
  url.includes('/new_fe/order')        // 新增
) {
  // 拦截处理
}
```

---

## 🔧 调试指南

### 1. 如何查看实际API端点

**方法1：通过日志**
```bash
# 运行同步时，查看控制台输出
npm run start:dev

# 会显示：
# [MeituanPlaywrightSyncService] 首次拦截到订单API: https://...
```

**方法2：通过浏览器开发者工具**
1. 手动打开美团后台：`https://waimaie.meituan.com/#/new_fe/orderbusiness#/order/history`
2. 打开开发者工具（F12）
3. 切换到 Network 标签
4. 选择日期并点击查询
5. 查找返回订单数据的API请求
6. 复制URL路径

### 2. 如何查看响应数据结构

**通过日志：**
```bash
# 首次拦截时会输出响应结构
[MeituanPlaywrightSyncService] 响应数据结构: ["code","msg","data"]
[MeituanPlaywrightSyncService] data字段结构: ["orderList","total","pageSize"]
```

**手动检查：**
1. 在浏览器 Network 中找到订单API
2. 查看 Response 标签
3. 记录数据结构路径

### 3. 测试同步功能

```bash
# 1. 重启服务
npm run start:dev

# 2. 测试美团登录
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{"platform":"meituan"}'

# 3. 在浏览器中扫码登录

# 4. 测试同步
curl -X POST http://localhost:3000/playwright/sync \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{
    "platform": "meituan",
    "date": "2026-01-20"
  }'

# 5. 查看详细日志
# 控制台会显示：
# - 访问的URL
# - 日期设置情况
# - 查询按钮点击
# - 拦截到的API
# - 获取的订单数量
```

---

## 🚨 常见问题

### 问题1：日期设置失败

**现象：**
```
[MeituanPlaywrightSyncService] 日期设置成功: 2026-01-20
[MeituanPlaywrightSyncService] 拦截到 0 条订单
```

**原因：**
- 日期输入框选择器不正确
- 输入后未触发change事件

**解决方案：**
```typescript
// 在浏览器中手动测试
const inputs = document.querySelectorAll('input[type="text"]');
console.log('找到', inputs.length, '个输入框');
inputs.forEach((input, i) => {
  console.log(`输入框${i}:`, input.placeholder, input.className);
});

// 找到正确的选择器后更新代码
```

### 问题2：查询按钮点击失败

**现象：**
```
[MeituanPlaywrightSyncService] 点击查询按钮失败: ...
```

**解决方案：**
```javascript
// 在浏览器控制台中运行
const buttons = Array.from(document.querySelectorAll('button'));
buttons.forEach((btn, i) => {
  console.log(`按钮${i}:`, btn.textContent, btn.className);
});

// 找到查询按钮后，查看其class或属性
```

### 问题3：API未被拦截

**现象：**
```
[MeituanPlaywrightSyncService] 等待订单数据加载...
[MeituanPlaywrightSyncService] 成功同步 0 条订单
```

**原因：**
- API路径不在拦截列表中
- 响应不是JSON格式

**解决方案：**
1. 打开浏览器开发者工具
2. 找到订单API的完整URL
3. 更新代码中的拦截条件：

```typescript
if (
  url.includes('/你找到的新API路径')
) {
  // 拦截处理
}
```

### 问题4：订单数据结构不匹配

**现象：**
```
[MeituanPlaywrightSyncService] 拦截到API响应...
[MeituanPlaywrightSyncService] 响应数据结构: ["code","data"]
[MeituanPlaywrightSyncService] data字段结构: ["newOrderList"]
[MeituanPlaywrightSyncService] 拦截到 0 条订单
```

**解决方案：**
更新数据提取逻辑：

```typescript
const orders =
  data?.data?.orderList ||
  data?.data?.newOrderList ||  // 添加新的字段路径
  data?.data?.wmOrderList ||
  // ... 其他可能的路径
```

---

## 📝 手动测试步骤

### 步骤1：验证新URL可访问

```bash
# 在浏览器中打开
https://waimaie.meituan.com/#/new_fe/orderbusiness#/order/history

# 应该看到订单列表页面
# 如果跳转到登录页，说明URL正确
```

### 步骤2：记录页面元素

打开开发者工具（F12），在Elements标签中：

1. **日期输入框：**
   - 查看class和type
   - 记录选择器

2. **查询按钮：**
   - 查看按钮文字和class
   - 记录选择器

3. **订单列表容器：**
   - 查看订单如何渲染
   - 记录列表容器的class

### 步骤3：记录API请求

在Network标签中：

1. 选择日期：今天
2. 点击查询
3. 找到返回订单数据的请求
4. 记录：
   - 请求URL
   - 请求方法
   - 响应数据结构

### 步骤4：更新代码

根据记录的信息更新：
1. 日期选择器
2. 查询按钮选择器
3. API拦截路径
4. 数据提取路径

---

## 🔍 实际案例

### 案例：找到新版API端点

**步骤：**

1. 打开浏览器开发者工具
2. 访问订单页面
3. Network中找到订单API：
   ```
   https://waimaie.meituan.com/gw/api/order/wmorder/list?...
   ```

4. 响应数据：
   ```json
   {
     "code": 0,
     "msg": "success",
     "data": {
       "wmOrderList": [...],
       "total": 10
     }
   }
   ```

5. 更新代码：
   ```typescript
   // API拦截
   if (url.includes('/gw/api/order/wmorder')) {
     // ...
   }
   
   // 数据提取
   const orders = data?.data?.wmOrderList || [];
   ```

---

## 💡 最佳实践

### 1. 逐步测试

不要一次性测试所有功能，按顺序测试：
1. ✅ URL访问
2. ✅ 登录
3. ✅ 日期设置
4. ✅ 查询按钮
5. ✅ API拦截
6. ✅ 数据保存

### 2. 保留调试日志

测试时保持详细日志：
```typescript
this.logger.debug('日期输入框数量:', inputs.length);
this.logger.debug('查询按钮文本:', buttonText);
this.logger.debug('拦截到URL:', url);
this.logger.debug('响应结构:', Object.keys(data));
```

### 3. 使用有界面模式调试

登录和首次测试时不要用无头模式：
```typescript
await this.initBrowser(false); // 显示浏览器界面
```

看到实际操作过程，更容易发现问题。

---

## 📞 获取帮助

如果遇到问题：

1. **查看详细日志** - 控制台输出包含大量调试信息
2. **手动测试页面** - 在浏览器中手动操作，观察元素
3. **检查Network** - 查看实际的API请求和响应
4. **逐步调试** - 一步一步测试每个功能

---

## 🎯 总结

本次更新主要适配了美团新版界面：

✅ **URL更新** - 新版URL路径
✅ **日期选择** - 更智能的日期输入
✅ **查询按钮** - 多种方式查找和点击
✅ **API拦截** - 支持新版API路径
✅ **数据提取** - 兼容新的响应结构
✅ **调试增强** - 更详细的日志输出

现在重启服务，重新登录，应该就能正常同步美团订单了！
