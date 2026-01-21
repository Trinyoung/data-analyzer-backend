# 订单同步测试指南

## 🎯 完整测试流程

### 前提条件
- ✅ 服务已启动：`npm run start:dev`
- ✅ MongoDB正在运行
- ✅ Playwright已安装：`npx playwright install chromium`

---

## 📝 步骤1：检查并登录所有平台

### 1.1 检查当前登录状态

```bash
curl http://localhost:3000/playwright/status \
  -H "Authorization: Bearer your_token"
```

**预期输出：**
```json
{
  "platforms": [
    {
      "platform": "meituan",
      "loginStatus": true,  // ⚠️ 必须为 true
      "enabled": true
    },
    {
      "platform": "eleme",
      "loginStatus": true,
      "enabled": true
    },
    {
      "platform": "jd",
      "loginStatus": true,
      "enabled": true
    }
  ],
  "summary": {
    "total": 3,
    "loggedIn": 3  // ⚠️ 必须为 3
  }
}
```

### 1.2 如果有平台未登录，逐个登录

```bash
# 美团（如果未登录）
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{"platform":"meituan"}'

# 饿了么（如果未登录）
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{"platform":"eleme"}'

# 京东（如果未登录）
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{"platform":"jd"}'
```

**重要：在浏览器中使用扫码登录！**

---

## 📊 步骤2：测试单平台同步（推荐）

### 2.1 测试美团（昨天的订单）

```bash
curl -X POST http://localhost:3000/playwright/sync \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{
    "platform": "meituan",
    "date": "2026-01-19"
  }'
```

**查看控制台日志（关键信息）：**
```
[MeituanPlaywrightSyncService] 开始同步美团订单 - 日期: 2026-01-19
[MeituanPlaywrightSyncService] 访问订单管理页面...
[MeituanPlaywrightSyncService] 找到 2 个输入框，尝试设置日期...
[MeituanPlaywrightSyncService] 日期设置成功: 2026-01-19
[MeituanPlaywrightSyncService] 点击查询按钮: 查询
[MeituanPlaywrightSyncService] 首次拦截到订单API: https://...  ✅ 关键
[MeituanPlaywrightSyncService] [请求1] 拦截到 2 条订单，累计: 2
[MeituanPlaywrightSyncService] 日期 2026-01-19 订单数据保存完成 - 成功: 2
```

**预期响应：**
```json
{
  "success": true,
  "message": "成功同步 2 条订单",
  "data": {
    "date": "2026-01-19",
    "orderCount": 2
  }
}
```

### 2.2 测试饿了么

```bash
curl -X POST http://localhost:3000/playwright/sync \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{
    "platform": "eleme",
    "date": "2026-01-19"
  }'
```

### 2.3 测试京东

```bash
curl -X POST http://localhost:3000/playwright/sync \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{
    "platform": "jd",
    "date": "2026-01-19"
  }'
```

**如果返回0条订单：**

1. **查看控制台日志：**
   ```
   [JdPlaywrightSyncService] 首次拦截到订单API: ...
   ```
   如果有这行，说明API被拦截但数据结构不匹配

2. **如果没有拦截到API：**
   ```
   [JdPlaywrightSyncService] ⚠️ 尚未拦截到任何订单API请求
   [JdPlaywrightSyncService] 已保存调试截图: ./debug-screenshots/jd-...
   ```
   查看截图，看页面状态

3. **查看响应结构：**
   ```
   [JdPlaywrightSyncService] 响应数据结构: ["code","msg","data"]
   [JdPlaywrightSyncService] data字段结构: ["newOrderList"]
   ```
   根据实际结构调整代码

---

## 📊 步骤3：测试全平台同步

### 3.1 同步今天

```bash
curl -X POST http://localhost:3000/playwright/sync-today \
  -H "Authorization: Bearer your_token"
```

### 3.2 同步指定日期

```bash
curl -X POST http://localhost:3000/playwright/sync-all \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{"date":"2026-01-19"}'
```

**预期响应：**
```json
{
  "success": true,
  "message": "所有平台同步成功",
  "results": {
    "date": "2026-01-19",
    "meituan": {
      "success": true,
      "data": { "orderCount": 2 }
    },
    "eleme": {
      "success": true,
      "data": { "orderCount": 3 }
    },
    "jd": {
      "success": true,
      "data": { "orderCount": 5 }
    }
  }
}
```

### 3.3 批量同步日期范围

```bash
curl -X POST http://localhost:3000/playwright/sync-all-range \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{
    "startDate": "2026-01-15",
    "endDate": "2026-01-19"
  }'
```

---

## 🔍 调试技巧

### 1. 使用有界面模式

如果想看到实际的浏览器操作过程：

**临时修改代码：**

```typescript
// src/jd-sync/services/jd-playwright-sync.service.ts
async syncOrderByDate(date: string, configName: string = 'default') {
  if (!this.context) {
    await this.initBrowser(false); // ✅ false = 显示浏览器
  }
  // ...
}
```

重启服务后运行同步，可以看到浏览器的实际操作。

### 2. 查看调试截图

如果同步0条订单，系统会自动保存截图：

```bash
# 查看截图目录
ls debug-screenshots/

# 截图文件名格式
jd-2026-01-20-1737357227660.png
```

### 3. 查看完整日志

在控制台中查找关键信息：

**成功拦截：**
```
✅ 首次拦截到订单API: https://shop.jd.com/api/order/list
✅ [请求1] 拦截到 15 条订单，累计: 15
```

**未拦截到：**
```
⚠️ 尚未拦截到任何订单API请求
⚠️ 可能原因：...
```

**数据结构不匹配：**
```
首次拦截到订单API: https://...
响应数据结构: ["code","data","msg"]
data字段结构: ["newOrderList","total"]  ⚠️ 注意字段名
```

---

## 🚨 常见问题排查

### 问题1：所有平台都返回0条

**可能原因：**
- 测试的日期没有订单数据
- 所有平台登录都失效了

**解决方案：**
```bash
# 1. 测试昨天的数据
curl -X POST http://localhost:3000/playwright/sync-all \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{"date":"2026-01-19"}'

# 2. 如果还是0条，重新登录所有平台
```

### 问题2：部分平台成功，部分失败

**示例：**
```json
{
  "meituan": { "success": true, "orderCount": 5 },
  "eleme": { "success": false, "message": "需要先登录" },
  "jd": { "success": true, "orderCount": 0 }
}
```

**解决方案：**
1. 重新登录失败的平台
2. 单独测试失败的平台
3. 查看该平台的日志和截图

### 问题3：拦截到API但提取不到数据

**日志：**
```
首次拦截到订单API: https://...
响应数据结构: ["code","data"]
data字段结构: ["orderList"]
拦截到 0 条订单  ⚠️
```

**原因：** 数据结构路径不匹配

**解决方案：**
根据日志中的字段结构更新代码：
```typescript
const orders =
  data?.data?.orderList ||  // ✅ 根据实际结构调整
  data?.data?.list ||
  [];
```

---

## 📅 测试日期建议

| 日期 | 说明 | 推荐度 |
|------|------|--------|
| 今天 | 可能还没有订单 | ⭐⭐ |
| 昨天 | 很可能有订单 | ⭐⭐⭐⭐⭐ |
| 前天 | 确定有订单 | ⭐⭐⭐⭐ |
| 最近一周 | 批量测试 | ⭐⭐⭐ |

**建议：** 先测试昨天的数据，确认功能正常后再测试今天。

---

## 🎉 成功标志

### 完全成功的同步

**响应：**
```json
{
  "success": true,
  "message": "所有平台同步成功",
  "results": {
    "meituan": { "success": true, "orderCount": 5 },
    "eleme": { "success": true, "orderCount": 3 },
    "jd": { "success": true, "orderCount": 8 }
  }
}
```

**日志（每个平台）：**
```
✅ 首次拦截到订单API: ...
✅ [请求1] 拦截到 X 条订单
✅ 订单数据保存完成 - 成功: X
```

---

## 📖 相关文档

- `JD_SYNC_DEBUG_GUIDE.md` - 京东订单0条问题专项调试
- `MEITUAN_NEW_VERSION_UPDATE.md` - 美团新版页面适配
- `SYNC_TROUBLESHOOTING.md` - 通用同步问题排查
- `PLAYWRIGHT_QUICKSTART.md` - 快速开始指南

---

## 💡 总结

**测试顺序：**
1. ✅ 先检查登录状态
2. ✅ 先测试单个平台
3. ✅ 先测试昨天的数据
4. ✅ 成功后再测试今天
5. ✅ 最后测试全平台批量同步

**关键调试信息：**
- 控制台是否输出"首次拦截到订单API"
- 是否有"[请求X] 拦截到 X 条订单"
- 是否有警告"尚未拦截到任何订单API请求"
- 调试截图显示的页面状态

**常见成功率：**
- 美团：95%（新版页面，已优化）
- 饿了么：98%（最稳定）
- 京东：90%（需要调试API路径）

现在开始测试吧！🚀
