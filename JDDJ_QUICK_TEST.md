# 京东到家（JDDJ）快速测试指南

## 🚀 5分钟快速测试

更新了正确的京东到家URL后，按照以下步骤快速测试。

---

## 📋 准备工作

### 1. 确保服务正在运行

```bash
npm run start:dev
```

### 2. 清除旧的登录数据（重要！）

```bash
# Windows CMD
rmdir /s /q playwright-data\jd

# Windows PowerShell
Remove-Item -Recurse -Force playwright-data\jd

# Git Bash / WSL
rm -rf playwright-data/jd
```

**为什么要清除？**
- 旧数据是用错误的URL登录的
- Cookie和会话状态不匹配
- 必须重新登录京东到家

---

## 🔐 第一步：登录测试

### 运行登录命令

```bash
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{"platform":"jd"}'
```

### 预期看到

#### 控制台输出：

```
╔════════════════════════════════════════════════════════╗
║      🚀 准备打开京东到家商家端登录页面                ║
║         （京东秒送 JDDJ Store）                       ║
╚════════════════════════════════════════════════════════╝

⏳ 正在启动浏览器（有界面模式）...
💡 提示：浏览器窗口即将自动弹出，请注意查看任务栏！
✅ 浏览器已启动
⏳ 正在打开新的浏览器标签页...

╔════════════════════════════════════════════════════════╗
║  📱 请查看自动弹出的浏览器窗口！                      ║
║  💡 如果没有看到，请检查任务栏中的Chrome图标         ║
╚════════════════════════════════════════════════════════╝

⏳ 正在访问京东到家商家端...
⏳ 等待页面加载完成...
📍 当前URL: https://store.jddj.com/base/login?appCode=lsp-store&...
🔐 登录状态: 未登录 ⚠️
```

#### 浏览器窗口：

**✅ 正确的（更新后）：**
- 浏览器地址栏显示：`https://store.jddj.com/base/login...`
- 页面标题：京东秒送商家端 或 京东到家商家端
- 有京东到家的二维码登录

**❌ 错误的（更新前）：**
- 地址栏显示：`https://shop.jd.com/...`
- 页面标题：京东商家后台
- 京东商城的登录页面

---

## 📱 第二步：扫码登录

### 使用APP扫码

**可以使用：**
- ✅ 京东APP（推荐）
- ✅ 京东到家APP

### 扫码后

**控制台应该显示：**
```
⏳ 等待扫码登录中...
🔍 检查登录状态: { hasLoginCookie: true, notInLoginPage: true, ... }

╔════════════════════════════════════════════════════════╗
║  🎉 检测到登录成功！                                  ║
╚════════════════════════════════════════════════════════╝

╔════════════════════════════════════════════════════════╗
║  ✅ 登录成功！登录状态已保存                         ║
║  💾 下次同步时将自动使用保存的登录状态               ║
║  💡 浏览器窗口将在5秒后自动关闭                      ║
╚════════════════════════════════════════════════════════╝

⏳ 浏览器窗口将在5秒后自动关闭...
```

**API响应：**
```json
{
  "success": true,
  "message": "登录成功",
  "platform": "jd"
}
```

---

## 📦 第三步：测试订单同步

### 同步昨天的订单

```bash
curl -X POST http://localhost:3000/playwright/sync \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{
    "platform": "jd",
    "date": "2026-01-19"
  }'
```

### 预期看到

#### 控制台输出（关键信息）：

```
[JdPlaywrightSyncService] 开始同步京东订单 - 日期: 2026-01-19
[JdPlaywrightSyncService] 访问京东到家订单管理页面...
[JdPlaywrightSyncService] 已导航到订单页面
[JdPlaywrightSyncService] 首次拦截到订单API: https://store.jddj.com/api/...  ✅
[JdPlaywrightSyncService] [请求1] 拦截到 5 条订单，累计: 5  ✅
[JdPlaywrightSyncService] 成功保存订单: xxx
[JdPlaywrightSyncService] 去重后订单数: 5
```

**重点关注：**
1. ✅ URL是否包含 `store.jddj.com`（不是 `shop.jd.com`）
2. ✅ 是否输出"首次拦截到订单API"
3. ✅ 是否有"[请求1] 拦截到 X 条订单"

#### API响应：

```json
{
  "success": true,
  "message": "成功同步 5 条订单，保存 5 条",
  "data": {
    "date": "2026-01-19",
    "orderCount": 5,
    "savedCount": 5
  }
}
```

---

## ✅ 成功标志

### 登录成功

- ✅ 浏览器打开的是 `store.jddj.com`
- ✅ 看到京东到家的登录界面
- ✅ 扫码后程序检测到登录
- ✅ 浏览器自动关闭
- ✅ API返回 `success: true`

### 同步成功

- ✅ 访问的是 `store.jddj.com` 而不是 `shop.jd.com`
- ✅ 控制台输出"首次拦截到订单API"
- ✅ API URL包含 `store.jddj.com`
- ✅ 拦截到订单数据
- ✅ 订单保存成功

---

## ❌ 失败排查

### 问题1：浏览器没有弹出

**现象：** 运行登录命令后，没有看到浏览器窗口

**解决：**
1. 检查任务栏Chrome图标
2. 运行浏览器测试：`node test-browser.js`
3. 查看文档：`LOGIN_BROWSER_TROUBLESHOOTING.md`

---

### 问题2：打开的还是shop.jd.com

**现象：** 浏览器打开的是 `https://shop.jd.com`

**原因：** 代码未更新或服务未重启

**解决：**
```bash
# 1. 确认代码已更新
git status

# 2. 重启服务
# Ctrl + C 停止
npm run start:dev

# 3. 清除旧数据
rm -rf playwright-data/jd

# 4. 重新登录
```

---

### 问题3：登录超时

**现象：** 等待120秒后，提示登录超时

**可能原因：**
- 未在2分钟内扫码
- 浏览器窗口被最小化
- 网络连接问题

**解决：**
```bash
# 重新运行登录命令
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"jd"}'

# 立即：
# 1. 查看任务栏
# 2. 点击Chrome图标
# 3. 扫码登录（2分钟内完成）
```

---

### 问题4：同步0条订单

**现象：**
```json
{
  "success": true,
  "orderCount": 0,
  "savedCount": 0
}
```

**排查步骤：**

#### 1. 查看控制台日志

**如果看到：**
```
[JdPlaywrightSyncService] 首次拦截到订单API: https://store.jddj.com/...
```
✅ API拦截正常，但可能：
- 当天确实没有订单
- 测试昨天的日期

**如果看到：**
```
⚠️ 尚未拦截到任何订单API请求
已保存调试截图: ./debug-screenshots/jd-xxx.png
```
❌ API未被拦截：
- 查看截图，确认页面状态
- 检查是否在登录页
- 手动查看Network请求，找实际API路径

#### 2. 查看截图

```bash
# 打开截图目录
cd debug-screenshots

# 查看最新的截图
# 文件名：jd-2026-01-19-xxx.png
```

**从截图判断：**
- 是否在京东到家页面？
- 是否显示订单列表？
- 日期是否设置正确？
- 是否在登录页面？

#### 3. 手动验证

1. 手动访问：https://store.jddj.com
2. 登录并查看订单
3. 打开开发者工具 Network 标签
4. 查看订单列表的API请求
5. 记录API URL和响应结构
6. 更新代码中的拦截条件

---

## 🔍 调试技巧

### 1. 查看详细日志

控制台会输出完整的同步过程：
- 访问哪个URL
- 拦截到哪些API
- 提取到多少订单
- 保存了多少条数据

### 2. 查看自动截图

如果未拦截到API，会自动保存截图：
```
debug-screenshots/jd-2026-01-19-1737357227660.png
```

### 3. 使用有界面模式

**临时修改代码：**
```typescript
// 在 syncOrderByDate 方法中
if (!this.context) {
  await this.initBrowser(false); // false = 显示浏览器
}
```

重启服务后，同步时可以看到浏览器操作过程。

---

## 💡 重要提示

### 关于京东到家

1. **不同于京东商城：**
   - 京东到家（JDDJ）是独立的平台
   - 主营外卖、生鲜配送
   - 域名：store.jddj.com

2. **登录方式：**
   - 强烈建议使用扫码登录
   - 不要用密码登录（容易触发验证码）
   - 京东APP或京东到家APP都可以

3. **数据独立：**
   - 京东到家的订单数据与京东商城完全独立
   - Cookie不通用
   - API不通用

### 关于测试

1. **首次测试：**
   - 务必清除旧数据
   - 使用昨天的日期（更可能有订单）
   - 观察详细日志

2. **后续使用：**
   - 登录状态会保存
   - 下次同步自动使用保存的登录
   - 如果失效，重新登录即可

---

## 📖 相关文档

- `JDDJ_URL_UPDATE.md` - 详细的URL更新说明
- `URL_CORRECTION_SUMMARY.md` - 更新总结
- `JD_SYNC_DEBUG_GUIDE.md` - 同步调试指南
- `LOGIN_BROWSER_TROUBLESHOOTING.md` - 登录问题排查

---

## 🎉 测试清单

完成以下步骤，确认功能正常：

- [ ] 清除旧的登录数据
- [ ] 重启服务
- [ ] 运行登录命令
- [ ] 确认浏览器打开 `store.jddj.com`
- [ ] 确认看到京东到家登录界面
- [ ] 使用京东APP扫码登录
- [ ] 确认登录成功（控制台提示）
- [ ] 浏览器自动关闭
- [ ] 运行订单同步命令
- [ ] 确认访问 `store.jddj.com`（不是 `shop.jd.com`）
- [ ] 确认拦截到订单API
- [ ] 确认订单数据保存成功

---

## 🚀 开始测试

现在按照上面的步骤，开始5分钟快速测试！

**如果遇到问题：**
1. 查看控制台详细日志
2. 查看 `debug-screenshots` 目录截图
3. 参考相关文档
4. 提供具体的错误信息

祝测试顺利！🎉
