# 🎯 sales-dashboard Electron 项目集成方案

## 📋 方案概述

在现有的 `sales-dashboard` Electron 项目中集成三个外卖平台（饿了么、美团、京东）的登录和订单同步功能。

---

## 🏗️ 集成架构

```
sales-dashboard/                    # 现有 Electron 项目
├── src/
│   ├── main/                       # 主进程（新增功能）
│   │   ├── main.ts                 # Electron 入口（修改）
│   │   ├── services/               # 新增：服务层
│   │   │   ├── playwright/        # Playwright 相关服务
│   │   │   │   ├── playwright.service.ts      # Playwright 基础服务
│   │   │   │   ├── login/                     # 登录服务
│   │   │   │   │   ├── base-login.service.ts  # 基础登录类
│   │   │   │   │   ├── eleme-login.service.ts # 饿了么登录
│   │   │   │   │   ├── meituan-login.service.ts # 美团登录
│   │   │   │   │   └── jd-login.service.ts    # 京东登录
│   │   │   │   └── sync/                      # 同步服务
│   │   │   │       ├── base-sync.service.ts   # 基础同步类
│   │   │   │       ├── eleme-sync.service.ts  # 饿了么同步
│   │   │   │       ├── meituan-sync.service.ts # 美团同步
│   │   │   │       └── jd-sync.service.ts     # 京东同步
│   │   │   └── api-client.service.ts          # API 客户端
│   │   └── ipc/                    # IPC 处理器（新增）
│   │       └── playwright.handlers.ts
│   └── renderer/                   # 渲染进程（新增UI）
│       └── src/
│           └── components/
│               ├── PlatformLogin/  # 平台登录组件
│               │   ├── ElemeLogin.tsx
│               │   ├── MeituanLogin.tsx
│               │   └── JdLogin.tsx
│               └── OrderSync/       # 订单同步组件
│                   ├── SyncPanel.tsx
│                   └── SyncStatus.tsx
```

---

## 🔧 实施步骤

### Step 1: 安装依赖

在 `sales-dashboard` 项目中安装 Playwright：

```bash
cd sales-dashboard
npm install playwright
# 或者如果使用 yarn
yarn add playwright
```

**注意：** Playwright 浏览器需要在 Electron 主进程中安装，可能需要特殊处理。

---

### Step 2: 创建 Playwright 服务（主进程）

#### 2.1 Playwright 基础服务

**文件：`src/main/services/playwright/playwright.service.ts`**

```typescript
import { chromium, BrowserContext } from 'playwright';
import { app } from 'electron';
import * as path from 'path';
import { EventEmitter } from 'events';

export interface PlatformConfig {
  name: 'eleme' | 'meituan' | 'jd';
  loginUrl: string;
  orderUrl: string;
  userDataDir: string;
}

export class PlaywrightService extends EventEmitter {
  private contexts: Map<string, BrowserContext> = new Map();
  private isInitialized = false;

  constructor() {
    super();
  }

  /**
   * 初始化 Playwright
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) {
      return;
    }

    // 检查 Playwright 浏览器是否安装
    try {
      await chromium.executablePath();
    } catch (error) {
      this.emit('error', {
        type: 'playwright_not_installed',
        message: 'Playwright 浏览器未安装，请运行: npx playwright install chromium',
      });
      throw new Error('Playwright 浏览器未安装');
    }

    this.isInitialized = true;
    this.emit('initialized');
  }

  /**
   * 获取或创建浏览器上下文
   */
  async getContext(platform: PlatformConfig, headless: boolean = false): Promise<BrowserContext> {
    const key = platform.name;

    // 如果已存在且未关闭，直接返回
    if (this.contexts.has(key)) {
      const context = this.contexts.get(key)!;
      try {
        await context.pages(); // 检查上下文是否有效
        return context;
      } catch {
        this.contexts.delete(key);
      }
    }

    // 创建新的持久化上下文
    const userDataDir = path.join(
      app.getPath('userData'),
      'playwright-data',
      platform.userDataDir
    );

    this.emit('status', {
      platform: platform.name,
      message: `正在初始化 ${platform.name} 浏览器...`,
    });

    const context = await chromium.launchPersistentContext(userDataDir, {
      headless,
      viewport: { width: 1920, height: 1080 },
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      locale: 'zh-CN',
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-dev-shm-usage',
        '--disable-setuid-sandbox',
        '--no-sandbox',
      ],
      ignoreDefaultArgs: ['--enable-automation'],
    });

    // 注入反检测脚本
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', {
        get: () => undefined,
      });
      Object.defineProperty(navigator, 'plugins', {
        get: () => [1, 2, 3, 4, 5],
      });
      Object.defineProperty(navigator, 'languages', {
        get: () => ['zh-CN', 'zh', 'en-US', 'en'],
      });
      (window as any).chrome = { runtime: {} };
    });

    this.contexts.set(key, context);

    this.emit('status', {
      platform: platform.name,
      message: `${platform.name} 浏览器已启动`,
    });

    return context;
  }

  /**
   * 获取平台配置
   */
  getPlatformConfig(platform: 'eleme' | 'meituan' | 'jd'): PlatformConfig {
    const configs: Record<string, PlatformConfig> = {
      eleme: {
        name: 'eleme',
        loginUrl: 'https://melody.shop.ele.me/login',
        orderUrl: 'https://napos-order-pc.faas.ele.me/',
        userDataDir: 'eleme',
      },
      meituan: {
        name: 'meituan',
        loginUrl: 'https://waimaie.meituan.com/new_fe/login_gw#/login',
        orderUrl: 'https://waimaie.meituan.com/#/new_fe/orderbusiness#/order/history',
        userDataDir: 'meituan',
      },
      jd: {
        name: 'jd',
        loginUrl: 'https://store.jddj.com/base/login?appCode=lsp-store&backUrl=https%3A%2F%2Fstore.jddj.com%2F',
        orderUrl: 'https://store.jddj.com/plus/order/all',
        userDataDir: 'jd',
      },
    };

    return configs[platform];
  }

  /**
   * 关闭指定平台的上下文
   */
  async closeContext(platform: string): Promise<void> {
    const context = this.contexts.get(platform);
    if (context) {
      await context.close();
      this.contexts.delete(platform);
    }
  }

  /**
   * 关闭所有上下文
   */
  async closeAll(): Promise<void> {
    for (const [platform, context] of this.contexts.entries()) {
      await context.close();
    }
    this.contexts.clear();
  }
}
```

#### 2.2 基础登录服务

**文件：`src/main/services/playwright/login/base-login.service.ts`**

```typescript
import { Page } from 'playwright';
import { EventEmitter } from 'events';
import { PlaywrightService, PlatformConfig } from '../playwright.service';

export interface LoginOptions {
  platform: 'eleme' | 'meituan' | 'jd';
  loginType?: 'qrcode' | 'password' | 'sms';
  username?: string;
  password?: string;
  mobile?: string;
  code?: string;
}

export abstract class BaseLoginService extends EventEmitter {
  constructor(protected playwrightService: PlaywrightService) {
    super();
  }

  /**
   * 通用登录流程
   */
  async login(options: LoginOptions): Promise<boolean> {
    const { platform, loginType = 'qrcode' } = options;
    const config = this.playwrightService.getPlatformConfig(platform);

    try {
      const context = await this.playwrightService.getContext(config, false); // 显示浏览器
      const page = await context.newPage();

      this.emit('status', {
        platform,
        message: `正在打开 ${platform} 登录页面...`,
      });

      // 清除 Cookie
      await context.clearCookies();

      // 访问登录页面
      await page.goto(config.loginUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });

      // 清除本地存储
      await page.evaluate(() => {
        try {
          localStorage.clear();
          sessionStorage.clear();
        } catch (e) {
          // 忽略
        }
      });

      await page.waitForTimeout(2000);

      // 根据登录类型处理
      let success = false;
      if (loginType === 'qrcode') {
        success = await this.handleQrcodeLogin(page, platform);
      } else if (loginType === 'password' && options.username && options.password) {
        success = await this.handlePasswordLogin(page, platform, options.username, options.password);
      } else if (loginType === 'sms' && options.mobile && options.code) {
        success = await this.handleSmsLogin(page, platform, options.mobile, options.code);
      }

      await page.close();
      return success;
    } catch (error: any) {
      this.emit('error', {
        platform,
        error: error.message,
      });
      return false;
    }
  }

  /**
   * 抽象方法：处理扫码登录
   */
  protected abstract handleQrcodeLogin(page: Page, platform: string): Promise<boolean>;

  /**
   * 抽象方法：处理账号密码登录
   */
  protected abstract handlePasswordLogin(
    page: Page,
    platform: string,
    username: string,
    password: string
  ): Promise<boolean>;

  /**
   * 抽象方法：处理短信验证码登录
   */
  protected abstract handleSmsLogin(
    page: Page,
    platform: string,
    mobile: string,
    code: string
  ): Promise<boolean>;

  /**
   * 抽象方法：检查登录状态
   */
  abstract checkLoginStatus(platform: 'eleme' | 'meituan' | 'jd'): Promise<boolean>;

  /**
   * 抽象方法：发送验证码
   */
  abstract sendVerificationCode(platform: 'eleme' | 'meituan' | 'jd', mobile: string): Promise<boolean>;
}
```

#### 2.3 饿了么登录服务

**文件：`src/main/services/playwright/login/eleme-login.service.ts`**

```typescript
import { Page } from 'playwright';
import { BaseLoginService } from './base-login.service';
import { PlaywrightService } from '../playwright.service';

/**
 * 饿了么登录服务
 * 从后端代码迁移：src/eleme-sync/services/eleme-playwright-sync.service.ts
 */
export class ElemeLoginService extends BaseLoginService {
  constructor(playwrightService: PlaywrightService) {
    super(playwrightService);
  }

  protected async handleQrcodeLogin(page: Page, platform: string): Promise<boolean> {
    this.emit('status', {
      platform,
      message: '请使用手机扫码登录...',
    });

    try {
      // 等待登录成功（从后端代码迁移）
      await page.waitForFunction(
        () => {
          const url = window.location.href;
          const cookies = document.cookie;

          const hasLoginCookie =
            cookies.includes('USERID') ||
            cookies.includes('SID') ||
            cookies.includes('ELEME_KEY') ||
            cookies.includes('ubt_ssid');

          const notInLoginPage =
            url.includes('napos-order-pc') ||
            url.includes('dashboard') ||
            url.includes('napos') ||
            !url.includes('/login');

          return hasLoginCookie && notInLoginPage;
        },
        { timeout: 120000 }
      );

      this.emit('status', {
        platform,
        message: '登录成功！',
      });

      return true;
    } catch (error) {
      this.emit('error', {
        platform,
        error: '登录超时，请重试',
      });
      return false;
    }
  }

  protected async handlePasswordLogin(
    page: Page,
    platform: string,
    username: string,
    password: string
  ): Promise<boolean> {
    // 从后端代码迁移：eleme-playwright-sync.service.ts 的 login() 方法
    // 包括：切换到账号登录tab、填写账号密码、勾选协议、点击登录等逻辑
    this.emit('status', {
      platform,
      message: '账号密码登录功能待实现',
    });
    return false;
  }

  protected async handleSmsLogin(
    page: Page,
    platform: string,
    mobile: string,
    code: string
  ): Promise<boolean> {
    // 从后端代码迁移：eleme-playwright-sync.service.ts 的 loginWithSMS() 方法
    this.emit('status', {
      platform,
      message: '短信验证码登录功能待实现',
    });
    return false;
  }

  async checkLoginStatus(platform: 'eleme' | 'meituan' | 'jd'): Promise<boolean> {
    // 从后端代码迁移：checkLoginStatus() 方法
    return false;
  }

  async sendVerificationCode(platform: 'eleme' | 'meituan' | 'jd', mobile: string): Promise<boolean> {
    // 从后端代码迁移：sendVerificationCode() 方法
    return false;
  }
}
```

**注意：** 美团和京东的登录服务类似，需要从对应的后端服务文件迁移代码。

---

### Step 3: 创建 IPC 处理器

**文件：`src/main/ipc/playwright.handlers.ts`**

```typescript
import { ipcMain } from 'electron';
import { PlaywrightService } from '../services/playwright/playwright.service';
import { ElemeLoginService } from '../services/playwright/login/eleme-login.service';
import { MeituanLoginService } from '../services/playwright/login/meituan-login.service';
import { JdLoginService } from '../services/playwright/login/jd-login.service';
// import { SyncService } from '../services/playwright/sync/sync.service';
import { ApiClientService } from '../services/api-client.service';

let playwrightService: PlaywrightService;
let elemeLoginService: ElemeLoginService;
let meituanLoginService: MeituanLoginService;
let jdLoginService: JdLoginService;
// let syncService: SyncService;
let apiClient: ApiClientService;

export function initializePlaywrightHandlers(
  playwright: PlaywrightService,
  api: ApiClientService
) {
  playwrightService = playwright;
  apiClient = api;

  // 初始化登录服务
  elemeLoginService = new ElemeLoginService(playwrightService);
  meituanLoginService = new MeituanLoginService(playwrightService);
  jdLoginService = new JdLoginService(playwrightService);

  // 设置事件转发
  setupEventForwarding();

  // 注册 IPC 处理器
  registerIpcHandlers();
}

function setupEventForwarding() {
  // 将服务的事件转发到渲染进程
  [elemeLoginService, meituanLoginService, jdLoginService].forEach((service) => {
    service.on('status', (data) => {
      // 通过 IPC 发送到渲染进程
      // 需要在主窗口可用时发送
    });

    service.on('error', (data) => {
      // 通过 IPC 发送错误到渲染进程
    });
  });
}

function registerIpcHandlers() {
  // 初始化 Playwright
  ipcMain.handle('playwright:initialize', async () => {
    await playwrightService.initialize();
    return { success: true };
  });

  // 登录
  ipcMain.handle('playwright:login', async (event, options) => {
    return new Promise((resolve) => {
      const service = getLoginService(options.platform);

      // 设置事件监听
      const statusHandler = (data: any) => {
        event.sender.send('playwright:login:status', data);
      };
      const errorHandler = (data: any) => {
        event.sender.send('playwright:login:error', data);
        service.removeListener('status', statusHandler);
        service.removeListener('error', errorHandler);
      };

      service.on('status', statusHandler);
      service.on('error', errorHandler);

      service.login(options).then((success) => {
        service.removeListener('status', statusHandler);
        service.removeListener('error', errorHandler);
        resolve({ success });
      });
    });
  });

  // 检查登录状态
  ipcMain.handle('playwright:checkLogin', async (event, platform) => {
    const service = getLoginService(platform);
    const isLoggedIn = await service.checkLoginStatus(platform);
    return { isLoggedIn };
  });

  // 发送验证码
  ipcMain.handle('playwright:sendCode', async (event, platform, mobile) => {
    const service = getLoginService(platform);
    const success = await service.sendVerificationCode(platform, mobile);
    return { success };
  });
}

function getLoginService(platform: string) {
  switch (platform) {
    case 'eleme':
      return elemeLoginService;
    case 'meituan':
      return meituanLoginService;
    case 'jd':
      return jdLoginService;
    default:
      throw new Error(`不支持的平台: ${platform}`);
  }
}
```

---

### Step 4: 修改主进程入口

**文件：`src/main/main.ts`（修改现有文件）**

```typescript
import { app, BrowserWindow } from 'electron';
// ... 其他导入

// 新增导入
import { PlaywrightService } from './services/playwright/playwright.service';
import { ApiClientService } from './services/api-client.service';
import { initializePlaywrightHandlers } from './ipc/playwright.handlers';

let playwrightService: PlaywrightService;
let apiClient: ApiClientService;

app.whenReady().then(async () => {
  // ... 现有初始化代码

  // 新增：初始化 Playwright 服务
  playwrightService = new PlaywrightService();
  apiClient = new ApiClientService({
    baseURL: process.env.API_BASE_URL || 'http://localhost:3000',
  });

  // 初始化 IPC 处理器
  initializePlaywrightHandlers(playwrightService, apiClient);

  // 初始化 Playwright（可选，延迟初始化）
  // await playwrightService.initialize();

  // ... 其他代码
});

app.on('window-all-closed', async () => {
  // 关闭所有浏览器上下文
  if (playwrightService) {
    await playwrightService.closeAll();
  }

  // ... 现有代码
});

app.on('before-quit', async () => {
  // 确保清理资源
  if (playwrightService) {
    await playwrightService.closeAll();
  }
});
```

---

### Step 5: 创建 Preload 脚本（如果还没有）

**文件：`src/main/preload.ts`**

```typescript
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  // Playwright 相关 API
  playwright: {
    initialize: () => ipcRenderer.invoke('playwright:initialize'),
    login: (options: any) => ipcRenderer.invoke('playwright:login', options),
    checkLogin: (platform: string) => ipcRenderer.invoke('playwright:checkLogin', platform),
    sendCode: (platform: string, mobile: string) =>
      ipcRenderer.invoke('playwright:sendCode', platform, mobile),
    
    // 事件监听
    onLoginStatus: (callback: (data: any) => void) => {
      ipcRenderer.on('playwright:login:status', (_, data) => callback(data));
    },
    onLoginError: (callback: (data: any) => void) => {
      ipcRenderer.on('playwright:login:error', (_, data) => callback(data));
    },
  },
});
```

---

### Step 6: 创建前端组件

#### 6.1 平台登录组件

**文件：`src/renderer/src/components/PlatformLogin/ElemeLogin.tsx`**

```typescript
import React, { useState, useEffect } from 'react';

interface ElemeLoginProps {
  onLoginSuccess?: () => void;
}

export const ElemeLogin: React.FC<ElemeLoginProps> = ({ onLoginSuccess }) => {
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [status, setStatus] = useState<string>('');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loginType, setLoginType] = useState<'qrcode' | 'password' | 'sms'>('qrcode');
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');

  useEffect(() => {
    // 检查登录状态
    checkLoginStatus();

    // 监听登录状态更新
    window.electronAPI.playwright.onLoginStatus((data: any) => {
      if (data.platform === 'eleme') {
        setStatus(data.message);
      }
    });

    window.electronAPI.playwright.onLoginError((data: any) => {
      if (data.platform === 'eleme') {
        setStatus(`错误: ${data.error}`);
        setIsLoggingIn(false);
      }
    });
  }, []);

  const checkLoginStatus = async () => {
    const result = await window.electronAPI.playwright.checkLogin('eleme');
    setIsLoggedIn(result.isLoggedIn);
  };

  const handleSendCode = async () => {
    if (!mobile) {
      setStatus('请输入手机号');
      return;
    }

    setStatus('正在发送验证码...');
    const result = await window.electronAPI.playwright.sendCode('eleme', mobile);
    if (result.success) {
      setStatus('验证码已发送，请查收短信');
    } else {
      setStatus('发送验证码失败');
    }
  };

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setStatus('正在登录...');

    try {
      const options: any = {
        platform: 'eleme',
        loginType,
      };

      if (loginType === 'sms') {
        options.mobile = mobile;
        options.code = code;
      }

      const result = await window.electronAPI.playwright.login(options);

      if (result.success) {
        setIsLoggedIn(true);
        setStatus('登录成功！');
        onLoginSuccess?.();
      } else {
        setStatus('登录失败');
      }
    } catch (error: any) {
      setStatus(`登录错误: ${error.message}`);
    } finally {
      setIsLoggingIn(false);
    }
  };

  return (
    <div className="platform-login eleme-login">
      <h3>饿了么登录</h3>
      
      <div className="login-type-selector">
        <button
          onClick={() => setLoginType('qrcode')}
          className={loginType === 'qrcode' ? 'active' : ''}
        >
          扫码登录
        </button>
        <button
          onClick={() => setLoginType('password')}
          className={loginType === 'password' ? 'active' : ''}
        >
          账号密码
        </button>
        <button
          onClick={() => setLoginType('sms')}
          className={loginType === 'sms' ? 'active' : ''}
        >
          短信验证码
        </button>
      </div>

      {loginType === 'sms' && (
        <div className="sms-login-form">
          <input
            type="tel"
            placeholder="手机号"
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            disabled={isLoggingIn}
          />
          <div className="code-input-group">
            <input
              type="text"
              placeholder="验证码"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              disabled={isLoggingIn}
            />
            <button onClick={handleSendCode} disabled={isLoggingIn}>
              获取验证码
            </button>
          </div>
        </div>
      )}

      <div className="status">{status}</div>

      {isLoggedIn ? (
        <div>
          <p>✅ 已登录</p>
          <button onClick={checkLoginStatus}>刷新状态</button>
        </div>
      ) : (
        <button onClick={handleLogin} disabled={isLoggingIn}>
          {isLoggingIn ? '登录中...' : '开始登录'}
        </button>
      )}
    </div>
  );
};
```

---

### Step 7: 创建 API 客户端服务

**文件：`src/main/services/api-client.service.ts`**

```typescript
import axios, { AxiosInstance } from 'axios';

export interface ApiConfig {
  baseURL: string;
  token?: string;
}

export interface OrderData {
  platform: string;
  orders: any[];
  date: string;
  shopId?: number;
}

export class ApiClientService {
  private client: AxiosInstance;

  constructor(config: ApiConfig) {
    this.client = axios.create({
      baseURL: config.baseURL,
      headers: {
        'Content-Type': 'application/json',
        ...(config.token && { Authorization: `Bearer ${config.token}` }),
      },
    });
  }

  /**
   * 上传订单数据
   */
  async uploadOrders(data: OrderData): Promise<{ success: boolean; count: number }> {
    try {
      const response = await this.client.post('/client/orders', data);
      return {
        success: true,
        count: response.data.count || data.orders.length,
      };
    } catch (error: any) {
      throw new Error(`上传订单失败: ${error.message}`);
    }
  }

  /**
   * 更新Token
   */
  updateToken(token: string): void {
    this.client.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  }
}
```

---

## 📝 代码迁移指南

### 从后端代码迁移到 Electron

#### 1. 登录逻辑迁移

**源文件：** `src/eleme-sync/services/eleme-playwright-sync.service.ts`

**迁移步骤：**

1. **复制登录方法**：
   - `sendVerificationCode()` → `ElemeLoginService.sendVerificationCode()`
   - `loginWithSMS()` → `ElemeLoginService.handleSmsLogin()`
   - `login()` → `ElemeLoginService.handleQrcodeLogin()` / `handlePasswordLogin()`
   - `checkLoginStatus()` → `ElemeLoginService.checkLoginStatus()`

2. **修改日志输出**：
   ```typescript
   // 原代码
   this.logger.log('登录成功');
   
   // 迁移后
   this.emit('status', { platform: 'eleme', message: '登录成功' });
   ```

3. **修改错误处理**：
   ```typescript
   // 原代码
   this.logger.error(`登录失败: ${error.message}`);
   
   // 迁移后
   this.emit('error', { platform: 'eleme', error: error.message });
   ```

#### 2. 同步逻辑迁移

**源文件：** `src/eleme-sync/services/eleme-playwright-sync.service.ts`

**迁移步骤：**

1. **复制同步方法**：
   - `fetchOrdersWithPlaywright()` → `ElemeSyncService.syncOrders()`
   - API 拦截逻辑 → `ElemeSyncService.isOrderApi()`
   - 数据提取逻辑 → `ElemeSyncService.extractOrders()`

2. **修改数据上传**：
   ```typescript
   // 原代码：直接保存到数据库
   await this.saveOrderData(orders, date);
   
   // 迁移后：上传到服务器
   await this.apiClient.uploadOrders({
     platform: 'eleme',
     orders,
     date,
   });
   ```

---

## ⚠️ 注意事项

### 1. Playwright 浏览器安装

**问题：** Electron 打包后，Playwright 浏览器可能无法正常安装。

**解决方案：**
```typescript
// 在应用启动时检查
async function ensurePlaywrightInstalled() {
  try {
    await chromium.executablePath();
  } catch {
    // 提示用户或自动安装
    const { exec } = require('child_process');
    exec('npx playwright install chromium', (error) => {
      if (error) {
        // 显示错误提示
      }
    });
  }
}
```

### 2. 数据目录管理

**使用 Electron 的用户数据目录：**
```typescript
const userDataDir = path.join(
  app.getPath('userData'),
  'playwright-data',
  platform
);
```

### 3. IPC 通信安全

**确保 contextIsolation 启用：**
```typescript
webPreferences: {
  contextIsolation: true,
  nodeIntegration: false,
  preload: path.join(__dirname, 'preload.js'),
}
```

---

## 🎯 实施优先级

### Phase 1: 基础功能（Week 1-2）
1. ✅ 创建 Playwright 服务
2. ✅ 实现基础登录服务框架
3. ✅ 迁移饿了么登录逻辑（扫码登录）
4. ✅ 实现 IPC 通信

### Phase 2: 完整功能（Week 3-4）
1. ✅ 迁移美团和京东登录逻辑
2. ✅ 实现账号密码和短信登录
3. ✅ 实现订单同步功能
4. ✅ 实现数据上传

### Phase 3: UI 和优化（Week 5-6）
1. ✅ 创建前端组件
2. ✅ 完善错误处理
3. ✅ 性能优化
4. ✅ 测试和调试

---

## 📚 参考文档

- **后端登录实现：**
  - 饿了么：`src/eleme-sync/services/eleme-playwright-sync.service.ts`
  - 美团：`src/meituan-sync/services/meituan-playwright-sync.service.ts`
  - 京东：`src/jd-sync/services/jd-playwright-sync.service.ts`

- **API 接口：**
  - `src/playwright/playwright.controller.ts`

- **详细实现方案：**
  - `ELECTRON_PLAYWRIGHT_IMPLEMENTATION.md`

---

**下一步：** 开始实施 Phase 1，创建基础服务框架。
