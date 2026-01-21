# 反爬机制应对说明

## 🔒 问题背景

美团、饿了么、京东等电商平台都有完善的反爬虫机制，用于检测和阻止自动化工具访问。当使用Playwright等自动化工具时，可能会遇到以下问题：

### 常见反爬机制

1. **滑动验证码** 🧩
   - 最常见的反爬手段
   - 账号密码登录时经常触发
   - 需要用户手动完成验证

2. **webdriver检测** 🔍
   - 检测 `navigator.webdriver` 属性
   - 检测 Chrome DevTools Protocol
   - 检测自动化工具特征

3. **行为分析** 📊
   - 检测鼠标移动轨迹
   - 检测键盘输入速度
   - 检测浏览器指纹

4. **IP限制** 🌐
   - 频繁请求限制
   - 异常IP封禁

## ✅ 我们的解决方案

### 1. 核心策略：使用扫码登录

**为什么推荐扫码登录？**
- ✅ 扫码登录基本不会触发滑动验证码
- ✅ 安全性更高，不需要输入密码
- ✅ 登录速度更快
- ✅ 避免被平台检测为异常登录

**不推荐账号密码登录的原因：**
- ❌ 几乎必定触发滑动验证码
- ❌ 需要手动完成验证，失去自动化意义
- ❌ 可能被标记为异常登录行为
- ❌ 验证失败可能导致账号受限

### 2. 反检测技术实现

我们已经在代码中实现了多层反检测措施：

#### 2.1 隐藏自动化特征

```typescript
// 浏览器启动参数
args: [
  '--disable-blink-features=AutomationControlled',  // 禁用自动化控制特征
  '--disable-dev-shm-usage',
  '--disable-setuid-sandbox',
  '--no-sandbox',
],
ignoreDefaultArgs: ['--enable-automation'],  // 移除自动化标识
```

#### 2.2 修改浏览器指纹

```typescript
// 注入脚本修改 navigator 属性
await context.addInitScript(() => {
  // 删除 webdriver 标识
  Object.defineProperty(navigator, 'webdriver', {
    get: () => undefined,
  });
  
  // 模拟真实浏览器的 plugins
  Object.defineProperty(navigator, 'plugins', {
    get: () => [1, 2, 3, 4, 5],
  });
  
  // 设置语言列表
  Object.defineProperty(navigator, 'languages', {
    get: () => ['zh-CN', 'zh', 'en-US', 'en'],
  });
  
  // 添加 chrome 对象
  (window as any).chrome = {
    runtime: {},
  };
});
```

#### 2.3 使用持久化上下文

```typescript
// 持久化浏览器上下文，保存真实的登录状态
await chromium.launchPersistentContext(userDataDir, {
  // ... 配置
});
```

好处：
- 登录状态持久保存，像真实用户一样
- Cookie、LocalStorage 自动保存
- 减少重复登录，降低被检测风险

### 3. 实际应对策略

#### 美团登录

**✅ 推荐方式：扫码登录**
```bash
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"meituan"}'
```

然后在弹出的浏览器中：
1. 点击"扫码登录"选项
2. 使用美团APP扫描二维码
3. 在手机上确认登录
4. 等待浏览器自动检测登录成功

**❌ 不推荐：账号密码登录**
- 会触发滑动验证码
- 即使配置了反检测，仍然可能失败
- 验证失败会变成空白页

#### 饿了么登录

**✅ 推荐方式：扫码登录**
```bash
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"eleme"}'
```

饿了么的扫码登录更加友好，基本不会触发验证码。

#### 京东登录

**✅ 推荐方式：扫码登录**
```bash
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{"platform":"jd"}'
```

京东的扫码登录非常稳定。

## 🚨 遇到问题怎么办？

### 问题1：仍然出现滑动验证码

**原因：**
- 使用了账号密码登录
- 浏览器指纹被识别

**解决方案：**
1. 切换到扫码登录
2. 清理持久化数据：
   ```bash
   # Windows
   rmdir /s /q playwright-data
   
   # Linux/Mac
   rm -rf playwright-data
   ```
3. 重新启动服务并登录

### 问题2：验证码验证失败

**原因：**
- 自动化工具特征被检测
- 滑动验证码需要手动完成

**解决方案：**
1. 如果出现验证码，在浏览器中手动完成验证
2. 程序会等待120秒，有充足时间完成验证
3. 验证成功后，程序会自动继续

### 问题3：登录后变成空白页

**原因：**
- 验证失败
- 被平台检测并拒绝登录

**解决方案：**
1. 不要关闭浏览器，重新扫码登录
2. 清理持久化数据后重试
3. 如果问题持续，可能是账号被临时限制，等待几小时后重试

### 问题4：频繁要求重新登录

**原因：**
- 持久化上下文没有生效
- Cookie过期

**解决方案：**
1. 检查 `playwright-data/` 目录是否存在
2. 确保目录有写入权限
3. 验证登录状态：
   ```bash
   curl http://localhost:3000/playwright/status
   ```

## 📊 最佳实践

### 1. 登录频率控制

- ✅ 登录成功后，尽量不要频繁重新登录
- ✅ 使用持久化上下文，登录状态可以保持很长时间
- ✅ 定期验证登录状态，避免过期

### 2. 同步频率控制

- ✅ 不要过于频繁地同步订单
- ✅ 建议每天同步1-2次
- ✅ 避免在短时间内多次请求

### 3. 使用定时任务

```bash
# 每天凌晨2点自动同步前一天的订单
0 2 * * * curl -X POST http://localhost:3000/playwright/sync-yesterday
```

这样可以：
- 减少人工干预
- 降低被检测风险
- 保持稳定的访问模式

## 🔧 技术细节

### 检测对比

| 特征 | 普通浏览器 | 未优化的Playwright | 优化后的Playwright |
|------|-----------|-------------------|-------------------|
| navigator.webdriver | undefined | true | undefined ✅ |
| window.chrome | 存在 | 不存在 | 存在 ✅ |
| navigator.plugins | 有内容 | [] | 有内容 ✅ |
| --enable-automation | 无 | 有 | 无 ✅ |
| AutomationControlled | 无 | 有 | 无 ✅ |

### 登录方式对比

| 登录方式 | 触发验证码概率 | 推荐度 | 自动化程度 |
|---------|---------------|--------|-----------|
| 扫码登录 | 5% | ⭐⭐⭐⭐⭐ | 半自动 |
| 账号密码 | 95% | ⭐ | 容易失败 |
| Cookie导入 | 0% | ⭐⭐⭐⭐ | 需要手动获取 |

## 💡 总结

1. **优先使用扫码登录** - 这是最稳定可靠的方式
2. **避免使用账号密码登录** - 几乎必定触发验证码
3. **保持持久化上下文** - 减少重复登录
4. **控制访问频率** - 避免被标记为异常
5. **遇到验证码手动完成** - 程序会等待您操作

如果您遵循以上建议，应该能够稳定地使用Playwright自动化同步订单，而不会频繁遇到反爬机制的问题。
