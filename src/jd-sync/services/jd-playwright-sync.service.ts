import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Browser, BrowserContext, chromium, Page } from 'playwright';
import { JdOrder, JdOrderDocument } from '../schemas/jd-order.schema';
import {
  JdSyncConfig,
  JdSyncConfigDocument,
} from '../schemas/sync-config.schema';

/**
 * 京东订单Playwright自动化同步服务
 * 通过浏览器自动化实现订单同步
 */
@Injectable()
export class JdPlaywrightSyncService {
  private readonly logger = new Logger(JdPlaywrightSyncService.name);
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private isSendingCode = false; // 添加锁，防止并发发送验证码
  private isLoggingIn = false; // 添加锁，防止并发登录

  constructor(
    @InjectModel(JdOrder.name)
    private jdOrderModel: Model<JdOrderDocument>,
    @InjectModel(JdSyncConfig.name)
    private syncConfigModel: Model<JdSyncConfigDocument>,
  ) {}

  /**
   * 获取 headless 模式配置
   * 根据环境变量 PLAYWRIGHT_HEADLESS 决定是否使用无头模式
   */
  private getHeadlessMode(): boolean {
    return process.env.PLAYWRIGHT_HEADLESS === 'true';
  }

  /**
   * 初始化浏览器
   */
  async initBrowser(headless: boolean = true): Promise<void> {
    if (this.context) {
      this.logger.log('浏览器已启动，跳过初始化');
      return;
    }

    this.logger.log(`正在启动浏览器... (headless: ${headless})`);

    if (headless) {
      this.logger.log('使用普通浏览器模式（支持 headless）');
      this.browser = await chromium.launch({
        headless: headless,
        slowMo: 100,
        args: [
          '--disable-blink-features=AutomationControlled',
          '--disable-dev-shm-usage',
        ],
        ignoreDefaultArgs: ['--enable-automation'],
      });
      this.context = await this.browser.newContext({
        viewport: { width: 1920, height: 1080 },
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        locale: 'zh-CN',
      });
      this.logger.log('浏览器启动成功');
    } else {
      this.logger.log('使用持久化上下文（保存登录状态和Cookie）');
      const userDataDir = './playwright-data/jd';
      this.context = await chromium.launchPersistentContext(userDataDir, {
        headless: headless,
        viewport: { width: 1920, height: 1080 },
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        locale: 'zh-CN',
        // 反检测配置
        args: [
          '--disable-blink-features=AutomationControlled',
          '--disable-dev-shm-usage',
          '--disable-setuid-sandbox',
          '--no-sandbox',
        ],
        ignoreDefaultArgs: ['--enable-automation'],
      });

      // 注入反检测脚本
      await this.context.addInitScript(() => {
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

      this.logger.log('浏览器启动成功（持久化上下文，已启用反检测）');
    }
  }

  /**
   * 关闭浏览器
   */
  async closeBrowser(): Promise<void> {
    if (this.context) {
      await this.context.close();
      this.context = null;
    }
    this.logger.log('浏览器已关闭');
  }

  /**
   * 检查登录状态（京东到家）
   */
  private async checkLoginStatus(page: Page): Promise<boolean> {
    try {
      const isLoggedIn = await page.evaluate(() => {
        const cookies = document.cookie;
        // 京东到家的登录Cookie（可能包含多种）
        return (
          cookies.includes('TrackID') ||
          cookies.includes('pin') ||
          cookies.includes('thor') ||
          cookies.includes('jddj_token') ||
          cookies.includes('sessionId')
        );
      });

      this.logger.log(`登录状态检查: ${isLoggedIn ? '已登录' : '未登录'}`);
      return isLoggedIn;
    } catch (error: any) {
      this.logger.error(`检查登录状态失败: ${error.message}`);
      return false;
    }
  }

  /**
   * 登录京东到家（京东秒送）商家后台
   */
  async login(): Promise<boolean> {
    // 并发锁：防止多个登录请求同时执行
    if (this.isLoggingIn) {
      this.logger.warn('登录操作正在进行中，请稍候...');
      return false;
    }

    this.isLoggingIn = true;
    let page: Page | null = null;

    try {
      this.logger.log('');
      this.logger.log(
        '╔════════════════════════════════════════════════════════╗',
      );
      this.logger.log(
        '║      🚀 准备打开京东到家商家端登录页面                ║',
      );
      this.logger.log(
        '║         （京东秒送 JDDJ Store）                       ║',
      );
      this.logger.log(
        '╚════════════════════════════════════════════════════════╝',
      );
      this.logger.log('');

      if (!this.context) {
        await this.initBrowser(this.getHeadlessMode());
        this.logger.log('✅ 浏览器已启动');
      }

      // 检查上下文是否有效
      try {
        page = await this.context!.newPage();
      } catch (error: any) {
        this.logger.warn(
          `浏览器上下文已失效: ${error.message}，正在重新初始化...`,
        );
        this.context = null;
        await this.initBrowser(this.getHeadlessMode());
        page = await this.context!.newPage();
      }

      this.logger.log('⏳ 正在访问京东到家登录页面...');

      const loginUrl =
        'https://store.jddj.com/base/login?appCode=lsp-store&backUrl=https%3A%2F%2Fstore.jddj.com%2F';

      // 清除Cookie和存储（在导航前清除，避免重复导航）
      await this.context!.clearCookies();

      // 强制访问登录页面
      await page.goto(loginUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });

      await page.waitForTimeout(2000);

      this.logger.log(`📍 当前URL: ${page.url()}`);

      try {
        // 等待登录成功
        this.logger.log('⏳ 等待扫码登录中...');
        const lastLogTime = Date.now();

        await page.waitForFunction(
          () => {
            const cookies = document.cookie;
            const url = window.location.href;

            // 检查京东到家登录Cookie（多个可能的Cookie）
            const hasLoginCookie =
              cookies.includes('3AB9D23F7A4B3C9B') ||
              cookies.includes('pin') ||
              cookies.includes('thor') ||
              cookies.includes('TrackID') ||
              cookies.includes('jddj_token') || // 京东到家Token
              cookies.includes('sessionId') || // 会话ID
              cookies.includes('store_token'); // 商家Token

            const notInLoginPage =
              !url.includes('/login') &&
              !url.includes('sso') &&
              url.includes('store.jddj.com') &&
              !url.includes('/base/login');

            console.log('🔍 检查登录状态:', {
              hasLoginCookie,
              notInLoginPage,
              currentUrl: url.substring(0, 60),
              cookieCount: cookies.split(';').length,
            });

            return hasLoginCookie && notInLoginPage;
          },
          {
            timeout: 120000, // 120秒
            polling: 1000, // 每秒检查一次
          },
        );

        this.logger.log('');
        this.logger.log(
          '╔════════════════════════════════════════════════════════╗',
        );
        this.logger.log(
          '║  🎉 检测到登录成功！                                  ║',
        );
        this.logger.log(
          '╚════════════════════════════════════════════════════════╝',
        );
        this.logger.log('');

        await page.waitForTimeout(2000);
      } catch (error: any) {
        this.logger.error('');
        this.logger.error(
          '╔════════════════════════════════════════════════════════╗',
        );
        this.logger.error(
          '║  ❌ 登录超时（120秒）                                 ║',
        );
        this.logger.error(
          '╚════════════════════════════════════════════════════════╝',
        );
        this.logger.error('');
        this.logger.log('💡 可能的原因：');
        this.logger.log('   1. 未在2分钟内完成扫码');
        this.logger.log('   2. 浏览器窗口未打开（请检查任务栏）');
        this.logger.log('   3. 浏览器窗口被最小化或遮挡');
        this.logger.log('   4. 网络连接问题');
        this.logger.log('');
        this.logger.log('🔄 解决方案：');
        this.logger.log('   - 重新运行登录命令');
        this.logger.log('   - 确保浏览器窗口可见');
        this.logger.log('   - 检查网络连接');
        this.logger.log('');

        await page.close();
        return false;
      }

      const loginSuccess = await this.checkLoginStatus(page);
      if (loginSuccess) {
        this.logger.log(
          '╔════════════════════════════════════════════════════════╗',
        );
        this.logger.log(
          '║  ✅ 登录成功！登录状态已保存                         ║',
        );
        this.logger.log(
          '║  💾 下次同步时将自动使用保存的登录状态               ║',
        );
        this.logger.log(
          '║  💡 浏览器窗口将在5秒后自动关闭                      ║',
        );
        this.logger.log(
          '╚════════════════════════════════════════════════════════╝',
        );
      }

      this.logger.log('⏳ 浏览器窗口将在5秒后自动关闭...');
      await page.waitForTimeout(5000);
      if (page) {
        try {
          await page.close();
        } catch (e) {
          // 忽略关闭错误
        }
      }
      return loginSuccess;
    } catch (error: any) {
      this.logger.error('');
      this.logger.error(
        '╔════════════════════════════════════════════════════════╗',
      );
      this.logger.error(
        '║  ❌ 登录过程出错                                      ║',
      );
      this.logger.error(
        '╚════════════════════════════════════════════════════════╝',
      );
      this.logger.error('');
      this.logger.error(`错误信息: ${error.message}`);
      this.logger.error(`错误类型: ${error.name}`);

      this.logger.log('');
      this.logger.log('🔧 调试信息：');
      this.logger.log(
        `   - 浏览器上下文: ${this.context ? '已创建 ✅' : '未创建 ❌'}`,
      );
      this.logger.log(`   - 错误堆栈: ${error.stack?.substring(0, 200)}...`);
      this.logger.log('');

      if (page) {
        try {
          await page.close();
        } catch (e) {
          // 忽略关闭错误
        }
      }
      return false;
    } finally {
      // 释放并发锁
      this.isLoggingIn = false;
    }
  }

  /**
   * 发送验证码
   * @param mobile 手机号
   */
  async sendVerificationCode(mobile: string): Promise<boolean> {
    // 并发锁：防止多个发送验证码请求同时执行
    if (this.isSendingCode) {
      this.logger.warn('验证码发送操作正在进行中，请稍候...');
      return false;
    }

    this.isSendingCode = true;
    let page: Page | null = null;

    try {
      if (!this.context) {
        await this.initBrowser(this.getHeadlessMode());
      }

      // 检查上下文是否有效
      try {
        page = await this.context!.newPage();
      } catch (error: any) {
        this.logger.warn(
          `浏览器上下文已失效: ${error.message}，正在重新初始化...`,
        );
        this.context = null;
        await this.initBrowser(this.getHeadlessMode());
        page = await this.context!.newPage();
      }

      this.logger.log(`正在为手机号 ${mobile} 发送验证码...`);

      const loginUrl =
        'https://store.jddj.com/base/login?appCode=lsp-store&backUrl=https%3A%2F%2Fstore.jddj.com%2F';

      // 清除Cookie和存储（在导航前清除，避免重复导航）
      await this.context!.clearCookies();

      // 强制访问登录页面
      await page.goto(loginUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });

      await page.waitForTimeout(2000);

      // 查找并点击"短信登录"或"验证码登录"选项
      try {
        const smsLoginSelectors = [
          'text=短信登录',
          'text=验证码登录',
          'text=手机验证码登录',
          'button:has-text("短信")',
          'a:has-text("短信")',
        ];

        for (const selector of smsLoginSelectors) {
          try {
            const element = await page.$(selector);
            if (element && (await element.isVisible())) {
              await element.click();
              this.logger.log('✅ 已切换到短信登录模式');
              await page.waitForTimeout(1000);
              break;
            }
          } catch (e) {
            // 继续
          }
        }
      } catch (error: any) {
        this.logger.warn(`切换登录方式失败: ${error.message}`);
      }

      // 填写手机号
      const phoneSelectors = [
        'input[placeholder*="手机号"]',
        'input[placeholder*="手机"]',
        'input[type="tel"]',
        'input[name*="phone"]',
        'input[name*="mobile"]',
      ];

      let phoneFilled = false;
      for (const selector of phoneSelectors) {
        try {
          const phoneInput = await page.$(selector);
          if (phoneInput && (await phoneInput.isVisible())) {
            await phoneInput.fill('');
            await phoneInput.fill(mobile);
            this.logger.log(`✅ 已填写手机号: ${mobile}`);
            phoneFilled = true;
            await page.waitForTimeout(500);
            break;
          }
        } catch (e) {
          // 继续
        }
      }

      if (!phoneFilled) {
        this.logger.error('❌ 未找到手机号输入框');
        await page.close();
        return false;
      }

      // 点击"获取验证码"按钮
      const codeButtonSelectors = [
        'button:has-text("获取验证码")',
        'button:has-text("发送验证码")',
        'button:has-text("获取")',
        '[class*="send-code"]',
        '[class*="get-code"]',
      ];

      let codeSent = false;
      for (const selector of codeButtonSelectors) {
        try {
          const codeButton = await page.$(selector);
          if (
            codeButton &&
            (await codeButton.isVisible()) &&
            !(await codeButton.isDisabled())
          ) {
            await codeButton.click();
            this.logger.log('✅ 已点击获取验证码按钮');
            codeSent = true;
            await page.waitForTimeout(2000);
            break;
          }
        } catch (e) {
          // 继续
        }
      }

      if (!codeSent) {
        this.logger.error('❌ 未找到获取验证码按钮');
        await page.close();
        return false;
      }

      this.logger.log('✅ 验证码发送成功，请查收短信');
      // 不关闭页面，让用户可以看到验证码输入框
      return true;
    } catch (error: any) {
      this.logger.error(`发送验证码失败: ${error.message}`);
      try {
        await page.close();
      } catch (e) {
        // 忽略
      }
      return false;
    }
  }

  /**
   * 使用短信验证码登录
   * @param mobile 手机号
   * @param code 验证码
   */
  async loginWithSMS(mobile: string, code: string): Promise<boolean> {
    if (!this.context) {
      await this.initBrowser(this.getHeadlessMode());
    }

    const page = await this.context!.newPage();

    try {
      this.logger.log(`正在使用验证码登录，手机号: ${mobile}`);

      // 强制访问登录页面
      await page.goto(
        'https://store.jddj.com/base/login?appCode=lsp-store&backUrl=https%3A%2F%2Fstore.jddj.com%2F',
        {
          waitUntil: 'domcontentloaded',
          timeout: 30000,
        },
      );

      // 清除Cookie，确保在登录页
      await this.context!.clearCookies();
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(2000);

      // 切换到短信登录（如果需要）
      try {
        const smsLoginSelectors = [
          'text=短信登录',
          'text=验证码登录',
          'button:has-text("短信")',
        ];

        for (const selector of smsLoginSelectors) {
          try {
            const element = await page.$(selector);
            if (element && (await element.isVisible())) {
              await element.click();
              await page.waitForTimeout(1000);
              break;
            }
          } catch (e) {
            // 继续
          }
        }
      } catch (error) {
        // 忽略
      }

      // 填写手机号
      const phoneSelectors = [
        'input[placeholder*="手机号"]',
        'input[type="tel"]',
        'input[name*="phone"]',
      ];

      for (const selector of phoneSelectors) {
        try {
          const phoneInput = await page.$(selector);
          if (phoneInput && (await phoneInput.isVisible())) {
            await phoneInput.fill('');
            await phoneInput.fill(mobile);
            await page.waitForTimeout(500);
            break;
          }
        } catch (e) {
          // 继续
        }
      }

      // 填写验证码
      const codeSelectors = [
        'input[placeholder*="验证码"]',
        'input[placeholder*="验证"]',
        'input[name*="code"]',
        'input[name*="verify"]',
      ];

      let codeFilled = false;
      for (const selector of codeSelectors) {
        try {
          const codeInput = await page.$(selector);
          if (codeInput && (await codeInput.isVisible())) {
            await codeInput.fill(code);
            this.logger.log('✅ 已填写验证码');
            codeFilled = true;
            await page.waitForTimeout(500);
            break;
          }
        } catch (e) {
          // 继续
        }
      }

      if (!codeFilled) {
        this.logger.error('❌ 未找到验证码输入框');
        await page.close();
        return false;
      }

      // 点击登录按钮
      const loginButtonSelectors = [
        'button:has-text("登录")',
        'button[type="submit"]',
        'button:has-text("立即登录")',
      ];

      let loginClicked = false;
      for (const selector of loginButtonSelectors) {
        try {
          const loginButton = await page.$(selector);
          if (
            loginButton &&
            (await loginButton.isVisible()) &&
            !(await loginButton.isDisabled())
          ) {
            await loginButton.click();
            this.logger.log('✅ 已点击登录按钮');
            loginClicked = true;
            break;
          }
        } catch (e) {
          // 继续
        }
      }

      if (!loginClicked) {
        this.logger.error('❌ 未找到登录按钮');
        await page.close();
        return false;
      }

      // 等待登录完成
      try {
        await page.waitForFunction(
          () => {
            const cookies = document.cookie;
            const url = window.location.href;
            const hasLoginCookie =
              cookies.includes('TrackID') ||
              cookies.includes('pin') ||
              cookies.includes('thor') ||
              cookies.includes('jddj_token') ||
              cookies.includes('sessionId');
            const notInLoginPage =
              !url.includes('/login') &&
              !url.includes('sso') &&
              url.includes('store.jddj.com');
            return hasLoginCookie && notInLoginPage;
          },
          {
            timeout: 30000,
            polling: 1000,
          },
        );

        this.logger.log('✅ 检测到登录成功！');
        await page.waitForTimeout(2000);
      } catch (error: any) {
        this.logger.error('❌ 登录超时或失败');
        await page.close();
        return false;
      }

      // 最终验证登录状态
      const loginSuccess = await this.checkLoginStatus(page);
      if (loginSuccess) {
        this.logger.log('✅ 验证码登录成功！');
      } else {
        this.logger.error('❌ 登录验证失败');
      }

      await page.waitForTimeout(2000);
      await page.close();

      return loginSuccess;
    } catch (error: any) {
      this.logger.error(`验证码登录失败: ${error.message}`);
      try {
        await page.close();
      } catch (e) {
        // 忽略
      }
      return false;
    }
  }

  /**
   * 同步指定日期的订单数据
   */
  async syncOrderByDate(
    date: string,
    configName: string = 'default',
  ): Promise<{
    success: boolean;
    message: string;
    data?: any;
  }> {
    // 检查并初始化浏览器上下文
    if (!this.context) {
      this.logger.log('浏览器未初始化，正在启动...');
      await this.initBrowser(this.getHeadlessMode());
    }

    // 尝试创建新页面，如果失败说明上下文已关闭，需要重新初始化
    let page;
    try {
      page = await this.context!.newPage();
    } catch (error: any) {
      this.logger.warn(`浏览器上下文已失效: ${error.message}`);
      this.logger.log('正在重新初始化浏览器...');
      this.context = null;
      await this.initBrowser(this.getHeadlessMode());
      page = await this.context!.newPage();
    }
    const allOrders: any[] = [];
    let requestCount = 0;

    try {
      this.logger.log(`开始同步京东订单 - 日期: ${date}`);

      // 拦截API请求
      page.on('response', async (response) => {
        const url = response.url();

        // 拦截京东到家订单API（扩展路径匹配）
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
          url.includes('daojia') ||
          // ✅ 实际的订单API（用户找到的）
          url.includes('sff.jddj.com/api') ||
          url.includes('dsm.o2o.order.cater.pcAllOrderListQuery')
        ) {
          try {
            const contentType = response.headers()['content-type'] || '';
            if (!contentType.includes('json')) {
              return;
            }

            const data = await response.json();

            // 记录首次拦截的API便于调试
            if (requestCount === 0) {
              this.logger.log(`首次拦截到订单API: ${url}`);
            }

            this.logger.debug(
              `拦截到API响应: ${url.substring(Math.max(0, url.length - 60))}`,
            );

            // 提取订单数据（兼容多种响应结构）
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

            if (Array.isArray(orders) && orders.length > 0) {
              allOrders.push(...orders);
              requestCount++;
              this.logger.log(
                `[请求${requestCount}] 拦截到 ${orders.length} 条订单，累计: ${allOrders.length}`,
              );
            } else if (data && requestCount === 0) {
              // 如果没有找到订单数据，记录响应结构用于调试
              this.logger.debug(
                `响应数据结构: ${JSON.stringify(Object.keys(data)).substring(0, 200)}`,
              );
              if (data.result) {
                this.logger.debug(
                  `result字段结构: ${JSON.stringify(Object.keys(data.result)).substring(0, 200)}`,
                );
              }
              if (data.data) {
                this.logger.debug(
                  `data字段结构: ${JSON.stringify(Object.keys(data.data)).substring(0, 200)}`,
                );
              }
            }
          } catch (err: any) {
            this.logger.debug(`解析响应失败: ${err.message}`);
          }
        }
      });

      // 根据日期决定访问哪个页面
      const today = new Date().toISOString().split('T')[0];
      const isToday = date === today;

      let orderPageUrl: string;
      if (isToday) {
        // 今日订单：直接访问今日订单页面（更简单，不需要选择日期）
        orderPageUrl = 'https://store.jddj.com/plus/order/index';
        this.logger.log('📅 访问今日订单页面（/plus/order/index）...');
      } else {
        // 其他日期：访问全部订单页面（需要选择日期）
        orderPageUrl = 'https://store.jddj.com/plus/order/all';
        this.logger.log('📅 访问全部订单页面（/plus/order/all）...');
      }

      await page.goto(orderPageUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });

      this.logger.log(`✅ 已访问订单页面: ${orderPageUrl}`);

      // 等待订单页面加载
      await page.waitForTimeout(2000);

      // ✅ 关闭可能出现的弹窗（如理赔提示等）
      try {
        this.logger.log('检查并关闭可能的弹窗...');

        // 尝试多种关闭按钮
        const closeSelectors = [
          'button:has-text("取消")',
          'button:has-text("关闭")',
          'button:has-text("知道了")',
          'button:has-text("稍后")',
          '.el-dialog__close',
          '.el-message-box__close',
          '[class*="close"]',
          '[aria-label="Close"]',
        ];

        for (const selector of closeSelectors) {
          try {
            const closeBtn = await page.$(selector);
            if (closeBtn) {
              await closeBtn.click();
              this.logger.log(`✅ 已关闭弹窗: ${selector}`);
              await page.waitForTimeout(500);
              break;
            }
          } catch (e) {
            continue;
          }
        }

        // 如果有遮罩层，按ESC键关闭
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
      } catch (error: any) {
        this.logger.debug(`关闭弹窗过程出错: ${error.message}`);
      }

      await page.waitForTimeout(2000);

      // 检查是否需要登录
      const currentUrl = page.url();
      if (currentUrl.includes('login') || currentUrl.includes('sso')) {
        this.logger.error('检测到需要登录，请先调用 login() 方法');
        await page.close();
        return {
          success: false,
          message: '需要先登录',
        };
      }

      // 如果是今日订单，跳过日期选择
      if (isToday) {
        this.logger.log('✅ 今日订单页面已加载，无需选择日期');
        this.logger.log('⏳ 等待订单数据加载...');
        await page.waitForTimeout(3000); // 等待订单加载

        // 直接跳到拦截检查
      } else {
        // 其他日期需要选择日期
        this.logger.log(`📅 选择日期: ${date}`);

        // 等待页面元素加载
        await page.waitForTimeout(2000);

        // 日期选择（根据截图优化）
        try {
          const today = new Date().toISOString().split('T')[0];
          const yesterday = new Date(Date.now() - 86400000)
            .toISOString()
            .split('T')[0];

          // 1. 如果是今天或昨天，优先使用快捷按钮（更可靠）
          let quickButtonClicked = false;
          if (date === today || date === yesterday) {
            const quickButtons = [
              {
                date: today,
                selectors: [
                  'button:has-text("今日")',
                  'button:has-text("今天")',
                  '.today-btn',
                ],
              },
              {
                date: yesterday,
                selectors: [
                  'button:has-text("昨日")',
                  'button:has-text("昨天")',
                  '.yesterday-btn',
                ],
              },
            ];

            for (const btn of quickButtons) {
              if (date === btn.date) {
                for (const selector of btn.selectors) {
                  try {
                    const button = await page.$(selector);
                    if (button) {
                      this.logger.log(`正在点击快捷按钮: ${selector}...`);
                      await button.click();
                      await page.waitForTimeout(1500); // 等待页面响应
                      this.logger.log(`✅ 已点击快捷按钮，等待订单加载`);
                      quickButtonClicked = true;
                      break;
                    }
                  } catch (e) {
                    this.logger.debug(`快捷按钮 ${selector} 不可用`);
                    continue;
                  }
                }
                if (quickButtonClicked) break;
              }
            }
          }

          // 如果快捷按钮点击成功，跳过日期输入框
          if (quickButtonClicked) {
            this.logger.log('✅ 使用快捷按钮设置日期成功，跳过日期输入框');
          } else {
            this.logger.log('快捷按钮不可用，尝试使用日期输入框...');

            // 2. 使用日期输入框（备用方式）
            const dateInputSelectors = [
              'input[placeholder*="日期"]',
              'input[type="text"]',
              '.el-date-editor input',
              '.el-input__inner',
            ];

            let dateSet = false;
            for (const selector of dateInputSelectors) {
              try {
                const inputs = await page.$$(selector);
                if (inputs.length >= 2) {
                  this.logger.log(
                    `找到 ${inputs.length} 个日期输入框，设置日期...`,
                  );

                  // 开始日期和结束日期都设置为同一天
                  for (let i = 0; i < 2; i++) {
                    await inputs[i].click();
                    await page.waitForTimeout(300);
                    await inputs[i].fill('');
                    await page.waitForTimeout(200);
                    await inputs[i].type(date, { delay: 50 });
                    await page.waitForTimeout(300);

                    // ✅ 关键：输入完成后按Enter关闭日历
                    await inputs[i].press('Enter');
                    await page.waitForTimeout(200);
                  }

                  // ✅ 关键：点击页面其他地方，确保日历关闭
                  try {
                    await page.click('body');
                    await page.waitForTimeout(500);
                  } catch (e) {
                    // 忽略点击body可能的错误
                  }

                  // ✅ 关键：按ESC确保日历关闭
                  await page.keyboard.press('Escape');
                  await page.waitForTimeout(500);

                  this.logger.log(`✅ 日期设置成功并关闭日历: ${date}`);
                  dateSet = true;
                  break;
                }
              } catch (err) {
                continue;
              }
            }

            // 3. JavaScript备用方式
            if (!dateSet) {
              await page.evaluate((targetDate) => {
                const inputs = Array.from(
                  document.querySelectorAll('input[type="text"]'),
                ) as HTMLInputElement[];
                inputs.slice(0, 2).forEach((input) => {
                  input.value = targetDate;
                  input.dispatchEvent(new Event('input', { bubbles: true }));
                  input.dispatchEvent(new Event('change', { bubbles: true }));
                  input.dispatchEvent(new Event('blur', { bubbles: true }));
                });
              }, date);
              await page.waitForTimeout(500);
              await page.keyboard.press('Escape'); // 确保关闭任何弹窗
              this.logger.log('✅ 日期设置成功（JavaScript方式）');
            }
          }
        } catch (error: any) {
          this.logger.warn(`⚠️ 设置日期失败: ${error.message}，将尝试继续执行`);
        }

        // 等待日期选择生效
        await page.waitForTimeout(1500);

        // 点击查询按钮（优化版）
        this.logger.log('尝试点击查询按钮...');
        try {
          const buttonSelectors = [
            'button:has-text("查询")',
            'button:has-text("搜索")',
            'button:has-text("确定")',
            'button:has-text("确认")',
            '.el-button--primary:has-text("查询")',
            '.el-button:has-text("查询")',
            '.search-btn',
            '.query-btn',
            '.btn-search',
            'button.el-button',
          ];

          let clicked = false;
          for (const selector of buttonSelectors) {
            try {
              const button = await page.$(selector);
              if (button) {
                const buttonText = await button.textContent();
                // 只点击包含查询、搜索、确定关键词的按钮
                if (
                  buttonText?.includes('查询') ||
                  buttonText?.includes('搜索') ||
                  buttonText?.includes('确定') ||
                  buttonText?.includes('确认')
                ) {
                  this.logger.log(`正在点击按钮: ${buttonText.trim()}...`);
                  await button.click();
                  await page.waitForTimeout(1000);
                  this.logger.log(`✅ 已点击查询按钮: ${buttonText.trim()}`);
                  clicked = true;
                  break;
                }
              }
            } catch (err) {
              continue;
            }
          }

          if (!clicked) {
            this.logger.log('未找到查询按钮，尝试JavaScript方式...');
            // JavaScript备用方式
            const foundButton = await page.evaluate(() => {
              const buttons = Array.from(document.querySelectorAll('button'));
              const queryButton = buttons.find(
                (btn) =>
                  btn.textContent?.includes('查询') ||
                  btn.textContent?.includes('搜索') ||
                  btn.textContent?.includes('确定'),
              );
              if (queryButton) {
                (queryButton as HTMLButtonElement).click();
                return queryButton.textContent;
              }
              return null;
            });

            if (foundButton) {
              await page.waitForTimeout(1000);
              this.logger.log(
                `✅ 点击查询按钮成功（JavaScript方式）: ${foundButton}`,
              );
            } else {
              this.logger.warn('⚠️ 未找到查询按钮，可能使用快捷按钮已自动查询');
            }
          }
        } catch (error: any) {
          this.logger.warn(
            `⚠️ 点击查询按钮失败: ${error.message}，将等待自动加载`,
          );
        }
      } // 结束 else 块（非今日订单的日期选择逻辑）

      // 等待订单加载（今日和非今日订单都需要）
      this.logger.log('⏳ 等待订单数据加载...');

      // 1. 等待订单列表元素出现
      try {
        await page.waitForSelector(
          '#12, .order-item, .order-list, [class*="order"]',
          {
            timeout: 10000,
          },
        );
        this.logger.log('✅ 订单列表元素已加载');
      } catch (e) {
        this.logger.warn('⚠️ 未检测到订单列表元素，但继续执行...');
      }

      // 2. 等待网络请求完成
      await page.waitForTimeout(3000);

      // 3. 检查订单数量显示
      try {
        const orderCountText = await page.evaluate(() => {
          // 从截图看到有"共12单"的文字
          const countElement = document.querySelector(
            '[class*="total"], [class*="count"]',
          );
          return countElement?.textContent || '';
        });
        if (orderCountText) {
          this.logger.log(`📊 页面显示: ${orderCountText}`);
        }
      } catch (e) {
        this.logger.debug('未找到订单数量显示');
      }

      // 4. 额外等待，确保API请求完成
      await page.waitForTimeout(2000);

      // 5. 检查是否拦截到数据
      if (requestCount === 0) {
        this.logger.warn('');
        this.logger.warn(
          '╔════════════════════════════════════════════════════════╗',
        );
        this.logger.warn(
          '║  ⚠️  尚未拦截到任何订单API请求                       ║',
        );
        this.logger.warn(
          '╚════════════════════════════════════════════════════════╝',
        );
        this.logger.warn('');
        this.logger.warn('💡 可能原因：');
        this.logger.warn('   1. 日期选择未生效');
        this.logger.warn('   2. 查询按钮未点击');
        this.logger.warn('   3. 当天确实没有订单');
        this.logger.warn('   4. API路径不匹配（需要手动查找实际API）');
        this.logger.warn('');

        // 保存截图用于调试
        try {
          // eslint-disable-next-line @typescript-eslint/no-var-requires
          const fs = require('fs');
          const screenshotDir = './debug-screenshots';
          if (!fs.existsSync(screenshotDir)) {
            fs.mkdirSync(screenshotDir, { recursive: true });
          }

          const screenshotPath = `${screenshotDir}/jd-${date}-${Date.now()}.png`;
          await page.screenshot({ path: screenshotPath, fullPage: true });
          this.logger.warn(`📸 已保存调试截图: ${screenshotPath}`);
          this.logger.warn(
            '   请查看截图，手动在浏览器中打开Network标签查找实际API路径',
          );
          this.logger.warn('');
        } catch (err: any) {
          this.logger.debug(`截图失败: ${err.message}`);
        }
      } else {
        this.logger.log(
          `✅ 已拦截到 ${requestCount} 个API请求，累计订单: ${allOrders.length}`,
        );
      }

      // 处理分页
      let hasNextPage = true;
      let pageNum = 1;
      const maxPages = 20;

      while (hasNextPage && pageNum <= maxPages) {
        this.logger.log(`正在处理第 ${pageNum} 页...`);

        try {
          await page.waitForSelector('table, .order-list, .order-table', {
            timeout: 10000,
          });
        } catch (error: any) {
          this.logger.warn('未检测到订单列表');
        }

        await page.waitForTimeout(2000);

        // 检查下一页
        hasNextPage = await page.evaluate(() => {
          const nextBtn = document.querySelector(
            '.pagination-next:not(.disabled), .next:not(.disabled)',
          );
          return nextBtn !== null && !nextBtn.classList.contains('disabled');
        });

        if (hasNextPage) {
          this.logger.log('检测到下一页，继续翻页...');
          try {
            await page.click('.pagination-next, .next');
            await page.waitForTimeout(2000);
            pageNum++;
          } catch (error: any) {
            this.logger.warn(`翻页失败: ${error.message}`);
            hasNextPage = false;
          }
        }
      }

      if (pageNum >= maxPages) {
        this.logger.warn(`已达到最大翻页次数（${maxPages}页）`);
      }

      this.logger.log(`共获取到 ${allOrders.length} 条订单（${pageNum} 页）`);

      // 去重
      const uniqueOrders = this.deduplicateOrders(allOrders);
      this.logger.log(`去重后剩余 ${uniqueOrders.length} 条订单`);

      // 保存订单
      let savedCount = 0;
      if (uniqueOrders.length > 0) {
        savedCount = await this.saveOrderData(uniqueOrders, date);
      }

      await page.close();

      return {
        success: true,
        message: `成功同步 ${uniqueOrders.length} 条订单，保存 ${savedCount} 条`,
        data: {
          date,
          orderCount: uniqueOrders.length,
          savedCount,
        },
      };
    } catch (error: any) {
      this.logger.error(`同步订单失败: ${error.message}`);
      this.logger.error(`错误堆栈: ${error.stack}`);
      await page.close();
      return {
        success: false,
        message: `同步失败: ${error.message}`,
      };
    }
  }

  /**
   * 订单去重
   */
  private deduplicateOrders(orders: any[]): any[] {
    const seen = new Set<string>();
    return orders.filter((order) => {
      const basicVo = order.basicVo || {};
      const orderId =
        basicVo.orderId ||
        basicVo.orderNo ||
        order.orderId ||
        order.orderNo ||
        order.id;

      if (!orderId) return true;

      const key = orderId.toString();
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  /**
   * 保存订单数据
   */
  private async saveOrderData(orders: any[], date: string): Promise<number> {
    this.logger.log(`开始保存 ${orders.length} 条订单...`);

    let savedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    for (const order of orders) {
      try {
        const basicVo = order.basicVo || {};
        const orderId =
          basicVo.orderId ||
          basicVo.orderNo ||
          order.orderId ||
          order.orderNo ||
          order.id;

        if (!orderId) {
          this.logger.warn('订单缺少orderId，跳过');
          skippedCount++;
          continue;
        }

        // 检查是否已存在
        const existing = await this.jdOrderModel
          .findOne({ orderId: orderId.toString() })
          .exec();

        if (existing) {
          this.logger.debug(`订单 ${orderId} 已存在，跳过`);
          skippedCount++;
          continue;
        }

        // 解析订单时间
        let orderTime: Date;
        try {
          const overviewVo = order.overviewVo || {};
          const orderDescList = overviewVo.orderDescList || [];
          const orderDateDesc = orderDescList.find((desc: string) =>
            desc.includes('下单'),
          );

          if (orderDateDesc) {
            orderTime = this.parseJdTimeFromDesc(orderDateDesc);
          } else {
            orderTime = new Date(date);
          }
        } catch (error: any) {
          orderTime = new Date(date);
        }

        // 提取金额
        const feeVo = order.feeVo || {};
        const amount = this.parseAmount(feeVo.discountedPrice) || 0;
        const actualAmount = this.parseAmount(feeVo.estimatedAmount) || 0;

        // 创建订单记录
        await this.jdOrderModel.create({
          orderId: orderId.toString(),
          orderDate: orderTime,
          amount,
          actualAmount,
          basicVo: basicVo,
          feeVo: feeVo,
          orderData: order,
          syncConfigId: 'playwright',
          syncedAt: new Date(),
        });

        savedCount++;
        this.logger.debug(`✓ 保存订单成功: ${orderId}`);
      } catch (error: any) {
        errorCount++;
        this.logger.error(`保存订单失败: ${error.message}`);
      }
    }

    this.logger.log(
      `订单保存完成 - 成功: ${savedCount}, 跳过: ${skippedCount}, 失败: ${errorCount}`,
    );

    return savedCount;
  }

  /**
   * 解析京东时间字符串
   */
  private parseJdTimeFromDesc(desc: string): Date {
    if (!desc) return new Date();

    const match = desc.match(/(\d{2}-\d{2}\s+\d{2}:\d{2})/);
    if (match) {
      const timeStr = match[1];
      const [datePart, timePart] = timeStr.split(' ');
      const [month, day] = datePart.split('-');
      const [hour, minute] = timePart.split(':');

      const year = new Date().getFullYear();
      const beijingTime = Date.UTC(
        year,
        parseInt(month) - 1,
        parseInt(day),
        parseInt(hour),
        parseInt(minute),
        0,
      );
      return new Date(beijingTime - 8 * 60 * 60 * 1000);
    }

    return new Date();
  }

  /**
   * 解析金额
   */
  private parseAmount(amountStr: string | undefined): number {
    if (!amountStr) return 0;
    const cleaned = amountStr.replace(/[¥￥,\s]/g, '');
    const parsed = parseFloat(cleaned);
    return isNaN(parsed) ? 0 : parsed;
  }

  /**
   * 批量同步日期范围
   */
  async syncDateRange(
    startDate: string,
    endDate: string,
  ): Promise<{
    success: boolean;
    results: any[];
    summary: {
      total: number;
      succeeded: number;
      failed: number;
    };
  }> {
    const dates = this.generateDateRange(startDate, endDate);
    const results: any[] = [];

    this.logger.log(`开始批量同步 ${dates.length} 天的订单...`);

    let succeeded = 0;
    let failed = 0;

    for (let i = 0; i < dates.length; i++) {
      const date = dates[i];
      this.logger.log(`[${i + 1}/${dates.length}] 同步日期: ${date}`);

      const result = await this.syncOrderByDate(date);
      results.push({ date, ...result });

      if (result.success) {
        succeeded++;
      } else {
        failed++;
      }

      // 延迟
      if (i < dates.length - 1) {
        this.logger.log('等待2秒后继续...');
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }

    return {
      success: succeeded > 0,
      results,
      summary: { total: dates.length, succeeded, failed },
    };
  }

  /**
   * 生成日期范围
   */
  private generateDateRange(startDate: string, endDate: string): string[] {
    const dates: string[] = [];
    const start = new Date(startDate);
    const end = new Date(endDate);

    if (start > end) {
      return this.generateDateRange(endDate, startDate);
    }

    const current = new Date(start);
    while (current <= end) {
      dates.push(current.toISOString().split('T')[0]);
      current.setDate(current.getDate() + 1);
    }

    return dates;
  }

  /**
   * 同步今天的订单
   */

  /**
   * 清理资源
   */
  async cleanup(): Promise<void> {
    await this.closeBrowser();
  }
}
