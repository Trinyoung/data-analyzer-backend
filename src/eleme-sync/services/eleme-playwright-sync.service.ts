import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { chromium, Browser, BrowserContext } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { ElemeOrder, ElemeOrderDocument } from '../schemas/eleme-order.schema';
import {
  ElemeSyncConfig,
  ElemeSyncConfigDocument,
} from '../schemas/sync-config.schema';

/**
 * 使用 Playwright 实现的饿了么订单同步服务
 */
@Injectable()
export class ElemePlaywrightSyncService {
  private readonly logger = new Logger(ElemePlaywrightSyncService.name);
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;

  constructor(
    @InjectModel(ElemeOrder.name)
    private elemeOrderModel: Model<ElemeOrderDocument>,
    @InjectModel(ElemeSyncConfig.name)
    private syncConfigModel: Model<ElemeSyncConfigDocument>,
  ) {}

  /**
   * 生成请求ID（格式：UUID|时间戳）
   */
  private generateRequestId(): string {
    const uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(
      /[xy]/g,
      function (c) {
        const r = (Math.random() * 16) | 0;
        const v = c == 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16).toUpperCase();
      },
    );
    const timestamp = Date.now();
    return `${uuid.replace(/-/g, '')}|${timestamp}`;
  }

  /**
   * 初始化浏览器和上下文
   * @param headless 是否无头模式
   * @param persistentContext 是否使用持久化上下文（保存登录状态）
   */
  async initBrowser(
    headless: boolean = true,
    persistentContext: boolean = true,
  ): Promise<void> {
    if (this.context) {
      this.logger.log('浏览器已启动，跳过初始化');
      return;
    }

    this.logger.log(`正在启动浏览器... (headless: ${headless}, persistent: ${persistentContext})`);

    try {
      if (persistentContext) {
        // 使用持久化上下文，自动保存登录状态和Cookie
        const userDataDir = './playwright-data/eleme';
        this.logger.log(`使用持久化上下文，数据目录: ${userDataDir}`);
        
        try {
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
          
          this.logger.log('✅ 浏览器启动成功（持久化上下文，已启用反检测）');
        } catch (error: any) {
          this.logger.error(`❌ 启动持久化浏览器上下文失败: ${error.message}`);
          this.logger.error(`错误堆栈: ${error.stack}`);
          
          if (error.message.includes('Executable doesn\'t exist') || 
              error.message.includes('browserType.launch') ||
              error.message.includes('Failed to launch')) {
            this.logger.error('提示：Playwright 浏览器未安装或损坏');
            this.logger.error('请运行以下命令安装浏览器：');
            this.logger.error('  npx playwright install chromium');
            this.logger.error('或者安装所有浏览器：');
            this.logger.error('  npx playwright install');
          }
          
          throw error;
        }
      } else {
        // 普通模式
        this.logger.log('使用普通浏览器模式');
        try {
          this.browser = await chromium.launch({
            headless: headless,
            slowMo: 100,
          });
          this.logger.log('✅ 浏览器启动成功');
        } catch (error: any) {
          this.logger.error(`❌ 启动浏览器失败: ${error.message}`);
          throw error;
        }
      }
    } catch (error: any) {
      this.logger.error(`浏览器初始化失败: ${error.message}`);
      throw error;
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
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
    this.logger.log('浏览器已关闭');
  }

  /**
   * 检查是否已登录
   */
  private async checkLoginStatus(page: any): Promise<boolean> {
    try {
      const isLoggedIn = await page.evaluate(() => {
        const cookies = document.cookie;
        return (
          cookies.includes('USERID') ||
          cookies.includes('SID') ||
          cookies.includes('ELEME_KEY')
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
   * 登录到饿了么商家后台
   */
  async login(): Promise<boolean> {
    try {
      this.logger.log('开始饿了么登录流程...');
      
      if (!this.context) {
        this.logger.log('正在初始化浏览器...');
        try {
          // 显示浏览器界面，方便用户扫码登录，使用持久化上下文
          await this.initBrowser(false, true);
          this.logger.log('✅ 浏览器初始化成功');
        } catch (error: any) {
          this.logger.error(`❌ 浏览器初始化失败: ${error.message}`);
          this.logger.error(`错误堆栈: ${error.stack}`);
          this.logger.error('提示：请确保已安装 Playwright 浏览器，运行: npx playwright install chromium');
          throw error;
        }
      }

      let page;
      try {
        page = await this.context!.newPage();
        this.logger.log('✅ 创建新页面成功');
      } catch (error: any) {
        this.logger.error(`❌ 创建页面失败: ${error.message}`);
        throw error;
      }

      try {
        this.logger.log('访问饿了么商家后台登录页: https://melody.shop.ele.me/logined?add=1');
        
        try {
          await page.goto('https://melody.shop.ele.me/logined?add=1', {
            waitUntil: 'domcontentloaded',
            timeout: 60000,
          });
          this.logger.log('✅ 页面初始导航成功');
        } catch (error: any) {
          this.logger.warn(`⚠️ 页面导航超时或失败: ${error.message}`);
          this.logger.log('尝试继续执行...');
        }

        // 等待"加载账号"过程完成
        this.logger.log('等待页面加载完成（可能需要加载账号信息）...');
        this.logger.log('提示：如果页面显示"加载账号"或转圈，请耐心等待...');
        
        // 先等待一小段时间让页面开始渲染
        await page.waitForTimeout(3000);
        
        // 智能等待：等待加载完成
        this.logger.log('检测页面加载状态...');
        try {
          // 方案1: 等待加载指示器消失或二维码出现
          await Promise.race([
            // 等待没有"加载"相关的文本
            page.waitForFunction(
              () => {
                const loadingTexts = ['加载账号', '加载中', 'loading', 'Loading', '加载', '请稍候'];
                const bodyText = document.body?.innerText || '';
                const hasLoadingText = loadingTexts.some(text => bodyText.includes(text));
                
                // 检查是否有二维码
                const hasQRCode = !!document.querySelector(
                  'img[src*="qrcode"], img[src*="qr"], canvas, .qrcode, [class*="qr"], [class*="QR"]'
                );
                
                // 如果有二维码就认为加载完成，或者没有加载文本了
                console.log('等待状态:', { hasLoadingText, hasQRCode });
                return hasQRCode || !hasLoadingText;
              },
              { timeout: 45000, polling: 1000 }
            ),
            // 或者直接等待二维码元素出现
            page.waitForSelector('img[src*="qrcode"], img[src*="qr"], canvas', { 
              timeout: 45000,
              state: 'visible'
            }).then(() => {
              this.logger.log('✅ 检测到二维码元素');
            }).catch(() => null),
            // 或者最多等待45秒
            page.waitForTimeout(45000)
          ]);
          
          this.logger.log('✅ 页面加载检测完成');
        } catch (error: any) {
          this.logger.warn(`页面加载检测超时: ${error.message}`);
          this.logger.log('将继续执行，可能页面还在加载中...');
        }
        
        // 再额外等待一段时间确保页面完全稳定
        this.logger.log('等待页面完全稳定...');
        await page.waitForTimeout(5000);
        
        // 获取当前页面信息
        const currentUrl = page.url();
        const pageTitle = await page.title();
        this.logger.log(`当前URL: ${currentUrl}`);
        this.logger.log(`页面标题: ${pageTitle}`);
        
        // 截图保存当前页面状态（用于调试）
        try {
          const screenshotDir = './debug-screenshots';
          if (!fs.existsSync(screenshotDir)) {
            fs.mkdirSync(screenshotDir, { recursive: true });
            this.logger.log(`创建截图目录: ${screenshotDir}`);
          }
          const screenshotPath = path.join(screenshotDir, `eleme-login-${Date.now()}.png`);
          await page.screenshot({ path: screenshotPath, fullPage: true });
          this.logger.log(`📸 页面截图已保存: ${screenshotPath}`);
        } catch (screenshotError: any) {
          this.logger.warn(`截图保存失败: ${screenshotError.message}（这不影响登录流程）`);
        }

        // 检查页面内容
        this.logger.log('检查页面内容和状态...');
        
        // 获取页面的主要元素信息（用于调试）
        const pageInfo = await page.evaluate(() => {
          const bodyText = document.body?.innerText?.substring(0, 200) || '';
          const hasQRCode = !!document.querySelector('img[src*="qrcode"], canvas, .qrcode, [class*="qr"]');
          const hasLoginButton = !!document.querySelector('button[type="submit"], .login-btn, [class*="login"]');
          const hasInputField = !!document.querySelector('input[type="text"], input[type="password"], input[name*="user"], input[name*="phone"]');
          
          return {
            bodyText,
            hasQRCode,
            hasLoginButton,
            hasInputField,
            url: window.location.href,
            title: document.title
          };
        });
        
        this.logger.log('页面信息:');
        this.logger.log(`  - 有二维码元素: ${pageInfo.hasQRCode ? '是' : '否'}`);
        this.logger.log(`  - 有登录按钮: ${pageInfo.hasLoginButton ? '是' : '否'}`);
        this.logger.log(`  - 有输入框: ${pageInfo.hasInputField ? '是' : '否'}`);
        if (pageInfo.bodyText) {
          this.logger.log(`  - 页面文本预览: ${pageInfo.bodyText}`);
        }
        
        // 检查登录状态
        this.logger.log('检查当前登录状态...');
        const isLoggedIn = await this.checkLoginStatus(page);
        const finalUrl = page.url();
        
        this.logger.log(`最终URL: ${finalUrl}`);
        this.logger.log(`登录状态: ${isLoggedIn ? '✅ 已登录' : '❌ 未登录'}`);

        // 如果已登录，直接返回
        if (isLoggedIn) {
          this.logger.log('╔═══════════════════════════════════════╗');
          this.logger.log('║   ✅ 检测到已登录状态！              ║');
          this.logger.log('║   无需重新登录，可以直接同步订单    ║');
          this.logger.log('╚═══════════════════════════════════════╝');
          await page.waitForTimeout(2000);
          await page.close();
          return true;
        }

        // 如果未登录，显示提示并等待
        this.logger.log('╔═══════════════════════════════════════╗');
        this.logger.log('║   请在浏览器中扫码登录（等待120秒）   ║');
        this.logger.log('║   登录成功后，程序会自动继续...       ║');
        this.logger.log('║   提示：请使用饿了么商家版App扫码    ║');
        this.logger.log('╚═══════════════════════════════════════╝');

        try {
          // 等待登录成功
          await page.waitForFunction(
            () => {
              const cookies = document.cookie;
              const url = window.location.href;
              // 检查登录Cookie
              const hasLoginCookie = 
                cookies.includes('USERID') ||
                cookies.includes('SID') ||
                cookies.includes('ELEME_KEY') ||
                cookies.includes('ubt_ssid') ||
                cookies.includes('track_id');
              
              console.log('检查登录状态:', { hasLoginCookie, url, cookieCount: cookies.split(';').length });
              return hasLoginCookie;
            },
            { 
              timeout: 120000, // 120秒
              polling: 1000 // 每秒检查一次
            }
          );
          
          this.logger.log('✅ 检测到登录成功！');
          await page.waitForTimeout(3000);
        } catch (error: any) {
          this.logger.error('❌ 登录超时（120秒），未检测到登录成功');
          this.logger.log('提示：');
          this.logger.log('  1. 请确保在浏览器中完成扫码登录');
          this.logger.log('  2. 使用饿了么商家版App扫码');
          this.logger.log('  3. 扫码后等待页面跳转完成');
          await page.close();
          return false;
        }

        // 验证登录状态
        this.logger.log('正在验证登录状态...');
        const loginSuccess = await this.checkLoginStatus(page);
        
        if (loginSuccess) {
          this.logger.log('╔═══════════════════════════════════════╗');
          this.logger.log('║   ✅ 登录验证成功！                  ║');
          this.logger.log('║   登录状态已保存到持久化上下文      ║');
          this.logger.log('║   下次同步将自动使用保存的登录状态  ║');
          this.logger.log('╚═══════════════════════════════════════╝');
          
          // 获取并保存 Cookie 信息（用于调试）
          const cookies = await this.context!.cookies();
          this.logger.log(`已保存 ${cookies.length} 个 Cookie`);
        } else {
          this.logger.error('❌ 登录验证失败，未检测到有效的登录 Cookie');
        }

        this.logger.log('提示：浏览器窗口将在5秒后自动关闭...');
        await page.waitForTimeout(5000);
        await page.close();
        return loginSuccess;
      } catch (error: any) {
        this.logger.error(`登录过程出错: ${error.message}`);
        this.logger.error(`错误堆栈: ${error.stack}`);
        if (page) {
          await page.close();
        }
        throw error;
      }
    } catch (error: any) {
      this.logger.error(`登录失败: ${error.message}`);
      this.logger.error('请尝试以下解决方案：');
      this.logger.error('  1. 检查网络连接');
      this.logger.error('  2. 确保已安装 Playwright 浏览器: npx playwright install chromium');
      this.logger.error('  3. 检查饿了么网站是否可访问');
      this.logger.error('  4. 稍后重试');
      return false;
    }
  }

  /**
   * 解析Cookie字符串并设置到浏览器上下文
   */
  private async setCookiesFromConfig(
    context: BrowserContext,
    cookieString: string,
  ): Promise<void> {
    if (!cookieString) {
      this.logger.warn('配置中没有Cookie，跳过Cookie设置');
      return;
    }

    try {
      // 解析Cookie字符串（格式：key1=value1; key2=value2; ...）
      const cookiePairs = cookieString.split(';');
      const cookies: Array<{
        name: string;
        value: string;
        domain: string;
        path: string;
      }> = [];

      for (const cookiePair of cookiePairs) {
        const trimmed = cookiePair.trim();
        if (!trimmed) continue;

        const equalIndex = trimmed.indexOf('=');
        if (equalIndex <= 0) continue; // 跳过无效的cookie

        const name = trimmed.substring(0, equalIndex).trim();
        const value = trimmed.substring(equalIndex + 1).trim();

        if (!name || !value) continue;

        // 为不同的域名设置Cookie
        // 主要域名
        cookies.push({
          name,
          value,
          domain: 'app-api.shop.ele.me',
          path: '/',
        });

        // 商家后台域名（如果需要）
        cookies.push({
          name,
          value,
          domain: 'napos-order-pc.faas.ele.me',
          path: '/',
        });

        // 根域名（如果需要）
        cookies.push({
          name,
          value,
          domain: '.ele.me',
          path: '/',
        });
      }

      if (cookies.length > 0) {
        await context.addCookies(cookies);
        const uniqueCookies = new Set(cookies.map((c) => c.name));
        this.logger.log(
          `已从配置中设置 ${uniqueCookies.size} 个Cookie（共 ${cookies.length} 条记录）到浏览器上下文`,
        );
      } else {
        this.logger.warn('Cookie字符串解析后没有有效的Cookie');
      }
    } catch (error: any) {
      this.logger.error(`设置Cookie失败: ${error.message}`);
      this.logger.error(`错误堆栈: ${error.stack}`);
    }
  }

  /**
   * 从配置中获取同步配置
   */
  private async getSyncConfig(
    configName: string = 'default',
  ): Promise<ElemeSyncConfigDocument | null> {
    return this.syncConfigModel
      .findOne({ name: configName, isActive: true })
      .exec();
  }

  /**
   * 使用 Playwright 获取订单数据
   */
  async fetchOrdersWithPlaywright(
    shopId: number,
    beginTime: string,
    endTime: string,
    offset: number = 0,
    limit: number = 20,
    configName: string = 'default',
  ): Promise<any> {
    // 检查并初始化浏览器上下文
    if (!this.context) {
      this.logger.log('浏览器未初始化，正在启动...');
      await this.initBrowser(true, true);
    }

    // 从配置中获取headers和Cookie
    const config = await this.getSyncConfig(configName);
    const configHeaders = config?.headers || {};

    // 尝试创建新页面，如果失败说明上下文已关闭，需要重新初始化
    let page;
    try {
      page = await this.context!.newPage();
    } catch (error: any) {
      this.logger.warn(`浏览器上下文已失效: ${error.message}`);
      this.logger.log('正在重新初始化浏览器...');
      this.context = null;
      await this.initBrowser(true, true);
      page = await this.context!.newPage();
    }

    try {
      // 使用持久化上下文，登录状态已保存
      this.logger.log('使用持久化上下文，登录状态已自动加载');

      // 生成请求参数
      const requestId = this.generateRequestId();

      // 从配置中获取请求体参数（如果有）
      const configBodyParams = config?.bodyParams || {};
      const requestBody = {
        service: configBodyParams.service || 'OrderWebService',
        method: configBodyParams.method || 'queryAllOrders',
        params: {
          shopId: shopId,
          condition: {
            offset: offset,
            limit: limit,
            beginTime: beginTime,
            endTime: endTime,
          },
          allOrderQueryType: 'ALL',
        },
        id: requestId,
        metas: {
          appVersion: configBodyParams.metas?.appVersion || '1.0.0',
          appName: configBodyParams.metas?.appName || 'melody',
          ksid:
            configBodyParams.metas?.ksid ||
            'ZJUWMWMTA1MzM0NTE3ODc2NjAxUUJNZmkvaDZQ',
          shopId: shopId,
        },
        ncp: configBodyParams.ncp || '2.0.0',
      };

      this.logger.debug(`请求订单数据: ${beginTime} 到 ${endTime}`);

      // 构建请求头（从配置中获取，并更新必要的字段）
      const requestHeaders: Record<string, string> = {
        accept: configHeaders.accept || 'application/json, text/plain, */*',
        'accept-language':
          configHeaders['accept-language'] ||
          configHeaders['Accept-Language'] ||
          'zh-CN',
        'content-type':
          configHeaders['content-type'] ||
          configHeaders['Content-Type'] ||
          'application/json;charset=UTF-8',
        'sec-fetch-dest': configHeaders['sec-fetch-dest'] || 'empty',
        'sec-fetch-mode': configHeaders['sec-fetch-mode'] || 'cors',
        'sec-fetch-site': configHeaders['sec-fetch-site'] || 'same-site',
        'x-eleme-requestid': requestId, // 每次生成新的
        'x-shard': configHeaders['x-shard'] || `shopid=${shopId}`,
        referer:
          configHeaders.referer ||
          configHeaders.referrer ||
          'https://napos-order-pc.faas.ele.me/',
        origin: configHeaders.origin || 'https://napos-order-pc.faas.ele.me',
      };

      // 从配置中添加 bx-et token（如果存在）
      if (configHeaders['bx-et']) {
        requestHeaders['bx-et'] = configHeaders['bx-et'];
        this.logger.debug('已从配置中加载 bx-et token');
      }

      // 从配置中添加其他重要header
      if (configHeaders['user-agent'] || configHeaders['User-Agent']) {
        // user-agent 已经在 context 中设置，不需要在请求头中重复
      }

      // 构建URL（从配置中获取）
      const baseUrl =
        config?.url ||
        'https://app-api.shop.ele.me/fulfill/weborder/queryAllOrders/';
      const queryParams = config?.queryParams || {};
      const url = new URL(baseUrl);
      Object.entries(queryParams).forEach(([key, value]) => {
        if (value) {
          url.searchParams.set(key, value);
        }
      });

      // 在浏览器环境中执行 fetch 请求
      const response = await page.evaluate(
        async ({ url, headers, body }) => {
          try {
            const response = await fetch(url, {
              method: 'POST',
              headers: headers,
              body: JSON.stringify(body),
            });

            const data = await response.json();
            return {
              success: true,
              status: response.status,
              statusText: response.statusText,
              data: data,
            };
          } catch (error: any) {
            return {
              success: false,
              error: error.message,
            };
          }
        },
        {
          url: url.toString(),
          headers: requestHeaders,
          body: requestBody,
        },
      );

      await page.close();

      if (response.success) {
        // 检查是否被拦截
        if (
          response.data &&
          typeof response.data === 'object' &&
          (response.data.rgv587_flag === 'sm' ||
            response.data.url?.includes('bixi.alicdn.com/punish'))
        ) {
          throw new Error('请求被防护系统拦截，请检查登录状态');
        }

        return response.data;
      } else {
        throw new Error(`请求失败: ${response.error}`);
      }
    } catch (error: any) {
      await page.close();
      this.logger.error(`获取订单数据失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 解析订单数据并提取关键信息
   */
  private parseOrderData(order: any): {
    orderId: string;
    orderDate: Date;
    storeId?: string;
    storeName?: string;
    status?: string;
    amount?: number;
    actualAmount?: number;
    expectedIncome?: number;
  } {
    // 提取订单ID（从实际数据结构中提取）
    // 根据实际返回的数据结构，订单ID可能在 orderIdView.orderId 中
    const orderId =
      order.orderIdView?.orderId?.toString() ||
      order.orderIdViewId?.toString() ||
      order.orderId?.toString() ||
      order.id?.toString() ||
      order.orderSn?.toString();

    if (!orderId) {
      this.logger.warn('订单数据缺少订单ID，尝试从其他字段提取');
      this.logger.warn(`订单数据键: ${Object.keys(order).join(', ')}`);
      // 如果还是找不到，尝试从 orderData 中查找
      if (order.orderData?.orderIdView?.orderId) {
        return this.parseOrderData(order.orderData);
      }
      throw new Error('订单数据缺少订单ID');
    }

    // 提取订单时间（下单时间）
    // activeTime 是饿了么订单的激活时间，即下单时间
    // 饿了么时间格式："2026-01-12T19:54:47"（北京时间，无时区标识）
    // 需要明确当作北京时间处理，然后转换为UTC存储
    const parseElemeTime = (timeStr: string): Date => {
      if (!timeStr) return new Date();
      // 解析ISO格式时间字符串（无时区标识，当作北京时间）
      const match = timeStr.match(/(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/);
      if (match) {
        const year = parseInt(match[1], 10);
        const month = parseInt(match[2], 10) - 1;
        const day = parseInt(match[3], 10);
        const hour = parseInt(match[4], 10);
        const minute = parseInt(match[5], 10);
        const second = parseInt(match[6], 10);
        // 将北京时间转换为UTC时间（减去8小时）
        const beijingTimestamp = Date.UTC(year, month, day, hour, minute, second);
        return new Date(beijingTimestamp - 8 * 60 * 60 * 1000);
      }
      // 如果不是标准格式，尝试直接解析（向后兼容）
      return new Date(timeStr);
    };

    const orderTime = order.activeTime
      ? parseElemeTime(order.activeTime)
      : order.createTime
        ? parseElemeTime(order.createTime)
        : order.orderTime
          ? parseElemeTime(order.orderTime)
          : new Date();

    // 提取门店信息
    const storeId =
      order.shopId?.toString() ||
      order.metas?.shopId?.toString() ||
      order.params?.shopId?.toString();

    const storeName = order.shopName || order.storeName || '未知门店';

    // 提取订单状态
    const status =
      order.status?.toString() ||
      order.orderStatus?.toString() ||
      order.statusName ||
      '未知状态';

    // 提取金额信息（从结算信息中提取）
    const settlementInfo = order.settlementInfo || {};
    const customerPaidInfo = settlementInfo.customerPaidInfo || {};
    const expectedIncomeInfo = settlementInfo.expectedIncomeInfo || {};
    const subTotalFeeInfo = settlementInfo.subTotalFeeInfo || {};

    // 顾客实际支付金额
    const actualAmount = parseFloat(customerPaidInfo.total?.toString() || '0');

    // 商家优惠后金额（作为订单金额）
    const amount = parseFloat(subTotalFeeInfo.total?.toString() || '0');

    // 预计收入
    const expectedIncome = parseFloat(
      expectedIncomeInfo.total?.toString() || '0',
    );

    return {
      orderId: orderId.toString(),
      orderDate: orderTime,
      storeId: storeId?.toString(),
      storeName,
      status: status.toString(),
      amount,
      actualAmount,
      expectedIncome,
    };
  }

  /**
   * 保存订单数据到数据库
   */
  async saveOrderData(
    orders: any[],
    date: string,
    configId: string = 'playwright',
  ): Promise<{
    savedCount: number;
    skippedCount: number;
    errorCount: number;
  }> {
    if (!Array.isArray(orders) || orders.length === 0) {
      this.logger.warn(`日期 ${date} 没有订单数据`);
      return {
        savedCount: 0,
        skippedCount: 0,
        errorCount: 0,
      };
    }

    let savedCount = 0;
    const skippedCount = 0;
    let errorCount = 0;

    for (const order of orders) {
      try {
        // 解析订单数据
        const parsed = this.parseOrderData(order);

        // 检查订单是否已存在
        const existing = await this.elemeOrderModel
          .findOne({ orderId: parsed.orderId })
          .exec();

        const now = new Date();
        const orderDataToSave = {
          orderId: parsed.orderId,
          orderDate: parsed.orderDate,
          storeId: parsed.storeId,
          storeName: parsed.storeName,
          status: parsed.status,
          amount: parsed.amount,
          actualAmount: parsed.actualAmount,
          expectedIncome: parsed.expectedIncome,
          orderData: order, // 保存完整的订单数据
          syncConfigId: configId,
          syncedAt: now,
        };

        if (existing) {
          // 订单已存在，更新数据（特别是状态可能会变化）
          const oldStatus = existing.status;
          Object.assign(existing, orderDataToSave);
          await existing.save();
          savedCount++; // 更新也算作保存
          const statusChanged = oldStatus !== parsed.status;
          this.logger.log(
            `🔄 订单已更新: ${parsed.orderId}, 状态: ${parsed.status}${statusChanged ? ` (原状态: ${oldStatus || '未知'})` : ''}`,
          );
        } else {
          // 创建新订单记录
          await this.elemeOrderModel.create(orderDataToSave);
          savedCount++;
          this.logger.log(
            `✅ 成功保存订单: ${parsed.orderId}, 门店: ${parsed.storeName}, 金额: ${parsed.actualAmount}, 预计收入: ${parsed.expectedIncome}`,
          );
        }
      } catch (error: any) {
        errorCount++;
        this.logger.error(
          `保存订单数据失败: ${error.message}, 订单ID: ${order.orderIdView?.orderId || order.orderId || '未知'}`,
        );
        this.logger.error(`错误堆栈: ${error.stack}`);
      }
    }

    this.logger.log(
      `日期 ${date} 订单数据保存完成 - 成功: ${savedCount}, 跳过: ${skippedCount}, 失败: ${errorCount}`,
    );

    return {
      savedCount,
      skippedCount,
      errorCount,
    };
  }

  /**
   * 同步指定日期的订单数据
   */
  async syncOrderByDate(
    date: string,
    shopId: number = 527005321,
    configId: string = 'playwright',
    configName: string = 'default',
  ): Promise<{
    success: boolean;
    message: string;
    data?: {
      date: string;
      orderCount: number;
      savedCount: number;
      skippedCount: number;
      errorCount: number;
    };
  }> {
    try {
      this.logger.log(`开始同步日期 ${date} 的订单数据`);

      // 检查配置是否存在
      const config = await this.getSyncConfig(configName);
      if (!config) {
        this.logger.warn(`配置 ${configName} 不存在或未激活，将使用默认配置`);
      } else {
        this.logger.log(`使用配置: ${configName}`);
        // 从配置中获取shopId（如果配置中有）
        if (config.bodyParams?.params?.shopId) {
          shopId = config.bodyParams.params.shopId;
          this.logger.log(`从配置中获取shopId: ${shopId}`);
        }
      }

      // 构建时间范围
      // const beginTime = `${new Date('2026-01-02').toISOString().split('T')[0]}T00:00:00`;
      // const beginTime = '2025-12-14T00:00:00';
      // const endTime = `2025-12-31T23:59:59`;
      const beginTime = `${date}T00:00:00`;
      const endTime = `${date}T23:59:59`;

      // 获取订单数据（分页获取）
      let allOrders: any[] = [];
      let offset = 0;
      const limit = 20;
      let hasMore = true;

      while (hasMore) {
        const response = await this.fetchOrdersWithPlaywright(
          shopId,
          beginTime,
          endTime,
          offset,
          limit,
          configName,
        );

        // 支持多种响应格式：优先使用 result.orders，兼容其他格式
        const orders =
          response?.result?.orders || // 优先使用 orders（饿了么实际返回格式）
          response?.result?.data || // 兼容 data 格式
          response?.result?.list || // 兼容 list 格式
          response?.data || // 兼容直接 data
          response?.orders || // 兼容直接 orders
          [];

        if (orders.length > 0) {
          allOrders = allOrders.concat(orders);
          this.logger.log(
            `获取到 ${orders.length} 条订单（当前总计: ${allOrders.length}）`,
          );

          // 检查是否还有更多数据
          if (orders.length < limit) {
            hasMore = false;
          } else {
            offset += limit;
          }
        } else {
          // 没有数据，停止分页
          hasMore = false;
          if (offset === 0) {
            // 记录响应结构以便调试
            const resultKeys = response?.result
              ? Object.keys(response.result)
              : [];
            this.logger.warn(
              `日期 ${date} 没有获取到订单数据。响应结构: result.${resultKeys.join(', result.')}`,
            );
            if (resultKeys.length > 0) {
              this.logger.debug(
                `响应示例: ${JSON.stringify(response?.result).substring(0, 300)}`,
              );
            }
          }
        }
      }

      this.logger.log(`获取到 ${allOrders.length} 条订单数据`);

      if (allOrders.length > 0) {
        // 显示第一条订单的结构，便于调试
        this.logger.debug(
          `第一条订单的键: ${Object.keys(allOrders[0]).join(', ')}`,
        );
        if (allOrders[0].orderIdView) {
          this.logger.debug(
            `订单ID位置: orderIdView.orderId = ${allOrders[0].orderIdView.orderId}`,
          );
        }
      }

      if (allOrders.length === 0) {
        // 检查数据库中是否已有该日期的订单
        const existingCount = await this.getOrderCountByDate(date);
        if (existingCount > 0) {
          this.logger.log(
            `数据库中已有 ${existingCount} 条该日期的订单，但API返回为空。可能是：1. 该日期确实没有新订单 2. 登录状态已过期`,
          );
        } else {
          this.logger.warn(
            `日期 ${date} 没有获取到订单数据，请检查：1. 该日期是否有订单 2. 登录状态是否有效 3. 门店ID是否正确`,
          );
        }
      }

      // 保存订单数据
      const saveResult = await this.saveOrderData(allOrders, date, configId);

      // 显示数据库中的订单总数
      const totalCount = await this.getOrderCountByDate(date);
      this.logger.log(`日期 ${date} 数据库中总共有 ${totalCount} 条订单`);

      return {
        success: true,
        message: `日期 ${date} 的订单数据同步成功，共 ${allOrders.length} 条订单`,
        data: {
          date,
          orderCount: allOrders.length,
          savedCount: saveResult.savedCount,
          skippedCount: saveResult.skippedCount,
          errorCount: saveResult.errorCount,
        },
      };
    } catch (error: any) {
      this.logger.error(`同步订单数据失败: ${error.message}`);
      return {
        success: false,
        message: `同步失败: ${error.message}`,
      };
    }
  }

  /**
   * 同步今天的订单数据（定时任务调用）
   */
  async syncTodayOrders(
    shopId: number = 527005321,
    configId: string = 'playwright',
  ): Promise<{
    success: boolean;
    message: string;
    data?: any;
  }> {
    const today = new Date();
    const dateStr = today.toISOString().split('T')[0];
    this.logger.log(`定时任务：开始同步日期 ${dateStr} 的订单数据`);
    return await this.syncOrderByDate(dateStr, shopId, configId);
  }

  /**
   * 同步昨天的订单数据
   */
  async syncYesterdayOrders(
    shopId: number = 527005321,
    configId: string = 'playwright',
  ): Promise<{
    success: boolean;
    message: string;
    data?: any;
  }> {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const dateStr = yesterday.toISOString().split('T')[0];
    this.logger.log(`开始同步昨天（${dateStr}）的订单数据`);
    return await this.syncOrderByDate(dateStr, shopId, configId);
  }

  /**
   * 查询指定日期的订单数量
   */
  async getOrderCountByDate(date: string): Promise<number> {
    const startDate = new Date(`${date}T00:00:00`);
    const endDate = new Date(`${date}T23:59:59`);
    const count = await this.elemeOrderModel
      .countDocuments({
        orderDate: {
          $gte: startDate,
          $lte: endDate,
        },
      })
      .exec();
    return count;
  }

  /**
   * 查询数据库中的订单（用于调试）
   */
  async getOrdersByDate(
    date: string,
    limit: number = 10,
  ): Promise<ElemeOrderDocument[]> {
    const startDate = new Date(`${date}T00:00:00`);
    const endDate = new Date(`${date}T23:59:59`);
    const orders = await this.elemeOrderModel
      .find({
        orderDate: {
          $gte: startDate,
          $lte: endDate,
        },
      })
      .limit(limit)
      .sort({ orderDate: -1 })
      .exec();
    return orders;
  }

  /**
   * 清理资源
   */
  async cleanup(): Promise<void> {
    await this.closeBrowser();
  }
}
