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
  private isSendingCode = false; // 添加锁，防止并发发送验证码
  private isLoggingIn = false; // 添加锁，防止并发登录

  constructor(
    @InjectModel(MeituanOrder.name)
    private meituanOrderModel: Model<MeituanOrderDocument>,
    @InjectModel(MeituanSyncConfig.name)
    private syncConfigModel: Model<MeituanSyncConfigDocument>,
    private meituanSyncService: MeituanSyncService,
  ) {}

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
   * 检查并确保浏览器上下文有效
   */
  private async ensureContext(): Promise<void> {
    // 检查上下文是否存在且未关闭
    if (this.context) {
      try {
        // 尝试获取页面列表来验证上下文是否有效
        // 如果上下文已关闭，访问 pages 属性会抛出错误
        const pages = this.context.pages();
        // 如果成功获取，说明上下文有效
        if (Array.isArray(pages)) {
          this.logger.debug('浏览器上下文有效，跳过初始化');
          return;
        }
      } catch (e: any) {
        // 上下文已关闭，需要重新初始化
        this.logger.warn(`浏览器上下文已关闭: ${e.message}，重新初始化...`);
        this.context = null;
        this.browser = null;
      }
    }

    // 如果上下文不存在或已关闭，重新初始化
    if (!this.context) {
      this.logger.log('正在初始化浏览器上下文...');
      try {
        // 使用非 headless 模式，显示浏览器窗口以便调试
        await this.initBrowser(false);
        this.logger.log('✅ 浏览器上下文初始化完成');
      } catch (error: any) {
        this.logger.error(`❌ 浏览器上下文初始化失败: ${error.message}`);
        throw error;
      }
    }
  }

  /**
   * 发送验证码
   * @param mobile 手机号
   */
  async sendVerificationCode(mobile: string): Promise<boolean> {
    // 防止并发调用
    if (this.isSendingCode) {
      this.logger.warn('⚠️ 正在发送验证码，请勿重复调用');
      return false;
    }

    this.isSendingCode = true;

    try {
      // 确保上下文有效
      await this.ensureContext();

      if (!this.context) {
        this.logger.error('❌ 无法初始化浏览器上下文');
        return false;
      }

      let page: Page | null = null;
      try {
        // 只创建一个页面
        page = await this.context.newPage();
        this.logger.log(`正在为手机号 ${mobile} 发送验证码...`);

        // 强制访问登录页面（使用正确的登录URL）
        const loginUrl = 'https://waimaie.meituan.com/new_fe/login_gw#/login';

        // 直接导航到登录页面，不要先清除Cookie再reload
        await page.goto(loginUrl, {
          waitUntil: 'networkidle',
          timeout: 30000,
        });

        // 等待页面完全加载
        await page.waitForTimeout(2000);

        // 清除Cookie和存储（在页面加载后清除）
        try {
          await this.context.clearCookies();
          await page.evaluate(() => {
            localStorage.clear();
            sessionStorage.clear();
          });
          this.logger.log('✅ 已清除Cookie和存储');
        } catch (e) {
          this.logger.warn(`清除Cookie失败: ${e}，继续执行...`);
        }

        // 如果不在登录页，重新导航
        const currentUrl = page.url();
        if (!currentUrl.includes('/login')) {
          this.logger.log('当前不在登录页，重新导航...');
          await page.goto(loginUrl, {
            waitUntil: 'networkidle',
            timeout: 30000,
          });
          await page.waitForTimeout(2000);
        }

        // 切换到手机验证码登录tab
        this.logger.log('正在切换到手机验证码登录tab...');

        // 先尝试等待tab元素出现（使用用户提供的特定选择器）
        try {
          await page.waitForSelector(
            '.ep-tab_item, div.ep-tab_item, [role="tab"], [class*="tab"]',
            {
              timeout: 3000, // 减少等待时间
            },
          );
        } catch (e) {
          this.logger.warn('未找到tab元素，继续尝试...');
        }

        // 先通过JavaScript查找所有tab元素，输出调试信息（优先查找ep-tab_item）
        const tabDebugInfo = await page.evaluate(() => {
          // 优先查找用户提供的特定tab元素
          const epTabs = Array.from(
            document.querySelectorAll('.ep-tab_item, div.ep-tab_item'),
          );
          const tabs =
            epTabs.length > 0
              ? epTabs
              : Array.from(
                  document.querySelectorAll(
                    '[role="tab"], [class*="tab"], button, a, div, span',
                  ),
                );
          return tabs
            .map((tab) => {
              const text = (tab.textContent || '').trim();
              const role = tab.getAttribute('role') || '';
              const className = tab.className || '';
              const ariaSelected = tab.getAttribute('aria-selected');
              const style = window.getComputedStyle(tab);
              return {
                text,
                role,
                className,
                ariaSelected,
                tag: tab.tagName,
                visible:
                  style.display !== 'none' && style.visibility !== 'hidden',
              };
            })
            .filter((t) => t.text)
            .slice(0, 10);
        });

        this.logger.log(
          `找到的tab元素: ${JSON.stringify(tabDebugInfo, null, 2)}`,
        );

        // 声明tab切换状态变量
        let tabClicked = false;

        // 如果找到了"验证码登录"tab，优先使用JavaScript直接点击（使用用户提供的特定选择器）
        const verificationCodeTab = tabDebugInfo.find(
          (t) => t.text === '验证码登录' || t.text.includes('验证码登录'),
        );
        if (verificationCodeTab && verificationCodeTab.visible) {
          this.logger.log('找到"验证码登录"tab，使用JavaScript直接点击...');
          try {
            const clicked = await page.evaluate(() => {
              // 优先使用用户提供的特定选择器
              const epTabs = document.querySelectorAll(
                '.ep-tab_item, div.ep-tab_item',
              );
              for (const tab of epTabs) {
                const text = (tab.textContent || '').trim();
                if (text === '验证码登录' || text.includes('验证码登录')) {
                  try {
                    (tab as HTMLElement).click();
                    return true;
                  } catch (e) {
                    // 继续
                  }
                }
              }
              return false;
            }, verificationCodeTab.text);

            if (clicked) {
              this.logger.log('✅ 通过JavaScript已点击"验证码登录"tab');
              await page.waitForTimeout(1000); // 减少等待时间

              // 验证切换是否成功（使用用户提供的特定选择器）
              const verified = await page.evaluate(() => {
                const activeTab = document.querySelector(
                  '.ep-tab_item.active, div.ep-tab_item.active',
                );
                const hasCodeInput = document.querySelector(
                  '.ep-sms-input, input.ep-sms-input',
                );
                return {
                  activeTabText: activeTab
                    ? (activeTab.textContent || '').trim()
                    : '',
                  hasCodeInput: !!hasCodeInput,
                };
              });

              this.logger.log(`Tab切换验证: ${JSON.stringify(verified)}`);

              if (
                verified.hasCodeInput ||
                verified.activeTabText.includes('验证码')
              ) {
                this.logger.log('✅ 已成功切换到验证码登录tab');
                tabClicked = true;
              }
            }
          } catch (e) {
            this.logger.warn(`通过JavaScript点击tab失败: ${e}`);
          }
        }

        const tabSelectors = [
          // 优先使用用户提供的特定选择器（加快查找速度）
          'div.ep-tab_item:has-text("验证码登录")',
          '.ep-tab_item:has-text("验证码登录")',
          'div[class*="ep-tab_item"]:has-text("验证码登录")',
          // 其他通用选择器
          'text=验证码登录',
          'text=手机验证码登录',
          'text=短信登录',
          '[role="tab"]:has-text("验证码")',
          '[role="tab"]:has-text("短信")',
          'div:has-text("验证码登录")',
          'div:has-text("手机验证码登录")',
          'button:has-text("验证码登录")',
          'a:has-text("验证码登录")',
          'span:has-text("验证码登录")',
        ];

        // 如果之前已经通过JavaScript成功切换，跳过选择器方式
        if (!tabClicked) {
          for (const selector of tabSelectors) {
            try {
              const element = await page.$(selector);
              if (element) {
                const isVisible = await element.isVisible();
                if (isVisible) {
                  // 先滚动到元素可见
                  await element.scrollIntoViewIfNeeded();
                  await page.waitForTimeout(200); // 减少等待时间

                  await element.click();
                  this.logger.log(`✅ 已点击tab (使用选择器: ${selector})`);

                  // 等待tab切换动画完成
                  await page.waitForTimeout(800); // 减少等待时间

                  // 验证tab是否切换成功（使用用户提供的特定选择器）
                  const switched = await page.evaluate(() => {
                    // 优先检查ep-tab_item的active类
                    const activeTab = document.querySelector(
                      '.ep-tab_item.active, div.ep-tab_item.active',
                    );
                    const activeTabText = activeTab
                      ? (activeTab.textContent || '').trim()
                      : '';
                    // 检查是否有验证码输入框（使用特定class）
                    const hasCodeInput = document.querySelector(
                      '.ep-sms-input, input.ep-sms-input, input[placeholder*="验证码"], input[placeholder*="验证"]',
                    );
                    return {
                      activeTabText,
                      hasCodeInput: !!hasCodeInput,
                    };
                  });

                  this.logger.log(`Tab切换验证: ${JSON.stringify(switched)}`);

                  if (
                    switched.hasCodeInput ||
                    switched.activeTabText.includes('验证码')
                  ) {
                    this.logger.log('✅ 已成功切换到手机验证码登录tab');
                    tabClicked = true;
                    break;
                  } else {
                    this.logger.warn(
                      `Tab点击了但可能未切换成功，当前tab: ${switched.activeTabText}`,
                    );
                  }
                }
              }
            } catch (e) {
              // 继续尝试下一个选择器
            }
          }
        }

        if (!tabClicked) {
          // 尝试通过JavaScript查找并点击tab
          this.logger.log('尝试通过JavaScript查找tab...');
          try {
            const tabInfo = await page.evaluate(() => {
              // 优先查找用户提供的特定tab元素
              const epTabs = document.querySelectorAll(
                '.ep-tab_item, div.ep-tab_item',
              );
              for (const tab of epTabs) {
                const text = (tab.textContent || '').trim();
                if (text === '验证码登录' || text.includes('验证码登录')) {
                  try {
                    (tab as HTMLElement).click();
                    return {
                      found: true,
                      clicked: true,
                      candidates: [
                        {
                          text,
                          tag: tab.tagName,
                          className: tab.className,
                          type: 'ep-tab_item',
                        },
                      ],
                    };
                  } catch (e) {
                    // 继续
                  }
                }
              }

              // 如果ep-tab_item没找到，查找所有可能的tab元素
              const allElements = document.querySelectorAll('*');
              const candidates: Array<{
                text: string;
                tag: string;
                role: string;
                className: string;
              }> = [];

              for (const el of allElements) {
                const text = (el.textContent || '').trim();
                const role = el.getAttribute('role') || '';
                const className = el.className || '';
                const tag = el.tagName;

                // 优先匹配"验证码登录"（完整文本）
                if (text === '验证码登录' || text === '手机验证码登录') {
                  try {
                    (el as HTMLElement).click();
                    return {
                      found: true,
                      clicked: true,
                      candidates: [{ text, tag, role, className }],
                    };
                  } catch (e) {
                    // 继续
                  }
                }

                // 其次匹配包含"验证码"的元素
                if (
                  (text.includes('验证码登录') || text.includes('验证码')) &&
                  (role === 'tab' ||
                    className.includes('tab') ||
                    tag === 'BUTTON' ||
                    tag === 'A' ||
                    tag === 'DIV' ||
                    tag === 'SPAN')
                ) {
                  candidates.push({ text, tag, role, className });
                }
              }

              // 如果完整匹配失败，尝试点击第一个候选
              if (candidates.length > 0) {
                for (const candidate of candidates) {
                  // 重新查找元素并点击
                  const elements = document.querySelectorAll('*');
                  for (const el of elements) {
                    if ((el.textContent || '').trim() === candidate.text) {
                      try {
                        (el as HTMLElement).click();
                        return {
                          found: true,
                          clicked: true,
                          candidates: candidates.slice(0, 5),
                        };
                      } catch (e) {
                        // 继续
                      }
                    }
                  }
                }
              }

              return {
                found: candidates.length > 0,
                clicked: false,
                candidates: candidates.slice(0, 5),
              };
            });

            if (tabInfo.found && tabInfo.clicked) {
              this.logger.log('✅ 通过JavaScript已切换到手机验证码登录tab');
              this.logger.log(
                `找到的tab候选: ${JSON.stringify(tabInfo.candidates)}`,
              );
              tabClicked = true;

              // 等待tab切换完成
              await page.waitForTimeout(2000);

              // 验证切换是否成功
              const verified = await page.evaluate(() => {
                const activeTab = document.querySelector(
                  '[role="tab"][aria-selected="true"], [class*="active"][class*="tab"]',
                );
                const hasCodeInput = document.querySelector(
                  'input[placeholder*="验证码"], input[placeholder*="验证"]',
                );
                return {
                  activeTabText: activeTab
                    ? (activeTab.textContent || '').trim()
                    : '',
                  hasCodeInput: !!hasCodeInput,
                };
              });

              this.logger.log(`Tab切换验证: ${JSON.stringify(verified)}`);

              if (
                !verified.hasCodeInput &&
                !verified.activeTabText.includes('验证码')
              ) {
                this.logger.warn('⚠️ Tab点击了但可能未切换成功');
              }
            } else if (tabInfo.found) {
              this.logger.warn(
                `找到tab但点击失败，候选: ${JSON.stringify(tabInfo.candidates)}`,
              );
            }
          } catch (e) {
            this.logger.warn(`通过JavaScript切换tab失败: ${e}`);
          }
        }

        if (!tabClicked) {
          this.logger.warn('⚠️ 未找到验证码登录tab，尝试直接填写手机号');
          // 输出页面信息用于调试
          try {
            const pageInfo = await page.evaluate(() => {
              const tabs = Array.from(
                document.querySelectorAll(
                  '[role="tab"], [class*="tab"], button, a, div',
                ),
              );
              return {
                tabCount: tabs.length,
                tabTexts: tabs
                  .slice(0, 10)
                  .map((tab) => (tab.textContent || '').trim())
                  .filter(Boolean),
                url: window.location.href,
              };
            });
            this.logger.warn(
              `页面tab信息: ${JSON.stringify(pageInfo, null, 2)}`,
            );
          } catch (e) {
            // 忽略
          }
        } else {
          // 验证tab切换是否成功
          this.logger.log('验证tab切换是否成功...');
          try {
            const tabStatus = await page.evaluate(() => {
              // 检查是否有验证码输入框（说明在验证码登录tab中）
              const inputs = document.querySelectorAll('input');
              let hasCodeInput = false;
              let hasPhoneInput = false;

              for (const inp of inputs) {
                const placeholder = inp.placeholder || '';
                if (
                  placeholder.includes('验证码') ||
                  placeholder.includes('验证')
                ) {
                  hasCodeInput = true;
                }
                if (
                  placeholder.includes('手机号') ||
                  placeholder.includes('手机')
                ) {
                  hasPhoneInput = true;
                }
              }

              // 检查当前激活的tab
              const activeTab = document.querySelector(
                '[role="tab"][aria-selected="true"], [class*="tab"][class*="active"], [class*="active"][class*="tab"]',
              );
              const activeTabText = activeTab
                ? (activeTab.textContent || '').trim()
                : '';

              return {
                hasCodeInput,
                hasPhoneInput,
                activeTabText,
                url: window.location.href,
              };
            });

            this.logger.log(`Tab状态: ${JSON.stringify(tabStatus, null, 2)}`);

            if (
              !tabStatus.hasCodeInput &&
              tabStatus.activeTabText &&
              !tabStatus.activeTabText.includes('验证码')
            ) {
              this.logger.warn(
                '⚠️ Tab切换可能未成功，当前tab: ' + tabStatus.activeTabText,
              );
            }
          } catch (e) {
            this.logger.warn(`验证tab状态失败: ${e}`);
          }
        }

        // 填写手机号（先填写手机号，获取验证码按钮可能需要填写手机号后才显示）
        const phoneSelectors = [
          // 优先使用用户提供的特定选择器（加快查找速度）
          '#phone',
          'input#phone',
          'input.ep-input[id="phone"]',
          'input.ep-input[type="text"]',
          // 其他通用选择器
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
              this.logger.log(
                `✅ 已填写手机号: ${mobile} (使用选择器: ${selector})`,
              );
              phoneFilled = true;
              await page.waitForTimeout(200); // 减少等待时间
              break;
            }
          } catch (e) {
            // 继续
          }
        }

        if (!phoneFilled) {
          this.logger.error('❌ 未找到手机号输入框');
          // 输出页面信息用于调试
          try {
            const pageInfo = await page.evaluate(() => {
              const inputs = Array.from(document.querySelectorAll('input'));
              const tabs = Array.from(
                document.querySelectorAll('[role="tab"], [class*="tab"]'),
              );
              return {
                inputCount: inputs.length,
                inputTypes: inputs.map((inp) => ({
                  type: inp.type,
                  placeholder: inp.placeholder,
                  name: inp.name,
                  visible: inp.offsetParent !== null,
                })),
                tabCount: tabs.length,
                tabTexts: tabs
                  .map((tab) => (tab.textContent || '').trim())
                  .filter(Boolean),
                url: window.location.href,
              };
            });
            this.logger.error(`页面信息: ${JSON.stringify(pageInfo, null, 2)}`);
          } catch (e) {
            // 忽略
          }

          if (page) {
            try {
              await page.close();
            } catch (e) {
              // 忽略关闭错误
            }
          }
          return false;
        }

        // 填写手机号后，触发input事件，确保页面状态更新
        // 有些页面的获取验证码按钮需要填写手机号并触发事件后才显示
        this.logger.log('触发手机号输入事件，确保页面状态更新...');
        try {
          await page.evaluate(() => {
            const phoneInputs = document.querySelectorAll(
              '#phone, input#phone, input.ep-input[id="phone"], input[type="tel"], input[placeholder*="手机"], input[placeholder*="手机号"]',
            );
            for (const inp of phoneInputs) {
              if ((inp as HTMLInputElement).value) {
                (inp as HTMLInputElement).dispatchEvent(
                  new Event('input', { bubbles: true }),
                );
                (inp as HTMLInputElement).dispatchEvent(
                  new Event('change', { bubbles: true }),
                );
                (inp as HTMLInputElement).dispatchEvent(
                  new Event('blur', { bubbles: true }),
                );
              }
            }
          });
        } catch (e) {
          this.logger.warn(`触发输入事件失败: ${e}`);
        }

        // 等待一下让获取验证码按钮出现
        this.logger.log('等待获取验证码按钮出现...');
        await page.waitForTimeout(1500); // 减少等待时间

        // 验证tab是否在验证码登录模式
        try {
          const tabInfo = await page.evaluate(() => {
            // 检查是否有验证码输入框（说明在验证码登录模式）
            const codeInputs = document.querySelectorAll(
              '.ep-sms-input, input.ep-sms-input, input[placeholder*="验证码"], input[placeholder*="验证"]',
            );
            const phoneInputs = document.querySelectorAll(
              '#phone, input#phone, input[placeholder*="手机"], input[placeholder*="手机号"]',
            );

            // 检查当前激活的tab（使用用户提供的特定选择器）
            const activeTab = document.querySelector(
              '.ep-tab_item.active, div.ep-tab_item.active, [role="tab"][aria-selected="true"], [class*="tab"][class*="active"]',
            );
            const activeTabText = activeTab
              ? (activeTab.textContent || '').trim()
              : '';

            // 检查所有按钮
            const allButtons = Array.from(
              document.querySelectorAll(
                'button, a, span, div, [role="button"]',
              ),
            );
            const buttonTexts = allButtons
              .map((btn) => (btn.textContent || '').trim())
              .filter(Boolean);

            return {
              hasCodeInput: codeInputs.length > 0,
              hasPhoneInput: phoneInputs.length > 0,
              activeTabText,
              buttonCount: allButtons.length,
              buttonTexts: buttonTexts.slice(0, 10),
              url: window.location.href,
            };
          });

          this.logger.log(`页面状态: ${JSON.stringify(tabInfo, null, 2)}`);

          if (!tabInfo.hasCodeInput) {
            this.logger.warn(
              '⚠️ 未检测到验证码输入框，可能未切换到验证码登录tab',
            );
            this.logger.warn(`当前激活tab: ${tabInfo.activeTabText || '未知'}`);

            // 尝试重新切换tab
            this.logger.log('尝试重新切换到验证码登录tab...');
            // 重新尝试切换tab
            const retryTabSelectors = [
              'text=验证码登录',
              'text=手机验证码登录',
              '[role="tab"]:has-text("验证码")',
            ];

            for (const selector of retryTabSelectors) {
              try {
                const element = await page.$(selector);
                if (element && (await element.isVisible())) {
                  await element.click();
                  this.logger.log('✅ 重新切换到验证码登录tab');
                  await page.waitForTimeout(2000);
                  break;
                }
              } catch (e) {
                // 继续
              }
            }
          }
        } catch (e) {
          this.logger.warn(`验证tab状态失败: ${e}`);
        }

        const codeButtonSelectors = [
          // 优先使用用户提供的特定选择器 - timer-button类的div元素
          'div.timer-button:has-text("获取验证码")',
          'div[class*="timer-button"]:has-text("获取验证码")',
          '.timer-button:has-text("获取验证码")',
          '[class*="timer-button"]:has-text("获取验证码")',
          'div.timer-button',
          '[class*="timer-button"]',
          // 其他通用选择器
          'div:has-text("获取验证码")',
          'button:has-text("获取验证码")',
          'button:has-text("发送验证码")',
          'button:has-text("获取")',
          'button:has-text("验证码")',
          '[class*="send-code"]',
          '[class*="get-code"]',
          '[class*="sendCode"]',
          '[class*="getCode"]',
          'button[type="button"]:has-text("验证码")',
          'button[type="button"]:has-text("获取")',
        ];

        let codeSent = false;
        for (const selector of codeButtonSelectors) {
          try {
            const codeButton = await page.$(selector);
            if (codeButton) {
              const isVisible = await codeButton.isVisible();

              // 对于div元素（如timer-button），isDisabled()可能不适用，所以只检查可见性
              const isDiv =
                (await codeButton.evaluate((el) => el.tagName)) === 'DIV';
              let isDisabled = false;
              if (!isDiv) {
                try {
                  isDisabled = await codeButton.isDisabled();
                } catch (e) {
                  // div元素可能不支持isDisabled，忽略错误
                }
              }

              if (isVisible && !isDisabled) {
                this.logger.log(`尝试点击按钮，选择器: ${selector}`);
                await codeButton.click();
                this.logger.log('✅ 已点击获取验证码按钮');
                codeSent = true;
                await page.waitForTimeout(2000);
                break;
              } else {
                this.logger.debug(
                  `按钮存在但不可用: visible=${isVisible}, disabled=${isDisabled}, isDiv=${isDiv}`,
                );
              }
            }
          } catch (e) {
            this.logger.debug(`选择器 ${selector} 失败: ${e}`);
            // 继续
          }
        }

        // 如果通过选择器找不到，尝试通过JavaScript查找所有可点击元素
        if (!codeSent) {
          this.logger.log('尝试通过JavaScript查找获取验证码按钮...');
          try {
            const buttonInfo = await page.evaluate(() => {
              // 优先查找timer-button类的元素（用户提供的特定按钮）
              const timerButtons = document.querySelectorAll(
                '.timer-button, [class*="timer-button"], div.timer-button',
              );
              for (const el of timerButtons) {
                const text = (el.textContent || '').trim();
                // 精确匹配"获取验证码"文本
                if (text === '获取验证码' || text.includes('获取验证码')) {
                  const style = window.getComputedStyle(el);
                  const isVisible =
                    style.display !== 'none' &&
                    style.visibility !== 'hidden' &&
                    style.opacity !== '0';

                  if (isVisible) {
                    try {
                      // 直接点击timer-button元素
                      (el as HTMLElement).click();
                      return {
                        found: true,
                        clicked: true,
                        candidates: [
                          {
                            text,
                            tag: el.tagName,
                            className: el.className,
                            type: 'timer-button',
                          },
                        ],
                      };
                    } catch (e) {
                      // 如果直接点击失败，尝试触发事件
                      try {
                        const event = new MouseEvent('click', {
                          bubbles: true,
                          cancelable: true,
                        });
                        el.dispatchEvent(event);
                        return {
                          found: true,
                          clicked: true,
                          candidates: [
                            {
                              text,
                              tag: el.tagName,
                              className: el.className,
                              type: 'timer-button',
                            },
                          ],
                        };
                      } catch (e2) {
                        // 继续
                      }
                    }
                  }
                }
              }

              // 如果timer-button没找到，查找所有可能的按钮元素（button, a, span, div等）
              const allClickableElements = document.querySelectorAll(
                'button, a, span, div, [role="button"]',
              );
              const candidates: Array<{
                text: string;
                tag: string;
                disabled: boolean;
                visible: boolean;
                className: string;
              }> = [];

              for (const el of allClickableElements) {
                const text = (el.textContent || '').trim();
                const tag = el.tagName;
                const className = el.className || '';

                // 检查是否是按钮或可点击元素
                const isButton =
                  tag === 'BUTTON' ||
                  tag === 'A' ||
                  el.getAttribute('role') === 'button';
                const isDisabled =
                  (el as HTMLButtonElement).disabled ||
                  el.getAttribute('disabled') !== null;
                const style = window.getComputedStyle(el);
                const isVisible =
                  style.display !== 'none' &&
                  style.visibility !== 'hidden' &&
                  style.opacity !== '0';

                // 检查文本是否包含验证码相关关键词，优先匹配timer-button类
                if (
                  (className.includes('timer-button') ||
                    text.includes('获取验证码') ||
                    text.includes('发送验证码') ||
                    text.includes('获取') ||
                    text.includes('验证码') ||
                    className.includes('send') ||
                    className.includes('code') ||
                    className.includes('get')) &&
                  !text.includes('登录') // 排除登录按钮
                ) {
                  candidates.push({
                    text,
                    tag,
                    disabled: isDisabled,
                    visible: isVisible,
                    className,
                  });

                  // 优先点击timer-button类的元素
                  if (
                    className.includes('timer-button') &&
                    !isDisabled &&
                    isVisible
                  ) {
                    try {
                      (el as HTMLElement).click();
                      return {
                        found: true,
                        clicked: true,
                        candidates: candidates.slice(0, 10),
                      };
                    } catch (e) {
                      // 继续
                    }
                  }

                  // 尝试点击其他符合条件的元素
                  if (!isDisabled && isVisible) {
                    try {
                      (el as HTMLElement).click();
                      return {
                        found: true,
                        clicked: true,
                        candidates: candidates.slice(0, 10),
                      };
                    } catch (e) {
                      // 继续
                    }
                  }
                }
              }

              return {
                found: candidates.length > 0,
                clicked: false,
                candidates: candidates.slice(0, 10),
              };
            });

            if (buttonInfo.found && buttonInfo.clicked) {
              this.logger.log(
                '✅ 通过JavaScript已点击获取验证码按钮（timer-button）',
              );
              this.logger.log(
                `找到的按钮候选: ${JSON.stringify(buttonInfo.candidates, null, 2)}`,
              );
              codeSent = true;
              await page.waitForTimeout(2000);
            } else if (buttonInfo.found) {
              this.logger.warn(
                `找到timer-button按钮但点击失败，候选: ${JSON.stringify(buttonInfo.candidates, null, 2)}`,
              );
              // 尝试强制点击第一个候选
              if (buttonInfo.candidates.length > 0) {
                this.logger.log('尝试强制点击timer-button按钮...');
                try {
                  const clicked = await page.evaluate(() => {
                    const timerButtons = document.querySelectorAll(
                      '.timer-button, [class*="timer-button"], div.timer-button',
                    );
                    for (const el of timerButtons) {
                      const text = (el.textContent || '').trim();
                      if (
                        text === '获取验证码' ||
                        text.includes('获取验证码')
                      ) {
                        // 尝试多种点击方式
                        try {
                          (el as HTMLElement).click();
                          return true;
                        } catch (e) {
                          try {
                            const event = new MouseEvent('click', {
                              bubbles: true,
                              cancelable: true,
                            });
                            el.dispatchEvent(event);
                            return true;
                          } catch (e2) {
                            // 继续
                          }
                        }
                      }
                    }
                    return false;
                  });
                  if (clicked) {
                    this.logger.log('✅ 强制点击timer-button按钮成功');
                    codeSent = true;
                    await page.waitForTimeout(2000);
                  }
                } catch (e) {
                  this.logger.warn(`强制点击timer-button失败: ${e}`);
                }
              }
            }
          } catch (e) {
            this.logger.warn(`通过JavaScript查找按钮失败: ${e}`);
          }
        }

        if (!codeSent) {
          this.logger.error('❌ 未找到获取验证码按钮或按钮不可用');
          // 输出详细的页面信息用于调试
          try {
            const pageInfo = await page.evaluate(() => {
              const buttons = Array.from(
                document.querySelectorAll(
                  'button, a, span, div, [role="button"]',
                ),
              );
              const inputs = Array.from(document.querySelectorAll('input'));
              const tabs = Array.from(
                document.querySelectorAll('[role="tab"], [class*="tab"]'),
              );

              return {
                buttonCount: buttons.length,
                buttonTexts: buttons
                  .map((btn) => {
                    const text = (btn.textContent || '').trim();
                    const style = window.getComputedStyle(btn);
                    return {
                      text,
                      visible:
                        style.display !== 'none' &&
                        style.visibility !== 'hidden',
                      disabled:
                        (btn as HTMLButtonElement).disabled ||
                        btn.getAttribute('disabled') !== null,
                    };
                  })
                  .filter((b) => b.text)
                  .slice(0, 10),
                inputCount: inputs.length,
                inputInfo: inputs.map((inp) => ({
                  type: inp.type,
                  placeholder: inp.placeholder,
                  name: inp.name,
                  value: (inp as HTMLInputElement).value,
                  visible: inp.offsetParent !== null,
                })),
                tabCount: tabs.length,
                tabTexts: tabs
                  .map((tab) => (tab.textContent || '').trim())
                  .filter(Boolean),
                activeTab:
                  document
                    .querySelector(
                      '[role="tab"][aria-selected="true"], [class*="active"][class*="tab"]',
                    )
                    ?.textContent?.trim() || '未知',
                url: window.location.href,
              };
            });
            this.logger.error(
              `详细页面信息: ${JSON.stringify(pageInfo, null, 2)}`,
            );

            // 如果只有登录按钮，说明可能还在账号登录tab
            if (
              pageInfo.buttonTexts.length === 1 &&
              pageInfo.buttonTexts[0].text === '登录'
            ) {
              this.logger.error(
                '❌ 检测到只有登录按钮，可能未成功切换到验证码登录tab',
              );
              this.logger.error(`当前激活tab: ${pageInfo.activeTab}`);
              this.logger.error(
                '建议：检查tab切换逻辑，确保成功切换到"验证码登录"tab',
              );
            }
          } catch (e) {
            this.logger.error(`获取页面信息失败: ${e}`);
          }

          if (page) {
            try {
              await page.close();
            } catch (e) {
              // 忽略关闭错误
            }
          }
          return false;
        }

        // 检查是否有错误提示
        await page.waitForTimeout(1000);
        const errorText = await page.evaluate(() => {
          const errorElements = document.querySelectorAll(
            '[class*="error"], [class*="fail"], [class*="message"]',
          );
          for (const el of errorElements) {
            const text = el.textContent || '';
            if (
              text.includes('错误') ||
              text.includes('失败') ||
              text.includes('频繁') ||
              text.includes('限制')
            ) {
              return text;
            }
          }
          return null;
        });

        if (errorText) {
          this.logger.warn(`⚠️ 可能存在问题: ${errorText}`);
        } else {
          this.logger.log('✅ 验证码发送成功，请查收短信');
        }

        if (page) {
          try {
            await page.close();
          } catch (e) {
            // 忽略关闭错误
          }
        }
        return true;
      } catch (error: any) {
        this.logger.error(`发送验证码失败: ${error.message}`);
        if (page) {
          try {
            await page.close();
          } catch (e) {
            // 忽略关闭错误
          }
        }
        return false;
      } finally {
        // 释放锁（内层try的finally）
        this.isSendingCode = false;
      }
    } finally {
      // 确保锁被释放（外层try的finally，防止外层try出错时锁未释放）
      this.isSendingCode = false;
    }
  }

  /**
   * 使用短信验证码登录
   * @param mobile 手机号
   * @param code 验证码
   */
  async loginWithSMS(mobile: string, code: string): Promise<boolean> {
    // 确保上下文有效
    await this.ensureContext();

    if (!this.context) {
      this.logger.error('❌ 无法初始化浏览器上下文');
      return false;
    }

    let page: Page | null = null;
    try {
      page = await this.context.newPage();
      this.logger.log(`正在使用验证码登录，手机号: ${mobile}`);

      // 强制访问登录页面（使用正确的登录URL）
      const loginUrl = 'https://waimaie.meituan.com/new_fe/login_gw#/login';
      await page.goto(loginUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });

      // 清除Cookie，强制跳转到登录页
      await this.context!.clearCookies();
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(2000);

      // 确保在正确的登录页
      const currentUrl = page.url();
      if (!currentUrl.includes('/login')) {
        await page.goto(loginUrl, {
          waitUntil: 'domcontentloaded',
          timeout: 30000,
        });
        await page.waitForTimeout(2000);
      }

      // 等待页面完全加载
      await page.waitForTimeout(2000);

      // 切换到手机验证码登录tab
      this.logger.log('正在切换到手机验证码登录tab...');

      // 先尝试等待tab元素出现
      try {
        await page.waitForSelector(
          '[role="tab"], [class*="tab"], button, a, div',
          {
            timeout: 5000,
          },
        );
      } catch (e) {
        this.logger.warn('未找到tab元素，继续尝试...');
      }

      const tabSelectors = [
        'text=手机验证码登录',
        'text=验证码登录',
        'text=短信登录',
        '[role="tab"]:has-text("验证码")',
        '[role="tab"]:has-text("短信")',
        '[role="tab"]:has-text("手机")',
        'div[class*="tab"]:has-text("验证码")',
        'div[class*="tab"]:has-text("短信")',
        'div[class*="tab"]:has-text("手机")',
        'button[class*="tab"]:has-text("验证码")',
        'button[class*="tab"]:has-text("短信")',
        'a[class*="tab"]:has-text("验证码")',
        'a[class*="tab"]:has-text("短信")',
        'span:has-text("验证码登录")',
        'span:has-text("手机验证码登录")',
      ];

      let tabClicked = false;
      for (const selector of tabSelectors) {
        try {
          const element = await page.$(selector);
          if (element) {
            const isVisible = await element.isVisible();
            if (isVisible) {
              await element.click();
              this.logger.log(
                `✅ 已切换到手机验证码登录tab (使用选择器: ${selector})`,
              );
              tabClicked = true;
              await page.waitForTimeout(2000);
              break;
            }
          }
        } catch (e) {
          // 继续
        }
      }

      if (!tabClicked) {
        // 尝试通过JavaScript查找并点击tab
        this.logger.log('尝试通过JavaScript查找tab...');
        try {
          const tabInfo = await page.evaluate(() => {
            const allElements = document.querySelectorAll('*');
            const candidates: Array<{
              text: string;
              tag: string;
              role: string;
              className: string;
            }> = [];

            for (const el of allElements) {
              const text = (el.textContent || '').trim();
              const role = el.getAttribute('role') || '';
              const className = el.className || '';
              const tag = el.tagName;

              if (
                (text.includes('验证码') ||
                  text.includes('短信') ||
                  text.includes('手机验证码')) &&
                (role === 'tab' ||
                  className.includes('tab') ||
                  tag === 'BUTTON' ||
                  tag === 'A' ||
                  tag === 'DIV' ||
                  tag === 'SPAN')
              ) {
                candidates.push({ text, tag, role, className });
                try {
                  (el as HTMLElement).click();
                  return {
                    found: true,
                    clicked: true,
                    candidates: candidates.slice(0, 5),
                  };
                } catch (e) {
                  // 继续
                }
              }
            }

            return {
              found: candidates.length > 0,
              clicked: false,
              candidates: candidates.slice(0, 5),
            };
          });

          if (tabInfo.found && tabInfo.clicked) {
            this.logger.log('✅ 通过JavaScript已切换到手机验证码登录tab');
            tabClicked = true;
            await page.waitForTimeout(2000);
          }
        } catch (e) {
          this.logger.warn(`通过JavaScript切换tab失败: ${e}`);
        }
      }

      if (!tabClicked) {
        this.logger.warn('⚠️ 未找到验证码登录tab，尝试继续...');
      }

      // 填写手机号
      this.logger.log(`正在填写手机号: ${mobile}...`);
      const phoneSelectors = [
        // 优先使用用户提供的特定选择器（加快查找速度）
        '#phone',
        'input#phone',
        'input.ep-input[id="phone"]',
        'input.ep-input[type="text"]',
        // 其他通用选择器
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
            this.logger.log(
              `✅ 已填写手机号: ${mobile} (使用选择器: ${selector})`,
            );
            phoneFilled = true;
            await page.waitForTimeout(200); // 减少等待时间
            break;
          }
        } catch (e) {
          // 继续
        }
      }

      if (!phoneFilled) {
        this.logger.error('❌ 未找到手机号输入框');
        if (page) {
          try {
            await page.close();
          } catch (e) {
            // 忽略关闭错误
          }
        }
        return false;
      }

      // 填写验证码
      this.logger.log(`正在填写验证码: ${code}...`);
      const codeSelectors = [
        // 优先使用用户提供的特定选择器（加快查找速度）
        '.ep-sms-input',
        'input.ep-sms-input',
        'input.ep-input.ep-sms-input',
        'input[class*="ep-sms-input"]',
        // 其他通用选择器
        'input[placeholder*="验证码"]',
        'input[placeholder*="验证"]',
        'input[placeholder*="请输入验证码"]',
        'input[name*="code"]',
        'input[name*="verify"]',
        'input[name*="verificationCode"]',
      ];

      let codeFilled = false;
      for (const selector of codeSelectors) {
        try {
          const codeInput = await page.$(selector);
          if (codeInput && (await codeInput.isVisible())) {
            await codeInput.fill('');
            await codeInput.fill(code);
            this.logger.log(`✅ 已填写验证码 (使用选择器: ${selector})`);
            codeFilled = true;
            await page.waitForTimeout(200); // 减少等待时间
            break;
          }
        } catch (e) {
          // 继续
        }
      }

      // 如果通过选择器找不到，尝试通过JavaScript查找（使用用户提供的特定选择器）
      if (!codeFilled) {
        this.logger.log('尝试通过JavaScript查找验证码输入框...');
        try {
          const inputFound = await page.evaluate((codeValue) => {
            // 优先使用用户提供的特定选择器
            const smsInput = document.querySelector(
              '.ep-sms-input, input.ep-sms-input, input.ep-input.ep-sms-input',
            );
            if (smsInput) {
              (smsInput as HTMLInputElement).value = codeValue;
              (smsInput as HTMLInputElement).dispatchEvent(
                new Event('input', { bubbles: true }),
              );
              (smsInput as HTMLInputElement).dispatchEvent(
                new Event('change', { bubbles: true }),
              );
              return true;
            }

            // 如果特定选择器没找到，查找所有输入框
            const inputs = document.querySelectorAll('input');
            for (const inp of inputs) {
              const placeholder = inp.placeholder || '';
              const name = inp.name || '';
              const className = inp.className || '';
              if (
                className.includes('ep-sms-input') ||
                placeholder.includes('验证码') ||
                placeholder.includes('验证') ||
                name.includes('code') ||
                name.includes('verify')
              ) {
                (inp as HTMLInputElement).value = codeValue;
                (inp as HTMLInputElement).dispatchEvent(
                  new Event('input', { bubbles: true }),
                );
                (inp as HTMLInputElement).dispatchEvent(
                  new Event('change', { bubbles: true }),
                );
                return true;
              }
            }
            return false;
          }, code);

          if (inputFound) {
            this.logger.log('✅ 通过JavaScript已填写验证码');
            codeFilled = true;
            await page.waitForTimeout(200); // 减少等待时间
          }
        } catch (e) {
          this.logger.warn(`通过JavaScript填写验证码失败: ${e}`);
        }
      }

      if (!codeFilled) {
        this.logger.error('❌ 未找到验证码输入框');
        if (page) {
          try {
            await page.close();
          } catch (e) {
            // 忽略关闭错误
          }
        }
        return false;
      }

      // 勾选协议复选框（必须勾选才能登录）
      this.logger.log('正在勾选协议复选框...');
      const agreementSelectors = [
        // 优先使用用户提供的特定选择器（加快查找速度）
        '#checkbox',
        'input#checkbox',
        'input.selectChecked',
        'input[class="selectChecked"]',
        'input[class*="selectChecked"]',
        'input[value="second_checkbox"]',
        'input[type="checkbox"][id="checkbox"]',
        'input[type="checkbox"].selectChecked',
        // 其他通用选择器
        'input[type="checkbox"]:not(:checked)',
        'input[type="checkbox"]',
        '[class*="checkbox"]',
        '[class*="agree"]',
      ];

      let agreementChecked = false;
      for (const selector of agreementSelectors) {
        try {
          const checkbox = await page.$(selector);
          if (checkbox) {
            const isChecked = await checkbox.isChecked();
            if (!isChecked) {
              await checkbox.click();
              this.logger.log(`✅ 已勾选协议复选框 (使用选择器: ${selector})`);
              agreementChecked = true;
              await page.waitForTimeout(300); // 减少等待时间
              break;
            } else {
              this.logger.log(`✅ 协议复选框已勾选 (使用选择器: ${selector})`);
              agreementChecked = true;
              break;
            }
          }
        } catch (e) {
          // 继续尝试下一个选择器
        }
      }

      // 如果通过选择器找不到，尝试通过JavaScript查找（使用用户提供的特定选择器）
      if (!agreementChecked) {
        this.logger.log('尝试通过JavaScript查找协议复选框...');
        try {
          const checkboxFound = await page.evaluate(() => {
            // 优先使用用户提供的特定选择器
            const specificCheckbox = document.querySelector(
              '#checkbox, input#checkbox, input.selectChecked, input[class="selectChecked"], input[value="second_checkbox"]',
            );
            if (
              specificCheckbox &&
              !(specificCheckbox as HTMLInputElement).checked
            ) {
              (specificCheckbox as HTMLInputElement).click();
              return true;
            }

            // 如果特定选择器没找到，查找所有复选框
            const checkboxes = document.querySelectorAll(
              'input[type="checkbox"]',
            );
            for (const checkbox of checkboxes) {
              if (!(checkbox as HTMLInputElement).checked) {
                (checkbox as HTMLInputElement).click();
                return true;
              }
            }
            return false;
          });

          if (checkboxFound) {
            this.logger.log('✅ 通过JavaScript已勾选协议复选框');
            agreementChecked = true;
            await page.waitForTimeout(300); // 减少等待时间
          }
        } catch (e) {
          this.logger.warn(`通过JavaScript勾选协议失败: ${e}`);
        }
      }

      if (!agreementChecked) {
        this.logger.warn('⚠️ 未找到协议复选框，尝试继续登录...');
      }

      // 等待一下确保表单状态更新
      await page.waitForTimeout(500); // 减少等待时间

      // 点击登录按钮
      this.logger.log('正在点击登录按钮...');
      const loginButtonSelectors = [
        // 优先使用用户提供的特定选择器（加快查找速度）
        '.ep-login_btn',
        'button.ep-login_btn',
        'button.ep-login_btn.ep_button',
        'button[class*="ep-login_btn"]',
        'button[type="submit"].ep-login_btn',
        // 其他通用选择器
        'button:has-text("登录")',
        'button[type="submit"]',
        'button:has-text("立即登录")',
        'button[class*="login"]',
        'button[class*="submit"]',
      ];

      let loginClicked = false;
      for (const selector of loginButtonSelectors) {
        try {
          const loginButton = await page.$(selector);
          if (loginButton) {
            const isVisible = await loginButton.isVisible();
            const isDisabled = await loginButton.isDisabled();

            if (isVisible && !isDisabled) {
              await loginButton.click();
              this.logger.log(`✅ 已点击登录按钮 (使用选择器: ${selector})`);
              loginClicked = true;
              await page.waitForTimeout(500); // 减少等待时间
              break;
            }
          }
        } catch (e) {
          // 继续
        }
      }

      // 如果通过选择器找不到，尝试通过JavaScript查找（使用用户提供的特定选择器）
      if (!loginClicked) {
        this.logger.log('尝试通过JavaScript查找登录按钮...');
        try {
          const buttonFound = await page.evaluate(() => {
            // 优先使用用户提供的特定选择器
            const loginBtn = document.querySelector(
              '.ep-login_btn, button.ep-login_btn, button.ep-login_btn.ep_button',
            );
            if (loginBtn && !(loginBtn as HTMLButtonElement).disabled) {
              (loginBtn as HTMLElement).click();
              return true;
            }

            // 如果特定选择器没找到，查找所有按钮
            const buttons = document.querySelectorAll('button');
            for (const btn of buttons) {
              const text = (btn.textContent || '').trim();
              const className = btn.className || '';
              if (
                className.includes('ep-login_btn') ||
                text === '登录' ||
                text.includes('登录')
              ) {
                if (!(btn as HTMLButtonElement).disabled) {
                  (btn as HTMLButtonElement).click();
                  return true;
                }
              }
            }
            return false;
          });

          if (buttonFound) {
            this.logger.log('✅ 通过JavaScript已点击登录按钮');
            loginClicked = true;
            await page.waitForTimeout(500); // 减少等待时间
          }
        } catch (e) {
          this.logger.warn(`通过JavaScript查找登录按钮失败: ${e}`);
        }
      }

      if (!loginClicked) {
        this.logger.error('❌ 未找到登录按钮或按钮不可用');
        if (page) {
          try {
            await page.close();
          } catch (e) {
            // 忽略关闭错误
          }
        }
        return false;
      }

      // 等待登录完成
      try {
        await page.waitForFunction(
          () => {
            const cookies = document.cookie;
            const url = window.location.href;
            const hasLoginCookie =
              cookies.includes('token') ||
              cookies.includes('JSESSIONID') ||
              cookies.includes('wpush_server_ticket_id');
            const notInLoginPage =
              !url.includes('/login') && !url.includes('sso');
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
        if (page) {
          try {
            await page.close();
          } catch (e) {
            // 忽略关闭错误
          }
        }
        return false;
      }

      // 最终验证登录状态
      const loginSuccess = await this.checkLoginStatus(page);
      if (loginSuccess) {
        this.logger.log('✅ 验证码登录成功！');
      } else {
        this.logger.error('❌ 登录验证失败');
      }

      if (page) {
        try {
          await page.close();
        } catch (e) {
          // 忽略关闭错误
        }
      }
      return loginSuccess;
    } catch (error: any) {
      this.logger.error(`验证码登录失败: ${error.message}`);
      if (page) {
        try {
          await page.close();
        } catch (e) {
          // 忽略关闭错误
        }
      }
      return false;
    }
  }

  /**
   * 退出登录，清除所有登录状态
   */
  async logout(): Promise<boolean> {
    try {
      this.logger.log('正在退出美团登录状态...');

      // 如果浏览器上下文存在，清除所有Cookie和存储
      if (this.context) {
        // 清除所有Cookie
        await this.context.clearCookies();
        this.logger.log('✅ 已清除所有Cookie');

        // 打开一个新页面来清除localStorage和sessionStorage
        let logoutPage: Page | null = null;
        try {
          logoutPage = await this.context.newPage();
          // 访问登录页面
          await logoutPage.goto(
            'https://waimaie.meituan.com/new_fe/login_gw#/login',
            {
              waitUntil: 'domcontentloaded',
              timeout: 10000,
            },
          );

          // 清除localStorage和sessionStorage
          await logoutPage.evaluate(() => {
            localStorage.clear();
            sessionStorage.clear();
          });
          this.logger.log('✅ 已清除localStorage和sessionStorage');

          // 确保关闭页面
          if (logoutPage) {
            try {
              await logoutPage.close();
            } catch (e) {
              this.logger.warn(`关闭logout页面失败: ${e}`);
            }
          }
        } catch (e) {
          this.logger.warn(`清除存储失败: ${e}`);
          // 确保页面被关闭
          if (logoutPage) {
            try {
              await logoutPage.close();
            } catch (e2) {
              // 忽略关闭错误
            }
          }
        }
      }

      // 不关闭浏览器上下文（保持浏览器打开，避免反复创建）
      // 如果使用持久化上下文，关闭后下次会自动重新创建
      // 这里只清除状态，不关闭上下文，避免login方法中反复创建

      this.logger.log('✅ 退出登录完成');
      return true;
    } catch (error: any) {
      this.logger.error(`❌ 退出登录失败: ${error.message}`);
      return false;
    }
  }

  /**
   * 登录到美团商家后台
   * @param username 用户名（可选，不提供则使用扫码登录）
   * @param password 密码（可选）
   */
  async login(username?: string, password?: string): Promise<boolean> {
    // 并发锁：防止多个登录请求同时执行
    if (this.isLoggingIn) {
      this.logger.warn('登录操作正在进行中，请稍候...');
      return false;
    }

    this.isLoggingIn = true;
    let page: Page | null = null;

    try {
      // 确保浏览器上下文存在
      if (!this.context) {
        this.logger.log('浏览器未初始化，正在启动...');
        await this.initBrowser(false);
      }

      // 检查上下文是否有效
      try {
        page = await this.context!.newPage();
      } catch (error: any) {
        this.logger.warn(
          `浏览器上下文已失效: ${error.message}，正在重新初始化...`,
        );
        this.context = null;
        await this.initBrowser(false);
        page = await this.context!.newPage();
      }

      this.logger.log('访问美团登录页面...');

      // 强制访问登录页面（使用正确的登录URL）
      const loginUrl = 'https://waimaie.meituan.com/new_fe/login_gw#/login';

      // 清除Cookie和存储（在导航前清除，避免重复导航）
      await this.context!.clearCookies();

      await page.goto(loginUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });

      // 清除localStorage和sessionStorage
      await page.evaluate(() => {
        localStorage.clear();
        sessionStorage.clear();
      });

      await page.waitForTimeout(2000); // 等待页面加载

      this.logger.log(`📍 当前URL: ${page.url()}`);

      // 如果提供了用户名和密码，尝试账号密码登录
      if (username && password) {
        this.logger.log('尝试使用账号密码登录...');

        // 等待页面加载完成
        await page.waitForTimeout(1000);

        // 切换到账号登录tab（使用用户提供的特定选择器）
        this.logger.log('正在切换到账号登录tab...');
        try {
          // 优先使用用户提供的特定选择器：第一个ep-tab_item
          const accountTabClicked = await page.evaluate(() => {
            const epTabs = document.querySelectorAll(
              '.ep-tab_item, div.ep-tab_item',
            );
            if (epTabs.length > 0) {
              const firstTab = epTabs[0];
              const text = (firstTab.textContent || '').trim();
              // 检查是否是账号登录tab（第一个tab）
              if (
                text === '账号登录' ||
                text.includes('账号登录') ||
                epTabs.length === 1
              ) {
                try {
                  (firstTab as HTMLElement).click();
                  return true;
                } catch (e) {
                  return false;
                }
              }
            }
            return false;
          });

          if (accountTabClicked) {
            this.logger.log('✅ 已切换到账号登录tab');
            await page.waitForTimeout(500);
          } else {
            // 尝试使用选择器方式
            const accountTabSelectors = [
              'div.ep-tab_item:first-child',
              '.ep-tab_item:first-child',
              'div.ep-tab_item:has-text("账号登录")',
              '.ep-tab_item:has-text("账号登录")',
            ];

            for (const selector of accountTabSelectors) {
              try {
                const tab = await page.$(selector);
                if (tab && (await tab.isVisible())) {
                  await tab.click();
                  this.logger.log(
                    `✅ 已切换到账号登录tab (使用选择器: ${selector})`,
                  );
                  await page.waitForTimeout(500);
                  break;
                }
              } catch (e) {
                // 继续
              }
            }
          }
        } catch (e) {
          this.logger.warn(`切换账号登录tab失败: ${e}，继续尝试登录...`);
        }

        // 填写账号（使用用户提供的特定选择器）
        this.logger.log(`正在填写账号: ${username}...`);
        try {
          const accountInput = await page.$(
            '#login, input#login, input.ep-input[id="login"]',
          );
          if (accountInput && (await accountInput.isVisible())) {
            await accountInput.fill('');
            await accountInput.fill(username);
            this.logger.log(`✅ 已填写账号: ${username}`);
            await page.waitForTimeout(200);
          } else {
            // 备用选择器
            await page.fill(
              'input[placeholder*="账号"], input[placeholder*="手机号"]',
              username,
            );
            this.logger.log(`✅ 已填写账号（使用备用选择器）: ${username}`);
            await page.waitForTimeout(200);
          }
        } catch (error: any) {
          this.logger.error(`填写账号失败: ${error.message}`);
          throw error;
        }

        // 填写密码（使用用户提供的特定选择器）
        this.logger.log('正在填写密码...');
        try {
          const passwordInput = await page.$(
            '#password, input#password, input.ep-input[id="password"]',
          );
          if (passwordInput && (await passwordInput.isVisible())) {
            await passwordInput.fill('');
            await passwordInput.fill(password);
            this.logger.log('✅ 已填写密码');
            await page.waitForTimeout(200);
          } else {
            // 备用选择器
            await page.fill('input[type="password"]', password);
            this.logger.log('✅ 已填写密码（使用备用选择器）');
            await page.waitForTimeout(200);
          }
        } catch (error: any) {
          this.logger.error(`填写密码失败: ${error.message}`);
          throw error;
        }

        // 勾选协议复选框（使用用户提供的特定选择器）
        this.logger.log('正在勾选协议复选框...');
        const agreementSelectors = [
          // 优先使用用户提供的特定选择器（加快查找速度）
          '#checkbox',
          'input#checkbox',
          'input.selectChecked',
          'input[class="selectChecked"]',
          'input[class*="selectChecked"]',
          'input[value="second_checkbox"]',
          'input[type="checkbox"][id="checkbox"]',
          'input[type="checkbox"].selectChecked',
          // 其他通用选择器
          'input[type="checkbox"]:not(:checked)',
          'input[type="checkbox"]',
          '[class*="checkbox"]',
          '[class*="agree"]',
        ];

        let agreementChecked = false;
        for (const selector of agreementSelectors) {
          try {
            const checkbox = await page.$(selector);
            if (checkbox) {
              const isVisible = await checkbox.isVisible();
              if (isVisible) {
                const isChecked = await checkbox.isChecked();
                if (!isChecked) {
                  await checkbox.click();
                  this.logger.log(
                    `✅ 已勾选协议复选框 (使用选择器: ${selector})`,
                  );
                  agreementChecked = true;
                  await page.waitForTimeout(200);
                  break;
                } else {
                  this.logger.log(
                    `✅ 协议复选框已勾选 (使用选择器: ${selector})`,
                  );
                  agreementChecked = true;
                  break;
                }
              }
            }
          } catch (e) {
            // 继续尝试下一个选择器
          }
        }

        // 如果通过选择器找不到，尝试通过JavaScript查找（使用用户提供的特定选择器）
        if (!agreementChecked) {
          this.logger.log('尝试通过JavaScript查找协议复选框...');
          try {
            const checkboxFound = await page.evaluate(() => {
              // 优先使用用户提供的特定选择器
              const specificCheckbox = document.querySelector(
                '#checkbox, input#checkbox, input.selectChecked, input[class="selectChecked"], input[value="second_checkbox"]',
              );
              if (
                specificCheckbox &&
                !(specificCheckbox as HTMLInputElement).checked
              ) {
                (specificCheckbox as HTMLInputElement).click();
                return true;
              }

              // 如果特定选择器没找到，查找所有复选框
              const checkboxes = document.querySelectorAll(
                'input[type="checkbox"]',
              );
              for (const checkbox of checkboxes) {
                if (!(checkbox as HTMLInputElement).checked) {
                  (checkbox as HTMLInputElement).click();
                  return true;
                }
              }
              return false;
            });

            if (checkboxFound) {
              this.logger.log('✅ 通过JavaScript已勾选协议复选框');
              agreementChecked = true;
              await page.waitForTimeout(200);
            }
          } catch (e) {
            this.logger.warn(`通过JavaScript勾选协议失败: ${e}`);
          }
        }

        if (!agreementChecked) {
          this.logger.warn('⚠️ 未找到协议复选框，尝试继续登录...');
        }

        // 点击登录按钮（使用用户提供的特定选择器）
        this.logger.log('正在点击登录按钮...');
        try {
          const loginButton = await page.$(
            '.ep-login_btn, button.ep-login_btn, button.ep-login_btn.ep_button',
          );
          if (loginButton) {
            const isVisible = await loginButton.isVisible();
            const isDisabled = await loginButton.isDisabled();
            if (isVisible && !isDisabled) {
              await loginButton.click();
              this.logger.log('✅ 已点击登录按钮');
              await page.waitForTimeout(1000);
            } else {
              throw new Error(
                `登录按钮不可用: visible=${isVisible}, disabled=${isDisabled}`,
              );
            }
          } else {
            // 备用选择器
            await page.click('button:has-text("登录")');
            this.logger.log('✅ 已点击登录按钮（使用备用选择器）');
            await page.waitForTimeout(1000);
          }
        } catch (error: any) {
          this.logger.error(`点击登录按钮失败: ${error.message}`);
          throw error;
        }
      } else {
        // 扫码登录：等待用户扫码
        this.logger.log('等待扫码登录（120秒）...');
      }

      // 等待登录完成（通过Cookie和URL变化判断）
      try {
        await page.waitForFunction(
          () => {
            const cookies = document.cookie;
            const url = window.location.href;
            const hasLoginCookie =
              cookies.includes('token') ||
              cookies.includes('JSESSIONID') ||
              cookies.includes('wpush_server_ticket_id');
            const notInLoginPage =
              !url.includes('/login') && !url.includes('sso');
            return hasLoginCookie && notInLoginPage;
          },
          {
            timeout: 120000,
            polling: 1000,
          },
        );

        this.logger.log('✅ 检测到登录成功！');
        await page.waitForTimeout(2000);
      } catch (error: any) {
        this.logger.error('❌ 登录超时（120秒），请重试');
        if (page) {
          try {
            await page.close();
          } catch (e) {
            // 忽略关闭错误
          }
        }
        return false;
      }

      // 最终验证登录状态
      const loginSuccess = await this.checkLoginStatus(page);
      if (loginSuccess) {
        this.logger.log('✅ 登录成功！登录状态已保存到持久化上下文');
      } else {
        this.logger.error('❌ 登录验证失败，请重试');
      }

      if (page) {
        try {
          await page.close();
        } catch (e) {
          // 忽略关闭错误
        }
      }
      return loginSuccess;
    } catch (error: any) {
      this.logger.error(`登录失败: ${error.message}`);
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
      await this.initBrowser(false);
    }

    // 尝试创建新页面，如果失败说明上下文已关闭，需要重新初始化
    let page;
    try {
      page = await this.context!.newPage();
    } catch (error: any) {
      this.logger.warn(`浏览器上下文已失效: ${error.message}`);
      this.logger.log('正在重新初始化浏览器...');
      this.context = null;
      await this.initBrowser(false);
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
        // 实际路径示例：/gw/api/unified/r/order/list/page/history
        if (
          url.includes('/orderList') ||
          url.includes('/order/list') ||
          url.includes('/list/page/history') ||
          url.includes('/order/history') ||
          url.includes('/order/query') ||
          url.includes('/gw/api/unified') ||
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
      // 使用 domcontentloaded 避免 networkidle 超时（订单页常有长连接/轮询，难以达到 networkidle）
      this.logger.log('访问订单管理页面...');
      await page.goto(
        'https://waimaie.meituan.com/#/new_fe/orderbusiness#/order/history',
        {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        },
      );

      // 等待页面与订单接口加载
      await page.waitForTimeout(5000);

      // 检查是否需要登录（被重定向到登录页说明 Cookie 未带上或已过期）
      const currentUrl = page.url();
      if (currentUrl.includes('/login')) {
        this.logger.error(
          '检测到被重定向到登录页，可能原因：1) 登录后未使用持久化上下文 2) Cookie 已过期 3) 订单页与登录页域名/路径不一致。请先调用 login() 再在同一会话内执行同步，或确认使用持久化上下文（initBrowser 的 persistentContext: true）',
        );
        await page.close();
        return {
          success: false,
          message:
            '需要先登录。请先调用登录接口，登录成功后不要关闭浏览器，再执行同步订单',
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
