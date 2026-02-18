# 🚀 快速启动指南 - sales-dashboard 集成计划

## ⏰ 时间评估

### 今天可以完成（4-6小时）
- ✅ **Phase 1：基础架构**（2-3小时）
  - 安装依赖
  - 创建基础服务框架
  - 实现 IPC 通信
- ✅ **Phase 2：第一个平台（饿了么）**（2-3小时）
  - 迁移登录逻辑（扫码登录）
  - 创建前端组件
  - 测试验证

### 明天可以完成（4-6小时）
- ✅ **Phase 3：其他平台**（2-3小时）
  - 迁移美团和京东登录
- ✅ **Phase 4：订单同步**（2-3小时）
  - 实现同步功能
  - 数据上传

---

## 📋 快速启动流程

### 🎯 第一步：准备工作（10分钟）

#### 1.1 确认项目结构

```bash
# 进入 sales-dashboard 项目目录
cd sales-dashboard

# 检查项目结构
ls -la
# 应该看到类似结构：
# - package.json
# - src/
#   - main/
#   - renderer/
```

#### 1.2 安装依赖

```bash
# 安装 Playwright
npm install playwright

# 安装 Playwright 浏览器（重要！）
npx playwright install chromium

# 如果已有 axios，跳过；否则安装
npm install axios
```

#### 1.3 检查后端服务

```bash
# 确保后端服务正在运行
# 在 data-analyzer-backend 目录
npm run start:dev

# 后端应该在 http://localhost:3000 运行
```

---

### 🎯 第二步：创建基础服务（30分钟）

#### 2.1 创建目录结构

```bash
# 在 sales-dashboard 项目中创建目录
mkdir -p src/main/services/playwright/login
mkdir -p src/main/services/playwright/sync
mkdir -p src/main/ipc
```

#### 2.2 创建 Playwright 基础服务

**文件：`src/main/services/playwright/playwright.service.ts`**

我会为你创建这个文件，包含：
- 浏览器上下文管理
- 平台配置
- 反检测脚本注入

#### 2.3 创建基础登录服务

**文件：`src/main/services/playwright/login/base-login.service.ts`**

我会为你创建这个文件，包含：
- 通用登录流程
- 事件发送机制

---

### 🎯 第三步：迁移饿了么登录（1-2小时）

#### 3.1 创建饿了么登录服务

**文件：`src/main/services/playwright/login/eleme-login.service.ts`**

**迁移步骤：**
1. 从 `data-analyzer-backend/src/eleme-sync/services/eleme-playwright-sync.service.ts` 复制登录方法
2. 修改日志输出为事件发送
3. 适配 Electron 环境

**需要迁移的方法：**
- `handleQrcodeLogin()` - 扫码登录
- `checkLoginStatus()` - 检查登录状态

#### 3.2 创建 IPC 处理器

**文件：`src/main/ipc/playwright.handlers.ts`**

**功能：**
- 注册 IPC 通道
- 转发事件到渲染进程

#### 3.3 修改主进程入口

**文件：`src/main/main.ts`**

**修改内容：**
- 初始化 Playwright 服务
- 注册 IPC 处理器
- 应用退出时清理资源

---

### 🎯 第四步：创建前端组件（1小时）

#### 4.1 创建 Preload 脚本

**文件：`src/main/preload.ts`（如果还没有）**

**功能：**
- 暴露安全的 IPC API 到渲染进程

#### 4.2 创建登录组件

**文件：`src/renderer/src/components/PlatformLogin/ElemeLogin.tsx`**

**功能：**
- 登录按钮
- 状态显示
- 错误提示

---

### 🎯 第五步：测试验证（30分钟）

#### 5.1 启动应用

```bash
# 启动 Electron 应用
npm run dev
# 或
npm start
```

#### 5.2 测试登录

1. 打开应用
2. 点击"饿了么登录"
3. 扫码登录
4. 验证登录状态

---

## 📝 详细实施步骤

### Phase 1: 基础架构（今天完成）✅

#### 步骤 1.1：安装依赖（5分钟）

```bash
cd sales-dashboard
npm install playwright axios
npx playwright install chromium
```

#### 步骤 1.2：创建基础服务文件（我会帮你创建）

**需要创建的文件：**
1. `src/main/services/playwright/playwright.service.ts`
2. `src/main/services/playwright/login/base-login.service.ts`
3. `src/main/services/api-client.service.ts`

#### 步骤 1.3：创建 IPC 处理器（我会帮你创建）

**文件：**
- `src/main/ipc/playwright.handlers.ts`

#### 步骤 1.4：修改主进程（我会帮你修改）

**文件：**
- `src/main/main.ts`

---

### Phase 2: 饿了么登录（今天完成）✅

#### 步骤 2.1：创建饿了么登录服务

**文件：`src/main/services/playwright/login/eleme-login.service.ts`**

**迁移内容：**
- 从后端代码复制 `login()` 方法（扫码登录部分）
- 从后端代码复制 `checkLoginStatus()` 方法
- 修改日志为事件发送

#### 步骤 2.2：创建前端组件

**文件：`src/renderer/src/components/PlatformLogin/ElemeLogin.tsx`**

**功能：**
- 登录按钮
- 状态显示
- 扫码提示

#### 步骤 2.3：测试

- 启动应用
- 测试扫码登录
- 验证登录状态

---

### Phase 3: 其他平台（明天完成）

#### 步骤 3.1：美团登录

**文件：`src/main/services/playwright/login/meituan-login.service.ts`**

**迁移来源：**
- `data-analyzer-backend/src/meituan-sync/services/meituan-playwright-sync.service.ts`

#### 步骤 3.2：京东登录

**文件：`src/main/services/playwright/login/jd-login.service.ts`**

**迁移来源：**
- `data-analyzer-backend/src/jd-sync/services/jd-playwright-sync.service.ts`

---

### Phase 4: 订单同步（明天完成）

#### 步骤 4.1：创建同步服务

**文件：`src/main/services/playwright/sync/`**

**迁移内容：**
- API 拦截逻辑
- 订单数据提取
- 数据上传

---

## 🎯 今天的具体任务清单

### ✅ 必须完成（核心功能）

- [ ] **1. 安装依赖**
  - [ ] 安装 playwright
  - [ ] 安装 chromium 浏览器
  - [ ] 安装 axios（如果还没有）

- [ ] **2. 创建基础服务**
  - [ ] `playwright.service.ts` - Playwright 基础服务
  - [ ] `base-login.service.ts` - 基础登录类
  - [ ] `api-client.service.ts` - API 客户端

- [ ] **3. 实现 IPC 通信**
  - [ ] `playwright.handlers.ts` - IPC 处理器
  - [ ] `preload.ts` - Preload 脚本（如果还没有）
  - [ ] 修改 `main.ts` - 集成服务

- [ ] **4. 迁移饿了么登录**
  - [ ] `eleme-login.service.ts` - 饿了么登录服务
  - [ ] `ElemeLogin.tsx` - 前端组件
  - [ ] 测试扫码登录

### ⏳ 可选完成（如果时间允许）

- [ ] **5. 后端数据接收接口**
  - [ ] `client.controller.ts` - 数据接收控制器
  - [ ] `client.service.ts` - 数据存储服务
  - [ ] `client.module.ts` - 模块定义

---

## 🚀 快速启动命令

### 一次性执行（复制粘贴）

```bash
# 1. 进入项目目录
cd sales-dashboard

# 2. 安装依赖
npm install playwright axios

# 3. 安装浏览器
npx playwright install chromium

# 4. 创建目录结构
mkdir -p src/main/services/playwright/login
mkdir -p src/main/services/playwright/sync
mkdir -p src/main/ipc
mkdir -p src/renderer/src/components/PlatformLogin

# 5. 启动后端服务（另一个终端）
cd ../data-analyzer-backend
npm run start:dev

# 6. 启动 Electron 应用（回到 sales-dashboard）
cd ../sales-dashboard
npm run dev
```

---

## 📋 代码文件清单

### 今天需要创建的文件

#### 主进程服务（5个文件）

1. ✅ `src/main/services/playwright/playwright.service.ts`
2. ✅ `src/main/services/playwright/login/base-login.service.ts`
3. ✅ `src/main/services/playwright/login/eleme-login.service.ts`
4. ✅ `src/main/services/api-client.service.ts`
5. ✅ `src/main/ipc/playwright.handlers.ts`

#### 前端组件（1个文件）

6. ✅ `src/renderer/src/components/PlatformLogin/ElemeLogin.tsx`

#### 修改的文件（2个文件）

7. ✅ `src/main/main.ts` - 集成服务
8. ✅ `src/main/preload.ts` - 添加 IPC API（如果还没有）

#### 后端接口（3个文件，可选）

9. ⏳ `src/client/client.controller.ts`
10. ⏳ `src/client/client.service.ts`
11. ⏳ `src/client/client.module.ts`

---

## 🔧 实施优先级

### 优先级 1：核心功能（今天必须完成）

1. **基础服务框架** ⭐⭐⭐
   - Playwright 服务
   - 基础登录类
   - IPC 通信

2. **饿了么扫码登录** ⭐⭐⭐
   - 登录服务
   - 前端组件
   - 测试验证

### 优先级 2：完善功能（今天可选）

3. **后端数据接收接口** ⭐⭐
   - 数据接收 API
   - 数据验证和存储

### 优先级 3：扩展功能（明天完成）

4. **其他平台登录** ⭐⭐
   - 美团登录
   - 京东登录

5. **订单同步功能** ⭐⭐
   - 同步服务
   - 数据上传

---

## ⚡ 快速开始（5分钟准备）

### 1. 检查环境

```bash
# 检查 Node.js 版本（需要 >= 16）
node -v

# 检查 npm
npm -v

# 检查 sales-dashboard 项目是否存在
cd sales-dashboard && pwd
```

### 2. 安装依赖

```bash
npm install playwright axios
npx playwright install chromium
```

### 3. 创建目录

```bash
mkdir -p src/main/services/playwright/login
mkdir -p src/main/services/playwright/sync
mkdir -p src/main/ipc
mkdir -p src/renderer/src/components/PlatformLogin
```

### 4. 准备后端服务

```bash
# 在另一个终端
cd data-analyzer-backend
npm run start:dev
```

---

## 🎯 今天的目标

### 最小可行产品（MVP）

**功能：**
- ✅ 饿了么扫码登录
- ✅ 登录状态检查
- ✅ 基础 UI 显示

**时间：** 4-6 小时

**交付物：**
- 可以运行的 Electron 应用
- 能够扫码登录饿了么
- 能够检查登录状态

---

## 📞 需要帮助？

### 我可以帮你：

1. **创建所有基础服务文件**
   - Playwright 服务
   - 登录服务
   - IPC 处理器

2. **迁移饿了么登录逻辑**
   - 从后端代码复制并适配

3. **创建前端组件**
   - React/Vue 组件示例

4. **创建后端接口**
   - 数据接收 API

**告诉我你想从哪里开始，我会立即帮你创建代码！**

---

## 🚨 常见问题

### Q1: Playwright 浏览器安装失败？

**A:** 手动安装：
```bash
npx playwright install chromium --force
```

### Q2: Electron 无法加载 Playwright？

**A:** 确保在主进程中初始化，不要在前端代码中使用。

### Q3: IPC 通信不工作？

**A:** 检查：
- `contextIsolation` 是否启用
- `preload.ts` 是否正确配置
- IPC 通道名称是否匹配

---

## ✅ 完成检查清单

### Phase 1 完成标准

- [ ] 应用可以启动
- [ ] Playwright 服务初始化成功
- [ ] IPC 通信正常
- [ ] 可以调用登录接口

### Phase 2 完成标准

- [ ] 饿了么登录按钮可见
- [ ] 点击登录可以打开浏览器
- [ ] 扫码登录成功
- [ ] 登录状态可以检查

---

**准备好了吗？告诉我你想从哪里开始，我会立即帮你创建代码！** 🚀
