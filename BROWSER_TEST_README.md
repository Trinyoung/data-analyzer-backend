# 浏览器测试脚本使用说明

## 📋 什么时候使用这个测试？

当你遇到以下问题时，运行这个测试：

- ✅ 登录时没有看到浏览器窗口弹出
- ✅ 不确定Playwright是否正确安装
- ✅ 想验证浏览器能否正常启动
- ✅ 调试浏览器启动问题

---

## 🚀 快速测试

### 步骤1：运行测试脚本

```bash
node test-browser.js
```

### 步骤2：观察输出和浏览器

**预期看到：**

1. **控制台输出：**
```
╔════════════════════════════════════════════════════════╗
║       🧪 Playwright浏览器启动测试                     ║
╚════════════════════════════════════════════════════════╝

⏳ 步骤1：正在启动浏览器...
💡 提示：你应该很快看到一个浏览器窗口弹出
💡 如果没有看到，请检查任务栏中的Chrome图标

✅ 浏览器已成功启动！

⏳ 步骤2：正在打开新标签页...
✅ 标签页已创建

⏳ 步骤3：正在访问百度首页...
✅ 页面加载成功

⏳ 步骤4：等待5秒（请观察浏览器窗口）...

⏳ 步骤5：保存截图...
✅ 截图已保存: ./debug-screenshots/browser-test-xxx.png

⏳ 步骤6：关闭浏览器...
✅ 浏览器已关闭

╔════════════════════════════════════════════════════════╗
║  🎉 测试成功！浏览器工作正常                         ║
╚════════════════════════════════════════════════════════╝

✅ Playwright浏览器可以正常启动和显示
✅ 你应该已经看到了浏览器窗口（已关闭）
✅ 截图已保存，可以查看验证

💡 现在你可以安全地使用登录功能了！
```

2. **浏览器窗口：**
   - 应该看到Chrome浏览器窗口自动弹出
   - 窗口显示百度首页
   - 5秒后自动关闭

3. **截图文件：**
   - 在 `debug-screenshots` 目录
   - 文件名：`browser-test-{时间戳}.png`
   - 打开查看是否正确截取了百度首页

---

## ✅ 测试成功

如果测试成功，说明：

- ✅ Playwright已正确安装
- ✅ Chromium浏览器可以正常启动
- ✅ 浏览器窗口可以正常显示
- ✅ 页面可以正常加载
- ✅ 截图功能正常

**现在可以安全地进行登录操作了！**

```bash
# 登录京东
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{"platform":"jd"}'

# 登录美团
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{"platform":"meituan"}'

# 登录饿了么
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{"platform":"eleme"}'
```

---

## ❌ 测试失败

### 错误1：Executable doesn't exist

```
错误信息: Executable doesn't exist at ...
```

**原因：** Chromium未安装

**解决方案：**
```bash
# 安装Chromium
npx playwright install chromium

# 验证安装
npx playwright install --with-deps chromium

# 重新测试
node test-browser.js
```

---

### 错误2：没有看到浏览器窗口

```
✅ 浏览器已成功启动！
✅ 标签页已创建
```

**但是没有看到浏览器窗口。**

**原因：** 窗口被最小化或遮挡

**解决方案：**

1. **检查任务栏：**
   - 运行测试时，立即查看任务栏
   - 找到Chrome或Chromium图标
   - 点击图标，查看窗口

2. **检查显示器：**
   - 如果有多个显示器，窗口可能在另一个屏幕
   - 使用 `Alt + Tab` 切换窗口
   - 使用 `Win + 方向键` 移动窗口

3. **查看截图：**
   - 即使看不到窗口，截图应该已保存
   - 打开 `debug-screenshots/browser-test-xxx.png`
   - 如果截图正常，说明浏览器实际上已经启动

---

### 错误3：Timeout

```
错误信息: Timeout 30000ms exceeded
```

**原因：** 网络连接问题或页面加载慢

**解决方案：**

1. **检查网络：**
   ```bash
   # 测试百度是否可访问
   ping baidu.com
   ```

2. **检查防火墙：**
   - 确认防火墙未拦截Chrome
   - 临时禁用防火墙测试

3. **修改测试脚本：**
   - 增加超时时间
   - 使用其他网站测试

4. **重试：**
   ```bash
   node test-browser.js
   ```

---

### 错误4：进程冲突

```
错误信息: Browser has been closed
```

**原因：** 有Chrome进程残留

**解决方案：**

**Windows：**
```bash
# 查看Chrome进程
tasklist | findstr chrome

# 强制终止
taskkill /F /IM chrome.exe
taskkill /F /IM chromium.exe

# 重新测试
node test-browser.js
```

---

## 🔧 高级调试

### 查看详细日志

修改 `test-browser.js`，添加更多日志：

```javascript
const browser = await chromium.launch({
  headless: false,
  slowMo: 500,
  // 添加调试选项
  devtools: true,  // 自动打开开发者工具
  args: ['--start-maximized'],  // 最大化窗口
});
```

### 保持浏览器打开

修改测试脚本，注释掉关闭浏览器的代码：

```javascript
// 注释掉这行，浏览器不会自动关闭
// await browser.close();

console.log('💡 浏览器保持打开，请手动关闭');
```

### 测试其他网站

修改URL：

```javascript
// 测试京东
await page.goto('https://shop.jd.com');

// 测试美团
await page.goto('https://waimaie.meituan.com');

// 测试饿了么
await page.goto('https://e.waimai.meituan.com');
```

---

## 📊 测试结果解读

| 现象 | 说明 | 下一步 |
|------|------|--------|
| ✅ 看到浏览器窗口 | Playwright正常 | 可以登录 |
| ⚠️ 未看到窗口，但截图正常 | 窗口被遮挡 | 检查任务栏 |
| ❌ Executable错误 | 未安装Chromium | 安装浏览器 |
| ❌ Timeout错误 | 网络问题 | 检查网络 |
| ❌ 其他错误 | 系统问题 | 查看错误堆栈 |

---

## 💡 提示

1. **首次运行测试：**
   - 确保已安装依赖：`npm install`
   - 确保已安装Playwright：`npx playwright install chromium`

2. **如果测试成功但登录失败：**
   - 问题不在浏览器启动
   - 可能是登录逻辑或网络问题
   - 查看登录时的详细日志

3. **如果测试失败：**
   - 先解决测试脚本的问题
   - 不要尝试登录，会浪费时间
   - 根据错误信息，逐步排查

---

## 📖 相关文档

- `LOGIN_BROWSER_TROUBLESHOOTING.md` - 登录浏览器问题排查
- `PLAYWRIGHT_QUICKSTART.md` - Playwright快速开始
- `SYNC_TEST_GUIDE.md` - 同步测试指南

---

## 🎯 成功后的下一步

测试成功后，按照以下步骤操作：

1. ✅ 运行登录命令
2. ✅ 查看任务栏Chrome图标
3. ✅ 在浏览器中扫码登录
4. ✅ 等待登录成功
5. ✅ 开始订单同步

祝你测试顺利！🚀
