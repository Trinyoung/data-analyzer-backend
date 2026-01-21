# 京东外卖订单API查找指南

## 📸 基于实际页面截图

根据京东外卖商家端的真实截图，本文档说明如何查找和配置订单API拦截。

---

## 🎯 页面结构分析

### 页面信息
- **标题**: 京东外卖 商家中心
- **URL**: `store.jddj.com`
- **左侧菜单**: 订单管理 → 全部订单
- **订单列表**: 显示订单号、金额、状态等信息
- **日期筛选**: 支持"今日"、"昨日"快捷按钮和自定义日期

### 订单示例
```
订单号: #12
订单ID: JD33842520044732861
时间: 01-20 20:59前送达
金额: ¥18.41
状态: 已上报出餐完成
```

---

## 🔍 如何查找订单API

### 方法1：使用浏览器开发者工具（推荐）

#### 步骤1：登录京东外卖商家端
```
https://store.jddj.com/
```

#### 步骤2：打开开发者工具
- 按 `F12` 或右键 → 检查
- 切换到 **Network（网络）** 标签
- 勾选 **Preserve log**（保留日志）

#### 步骤3：筛选请求
在Filter（筛选）框中输入：
```
XHR
```
或者：
```
Fetch/XHR
```

#### 步骤4：操作页面
1. 点击左侧菜单："订单管理" → "全部订单"
2. 选择日期（今日或昨日）
3. 观察Network标签中出现的请求

#### 步骤5：识别订单API
**特征：**
- 请求URL包含 `order`, `list`, `query` 等关键词
- 请求方法：GET 或 POST
- 响应内容：JSON格式，包含订单数组

**可能的API路径：**
```
/api/lsp-store/order/list
/api/order/query
/lsp/order/list
/daojia/order/list
/store/api/order
```

#### 步骤6：查看响应数据
- 点击请求
- 切换到 **Response** 标签
- 确认包含订单数据

**示例响应结构：**
```json
{
  "code": 0,
  "data": {
    "orders": [...],
    "total": 12
  }
}
```

---

### 方法2：使用Playwright调试模式

#### 修改代码（临时）
```typescript
// 在 syncOrderByDate 方法中
if (!this.context) {
  await this.initBrowser(false); // false = 显示浏览器
}
```

#### 运行同步
```bash
curl -X POST http://localhost:3000/playwright/sync \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{
    "platform": "jd",
    "date": "2026-01-20"
  }'
```

#### 观察浏览器
1. 浏览器窗口保持打开
2. 手动打开开发者工具（F12）
3. 切换到Network标签
4. 观察页面自动操作时的请求

---

## 🛠️ 配置API拦截

### 当前配置

**文件**: `src/jd-sync/services/jd-playwright-sync.service.ts`

```typescript
// Line 333-349: API拦截条件
if (
  url.includes('OrderListQuery') ||
  url.includes('orderList') ||
  url.includes('/order/list') ||
  url.includes('/order/query') ||
  url.includes('pcAllOrderListQuery') ||
  url.includes('pcTodayOrderListQuery') ||
  url.includes('/gw/order') ||
  url.includes('api.m.jd.com') ||
  url.includes('shop.jd.com/api') ||
  // 京东到家（JDDJ）API路径
  url.includes('store.jddj.com/api') ||
  url.includes('jddj.com/api/order') ||
  url.includes('/api/lsp-store') ||
  url.includes('/lsp/order') ||
  url.includes('daojia')
) {
  // 拦截处理
}
```

### 添加新的API路径

如果找到新的API路径，按照以下格式添加：

```typescript
// 在拦截条件中添加
url.includes('/your/new/api/path') ||
```

**示例：**
```typescript
// 假设找到新API: /api/store/order/list
if (
  // ... 原有条件
  url.includes('/api/store/order/list') ||  // ✅ 新增
) {
  // 拦截处理
}
```

---

## 📊 响应数据结构

### 当前支持的结构

```typescript
const orders =
  data?.result?.orderPage?.resultList ||
  data?.result?.orderPage?.list ||
  data?.result?.orderList ||
  data?.result?.list ||
  data?.data?.orderList ||
  data?.data?.list ||
  data?.orderList ||
  data?.list ||
  [];
```

### 添加新的数据结构

如果响应数据结构不同，需要添加新的路径：

```typescript
// 假设实际结构是 data.lsp.orders
const orders =
  // ... 原有路径
  data?.lsp?.orders ||  // ✅ 新增
  [];
```

---

## 🧪 测试步骤

### 1. 清除旧数据
```bash
rm -rf playwright-data/jd
```

### 2. 重新登录
```bash
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{"platform":"jd"}'
```

### 3. 测试同步（今日）
```bash
curl -X POST http://localhost:3000/playwright/sync \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{
    "platform": "jd",
    "date": "2026-01-20"
  }'
```

### 4. 查看日志

**成功拦截：**
```
[JdPlaywrightSyncService] 首次拦截到订单API: https://store.jddj.com/api/...
[JdPlaywrightSyncService] [请求1] 拦截到 12 条订单，累计: 12
```

**未拦截到：**
```
⚠️ 尚未拦截到任何订单API请求
📸 已保存调试截图: ./debug-screenshots/jd-2026-01-20-xxx.png
```

### 5. 查看截图
```bash
cd debug-screenshots
# 打开最新的 jd-xxx.png 文件
```

---

## 🔧 调试技巧

### 1. 使用控制台日志

当前代码会输出：
- 首次拦截的API URL
- 响应数据结构
- 订单数量

### 2. 查看Network请求

**筛选技巧：**
```
# 只看订单相关请求
order

# 只看API请求
/api/

# 只看JSON响应
Content-Type: application/json
```

### 3. 检查请求参数

**可能的查询参数：**
```
?date=2026-01-20
?startDate=2026-01-20&endDate=2026-01-20
?page=1&size=20
```

确保页面操作（日期选择、点击查询）会触发这些参数。

---

## 📝 常见API路径模式

根据其他外卖平台的经验，京东外卖的API可能遵循以下模式：

### 模式1：RESTful风格
```
GET /api/orders?date=2026-01-20
GET /api/lsp-store/orders
GET /api/store/orders/list
```

### 模式2：RPC风格
```
POST /api/order/query
POST /api/order/list
POST /lsp/order/getList
```

### 模式3：GraphQL（不太可能）
```
POST /graphql
{
  query {
    orders(date: "2026-01-20") {
      id, amount, status
    }
  }
}
```

---

## 📋 API路径查找清单

- [ ] 登录京东外卖商家端
- [ ] 打开开发者工具（F12）
- [ ] 切换到Network标签
- [ ] 勾选Preserve log
- [ ] 筛选XHR/Fetch请求
- [ ] 导航到"订单管理 → 全部订单"
- [ ] 选择今日或昨日
- [ ] 观察Network请求
- [ ] 找到包含订单数据的请求
- [ ] 记录请求URL
- [ ] 查看响应数据结构
- [ ] 更新代码中的拦截条件
- [ ] 测试验证

---

## 💡 提示

### 如果找不到订单API

1. **检查页面是否使用WebSocket**
   - 查看Network标签中的WS（WebSocket）请求
   - 如果使用WebSocket，需要另外的拦截方式

2. **检查是否使用Server-Sent Events（SSE）**
   - 查看Network标签中的EventStream类型
   - URL可能包含 `/events` 或 `/stream`

3. **检查是否直接渲染HTML**
   - 订单数据可能不是通过AJAX加载
   - 而是服务器端渲染（SSR）
   - 这种情况需要从HTML中提取数据

### 如果API返回403/401

- 登录状态可能失效
- 需要重新登录
- 检查Cookie是否正确

### 如果API返回空数据

- 检查日期参数是否正确
- 确认当天确实有订单
- 测试昨天的日期

---

## 🎯 下一步

找到正确的API路径后：

1. **更新代码**
   ```typescript
   url.includes('/your/actual/api/path') ||
   ```

2. **更新数据提取逻辑**
   ```typescript
   const orders = data?.your?.actual?.path || [];
   ```

3. **测试验证**
   ```bash
   curl -X POST http://localhost:3000/playwright/sync \
     -d '{"platform":"jd","date":"2026-01-20"}'
   ```

4. **确认成功**
   - 看到"首次拦截到订单API"
   - 订单数量正确
   - 数据保存成功

---

## 📖 相关文档

- `JDDJ_URL_UPDATE.md` - URL更新说明
- `JDDJ_QUICK_TEST.md` - 快速测试指南
- `JD_SYNC_DEBUG_GUIDE.md` - 调试指南

---

## 🤝 反馈

如果您找到了实际的API路径，请分享：
1. API URL
2. 请求方法（GET/POST）
3. 请求参数
4. 响应数据结构

这将帮助完善代码，使其适用于所有用户！🎉
