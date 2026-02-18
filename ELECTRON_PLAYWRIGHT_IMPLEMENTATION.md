# 🚀 Electron + Playwright 客户端执行方案

## 📋 方案概述

在现有的 Electron 应用中集成 Playwright，让客户端执行登录和订单同步任务，将数据上传到后端服务器。

---

## 🏗️ 架构设计

```
┌─────────────────────────────────────────┐
│      Electron 应用（客户端）             │
├─────────────────────────────────────────┤
│  渲染进程（React/Vue UI）                │
│  ├── 登录界面                            │
│  ├── 同步控制界面                        │
│  └── 状态显示                            │
│         ↕ IPC                           │
│  主进程（Node.js）                       │
│  ├── Playwright 服务                    │
│  ├── 登录模块                            │
│  ├── 同步模块                            │
│  └── API 客户端                          │
└─────────────────────────────────────────┘
              ↕ HTTP/HTTPS
┌─────────────────────────────────────────┐
│      后端服务器（NestJS）                │
│  ├── 数据接收 API                        │
│  ├── 数据存储（MongoDB）                 │
│  └── 数据展示 API                        │
└─────────────────────────────────────────┘
```

---

## 📁 项目结构

```
electron-app/
├── package.json
├── electron-builder.json
├── src/
│   ├── main/                          # 主进程
│   │   ├── main.ts                    # Electron 入口
│   │   ├── services/
│   │   │   ├── playwright.service.ts  # Playwright 服务
│   │   │   ├── login.service.ts       # 登录服务
│   │   │   ├── sync.service.ts        # 同步服务
│   │   │   └── api-client.service.ts  # API 客户端
│   │   └── ipc/
│   │       └── handlers.ts           # IPC 处理器
│   ├── renderer/                      # 渲染进程（前端）
│   │   ├── src/
│   │   │   ├── components/
│   │   │   │   ├── LoginPanel.tsx
│   │   │   │   └── SyncPanel.tsx
│   │   │   └── App.tsx
│   └── shared/                        # 共享代码
│       └── types.ts
└── playwright-data/                   # 浏览器数据（.gitignore）
    ├── eleme/
    ├── meituan/
    └── jd/
```

---

## 🔧 实现步骤

### 步骤1：安装依赖

```json
{
  "dependencies": {
    "playwright": "^1.40.0",
    "axios": "^1.6.0"
  },
  "devDependencies": {
    "@types/node": "^20.0.0",
    "electron": "^28.0.0",
    "electron-builder": "^24.0.0"
  }
}
```

---

### 步骤2：主进程 - Playwright 服务

**文件：`src/main/services/playwright.service.ts`**

```typescript
import { chromium, Browser, BrowserContext, Page } from 'playwright';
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
  private browsers: Map<string, Browser> = new Map();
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

    // 确保 Playwright 浏览器已安装
    try {
      await chromium.executablePath();
    } catch (error) {
      throw new Error('Playwright 浏览器未安装，请运行: npx playwright install chromium');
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
        // 检查上下文是否有效
        await context.pages();
        return context;
      } catch {
        // 上下文已关闭，删除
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
   * 创建新页面
   */
  async createPage(context: BrowserContext): Promise<Page> {
    return await context.newPage();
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
        loginUrl: 'https://waimaie.meituan.com/login',
        orderUrl: 'https://waimaie.meituan.com/#/new_fe/orderbusiness#/order/history',
        userDataDir: 'meituan',
      },
      jd: {
        name: 'jd',
        loginUrl: 'https://store.jddj.com/base/login',
        orderUrl: 'https://store.jddj.com/plus/order/all',
        userDataDir: 'jd',
      },
    };

    return configs[platform];
  }
}
```

---

### 步骤3：主进程 - 登录服务

**文件：`src/main/services/login.service.ts`**

```typescript
import { Page } from 'playwright';
import { EventEmitter } from 'events';
import { PlaywrightService, PlatformConfig } from './playwright.service';

export interface LoginOptions {
  platform: 'eleme' | 'meituan' | 'jd';
  loginType?: 'qrcode' | 'password' | 'sms';
  username?: string;
  password?: string;
  mobile?: string;
  code?: string;
}

export class LoginService extends EventEmitter {
  constructor(private playwrightService: PlaywrightService) {
    super();
  }

  /**
   * 登录到指定平台
   */
  async login(options: LoginOptions): Promise<boolean> {
    const { platform, loginType = 'qrcode' } = options;

    try {
      const config = this.playwrightService.getPlatformConfig(platform);
      const context = await this.playwrightService.getContext(config, false); // 显示浏览器
      const page = await this.playwrightService.createPage(context);

      this.emit('status', {
        platform,
        message: `正在打开 ${platform} 登录页面...`,
      });

      // 清除 Cookie（可选）
      await context.clearCookies();

      // 访问登录页面
      await page.goto(config.loginUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });

      // 根据登录类型处理
      if (loginType === 'qrcode') {
        return await this.handleQrcodeLogin(page, platform);
      } else if (loginType === 'password' && options.username && options.password) {
        return await this.handlePasswordLogin(page, platform, options.username, options.password);
      } else if (loginType === 'sms' && options.mobile && options.code) {
        return await this.handleSmsLogin(page, platform, options.mobile, options.code);
      }

      return false;
    } catch (error: any) {
      this.emit('error', {
        platform,
        error: error.message,
      });
      return false;
    }
  }

  /**
   * 处理扫码登录
   */
  private async handleQrcodeLogin(page: Page, platform: string): Promise<boolean> {
    this.emit('status', {
      platform,
      message: '请使用手机扫码登录...',
    });

    // 等待登录成功（URL变化或Cookie出现）
    try {
      await page.waitForFunction(
        () => {
          const url = window.location.href;
          const cookies = document.cookie;
          
          // 检查是否离开登录页
          const notInLoginPage = !url.includes('/login');
          
          // 检查是否有登录Cookie
          const hasLoginCookie = cookies.includes('USERID') || 
                                 cookies.includes('SID') || 
                                 cookies.includes('token');
          
          return notInLoginPage && hasLoginCookie;
        },
        { timeout: 120000 } // 2分钟超时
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

  /**
   * 处理账号密码登录
   */
  private async handlePasswordLogin(
    page: Page,
    platform: string,
    username: string,
    password: string
  ): Promise<boolean> {
    // 根据平台实现具体的登录逻辑
    // 这里需要根据实际页面结构实现
    this.emit('status', {
      platform,
      message: '账号密码登录功能待实现',
    });
    return false;
  }

  /**
   * 处理短信验证码登录
   */
  private async handleSmsLogin(
    page: Page,
    platform: string,
    mobile: string,
    code: string
  ): Promise<boolean> {
    // 根据平台实现具体的登录逻辑
    // 这里需要根据实际页面结构实现
    this.emit('status', {
      platform,
      message: '短信验证码登录功能待实现',
    });
    return false;
  }

  /**
   * 检查登录状态
   */
  async checkLoginStatus(platform: 'eleme' | 'meituan' | 'jd'): Promise<boolean> {
    try {
      const config = this.playwrightService.getPlatformConfig(platform);
      const context = await this.playwrightService.getContext(config, true);
      const page = await this.playwrightService.createPage(context);

      // 访问订单页面
      await page.goto(config.orderUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 15000,
      });

      // 检查是否在登录页
      const isLoggedIn = !page.url().includes('/login');

      await page.close();
      return isLoggedIn;
    } catch {
      return false;
    }
  }
}
```

---

### 步骤4：主进程 - 同步服务

**文件：`src/main/services/sync.service.ts`**

```typescript
import { Page, Response } from 'playwright';
import { EventEmitter } from 'events';
import { PlaywrightService, PlatformConfig } from './playwright.service';
import { ApiClientService } from './api-client.service';

export interface SyncOptions {
  platform: 'eleme' | 'meituan' | 'jd';
  date: string; // YYYY-MM-DD
  endDate?: string; // 可选，日期范围
  shopId?: number;
}

export interface OrderData {
  platform: string;
  orders: any[];
  date: string;
  shopId?: number;
}

export class SyncService extends EventEmitter {
  private isSyncing = false;

  constructor(
    private playwrightService: PlaywrightService,
    private apiClient: ApiClientService
  ) {
    super();
  }

  /**
   * 同步订单
   */
  async syncOrders(options: SyncOptions): Promise<{ success: boolean; count: number }> {
    if (this.isSyncing) {
      throw new Error('同步任务正在进行中，请稍候...');
    }

    this.isSyncing = true;

    try {
      const { platform, date, endDate, shopId } = options;
      const config = this.playwrightService.getPlatformConfig(platform);

      this.emit('status', {
        platform,
        message: `开始同步 ${platform} ${date} 的订单...`,
      });

      // 获取浏览器上下文
      const context = await this.playwrightService.getContext(config, true); // headless
      const page = await this.playwrightService.createPage(context);

      // 收集订单数据
      const orders: any[] = [];

      // 拦截订单API响应
      page.on('response', async (response: Response) => {
        const url = response.url();
        
        if (this.isOrderApi(url, platform)) {
          try {
            const data = await response.json();
            const orderList = this.extractOrders(data, platform);
            
            if (orderList && orderList.length > 0) {
              orders.push(...orderList);
              
              this.emit('progress', {
                platform,
                count: orders.length,
                message: `已获取 ${orders.length} 条订单`,
              });
            }
          } catch (error) {
            // 忽略非JSON响应
          }
        }
      });

      // 访问订单页面
      await page.goto(config.orderUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });

      // 等待页面加载
      await page.waitForTimeout(2000);

      // 根据平台设置日期筛选（需要根据实际页面实现）
      await this.setDateFilter(page, platform, date, endDate);

      // 等待订单加载
      await page.waitForTimeout(3000);

      // 如果支持分页，需要处理分页
      await this.handlePagination(page, platform, orders);

      await page.close();

      // 上传订单数据到服务器
      if (orders.length > 0) {
        const result = await this.apiClient.uploadOrders({
          platform,
          orders,
          date,
          shopId,
        });

        this.emit('status', {
          platform,
          message: `同步完成：${orders.length} 条订单`,
        });

        return {
          success: true,
          count: orders.length,
        };
      } else {
        this.emit('status', {
          platform,
          message: '未获取到订单数据',
        });

        return {
          success: true,
          count: 0,
        };
      }
    } catch (error: any) {
      this.emit('error', {
        platform: options.platform,
        error: error.message,
      });

      return {
        success: false,
        count: 0,
      };
    } finally {
      this.isSyncing = false;
    }
  }

  /**
   * 判断是否是订单API
   */
  private isOrderApi(url: string, platform: string): boolean {
    const patterns: Record<string, string[]> = {
      eleme: [
        'queryAllOrders',
        'napos-order-pc',
        '/order/query',
      ],
      meituan: [
        '/orderList',
        '/order/history',
        '/gw/api/order',
      ],
      jd: [
        'OrderListQuery',
        'sff.jddj.com/api',
        '/order/list',
      ],
    };

    const platformPatterns = patterns[platform] || [];
    return platformPatterns.some(pattern => url.includes(pattern));
  }

  /**
   * 提取订单数据
   */
  private extractOrders(data: any, platform: string): any[] {
    // 根据平台和实际响应结构提取订单
    // 这里需要根据实际API响应调整

    const extractors: Record<string, (data: any) => any[]> = {
      eleme: (data) => {
        return data?.result?.orders ||
               data?.result?.data ||
               data?.result?.list ||
               data?.data ||
               data?.orders ||
               [];
      },
      meituan: (data) => {
        return data?.data?.orderList ||
               data?.data?.list ||
               data?.result?.orders ||
               [];
      },
      jd: (data) => {
        return data?.result?.orderPage?.resultList ||
               data?.result?.orderList ||
               data?.data?.list ||
               [];
      },
    };

    const extractor = extractors[platform];
    return extractor ? extractor(data) : [];
  }

  /**
   * 设置日期筛选
   */
  private async setDateFilter(
    page: Page,
    platform: string,
    date: string,
    endDate?: string
  ): Promise<void> {
    // 根据平台实现日期筛选逻辑
    // 这里需要根据实际页面结构实现
    this.emit('status', {
      platform,
      message: '设置日期筛选...',
    });
  }

  /**
   * 处理分页
   */
  private async handlePagination(
    page: Page,
    platform: string,
    orders: any[]
  ): Promise<void> {
    // 根据平台实现分页逻辑
    // 这里需要根据实际页面结构实现
  }
}
```

---

### 步骤5：主进程 - API 客户端

**文件：`src/main/services/api-client.service.ts`**

```typescript
import axios, { AxiosInstance } from 'axios';
import { OrderData } from './sync.service';

export interface ApiConfig {
  baseURL: string;
  token?: string;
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

    // 请求拦截器
    this.client.interceptors.request.use(
      (config) => {
        // 可以在这里添加日志
        return config;
      },
      (error) => {
        return Promise.reject(error);
      }
    );

    // 响应拦截器
    this.client.interceptors.response.use(
      (response) => {
        return response;
      },
      (error) => {
        if (error.response?.status === 401) {
          // Token 过期，需要重新登录
          throw new Error('身份验证失败，请重新登录');
        }
        return Promise.reject(error);
      }
    );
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
   * 上传登录状态
   */
  async uploadLoginStatus(platform: string, cookies: any[]): Promise<void> {
    try {
      await this.client.post('/client/login-status', {
        platform,
        cookies,
      });
    } catch (error: any) {
      throw new Error(`上传登录状态失败: ${error.message}`);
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

### 步骤6：主进程 - IPC 处理器

**文件：`src/main/ipc/handlers.ts`**

```typescript
import { ipcMain } from 'electron';
import { PlaywrightService } from '../services/playwright.service';
import { LoginService } from '../services/login.service';
import { SyncService } from '../services/sync.service';
import { ApiClientService } from '../services/api-client.service';

export function setupIpcHandlers(
  playwrightService: PlaywrightService,
  loginService: LoginService,
  syncService: SyncService,
  apiClient: ApiClientService
) {
  // 初始化 Playwright
  ipcMain.handle('playwright:initialize', async () => {
    await playwrightService.initialize();
    return { success: true };
  });

  // 登录
  ipcMain.handle('login:start', async (event, options) => {
    return new Promise((resolve) => {
      loginService.on('status', (data) => {
        event.sender.send('login:status', data);
      });

      loginService.on('error', (data) => {
        event.sender.send('login:error', data);
      });

      loginService.login(options).then((success) => {
        resolve({ success });
      });
    });
  });

  // 检查登录状态
  ipcMain.handle('login:check', async (event, platform) => {
    const isLoggedIn = await loginService.checkLoginStatus(platform);
    return { isLoggedIn };
  });

  // 同步订单
  ipcMain.handle('sync:start', async (event, options) => {
    return new Promise((resolve) => {
      syncService.on('status', (data) => {
        event.sender.send('sync:status', data);
      });

      syncService.on('progress', (data) => {
        event.sender.send('sync:progress', data);
      });

      syncService.on('error', (data) => {
        event.sender.send('sync:error', data);
      });

      syncService.syncOrders(options).then((result) => {
        resolve(result);
      });
    });
  });

  // 更新API Token
  ipcMain.handle('api:updateToken', async (event, token) => {
    apiClient.updateToken(token);
    return { success: true };
  });
}
```

---

### 步骤7：主进程入口

**文件：`src/main/main.ts`**

```typescript
import { app, BrowserWindow, ipcMain } from 'electron';
import * as path from 'path';
import { PlaywrightService } from './services/playwright.service';
import { LoginService } from './services/login.service';
import { SyncService } from './services/sync.service';
import { ApiClientService } from './services/api-client.service';
import { setupIpcHandlers } from './ipc/handlers';

let mainWindow: BrowserWindow | null = null;
let playwrightService: PlaywrightService;
let loginService: LoginService;
let syncService: SyncService;
let apiClient: ApiClientService;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  // 加载前端页面
  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:3000'); // 开发环境
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  // 初始化服务
  playwrightService = new PlaywrightService();
  apiClient = new ApiClientService({
    baseURL: process.env.API_BASE_URL || 'http://localhost:3000',
  });
  loginService = new LoginService(playwrightService);
  syncService = new SyncService(playwrightService, apiClient);

  // 设置IPC处理器
  setupIpcHandlers(playwrightService, loginService, syncService, apiClient);

  // 初始化 Playwright
  await playwrightService.initialize();

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', async () => {
  // 关闭所有浏览器上下文
  if (playwrightService) {
    await playwrightService.closeAll();
  }

  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', async () => {
  // 确保清理资源
  if (playwrightService) {
    await playwrightService.closeAll();
  }
});
```

---

### 步骤8：渲染进程 - 前端组件

**文件：`src/renderer/src/components/LoginPanel.tsx`**

```typescript
import React, { useState, useEffect } from 'react';

interface LoginPanelProps {
  platform: 'eleme' | 'meituan' | 'jd';
}

export const LoginPanel: React.FC<LoginPanelProps> = ({ platform }) => {
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [status, setStatus] = useState<string>('');
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    // 检查登录状态
    checkLoginStatus();

    // 监听登录状态更新
    window.electronAPI.on('login:status', (data: any) => {
      setStatus(data.message);
    });

    window.electronAPI.on('login:error', (data: any) => {
      setStatus(`错误: ${data.error}`);
      setIsLoggingIn(false);
    });

    return () => {
      // 清理监听器
    };
  }, []);

  const checkLoginStatus = async () => {
    const result = await window.electronAPI.invoke('login:check', platform);
    setIsLoggedIn(result.isLoggedIn);
  };

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setStatus('正在登录...');

    try {
      const result = await window.electronAPI.invoke('login:start', {
        platform,
        loginType: 'qrcode',
      });

      if (result.success) {
        setIsLoggedIn(true);
        setStatus('登录成功！');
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
    <div className="login-panel">
      <h3>{platform} 登录</h3>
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

**文件：`src/renderer/src/components/SyncPanel.tsx`**

```typescript
import React, { useState, useEffect } from 'react';

interface SyncPanelProps {
  platform: 'eleme' | 'meituan' | 'jd';
}

export const SyncPanel: React.FC<SyncPanelProps> = ({ platform }) => {
  const [isSyncing, setIsSyncing] = useState(false);
  const [status, setStatus] = useState<string>('');
  const [progress, setProgress] = useState<number>(0);
  const [date, setDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );

  useEffect(() => {
    // 监听同步状态更新
    window.electronAPI.on('sync:status', (data: any) => {
      setStatus(data.message);
    });

    window.electronAPI.on('sync:progress', (data: any) => {
      setProgress(data.count);
      setStatus(data.message);
    });

    window.electronAPI.on('sync:error', (data: any) => {
      setStatus(`错误: ${data.error}`);
      setIsSyncing(false);
    });
  }, []);

  const handleSync = async () => {
    setIsSyncing(true);
    setStatus('开始同步...');
    setProgress(0);

    try {
      const result = await window.electronAPI.invoke('sync:start', {
        platform,
        date,
      });

      if (result.success) {
        setStatus(`同步完成：${result.count} 条订单`);
      } else {
        setStatus('同步失败');
      }
    } catch (error: any) {
      setStatus(`同步错误: ${error.message}`);
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="sync-panel">
      <h3>{platform} 订单同步</h3>
      <div>
        <label>
          日期：
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            disabled={isSyncing}
          />
        </label>
      </div>
      <div className="status">{status}</div>
      {progress > 0 && <div>已获取: {progress} 条订单</div>}
      <button onClick={handleSync} disabled={isSyncing}>
        {isSyncing ? '同步中...' : '开始同步'}
      </button>
    </div>
  );
};
```

---

### 步骤9：后端 - 数据接收API

**文件：`src/client/client.controller.ts`**

```typescript
import { Controller, Post, Body, Headers, UseGuards, Logger } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ClientService } from './client.service';

@Controller('client')
@UseGuards(JwtAuthGuard) // 需要身份验证
export class ClientController {
  private readonly logger = new Logger(ClientController.name);

  constructor(private clientService: ClientService) {}

  /**
   * 接收客户端上传的订单数据
   * POST /client/orders
   */
  @Post('orders')
  async receiveOrders(
    @Body()
    body: {
      platform: string;
      orders: any[];
      date: string;
      shopId?: number;
    },
    @Headers('authorization') token: string,
  ) {
    this.logger.log(
      `收到客户端订单数据: ${body.platform} - ${body.date} - ${body.orders.length} 条`,
    );

    // 验证数据格式
    if (!body.platform || !body.orders || !Array.isArray(body.orders)) {
      return {
        success: false,
        message: '数据格式错误',
      };
    }

    // 保存订单数据
    const result = await this.clientService.saveOrders(
      body.platform,
      body.orders,
      body.date,
      body.shopId,
    );

    return {
      success: true,
      count: result.savedCount,
      message: `成功保存 ${result.savedCount} 条订单`,
    };
  }

  /**
   * 接收客户端登录状态
   * POST /client/login-status
   */
  @Post('login-status')
  async receiveLoginStatus(
    @Body()
    body: {
      platform: string;
      cookies: any[];
    },
  ) {
    this.logger.log(`收到客户端登录状态: ${body.platform}`);

    // 可以保存登录状态用于验证（可选）
    // await this.clientService.saveLoginStatus(body.platform, body.cookies);

    return {
      success: true,
      message: '登录状态已接收',
    };
  }
}
```

**文件：`src/client/client.service.ts`**

```typescript
import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ElemeOrder, ElemeOrderDocument } from '../eleme-sync/schemas/eleme-order.schema';
import { MeituanOrder, MeituanOrderDocument } from '../meituan-sync/schemas/meituan-order.schema';
import { JdOrder, JdOrderDocument } from '../jd-sync/schemas/jd-order.schema';

@Injectable()
export class ClientService {
  private readonly logger = new Logger(ClientService.name);

  constructor(
    @InjectModel(ElemeOrder.name)
    private elemeOrderModel: Model<ElemeOrderDocument>,
    @InjectModel(MeituanOrder.name)
    private meituanOrderModel: Model<MeituanOrderDocument>,
    @InjectModel(JdOrder.name)
    private jdOrderModel: Model<JdOrderDocument>,
  ) {}

  /**
   * 保存订单数据
   */
  async saveOrders(
    platform: string,
    orders: any[],
    date: string,
    shopId?: number,
  ): Promise<{ savedCount: number; skippedCount: number }> {
    let savedCount = 0;
    let skippedCount = 0;

    try {
      // 根据平台选择对应的模型
      const model = this.getOrderModel(platform);

      for (const order of orders) {
        try {
          // 提取订单ID（根据实际数据结构调整）
          const orderId = this.extractOrderId(order, platform);

          // 检查是否已存在
          const existing = await model.findOne({ orderId }).exec();
          if (existing) {
            skippedCount++;
            continue;
          }

          // 保存订单
          const orderDoc = new model({
            ...order,
            orderId,
            orderDate: new Date(date),
            platform,
            shopId,
            syncSource: 'client', // 标记为客户端同步
            syncTime: new Date(),
          });

          await orderDoc.save();
          savedCount++;
        } catch (error: any) {
          this.logger.warn(`保存订单失败: ${error.message}`);
        }
      }

      this.logger.log(
        `保存完成: ${platform} - 保存 ${savedCount} 条，跳过 ${skippedCount} 条`,
      );

      return { savedCount, skippedCount };
    } catch (error: any) {
      this.logger.error(`保存订单数据失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 获取订单模型
   */
  private getOrderModel(platform: string): Model<any> {
    switch (platform) {
      case 'eleme':
        return this.elemeOrderModel;
      case 'meituan':
        return this.meituanOrderModel;
      case 'jd':
        return this.jdOrderModel;
      default:
        throw new Error(`不支持的平台: ${platform}`);
    }
  }

  /**
   * 提取订单ID
   */
  private extractOrderId(order: any, platform: string): string {
    // 根据平台和实际数据结构提取订单ID
    switch (platform) {
      case 'eleme':
        return order.orderIdView?.orderId || order.orderId || order.id;
      case 'meituan':
        return order.orderId || order.wmOrderId || order.id;
      case 'jd':
        return order.orderId || order.jdOrderId || order.id;
      default:
        return order.orderId || order.id || String(Date.now());
    }
  }
}
```

---

## 📝 使用流程

### 1. 用户登录

1. 用户在 Electron 应用中点击"登录"按钮
2. 主进程打开浏览器窗口，显示登录页面
3. 用户扫码或输入账号密码登录
4. 登录成功后，浏览器上下文保存登录状态

### 2. 订单同步

1. 用户选择日期，点击"同步"按钮
2. 主进程使用 Playwright 访问订单页面
3. 拦截订单API响应，提取订单数据
4. 将订单数据上传到后端服务器
5. 后端保存数据到 MongoDB

---

## ⚠️ 注意事项

1. **Playwright 浏览器安装**
   - 首次运行需要安装浏览器：`npx playwright install chromium`
   - 可以在应用启动时自动检查并安装

2. **数据目录管理**
   - 浏览器数据保存在 `app.getPath('userData')/playwright-data/`
   - 每个平台有独立的目录，互不干扰

3. **错误处理**
   - 网络错误：重试机制
   - 登录超时：提示用户重试
   - API错误：记录日志，提示用户

4. **性能优化**
   - 使用 headless 模式进行同步（减少资源占用）
   - 登录时使用非 headless 模式（用户可见）

5. **安全性**
   - Token 安全存储（使用 electron-store）
   - 数据加密传输（HTTPS）
   - 防止XSS攻击（contextIsolation）

---

## 🎯 下一步

1. **完善登录逻辑**
   - 实现账号密码登录
   - 实现短信验证码登录

2. **完善同步逻辑**
   - 实现日期筛选
   - 实现分页处理
   - 实现增量同步

3. **添加功能**
   - 定时同步
   - 同步历史记录
   - 错误重试机制

4. **优化体验**
   - 进度条显示
   - 状态通知
   - 错误提示
