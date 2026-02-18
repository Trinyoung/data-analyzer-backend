# ✅ 美团验证码登录完整流程

## 📋 登录页面信息

**登录页面URL：** `https://waimaie.meituan.com/new_fe/login_gw#/login`

**页面结构：**
- 两个登录tab：
  - **账号登录**（默认激活）
  - **验证码登录**（需要点击切换）
- 协议复选框：必须勾选才能登录
- 登录按钮：填写完信息后点击

---

## 🔄 完整登录流程

### 1. 发送验证码流程 (`sendVerificationCode`)

**接口：** `POST /playwright/send-code`

**请求参数：**
```json
{
  "platform": "meituan",
  "mobile": "13800138000"
}
```

**后端执行步骤：**
1. ✅ 访问登录页面：`https://waimaie.meituan.com/new_fe/login_gw#/login`
2. ✅ 清除Cookie，确保在登录页
3. ✅ 切换到"验证码登录"tab
4. ✅ 填写手机号
5. ✅ 点击"获取验证码"按钮
6. ✅ 返回发送状态

**前端操作：**
- 用户在前端输入手机号
- 前端调用发送验证码接口
- 用户收到短信验证码

---

### 2. 验证码登录流程 (`loginWithSMS`)

**接口：** `POST /playwright/login`

**请求参数：**
```json
{
  "platform": "meituan",
  "mobile": "13800138000",
  "code": "123456",
  "loginType": "sms"
}
```

**后端执行步骤：**
1. ✅ 访问登录页面：`https://waimaie.meituan.com/new_fe/login_gw#/login`
2. ✅ 清除Cookie，确保在登录页
3. ✅ 切换到"验证码登录"tab
4. ✅ 填写手机号
5. ✅ 填写验证码（前端传入）
6. ✅ **勾选协议复选框**（重要！）
7. ✅ 点击登录按钮
8. ✅ 等待登录完成并验证

---

## 🔧 技术实现细节

### Tab 切换逻辑

```typescript
// 多种选择器尝试
const tabSelectors = [
  'text=手机验证码登录',
  'text=验证码登录',
  'text=短信登录',
  '[role="tab"]:has-text("验证码")',
  'div[class*="tab"]:has-text("验证码")',
  // ... 更多选择器
];

// 如果选择器失败，使用JavaScript查找
// 查找包含"验证码"、"短信"文本的元素并点击
```

### 协议复选框勾选

```typescript
// 查找复选框
const agreementSelectors = [
  'input[type="checkbox"]',
  'input[type="checkbox"]:not(:checked)',
  '[class*="checkbox"]',
  '[class*="agree"]',
];

// 检查是否已勾选，如果未勾选则点击
if (!isChecked) {
  await checkbox.click();
}
```

### 登录按钮点击

```typescript
// 多种选择器尝试
const loginButtonSelectors = [
  'button:has-text("登录")',
  'button[type="submit"]',
  'button:has-text("立即登录")',
  // ... 更多选择器
];

// 检查按钮可见性和可用性
if (isVisible && !isDisabled) {
  await loginButton.click();
}
```

---

## 📡 前端调用示例

### 完整流程

```javascript
// 步骤1: 用户输入手机号
const mobile = '13800138000';

// 步骤2: 发送验证码
const sendResult = await fetch('http://localhost:3000/playwright/send-code', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    platform: 'meituan',
    mobile: mobile
  })
});

const sendData = await sendResult.json();
if (!sendData.success) {
  alert('发送验证码失败: ' + sendData.message);
  return;
}

// 步骤3: 用户输入验证码（前端UI）
const code = prompt('请输入收到的验证码:');
if (!code) {
  return;
}

// 步骤4: 使用验证码登录
const loginResult = await fetch('http://localhost:3000/playwright/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    platform: 'meituan',
    mobile: mobile,
    code: code,
    loginType: 'sms'
  })
});

const loginData = await loginResult.json();
if (loginData.success) {
  console.log('✅ 登录成功！');
} else {
  console.error('❌ 登录失败:', loginData.message);
}
```

---

## ✅ 已实现的功能

### `sendVerificationCode()` 方法
- ✅ 访问正确的登录页面
- ✅ 切换到验证码登录tab
- ✅ 填写手机号
- ✅ 点击获取验证码按钮
- ✅ 错误处理和调试信息

### `loginWithSMS()` 方法
- ✅ 访问正确的登录页面
- ✅ 切换到验证码登录tab
- ✅ 填写手机号
- ✅ 填写验证码
- ✅ **勾选协议复选框** ⭐
- ✅ 点击登录按钮
- ✅ 等待登录完成
- ✅ 验证登录状态

---

## 🎯 关键改进点

### 1. 正确的登录URL
- **旧URL：** `https://waimaie.meituan.com/#/login`
- **新URL：** `https://waimaie.meituan.com/new_fe/login_gw#/login` ✅

### 2. Tab切换
- 添加多种tab选择器
- JavaScript备用方案
- 等待tab切换完成

### 3. 协议复选框
- 自动查找并勾选复选框
- 检查是否已勾选
- JavaScript备用方案

### 4. 错误处理
- 详细的调试信息
- 页面元素信息输出
- 优雅的错误处理

---

## ⚠️ 注意事项

1. **协议复选框必须勾选**：未勾选协议复选框时，登录按钮可能被禁用或登录会失败
2. **Tab切换需要等待**：切换tab后需要等待表单加载完成
3. **表单状态更新**：填写验证码和勾选协议后，需要等待一下确保表单状态更新
4. **按钮可用性检查**：点击登录按钮前检查按钮是否可见和可用

---

## 🧪 测试建议

### 测试发送验证码

```bash
curl -X POST http://localhost:3000/playwright/send-code \
  -H "Content-Type: application/json" \
  -d '{
    "platform": "meituan",
    "mobile": "13800138000"
  }'
```

### 测试验证码登录

```bash
curl -X POST http://localhost:3000/playwright/login \
  -H "Content-Type: application/json" \
  -d '{
    "platform": "meituan",
    "mobile": "13800138000",
    "code": "123456",
    "loginType": "sms"
  }'
```

---

## ✅ 完成状态

- ✅ 登录URL已更新为正确地址
- ✅ Tab切换逻辑已实现
- ✅ 协议复选框勾选已实现
- ✅ 完整的验证码登录流程已实现
- ✅ 错误处理和调试信息已完善

**现在可以测试完整的验证码登录流程了！** 🚀
