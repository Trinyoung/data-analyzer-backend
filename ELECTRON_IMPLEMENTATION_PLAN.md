# 🎯 Electron 客户端执行方案 - 可执行计划

## 📋 项目概述

将现有的服务器端 Playwright 登录和同步功能迁移到 Electron 客户端，实现：
- ✅ 客户端执行登录和同步任务
- ✅ 减轻服务器压力
- ✅ 支持多用户并发
- ✅ 保持现有功能完整性

---

## 📊 现状分析

### 三个平台登录方案对比

| 功能 | 饿了么 | 美团 | 京东 |
|------|--------|------|------|
| **扫码登录** | ✅ | ✅ | ✅ |
| **账号密码登录** | ✅ | ✅ | ❌ |
| **短信验证码登录** | ✅ | ✅ | ✅ |
| **登录URL** | `melody.shop.ele.me/login` | `waimaie.meituan.com/new_fe/login_gw#/login` | `store.jddj.com/base/login` |
| **订单URL** | `napos-order-pc.faas.ele.me/` | `waimaie.meituan.com/#/new_fe/orderbusiness#/order/history` | `store.jddj.com/plus/order/all` |
| **持久化上下文** | ✅ | ✅ | ✅ |
| **反检测脚本** | ✅ | ✅ | ✅ |

### 共同点

1. **登录流程**：
   - 清除 Cookie → 访问登录页 → 选择登录方式 → 等待登录成功
2. **状态检测**：
   - 检查 URL 变化
   - 检查登录 Cookie
   - 检查页面元素
3. **同步流程**：
   - 拦截订单 API → 提取订单数据 → 保存到数据库

### 差异点

1. **页面结构**：每个平台的选择器不同
2. **API 拦截**：订单 API 路径不同
3. **数据提取**：响应数据结构不同

---

## 🎯 实施目标

### 阶段1：基础架构（Week 1-2）
- ✅ 搭建 Electron 项目结构
- ✅ 集成 Playwright
- ✅ 实现基础 IPC 通信
- ✅ 实现通用登录框架

### 阶段2：平台适配（Week 3-4）
- ✅ 迁移饿了么登录逻辑
- ✅ 迁移美团登录逻辑
- ✅ 迁移京东登录逻辑
- ✅ 实现订单同步功能

### 阶段3：后端接口（Week 5）
- ✅ 实现数据接收 API
- ✅ 实现身份验证
- ✅ 实现数据验证和存储

### 阶段4：前端UI（Week 6）
- ✅ 实现登录界面
- ✅ 实现同步控制界面
- ✅ 实现状态显示

### 阶段5：测试和优化（Week 7-8）
- ✅ 功能测试
- ✅ 性能优化
- ✅ 错误处理完善
- ✅ 文档编写

---

## 📁 项目结构

```
data-analyzer-backend/              # 后端项目（现有）
├── src/
│   ├── client/                     # 新增：客户端数据接收模块
│   │   ├── client.controller.ts
│   │   ├── client.service.ts
│   │   └── client.module.ts
│   └── ... (现有代码)

electron-app/                       # 新增：Electron 客户端项目
├── package.json
├── electron-builder.json
├── tsconfig.json
├── src/
│   ├── main/                       # 主进程
│   │   ├── main.ts                 # Electron 入口
│   │   ├── preload.ts              # Preload 脚本
│   │   ├── services/
│   │   │   ├── playwright.service.ts      # Playwright 服务（通用）
│   │   │   ├── login.service.ts           # 登录服务（通用）
│   │   │   │   ├── base-login.service.ts  # 基础登录类
│   │   │   │   ├── eleme-login.service.ts # 饿了么登录
│   │   │   │   ├── meituan-login.service.ts # 美团登录
│   │   │   │   └── jd-login.service.ts    # 京东登录
│   │   │   ├── sync.service.ts            # 同步服务（通用）
│   │   │   │   ├── base-sync.service.ts   # 基础同步类
│   │   │   │   ├── eleme-sync.service.ts  # 饿了么同步
│   │   │   │   ├── meituan-sync.service.ts # 美团同步
│   │   │   │   └── jd-sync.service.ts     # 京东同步
│   │   │   └── api-client.service.ts       # API 客户端
│   │   └── ipc/
│   │       └── handlers.ts                # IPC 处理器
│   ├── renderer/                   # 渲染进程（前端）
│   │   ├── src/
│   │   │   ├── components/
│   │   │   │   ├── LoginPanel.tsx
│   │   │   │   ├── SyncPanel.tsx
│   │   │   │   └── StatusPanel.tsx
│   │   │   ├── App.tsx
│   │   │   └── main.tsx
│   │   └── index.html
│   └── shared/                     # 共享代码
│       ├── types.ts
│       └── constants.ts
└── playwright-data/                # 浏览器数据（.gitignore）
    ├── eleme/
    ├── meituan/
    └── jd/
```

---

## 🔧 详细实施步骤

### Phase 1: 基础架构搭建（Week 1-2）

#### 1.1 创建 Electron 项目

**任务清单：**
- [ ] 初始化 Electron 项目
- [ ] 配置 TypeScript
- [ ] 配置 Electron Builder
- [ ] 设置开发环境

**实施步骤：**

```bash
# 1. 创建项目目录
mkdir electron-app
cd electron-app

# 2. 初始化项目
npm init -y

# 3. 安装依赖
npm install electron playwright axios
npm install -D @types/node typescript electron-builder ts-node
```

**package.json 配置：**

```json
{
  "name": "data-analyzer-client",
  "version": "1.0.0",
  "main": "dist/main/main.js",
  "scripts": {
    "dev": "concurrently \"npm run dev:main\" \"npm run dev:renderer\"",
    "dev:main": "tsc -w -p tsconfig.main.json",
    "dev:renderer": "vite",
    "build": "tsc && electron-builder",
    "build:main": "tsc -p tsconfig.main.json",
    "build:renderer": "vite build"
  }
}
```

#### 1.2 实现 Playwright 服务

**文件：`src/main/services/playwright.service.ts`**

**关键功能：**
- ✅ 浏览器上下文管理
- ✅ 持久化上下文支持
- ✅ 反检测脚本注入
- ✅ 平台配置管理

**代码要点：**
```typescript
// 复用现有代码逻辑，但适配 Electron 环境
// 使用 app.getPath('userData') 获取数据目录
// 支持多平台上下文管理
```

#### 1.3 实现 IPC 通信层

**文件：`src/main/ipc/handlers.ts`**

**IPC 通道设计：**
- `playwright:initialize` - 初始化 Playwright
- `login:start` - 开始登录
- `login:check` - 检查登录状态
- `sync:start` - 开始同步
- `sync:status` - 同步状态更新
- `api:updateToken` - 更新 API Token

---

### Phase 2: 平台登录逻辑迁移（Week 3-4）

#### 2.1 创建基础登录服务

**文件：`src/main/services/login/base-login.service.ts`**

**抽象类设计：**
```typescript
abstract class BaseLoginService {
  abstract getLoginUrl(): string;
  abstract getOrderUrl(): string;
  abstract handleQrcodeLogin(page: Page): Promise<boolean>;
  abstract handlePasswordLogin(page: Page, username: string, password: string): Promise<boolean>;
  abstract handleSmsLogin(page: Page, mobile: string, code: string): Promise<boolean>;
  abstract checkLoginStatus(page: Page): Promise<boolean>;
}
```

#### 2.2 迁移饿了么登录逻辑

**文件：`src/main/services/login/eleme-login.service.ts`**

**迁移内容：**
- ✅ 从 `eleme-playwright-sync.service.ts` 复制登录逻辑
- ✅ 适配 Electron 环境（EventEmitter）
- ✅ 保持选择器和逻辑不变

**关键代码：**
```typescript
// 直接复用现有的选择器和逻辑
// 只需要修改事件发送方式（从 logger 改为 EventEmitter）
```

#### 2.3 迁移美团登录逻辑

**文件：`src/main/services/login/meituan-login.service.ts`**

**迁移内容：**
- ✅ 从 `meituan-playwright-sync.service.ts` 复制登录逻辑
- ✅ 适配 Electron 环境
- ✅ 保持选择器和逻辑不变

#### 2.4 迁移京东登录逻辑

**文件：`src/main/services/login/jd-login.service.ts`**

**迁移内容：**
- ✅ 从 `jd-playwright-sync.service.ts` 复制登录逻辑
- ✅ 适配 Electron 环境
- ✅ 注意：京东不支持账号密码登录

#### 2.5 统一登录服务接口

**文件：`src/main/services/login.service.ts`**

**功能：**
- ✅ 根据平台选择对应的登录服务
- ✅ 统一的事件发送接口
- ✅ 统一的错误处理

---

### Phase 3: 订单同步逻辑迁移（Week 4-5）

#### 3.1 创建基础同步服务

**文件：`src/main/services/sync/base-sync.service.ts`**

**抽象类设计：**
```typescript
abstract class BaseSyncService {
  abstract getOrderUrl(): string;
  abstract isOrderApi(url: string): boolean;
  abstract extractOrders(data: any): any[];
  abstract setDateFilter(page: Page, date: string, endDate?: string): Promise<void>;
  abstract handlePagination(page: Page, orders: any[]): Promise<void>;
}
```

#### 3.2 迁移饿了么同步逻辑

**文件：`src/main/services/sync/eleme-sync.service.ts`**

**迁移内容：**
- ✅ API 拦截条件
- ✅ 订单数据提取逻辑
- ✅ 日期筛选逻辑（如果需要）

#### 3.3 迁移美团同步逻辑

**文件：`src/main/services/sync/meituan-sync.service.ts`**

**迁移内容：**
- ✅ API 拦截条件
- ✅ 订单数据提取逻辑
- ✅ 日期筛选逻辑

#### 3.4 迁移京东同步逻辑

**文件：`src/main/services/sync/jd-sync.service.ts`**

**迁移内容：**
- ✅ API 拦截条件
- ✅ 订单数据提取逻辑
- ✅ 日期筛选逻辑

#### 3.5 统一同步服务接口

**文件：`src/main/services/sync.service.ts`**

**功能：**
- ✅ 根据平台选择对应的同步服务
- ✅ 统一的数据上传接口
- ✅ 统一的进度报告

---

### Phase 4: 后端数据接收接口（Week 5）

#### 4.1 创建客户端模块

**文件：`src/client/client.module.ts`**

```typescript
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ElemeOrder.name, schema: ElemeOrderSchema },
      { name: MeituanOrder.name, schema: MeituanOrderSchema },
      { name: JdOrder.name, schema: JdOrderSchema },
    ]),
  ],
  controllers: [ClientController],
  providers: [ClientService],
})
export class ClientModule {}
```

#### 4.2 实现数据接收控制器

**文件：`src/client/client.controller.ts`**

**API 接口：**
- `POST /client/orders` - 接收订单数据
- `POST /client/login-status` - 接收登录状态（可选）

**安全措施：**
- ✅ JWT 身份验证
- ✅ 数据格式验证
- ✅ 速率限制

#### 4.3 实现数据存储服务

**文件：`src/client/client.service.ts`**

**功能：**
- ✅ 订单数据去重
- ✅ 数据格式转换
- ✅ 批量保存优化

---

### Phase 5: 前端UI开发（Week 6）

#### 5.1 登录界面组件

**文件：`src/renderer/src/components/LoginPanel.tsx`**

**功能：**
- ✅ 平台选择（饿了么/美团/京东）
- ✅ 登录方式选择（扫码/账号密码/短信）
- ✅ 登录状态显示
- ✅ 错误提示

#### 5.2 同步界面组件

**文件：`src/renderer/src/components/SyncPanel.tsx`**

**功能：**
- ✅ 日期选择
- ✅ 平台选择
- ✅ 同步进度显示
- ✅ 同步结果展示

#### 5.3 状态面板组件

**文件：`src/renderer/src/components/StatusPanel.tsx`**

**功能：**
- ✅ 各平台登录状态
- ✅ 最后同步时间
- ✅ 同步统计信息

---

### Phase 6: 测试和优化（Week 7-8）

#### 6.1 功能测试

**测试清单：**
- [ ] 饿了么登录（扫码/账号密码/短信）
- [ ] 美团登录（扫码/账号密码/短信）
- [ ] 京东登录（扫码/短信）
- [ ] 订单同步（三个平台）
- [ ] 数据上传和存储
- [ ] 错误处理和重试

#### 6.2 性能优化

**优化项：**
- ✅ 浏览器上下文复用
- ✅ 页面复用机制
- ✅ 数据批量上传
- ✅ 内存泄漏检查

#### 6.3 错误处理完善

**错误类型：**
- ✅ 网络错误（重试机制）
- ✅ 登录超时（提示重试）
- ✅ API 错误（记录日志）
- ✅ 数据格式错误（验证和提示）

---

## 🔄 代码迁移策略

### 策略1：直接复用（推荐）

**适用场景：** 登录和同步的核心逻辑

**方法：**
1. 从现有服务文件复制代码
2. 修改日志输出为事件发送
3. 适配 Electron 环境（路径、配置等）

**示例：**
```typescript
// 原代码（服务器端）
this.logger.log('登录成功');

// 迁移后（客户端）
this.emit('status', { message: '登录成功' });
```

### 策略2：抽象提取

**适用场景：** 通用的登录和同步流程

**方法：**
1. 提取公共逻辑到基类
2. 平台特定逻辑放在子类
3. 减少代码重复

### 策略3：配置化

**适用场景：** 平台差异（URL、选择器等）

**方法：**
1. 创建平台配置文件
2. 统一接口，不同实现
3. 易于扩展新平台

---

## 📝 关键代码迁移清单

### 饿了么平台

**登录相关：**
- [ ] `sendVerificationCode()` - 发送验证码
- [ ] `loginWithSMS()` - 短信登录
- [ ] `login()` - 扫码/账号密码登录
- [ ] `checkLoginStatus()` - 检查登录状态

**同步相关：**
- [ ] `fetchOrdersWithPlaywright()` - 获取订单
- [ ] `syncOrderByDate()` - 同步订单
- [ ] API 拦截逻辑
- [ ] 订单数据提取逻辑

### 美团平台

**登录相关：**
- [ ] `sendVerificationCode()` - 发送验证码
- [ ] `loginWithSMS()` - 短信登录
- [ ] `login()` - 扫码/账号密码登录
- [ ] `checkLoginStatus()` - 检查登录状态

**同步相关：**
- [ ] `fetchOrdersWithPlaywright()` - 获取订单
- [ ] `syncOrderByDate()` - 同步订单
- [ ] API 拦截逻辑
- [ ] 订单数据提取逻辑

### 京东平台

**登录相关：**
- [ ] `sendVerificationCode()` - 发送验证码
- [ ] `loginWithSMS()` - 短信登录
- [ ] `login()` - 扫码登录
- [ ] `checkLoginStatus()` - 检查登录状态

**同步相关：**
- [ ] `fetchOrdersWithPlaywright()` - 获取订单
- [ ] `syncOrderByDate()` - 同步订单
- [ ] API 拦截逻辑
- [ ] 订单数据提取逻辑

---

## 🛠️ 技术要点

### 1. Playwright 浏览器安装

**问题：** Electron 打包后如何安装 Playwright 浏览器？

**解决方案：**
```typescript
// 在应用启动时检查并安装
async function ensurePlaywrightInstalled() {
  try {
    await chromium.executablePath();
  } catch {
    // 提示用户安装或自动安装
    await installPlaywrightBrowser();
  }
}
```

### 2. 数据目录管理

**问题：** 浏览器数据存储位置

**解决方案：**
```typescript
const userDataDir = path.join(
  app.getPath('userData'),
  'playwright-data',
  platform
);
```

### 3. IPC 通信安全

**问题：** 防止 XSS 攻击

**解决方案：**
```typescript
// preload.ts
contextBridge.exposeInMainWorld('electronAPI', {
  invoke: (channel: string, ...args: any[]) => {
    // 白名单验证
    const validChannels = ['login:start', 'sync:start', ...];
    if (validChannels.includes(channel)) {
      return ipcRenderer.invoke(channel, ...args);
    }
  }
});
```

### 4. 错误处理和重试

**问题：** 网络错误、登录超时等

**解决方案：**
```typescript
async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries: number = 3
): Promise<T> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (error) {
      if (i === maxRetries - 1) throw error;
      await delay(1000 * (i + 1)); // 指数退避
    }
  }
}
```

---

## 📅 时间安排

### Week 1: 项目搭建
- Day 1-2: 创建 Electron 项目，配置开发环境
- Day 3-4: 实现 Playwright 服务基础框架
- Day 5: 实现 IPC 通信层

### Week 2: 基础服务
- Day 1-2: 实现基础登录服务抽象类
- Day 3-4: 实现基础同步服务抽象类
- Day 5: 实现 API 客户端服务

### Week 3: 平台迁移（上）
- Day 1-2: 迁移饿了么登录逻辑
- Day 3-4: 迁移美团登录逻辑
- Day 5: 迁移京东登录逻辑

### Week 4: 平台迁移（下）
- Day 1-2: 迁移饿了么同步逻辑
- Day 3-3: 迁移美团同步逻辑
- Day 4-5: 迁移京东同步逻辑

### Week 5: 后端接口
- Day 1-2: 实现数据接收 API
- Day 3-4: 实现数据验证和存储
- Day 5: 测试和调试

### Week 6: 前端UI
- Day 1-2: 实现登录界面
- Day 3-4: 实现同步界面
- Day 5: 实现状态显示

### Week 7: 测试
- Day 1-2: 功能测试
- Day 3-4: 性能测试
- Day 5: 错误处理测试

### Week 8: 优化和文档
- Day 1-2: 性能优化
- Day 3-4: 错误处理完善
- Day 5: 文档编写

---

## ✅ 验收标准

### 功能验收

- [ ] 三个平台都能正常登录（扫码/账号密码/短信）
- [ ] 三个平台都能正常同步订单
- [ ] 订单数据能正确上传到服务器
- [ ] 登录状态能正确保存和恢复
- [ ] 错误能正确处理和提示

### 性能验收

- [ ] 登录响应时间 < 30秒
- [ ] 同步响应时间 < 60秒（100条订单）
- [ ] 内存占用 < 500MB
- [ ] CPU 使用率 < 50%（空闲时）

### 稳定性验收

- [ ] 连续运行 24 小时无崩溃
- [ ] 网络中断后能自动重试
- [ ] 登录超时后能正确提示
- [ ] 数据上传失败后能正确提示

---

## 🚨 风险与应对

### 风险1：Playwright 浏览器安装失败

**应对：**
- 提供手动安装指南
- 在应用内提供安装按钮
- 检测并提示用户

### 风险2：登录逻辑变化

**应对：**
- 使用多种选择器策略
- 定期更新选择器
- 提供手动操作选项

### 风险3：API 变化

**应对：**
- 使用模糊匹配拦截
- 支持多种响应格式
- 提供调试模式

### 风险4：数据不一致

**应对：**
- 实现数据去重
- 实现数据验证
- 提供数据对比功能

---

## 📚 文档要求

### 开发文档

- [ ] 项目结构说明
- [ ] 代码迁移指南
- [ ] API 接口文档
- [ ] IPC 通信文档

### 用户文档

- [ ] 安装指南
- [ ] 使用指南
- [ ] 常见问题
- [ ] 故障排除

---

## 🎯 下一步行动

1. **立即开始：** 创建 Electron 项目结构
2. **Week 1 目标：** 完成基础架构搭建
3. **Week 2 目标：** 完成基础服务实现
4. **Week 3-4 目标：** 完成平台逻辑迁移
5. **Week 5 目标：** 完成后端接口开发
6. **Week 6 目标：** 完成前端UI开发
7. **Week 7-8 目标：** 完成测试和优化

---

## 📞 支持与反馈

- **技术问题：** 参考现有代码实现
- **架构问题：** 参考 ELECTRON_PLAYWRIGHT_IMPLEMENTATION.md
- **平台问题：** 参考各平台的 README 文档

---

**计划制定日期：** 2026-01-25  
**预计完成日期：** 2026-03-22（8周）  
**负责人：** 开发团队
