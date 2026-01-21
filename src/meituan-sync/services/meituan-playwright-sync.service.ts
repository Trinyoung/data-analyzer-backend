import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { chromium, Browser, BrowserContext, Page } from 'playwright';
import {
  MeituanOrder,
  MeituanOrderDocument,
} from '../schemas/meituan-order.schema';
import {
  MeituanSyncConfig,
  MeituanSyncConfigDocument,
} from '../schemas/sync-config.schema';
import { MeituanSyncService } from './meituan-sync.service';

/**
 * 美团订单Playwright自动化同步服务
 * 通过浏览器自动化解决mtgsig签名限制问题
 */
@Injectable()
export class MeituanPlaywrightSyncService {
  private readonly logger = new Logger(MeituanPlaywrightSyncService.name);
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;

  constructor(
    @InjectModel(MeituanOrder.name)
    private meituanOrderModel: Model<MeituanOrderDocument>,
    @InjectModel(MeituanSyncConfig.name)
    private syncConfigModel: Model<MeituanSyncConfigDocument>,
    private meituanSyncService: MeituanSyncService,
  ) { }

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

    this.logger.log('正在启动浏览器...');

    if (persistentContext) {
      // 使用持久化上下文，自动保存登录状态和Cookie
      const userDataDir = './playwright-data/meituan';
      this.context = await chromium.launchPersistentContext(userDataDir, {
        headless: headless,
        viewport: { width: 1920, height: 1080 },
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        locale: 'zh-CN',
        // 反检测配置：隐藏自动化特征
        args: [
          '--disable-blink-features=AutomationControlled', // 禁用自动化控制特征
          '--disable-dev-shm-usage',
          '--disable-setuid-sandbox',
          '--no-sandbox',
        ],
        ignoreDefaultArgs: ['--enable-automation'], // 移除自动化标识
      });

      // 注入脚本隐藏 webdriver 特征
      await this.context.addInitScript(() => {
        // 删除 navigator.webdriver 标识
        Object.defineProperty(navigator, 'webdriver', {
          get: () => undefined,
        });

        // 修改 plugins 长度
        Object.defineProperty(navigator, 'plugins', {
          get: () => [1, 2, 3, 4, 5],
        });

        // 修改 languages
        Object.defineProperty(navigator, 'languages', {
          get: () => ['zh-CN', 'zh', 'en-US', 'en'],
        });

        // 添加 chrome 对象
        (window as any).chrome = {
          runtime: {},
        };

        // 修改权限查询
        const originalQuery = window.navigator.permissions.query;
        (window.navigator.permissions as any).query = (parameters: any) =>
          parameters.name === 'notifications'
            ? Promise.resolve({ state: Notification.permission } as any)
            : originalQuery(parameters);
      });

      this.logger.log('浏览器启动成功（持久化上下文，已启用反检测）');
    } else {
      // 普通模式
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
  private async checkLoginStatus(page: Page): Promise<boolean> {
    try {
      // 检查是否存在登录标识
      const isLoggedIn = await page.evaluate(() => {
        // 检查Cookie中是否有关键token
        const cookies = document.cookie;
        return (
          cookies.includes('token') ||
          cookies.includes('JSESSIONID') ||
          cookies.includes('wpush_server_ticket_id')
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
   * 登录到美团商家后台
   * @param username 用户名（可选，不提供则使用扫码登录）
   * @param password 密码（可选）
   */
  async login(username?: string, password?: string): Promise<boolean> {
    if (!this.context) {
      // 显示浏览器界面，方便用户扫码登录
      await this.initBrowser(false);
    }

    const page = await this.context!.newPage();

    try {
      this.logger.log('访问美团商家后台首页...');
      // 直接访问订单历史页面（新版），如果未登录会自动跳转到登录页
      await page.goto(
        'https://waimaie.meituan.com/#/new_fe/orderbusiness#/order/history',
        {
          waitUntil: 'domcontentloaded',
          timeout: 30000,
        },
      );

      // 等待页面完全加载和可能的跳转（延长等待时间）
      this.logger.log('等待页面加载完成...');
      await page.waitForTimeout(5000);

      // 检查登录状态（通过Cookie判断，更可靠）
      const isLoggedIn = await this.checkLoginStatus(page);
      const currentUrl = page.url();

      this.logger.log(`当前URL: ${currentUrl}`);
      this.logger.log(`登录状态: ${isLoggedIn ? '已登录' : '未登录'}`);

      // 如果已经登录，直接返回
      if (
        isLoggedIn &&
        (currentUrl.includes('/order/history') || currentUrl.includes('/home'))
      ) {
        this.logger.log('✅ 检测到已登录状态，无需重新登录！');
        await page.waitForTimeout(2000);
        await page.close();
        return true;
      }

      // 如果未登录，显示提示并等待用户登录
      this.logger.log(
        '╔═══════════════════════════════════════════════════════╗',
      );
      this.logger.log(
        '║                                                       ║',
      );
      this.logger.log(
        '║  ⚠️  重要提示：请使用【扫码登录】                       ║',
      );
      this.logger.log(
        '║                                                       ║',
      );
      this.logger.log(
        '║  美团有反爬机制，账号密码登录会触发滑动验证码！       ║',
      );
      this.logger.log(
        '║  建议：点击页面上的"扫码登录"选项，使用手机扫码       ║',
      );
      this.logger.log(
        '║                                                       ║',
      );
      this.logger.log(
        '║  等待时间：120秒                                       ║',
      );
      this.logger.log(
        '║  登录成功后，程序会自动继续...                        ║',
      );
      this.logger.log(
        '║                                                       ║',
      );
      this.logger.log(
        '╚═══════════════════════════════════════════════════════╝',
      );

      // 如果提供了用户名和密码，警告用户
      if (username && password) {
        this.logger.warn('⚠️  注意：账号密码登录可能触发滑动验证码！');
        this.logger.warn('⚠️  强烈建议使用扫码登录以避免反爬机制！');
        this.logger.warn('⚠️  如果出现验证码，请在浏览器中手动完成验证');

        if (currentUrl.includes('/login')) {
          this.logger.log('尝试使用账号密码登录（不推荐）...');
          try {
            await page.waitForSelector('input[placeholder*="手机号"]', {
              timeout: 5000,
            });
            await page.fill('input[placeholder*="手机号"]', username);
            await page.fill('input[type="password"]', password);
            await page.click('button:has-text("登录")');
            this.logger.log('已提交登录表单');
            this.logger.warn('如果出现滑动验证码，请手动完成验证！');
            // 等待验证码可能出现
            await page.waitForTimeout(3000);
          } catch (error: any) {
            this.logger.error(
              `账号密码登录失败: ${error.message}，请切换到扫码登录`,
            );
          }
        }
      }

      // 等待用户完成登录（通过Cookie和URL变化判断）
      try {
        await page.waitForFunction(
          () => {
            const cookies = document.cookie;
            const url = window.location.href;
            // 检查是否有登录Cookie且URL不在登录页
            const hasLoginCookie =
              cookies.includes('token') ||
              cookies.includes('JSESSIONID') ||
              cookies.includes('wpush_server_ticket_id');
            const notInLoginPage = !url.includes('/login');

            console.log('检查登录状态:', {
              hasLoginCookie,
              notInLoginPage,
              url,
            });
            return hasLoginCookie && notInLoginPage;
          },
          {
            timeout: 120000, // 120秒
            polling: 1000, // 每秒检查一次
          },
        );

        this.logger.log('✅ 检测到登录成功！');
        await page.waitForTimeout(2000); // 等待页面稳定
      } catch (error: any) {
        this.logger.error('❌ 登录超时（120秒），请重试');
        this.logger.log('提示：请确保在浏览器中完成扫码登录');
        await page.close();
        return false;
      }

      // 最终验证登录状态
      const loginSuccess = await this.checkLoginStatus(page);
      if (loginSuccess) {
        this.logger.log('✅ 登录成功！登录状态已保存到持久化上下文');
        this.logger.log('提示：下次同步时将自动使用保存的登录状态');
      } else {
        this.logger.error('❌ 登录验证失败，请重试');
      }

      // 不要立即关闭页面，让用户看到登录成功的状态
      this.logger.log('提示：浏览器窗口将在5秒后自动关闭...');
      await page.waitForTimeout(5000);
      await page.close();

      return loginSuccess;
    } catch (error: any) {
      this.logger.error(`登录失败: ${error.message}`);
      try {
        await page.close();
      } catch (e) {
        // 忽略关闭错误
      }
      return false;
    }
  }

  /**
   * 同步指定日期的订单数据
   * 通过拦截API请求自动获取订单数据，无需手动抓取curl
   * @param date 日期 YYYY-MM-DD
   * @param configName 配置名称（可选）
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
      await this.initBrowser(true);
    }

    // 尝试创建新页面，如果失败说明上下文已关闭，需要重新初始化
    let page;
    try {
      page = await this.context!.newPage();
    } catch (error: any) {
      this.logger.warn(`浏览器上下文已失效: ${error.message}`);
      this.logger.log('正在重新初始化浏览器...');
      this.context = null;
      await this.initBrowser(true);
      page = await this.context!.newPage();
    }
    const allOrders: any[] = [];
    let requestCount = 0;

    try {
      this.logger.log(`开始同步美团订单 - 日期: ${date}`);

      // 设置请求拦截器，捕获订单API响应
      page.on('response', async (response) => {
        const url = response.url();
        // 拦截订单列表API（新版美团API路径）
        // 可能的路径：/gw/api/orderList、/order/history、/waimaie/order等
        if (
          url.includes('/orderList') ||
          url.includes('/order/history') ||
          url.includes('/order/query') ||
          url.includes('/order/list') ||
          url.includes('/gw/api/order') ||
          url.includes('/waimaie/order') ||
          url.includes('/new_fe/order')
        ) {
          try {
            const contentType = response.headers()['content-type'] || '';
            if (!contentType.includes('json')) {
              return;
            }

            const data = await response.json();

            // 记录完整URL便于调试
            if (requestCount === 0) {
              this.logger.log(`首次拦截到订单API: ${url}`);
            }

            this.logger.debug(
              `拦截到API响应: ${url.substring(Math.max(0, url.length - 60))}`,
            );

            // 提取订单数据（兼容多种响应结构）
            const orders =
              data?.data?.orderList ||
              data?.data?.wmOrderList || // 新版美团可能使用的字段
              data?.data?.list ||
              data?.orderList ||
              data?.list ||
              data?.data?.data ||
              data?.data?.records || // 分页结构
              [];

            if (Array.isArray(orders) && orders.length > 0) {
              allOrders.push(...orders);
              requestCount++;
              this.logger.log(
                `[请求${requestCount}] 拦截到 ${orders.length} 条订单，累计: ${allOrders.length}`,
              );
            } else if (data) {
              // 如果没有找到订单数据，记录响应结构用于调试
              if (requestCount === 0) {
                this.logger.debug(
                  `响应数据结构: ${JSON.stringify(Object.keys(data)).substring(0, 200)}`,
                );
                if (data.data) {
                  this.logger.debug(
                    `data字段结构: ${JSON.stringify(Object.keys(data.data)).substring(0, 200)}`,
                  );
                }
              }
            }
          } catch (err: any) {
            // 忽略非JSON响应或解析错误
            this.logger.debug(`解析响应失败: ${err.message}`);
          }
        }
      });

      // 访问订单管理页面（新版美团外卖商家版）
      this.logger.log('访问订单管理页面...');
      await page.goto(
        'https://waimaie.meituan.com/#/new_fe/orderbusiness#/order/history',
        {
          waitUntil: 'networkidle',
          timeout: 30000,
        },
      );

      // 等待页面加载
      await page.waitForTimeout(3000);

      // 检查是否需要登录
      const currentUrl = page.url();
      if (currentUrl.includes('/login')) {
        this.logger.error('检测到需要登录，请先调用 login() 方法进行登录');
        await page.close();
        return {
          success: false,
          message: '需要先登录',
        };
      }

      this.logger.log(`选择日期: ${date}`);

      // 新版美团页面的日期选择器
      try {
        // 等待页面元素加载
        await page.waitForTimeout(2000);

        // 方式1：尝试点击日期输入框并输入日期
        const dateInputSelectors = [
          'input[type="text"]',
          '.el-date-editor input',
          '.el-input__inner',
          'input.el-input__inner',
        ];

        let dateSet = false;
        for (const selector of dateInputSelectors) {
          try {
            const inputs = await page.$$(selector);
            if (inputs.length >= 2) {
              this.logger.log(
                `找到 ${inputs.length} 个输入框，尝试设置日期...`,
              );

              // 开始日期
              await inputs[0].click();
              await page.waitForTimeout(500);
              await inputs[0].fill('');
              await inputs[0].type(date);
              await page.waitForTimeout(300);

              // 结束日期
              await inputs[1].click();
              await page.waitForTimeout(500);
              await inputs[1].fill('');
              await inputs[1].type(date);
              await page.waitForTimeout(300);

              this.logger.log(`日期设置成功: ${date}`);
              dateSet = true;
              break;
            }
          } catch (err) {
            continue;
          }
        }

        // 方式2：如果方式1失败，使用JavaScript直接设置
        if (!dateSet) {
          await page.evaluate((targetDate) => {
            const inputs = Array.from(
              document.querySelectorAll('input[type="text"]'),
            ) as HTMLInputElement[];
            let setCount = 0;
            inputs.forEach((input, index) => {
              if (index < 2) {
                // 只设置前两个输入框（开始和结束日期）
                input.value = targetDate;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
                input.dispatchEvent(new Event('blur', { bubbles: true }));
                setCount++;
              }
            });
            return setCount;
          }, date);
          this.logger.log('日期设置成功（JavaScript方式）');
        }
      } catch (error: any) {
        this.logger.warn(`设置日期失败: ${error.message}，将尝试继续执行`);
      }

      await page.waitForTimeout(1000);

      // 点击查询按钮（新版美团页面）
      try {
        // 尝试多种可能的查询按钮选择器
        const buttonSelectors = [
          'button:has-text("查询")',
          'button:has-text("搜索")',
          '.el-button--primary:has-text("查询")',
          '.search-btn',
          '.query-btn',
        ];

        let clicked = false;
        for (const selector of buttonSelectors) {
          try {
            const button = await page.$(selector);
            if (button) {
              await button.click();
              const buttonText = await button.textContent();
              this.logger.log(`点击查询按钮: ${buttonText || selector}`);
              clicked = true;
              break;
            }
          } catch (err) {
            continue;
          }
        }

        if (!clicked) {
          // 如果都没找到，尝试点击任何包含"查询"文字的按钮
          await page.evaluate(() => {
            const buttons = Array.from(document.querySelectorAll('button'));
            const queryButton = buttons.find(
              (btn) =>
                btn.textContent?.includes('查询') ||
                btn.textContent?.includes('搜索'),
            );
            if (queryButton) {
              (queryButton as HTMLButtonElement).click();
            }
          });
          this.logger.log('点击查询按钮（JavaScript方式）');
        }
      } catch (error: any) {
        this.logger.warn(`点击查询按钮失败: ${error.message}，将等待自动加载`);
      }

      // 等待订单数据加载
      this.logger.log('等待订单数据加载...');
      await page.waitForTimeout(3000);

      // 处理分页（如果有）
      let hasNextPage = true;
      let pageNum = 1;
      const maxPages = 20; // 最多翻20页，防止无限循环

      while (hasNextPage && pageNum <= maxPages) {
        this.logger.log(`正在处理第 ${pageNum} 页...`);

        // 等待表格或列表加载
        try {
          await page.waitForSelector(
            'table, .order-list, .order-table, .el-table',
            { timeout: 10000 },
          );
        } catch (error: any) {
          this.logger.warn('未检测到订单列表元素');
        }

        await page.waitForTimeout(2000);

        // 检查是否有下一页
        hasNextPage = await page.evaluate(() => {
          // 查找下一页按钮（Element UI分页器）
          const nextButton = document.querySelector(
            '.el-pagination .btn-next:not(.disabled), .pagination .next:not(.disabled)',
          );
          return (
            nextButton !== null && !nextButton.classList.contains('disabled')
          );
        });

        if (hasNextPage) {
          this.logger.log('检测到下一页，继续翻页...');
          try {
            await page.click('.el-pagination .btn-next, .pagination .next');
            await page.waitForTimeout(2000);
            pageNum++;
          } catch (error: any) {
            this.logger.warn(`翻页失败: ${error.message}`);
            hasNextPage = false;
          }
        }
      }

      if (pageNum >= maxPages) {
        this.logger.warn(`已达到最大翻页次数（${maxPages}页），停止翻页`);
      }

      this.logger.log(
        `共获取到 ${allOrders.length} 条订单（处理了 ${pageNum} 页）`,
      );

      // 去重（根据订单ID）
      const uniqueOrders = this.deduplicateOrders(allOrders);
      this.logger.log(`去重后剩余 ${uniqueOrders.length} 条订单`);

      // 保存订单数据（复用 MeituanSyncService 的保存方法）
      if (uniqueOrders.length > 0) {
        await this.meituanSyncService.saveOrderData(
          uniqueOrders,
          date,
          'playwright',
        );
      }

      await page.close();

      return {
        success: true,
        message: `成功同步 ${uniqueOrders.length} 条订单`,
        data: {
          date,
          orderCount: uniqueOrders.length,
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
   * 订单去重（支持新版美团订单结构）
   */
  private deduplicateOrders(orders: any[]): any[] {
    const seen = new Set<string>();
    return orders.filter((order) => {
      // 从新版美团订单结构中提取订单ID
      const orderId =
        order.orderInfo?.unifiedOrderInfo?.wmOrderViewId ||
        order.orderInfo?.unifiedOrderInfo?.wmOrderId ||
        order.commonInfo?.wm_order_id_view ||
        order.wmOrderViewId ||
        order.orderId ||
        order.id ||
        order.orderIdView ||
        order.wm_order_id_view;

      if (!orderId) {
        this.logger.warn('发现没有ID的订单，保留用于后续检查');
        return true; // 保留没有ID的订单用于调试
      }

      const key = orderId.toString();
      if (seen.has(key)) {
        return false; // 重复订单，过滤掉
      }
      seen.add(key);
      return true;
    });
  }

  /**
   * 批量同步多个日期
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
      results.push({
        date,
        ...result,
      });

      if (result.success) {
        succeeded++;
      } else {
        failed++;
      }

      // 延迟避免请求过快
      if (i < dates.length - 1) {
        this.logger.log('等待2秒后继续...');
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }

    this.logger.log(
      `批量同步完成 - 成功: ${succeeded}, 失败: ${failed}, 总计: ${dates.length}`,
    );

    return {
      success: succeeded > 0,
      results,
      summary: {
        total: dates.length,
        succeeded,
        failed,
      },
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
      this.logger.warn('开始日期晚于结束日期，交换日期');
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
  async syncTodayOrders(): Promise<{
    success: boolean;
    message: string;
    data?: any;
  }> {
    const today = new Date().toISOString().split('T')[0];
    this.logger.log(`同步今天的订单: ${today}`);
    return await this.syncOrderByDate(today);
  }

  /**
   * 清理资源
   */
  async cleanup(): Promise<void> {
    await this.closeBrowser();
  }
}
