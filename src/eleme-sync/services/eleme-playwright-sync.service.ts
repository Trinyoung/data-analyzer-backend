import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { chromium, Browser, BrowserContext, Page } from 'playwright';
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
  private isSendingCode = false; // 添加锁，防止并发发送验证码
  private isLoggingIn = false; // 添加锁，防止并发登录
  // 短期保存饿了么短信登录会话（发送验证码后复用页面进行登录）
  private elemeSmsPage: Page | null = null;
  private elemeSmsMobile: string | null = null;
  private elemeSmsExpireAt: number | null = null;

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

    this.logger.log(
      `正在启动浏览器... (headless: ${headless}, persistent: ${persistentContext})`,
    );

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

          if (
            error.message.includes("Executable doesn't exist") ||
            error.message.includes('browserType.launch') ||
            error.message.includes('Failed to launch')
          ) {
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
      const loginCheck = await page.evaluate(() => {
        const cookies = document.cookie;
        const url = window.location.href;

        // 检查常见的登录Cookie
        const hasLoginCookie =
          cookies.includes('USERID') ||
          cookies.includes('SID') ||
          cookies.includes('ELEME_KEY') ||
          cookies.includes('ubt_ssid') ||
          cookies.includes('track_id') ||
          cookies.includes('_tb_token_') ||
          cookies.includes('cookie2');

        // 检查是否在后台页面（不是登录页）
        const isInBackend =
          url.includes('napos-order-pc') ||
          url.includes('dashboard') ||
          url.includes('napos') ||
          !url.includes('/login');

        // 检查Cookie数量（有效登录通常会有多个Cookie）
        const cookieCount = cookies.split(';').filter((c) => c.trim()).length;
        const hasManyCookies = cookieCount >= 5;

        return {
          hasLoginCookie,
          isInBackend,
          hasManyCookies,
          cookieCount,
          url,
          // 只要满足以下任一条件就认为已登录：
          // 1. 有登录Cookie
          // 2. 在后台页面且有多个Cookie
          isLoggedIn: hasLoginCookie || (isInBackend && hasManyCookies),
        };
      });

      this.logger.log(`登录状态详情:`);
      this.logger.log(
        `  - 有登录Cookie: ${loginCheck.hasLoginCookie ? '是' : '否'}`,
      );
      this.logger.log(
        `  - 在后台页面: ${loginCheck.isInBackend ? '是' : '否'}`,
      );
      this.logger.log(`  - Cookie数量: ${loginCheck.cookieCount}`);
      this.logger.log(`  - 当前URL: ${loginCheck.url}`);
      this.logger.log(
        `  - 最终判定: ${loginCheck.isLoggedIn ? '✅ 已登录' : '❌ 未登录'}`,
      );

      return loginCheck.isLoggedIn;
    } catch (error: any) {
      this.logger.error(`检查登录状态失败: ${error.message} `);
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
        // 如果成功获取，说明上下文存在
        if (Array.isArray(pages)) {
          // 注意：这里不创建测试页面，因为 createPageSafely 方法会在实际创建页面时处理上下文关闭的情况
          return;
        }
      } catch (e: any) {
        // 上下文已关闭，需要重新初始化
        this.logger.warn(`浏览器上下文已关闭: ${e.message}，重新初始化...`);
        this.context = null;
        this.browser = null;
        // 同时清理可能残留的短信登录会话
        this.elemeSmsPage = null;
        this.elemeSmsMobile = null;
        this.elemeSmsExpireAt = null;
      }
    }

    // 如果上下文不存在或已关闭，重新初始化
    if (!this.context) {
      this.logger.log('正在初始化浏览器上下文...');
      try {
        // 使用非 headless 模式，显示浏览器窗口以便调试
        await this.initBrowser(false, true);
        this.logger.log('✅ 浏览器上下文初始化完成');
      } catch (error: any) {
        this.logger.error(`❌ 浏览器上下文初始化失败: ${error.message} `);
        throw error;
      }
    }
  }

  /**
   * 安全地创建新页面，如果上下文已关闭则自动重新初始化
   * @param retryCount 重试次数，默认2次
   */
  private async createPageSafely(retryCount: number = 2): Promise<Page> {
    let lastError: any = null;

    for (let attempt = 0; attempt <= retryCount; attempt++) {
      try {
        // 确保上下文有效
        await this.ensureContext();

        if (!this.context) {
          throw new Error('浏览器上下文初始化失败');
        }

        // 尝试创建页面
        const page = await this.context.newPage();
        return page;
      } catch (error: any) {
        lastError = error;
        const errorMsg = error.message || String(error);

        // 如果是上下文已关闭的错误，尝试重新初始化
        if (
          errorMsg.includes('has been closed') ||
          errorMsg.includes('Target closed') ||
          errorMsg.includes('Browser closed')
        ) {
          this.logger.warn(
            `创建页面失败（上下文已关闭），尝试重新初始化... (尝试 ${attempt + 1}/${retryCount + 1})`,
          );

          // 清理无效的上下文
          this.context = null;
          this.browser = null;
          this.elemeSmsPage = null;
          this.elemeSmsMobile = null;
          this.elemeSmsExpireAt = null;

          // 如果不是最后一次尝试，等待一下再重试
          if (attempt < retryCount) {
            await new Promise((resolve) => setTimeout(resolve, 500));
            continue;
          }
        }

        // 如果不是上下文关闭的错误，或者已经重试完毕，抛出错误
        if (attempt === retryCount) {
          throw error;
        }
      }
    }

    throw lastError || new Error('创建页面失败');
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
      // 确保上下文有效
      await this.ensureContext();

      if (!this.context) {
        this.logger.error('❌ 无法初始化浏览器上下文');
        return false;
      }

      // 如果之前有未完成的短信会话，先清理
      if (this.elemeSmsPage) {
        try {
          await this.elemeSmsPage.close();
        } catch {
          // 忽略关闭错误
        }
        this.elemeSmsPage = null;
        this.elemeSmsMobile = null;
        this.elemeSmsExpireAt = null;
      }

      // 使用安全的方法创建页面，自动处理上下文关闭的情况
      try {
        page = await this.createPageSafely();
      } catch (e: any) {
        this.logger.error(`❌ 创建页面失败: ${e.message}`);
        return false;
      }
      // 记录本次短信会话页面和手机号，有效期 5 分钟
      this.elemeSmsPage = page;
      this.elemeSmsMobile = mobile;
      this.elemeSmsExpireAt = Date.now() + 5 * 60 * 1000;

      this.logger.log(`正在为手机号 ${mobile} 发送验证码...`);

      // 强制访问登录页面
      const loginUrl = 'https://melody.shop.ele.me/login';

      // 清除Cookie和存储（在导航前清除，避免重复导航）
      await this.context!.clearCookies();

      await page.goto(loginUrl, {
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

      // 查找并点击"手机号"tab（使用用户提供的特定选择器）
      this.logger.log('正在切换到手机号登录tab...');
      try {
        // 优先使用用户提供的特定选择器
        const phoneTabSelectors = [
          '#rc-tabs-0-tab-PHONE_LOGIN',
          'div[role="tab"][id="rc-tabs-0-tab-PHONE_LOGIN"]',
          'div.cook-tabs-tab-btn:has-text("手机号")',
          'div.cook-tabs-tab-btn[id*="PHONE_LOGIN"]',
          'text=手机号',
        ];

        let tabClicked = false;
        for (const selector of phoneTabSelectors) {
          try {
            const tab = await page.$(selector);
            if (tab && (await tab.isVisible())) {
              await tab.click();
              this.logger.log(
                `✅ 已切换到手机号登录tab(使用选择器: ${selector})`,
              );
              tabClicked = true;
              await page.waitForTimeout(1000);
              break;
            }
          } catch (e) {
            // 继续
          }
        }

        // 如果选择器找不到，尝试通过JavaScript查找
        if (!tabClicked) {
          const tabFound = await page.evaluate(() => {
            // 优先使用用户提供的特定选择器
            const phoneTab = document.querySelector(
              '#rc-tabs-0-tab-PHONE_LOGIN, div[role="tab"][id="rc-tabs-0-tab-PHONE_LOGIN"], div.cook-tabs-tab-btn:has-text("手机号")',
            );
            if (phoneTab) {
              (phoneTab as HTMLElement).click();
              return true;
            }

            // 查找所有tab，找到包含"手机号"的
            const tabs = document.querySelectorAll(
              'div.cook-tabs-tab-btn, [role="tab"]',
            );
            for (const tab of tabs) {
              const text = (tab.textContent || '').trim();
              if (text === '手机号' || text.includes('手机号')) {
                (tab as HTMLElement).click();
                return true;
              }
            }
            return false;
          });

          if (tabFound) {
            this.logger.log('✅ 通过JavaScript已切换到手机号登录tab');
            await page.waitForTimeout(1000);
          }
        }
      } catch (error: any) {
        this.logger.warn(`切换登录方式失败: ${error.message} `);
      }

      // 填写手机号（使用用户提供的特定选择器）
      this.logger.log(`正在填写手机号: ${mobile}...`);
      const phoneSelectors = [
        // 手机号登录tab下的输入框（需要先切换到手机号tab）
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
            await page.waitForTimeout(500);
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
          } catch {
            // 忽略关闭错误
          }
        }
        if (this.elemeSmsPage === page) {
          this.elemeSmsPage = null;
          this.elemeSmsMobile = null;
          this.elemeSmsExpireAt = null;
        }
        return false;
      }

      // 勾选协议复选框（手机号登录使用“第二个”复选框）
      this.logger.log('正在勾选协议复选框（手机号登录）...');
      let agreementChecked = false;
      try {
        // 等待复选框元素加载完成
        this.logger.log('等待协议复选框元素加载...');
        try {
          await page.waitForSelector(
            'input.cook-checkbox-input, input[type="checkbox"].cook-checkbox-input',
            { timeout: 5000, state: 'attached' },
          );
          this.logger.log('✅ 协议复选框元素已加载');
        } catch {
          this.logger.warn('⚠️ 等待复选框元素超时，继续尝试查找...');
        }

        // 获取所有协议相关的复选框
        const allCheckboxes = await page.$$(
          'input.cook-checkbox-input, input[type="checkbox"].cook-checkbox-input',
        );
        this.logger.log(`找到协议复选框数量: ${allCheckboxes.length}`);

        if (allCheckboxes.length === 0) {
          this.logger.warn('⚠️ 页面中未找到任何协议复选框');
        } else {
          // 根据你提供的信息：
          // - 第一个是“账号密码登录”的勾选框
          // - 第二个是“手机号登录”的勾选框
          // 这里是发送验证码（手机号登录），优先选择第二个
          const targetIndex =
            allCheckboxes.length >= 2 ? 1 : allCheckboxes.length - 1;
          const targetCheckbox = allCheckboxes[targetIndex];
          console.log(targetCheckbox, 'targetCheckbox');
          const isVisible = await targetCheckbox.isVisible();
          const isChecked = await targetCheckbox.isChecked();
          this.logger.log(
            `准备勾选协议复选框: index=${targetIndex}, visible=${isVisible}, checked=${isChecked}`,
          );

          if (isVisible && !isChecked) {
            await targetCheckbox.click();
            this.logger.log(
              `✅ 已勾选协议复选框（使用索引 ${targetIndex}，手机号登录）`,
            );
            agreementChecked = true;
            await page.waitForTimeout(300);
          } else if (isVisible && isChecked) {
            this.logger.log(
              `✅ 协议复选框已处于勾选状态（索引 ${targetIndex}）`,
            );
            agreementChecked = true;
          } else {
            this.logger.warn(
              `⚠️ 协议复选框不可见或无法勾选（索引 ${targetIndex}）`,
            );
          }
        }

        if (!agreementChecked) {
          this.logger.warn('⚠️ 未成功勾选协议复选框，后续操作可能失败');
        }
      } catch (e) {
        this.logger.warn(
          `勾选协议复选框失败（手机号登录）: ${e}，继续尝试发送验证码...`,
        );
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
        this.logger.error('❌ 未找到获取验证码按钮或按钮不可用');
        if (page) {
          try {
            await page.close();
          } catch {
            // 忽略关闭错误
          }
        }
        if (this.elemeSmsPage === page) {
          this.elemeSmsPage = null;
          this.elemeSmsMobile = null;
          this.elemeSmsExpireAt = null;
        }
        return false;
      }

      this.logger.log('✅ 验证码发送成功，请查收短信');
      // 注意：此处不关闭 page，保留给 loginWithSMS 复用
      return true;
    } catch (error: any) {
      this.logger.error(`发送验证码失败: ${error.message} `);
      if (page) {
        try {
          await page.close();
        } catch {
          // 忽略关闭错误
        }
      }
      if (this.elemeSmsPage === page) {
        this.elemeSmsPage = null;
        this.elemeSmsMobile = null;
        this.elemeSmsExpireAt = null;
      }
      return false;
    } finally {
      // 释放并发锁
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
      const now = Date.now();
      // 尝试复用发送验证码时保留下来的页面
      if (
        this.elemeSmsPage &&
        this.elemeSmsMobile === mobile &&
        this.elemeSmsExpireAt &&
        this.elemeSmsExpireAt > now
      ) {
        // 检查页面是否仍然有效（未被关闭）
        try {
          // 尝试访问页面的 URL 来验证页面是否仍然有效
          const pageUrl = this.elemeSmsPage.url();
          if (pageUrl) {
            page = this.elemeSmsPage;
            this.logger.log(
              `复用发送验证码时的浏览器页面进行短信登录，手机号: ${mobile}`,
            );
          } else {
            // 页面已关闭，清理会话
            this.logger.warn('复用的页面已关闭，需要重新发送验证码');
            this.elemeSmsPage = null;
            this.elemeSmsMobile = null;
            this.elemeSmsExpireAt = null;
            return false;
          }
        } catch (e: any) {
          // 页面已关闭或无效，清理会话
          this.logger.warn(`复用的页面无效: ${e.message}，需要重新发送验证码`);
          this.elemeSmsPage = null;
          this.elemeSmsMobile = null;
          this.elemeSmsExpireAt = null;
          return false;
        }
      } else {
        this.logger.warn(
          '未找到有效的饿了么短信登录会话或会话已过期，请先重新发送验证码',
        );
        return false;
      }

      // 此时页面应已位于短信验证码输入状态（6 个输入框），无需再次清理 Cookie 或重新打开登录页
      this.logger.log(`当前短信登录页面URL: ${page.url()}，开始填写验证码...`);

      // 填写验证码
      // 饿了么点击“获取验证码”后会出现 6 个独立的输入框，每个只能输入 1 位数字
      // DOM 示例：
      // <div class="sms__code__... code-input__...">
      //   <input type="tel" data-id="0" class="code-input__item__..." ...>
      //   ...
      //   <input type="tel" data-id="5" class="code-input__item__..." ...>
      // </div>
      let codeFilled = false;

      // 优先适配 6 个独立输入框的场景
      try {
        if (code && code.length > 0) {
          // 尝试通过 data-id 和特征 class 查找所有验证码格子
          const digitInputs =
            (await page.$$(
              'div[class*="sms__code"] input.code-input__item__10oBXdcig_YJy0cRmFBwrl',
            )) ||
            (await page.$$(
              'div[class*="sms__code"] input[type="tel"][data-id]',
            ));

          this.logger.log(
            `尝试使用 6 位验证码输入框，找到输入框数量: ${digitInputs.length}`,
          );

          if (digitInputs.length > 0) {
            const digits = code.trim().split('');
            const len = Math.min(digits.length, digitInputs.length);

            for (let i = 0; i < len; i++) {
              const input = digitInputs[i];
              const digit = digits[i];
              if (!input) {
                continue;
              }
              const visible = await input.isVisible();
              if (!visible) {
                continue;
              }
              // 先清空再输入一位数字
              await input.fill('');
              await input.type(digit);
            }

            this.logger.log(
              `✅ 已按位填写验证码到 ${len} 个输入框，验证码: ${code}`,
            );
            codeFilled = true;
            await page.waitForTimeout(500);
          }
        }
      } catch (e) {
        this.logger.warn(
          `使用 6 位验证码输入框填写验证码失败，尝试使用旧的单输入框逻辑: ${String(
            e,
          )}`,
        );
      }

      // 兼容旧版：如果没有 6 格输入框或未成功填写，则退回到单输入框选择器逻辑
      if (!codeFilled) {
        const codeSelectors = [
          'input[placeholder*="验证码"]',
          'input[placeholder*="验证"]',
          'input[name*="code"]',
          'input[name*="verify"]',
        ];

        for (const selector of codeSelectors) {
          try {
            const codeInput = await page.$(selector);
            if (codeInput && (await codeInput.isVisible())) {
              await codeInput.fill('');
              await codeInput.fill(code);
              this.logger.log(
                `✅ 已通过选择器 ${selector} 填写验证码: ${code}`,
              );
              codeFilled = true;
              await page.waitForTimeout(500);
              break;
            }
          } catch (e) {
            // 继续尝试下一个 selector
          }
        }
      }

      if (!codeFilled) {
        this.logger.error('❌ 未找到验证码输入框');
        return false;
      }

      // 勾选协议复选框（使用用户提供的特定选择器）- 必须在点击登录按钮之前
      this.logger.log('正在勾选协议复选框（在点击登录按钮之前）...');
      let agreementChecked = false;

      // 先按顺序尝试勾选“手机号登录”的协议复选框（第二个）
      try {
        const allCheckboxes = await page.$$(
          'input.cook-checkbox-input, input[type="checkbox"].cook-checkbox-input',
        );
        this.logger.log(
          `按顺序检查协议复选框（验证码登录），数量: ${allCheckboxes.length}`,
        );
        if (allCheckboxes.length >= 2) {
          const targetCheckbox = allCheckboxes[1]; // 第二个：手机号登录
          const isVisible = await targetCheckbox.isVisible();
          const isChecked = await targetCheckbox.isChecked();
          if (isVisible && !isChecked) {
            await targetCheckbox.click();
            this.logger.log('✅ 已按顺序勾选手机号登录的协议复选框（第二个）');
            agreementChecked = true;
            await page.waitForTimeout(200);
          } else if (isVisible && isChecked) {
            this.logger.log('✅ 手机号登录的协议复选框（第二个）已是勾选状态');
            agreementChecked = true;
          }
        }
      } catch (e) {
        this.logger.warn(
          `按顺序勾选手机号登录协议复选框失败（验证码登录）: ${String(e)}`,
        );
      }

      try {
        // 优先使用JavaScript精确查找带有data-spm-anchor-id的复选框
        this.logger.log('尝试通过JavaScript精确查找协议复选框...');
        try {
          const checkboxInfo = await page.evaluate(() => {
            // 优先查找带有data-spm-anchor-id属性的复选框（正确的协议复选框）
            const checkboxesWithAnchor = document.querySelectorAll(
              'input.cook-checkbox-input[data-spm-anchor-id], input[type="checkbox"].cook-checkbox-input[data-spm-anchor-id]',
            );

            if (checkboxesWithAnchor.length > 0) {
              // 找到第一个未勾选的
              for (const checkbox of checkboxesWithAnchor) {
                const cb = checkbox as HTMLInputElement;
                if (!cb.checked) {
                  cb.click();
                  cb.dispatchEvent(new Event('change', { bubbles: true }));
                  return { found: true, clicked: true, hasAnchor: true };
                }
              }
              // 如果都勾选了，返回第一个
              return { found: true, clicked: false, hasAnchor: true };
            }

            // 如果没有找到带data-spm-anchor-id的，查找所有cook-checkbox-input
            const allCookCheckboxes = document.querySelectorAll(
              'input.cook-checkbox-input, input[type="checkbox"].cook-checkbox-input',
            );

            // 优先选择value为空字符串的（协议复选框的特征）
            for (const checkbox of allCookCheckboxes) {
              const cb = checkbox as HTMLInputElement;
              if (cb.value === '' && !cb.checked) {
                cb.click();
                cb.dispatchEvent(new Event('change', { bubbles: true }));
                return { found: true, clicked: true, hasAnchor: false };
              }
            }

            // 如果都没找到，选择第一个未勾选的
            for (const checkbox of allCookCheckboxes) {
              const cb = checkbox as HTMLInputElement;
              if (!cb.checked) {
                cb.click();
                cb.dispatchEvent(new Event('change', { bubbles: true }));
                return { found: true, clicked: true, hasAnchor: false };
              }
            }

            return { found: false, clicked: false, hasAnchor: false };
          });

          if (checkboxInfo.found) {
            if (checkboxInfo.clicked) {
              this.logger.log(
                `✅ 通过JavaScript已勾选协议复选框${checkboxInfo.hasAnchor ? ' (使用data-spm-anchor-id定位)' : ''} `,
              );
            } else {
              this.logger.log(
                `✅ 协议复选框已勾选${checkboxInfo.hasAnchor ? ' (使用data-spm-anchor-id定位)' : ''} `,
              );
            }
            agreementChecked = true;
            await page.waitForTimeout(500);
          } else {
            this.logger.warn(
              '⚠️ 通过JavaScript未找到协议复选框，尝试使用选择器...',
            );
          }
        } catch (e: any) {
          this.logger.error(
            `❌ 通过JavaScript查找协议复选框失败: ${e?.message || String(e)}`,
          );
          this.logger.error(`错误堆栈: ${e?.stack || '无堆栈信息'}`);
          this.logger.warn('尝试使用选择器方式...');
        }

        // 如果JavaScript找不到，使用选择器方式（作为备用）
        if (!agreementChecked) {
          const agreementSelectors = [
            // 优先使用用户提供的特定选择器（带data-spm-anchor-id）
            'input.cook-checkbox-input[data-spm-anchor-id]',
            'input[type="checkbox"].cook-checkbox-input[data-spm-anchor-id]',
            // 然后尝试value为空字符串的
            'input.cook-checkbox-input[value=""]',
            'input[type="checkbox"].cook-checkbox-input[value=""]',
            // 最后使用通用选择器
            '.cook-checkbox-input',
            'input.cook-checkbox-input',
            'input[type="checkbox"].cook-checkbox-input',
            'input[type="checkbox"]',
          ];

          for (const selector of agreementSelectors) {
            try {
              // 使用querySelectorAll找到所有匹配的元素
              const checkboxes = await page.$$(selector);

              if (checkboxes.length > 0) {
                // 如果有多个，优先选择value为空字符串的
                for (const checkbox of checkboxes) {
                  const value = await checkbox.getAttribute('value');
                  const isVisible = await checkbox.isVisible();
                  const isChecked = await checkbox.isChecked();

                  if (isVisible && value === '' && !isChecked) {
                    await checkbox.click();
                    this.logger.log(
                      `✅ 已勾选协议复选框(使用选择器: ${selector}, value为空)`,
                    );
                    agreementChecked = true;
                    await page.waitForTimeout(500);
                    break;
                  }
                }

                // 如果没找到value为空的，选择第一个未勾选的
                if (!agreementChecked) {
                  for (const checkbox of checkboxes) {
                    const isVisible = await checkbox.isVisible();
                    const isChecked = await checkbox.isChecked();

                    if (isVisible && !isChecked) {
                      await checkbox.click();
                      this.logger.log(
                        `✅ 已勾选协议复选框(使用选择器: ${selector})`,
                      );
                      agreementChecked = true;
                      await page.waitForTimeout(500);
                      break;
                    } else if (isVisible && isChecked) {
                      this.logger.log(
                        `✅ 协议复选框已勾选(使用选择器: ${selector})`,
                      );
                      agreementChecked = true;
                      break;
                    }
                  }
                }

                if (agreementChecked) {
                  break;
                }
              }
            } catch (e) {
              // 继续尝试下一个选择器
              this.logger.debug(`尝试选择器 ${selector} 失败: ${e} `);
            }
          }
        }

        if (!agreementChecked) {
          this.logger.warn('⚠️ 未找到协议复选框，尝试继续登录...');
        } else {
          // 再次确认协议复选框已勾选
          try {
            const finalCheck = await page.evaluate(() => {
              // 优先查找带data-spm-anchor-id的
              const checkboxWithAnchor = document.querySelector(
                'input.cook-checkbox-input[data-spm-anchor-id]',
              ) as HTMLInputElement;

              if (checkboxWithAnchor) {
                return checkboxWithAnchor.checked;
              }

              // 如果没有，查找value为空字符串的
              const checkboxes = document.querySelectorAll(
                'input.cook-checkbox-input[value=""]',
              );
              if (checkboxes.length > 0) {
                return (checkboxes[0] as HTMLInputElement).checked;
              }

              return false;
            });

            if (finalCheck) {
              this.logger.log('✅ 已确认协议复选框已勾选');
            } else {
              this.logger.warn(
                '⚠️ 协议复选框可能未正确勾选，但继续尝试登录...',
              );
            }
          } catch (e) {
            // 忽略确认错误
          }
        }
      } catch (e) {
        this.logger.warn(`勾选协议复选框失败: ${e}，继续尝试登录...`);
      }

      // 等待一下确保协议状态已更新
      await page.waitForTimeout(300);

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
        if (page) {
          try {
            await page.close();
          } catch (e) {
            // 忽略关闭错误
          }
        }
        if (this.elemeSmsPage === page) {
          this.elemeSmsPage = null;
          this.elemeSmsMobile = null;
          this.elemeSmsExpireAt = null;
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
              cookies.includes('USERID') ||
              cookies.includes('SID') ||
              cookies.includes('ELEME_KEY');
            const notInLoginPage = !url.includes('/login');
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
        if (this.elemeSmsPage === page) {
          this.elemeSmsPage = null;
          this.elemeSmsMobile = null;
          this.elemeSmsExpireAt = null;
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
      if (this.elemeSmsPage === page) {
        this.elemeSmsPage = null;
        this.elemeSmsMobile = null;
        this.elemeSmsExpireAt = null;
      }
      return loginSuccess;
    } catch (error: any) {
      this.logger.error(`验证码登录失败: ${error.message} `);
      if (page) {
        try {
          await page.close();
        } catch (e) {
          // 忽略关闭错误
        }
      }
      if (this.elemeSmsPage === page) {
        this.elemeSmsPage = null;
        this.elemeSmsMobile = null;
        this.elemeSmsExpireAt = null;
      }
      return false;
    }
  }

  /**
   * 登录到饿了么商家后台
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
      this.logger.log('开始饿了么登录流程...');

      if (!this.context) {
        this.logger.log('正在初始化浏览器...');
        try {
          // 使用非 headless 模式，显示浏览器窗口以便调试
          await this.initBrowser(false, true);
          this.logger.log('✅ 浏览器初始化成功');
        } catch (error: any) {
          this.logger.error(`❌ 浏览器初始化失败: ${error.message} `);
          throw error;
        }
      }

      // 使用安全的方法创建页面，自动处理上下文关闭的情况
      try {
        page = await this.createPageSafely();
        this.logger.log('✅ 创建新页面成功');
      } catch (error: any) {
        this.logger.error(`❌ 创建页面失败: ${error.message}`);
        return false;
      }

      this.logger.log(
        '访问饿了么商家后台登录页: https://melody.shop.ele.me/login',
      );

      const loginUrl = 'https://melody.shop.ele.me/login';

      // 清除Cookie和存储（在导航前清除，避免重复导航）
      await this.context!.clearCookies();

      // 强制访问登录页面
      await page.goto(loginUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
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

      // 如果提供了用户名和密码，尝试账号密码登录
      if (username && password) {
        this.logger.log('尝试使用账号密码登录...');

        // 确保在账号登录tab（默认就是账号登录tab）
        this.logger.log('正在切换到账号登录tab...');
        try {
          const accountTabSelectors = [
            '#rc-tabs-0-tab-ACCOUNT_LOGIN',
            'div[role="tab"][id="rc-tabs-0-tab-ACCOUNT_LOGIN"]',
            'div.cook-tabs-tab-btn:has-text("账号密码")',
            'div.cook-tabs-tab-btn[id*="ACCOUNT_LOGIN"]',
            'text=账号密码',
          ];

          // let tabClicked = false;
          for (const selector of accountTabSelectors) {
            try {
              const tab = await page.$(selector);
              if (tab && (await tab.isVisible())) {
                await tab.click();
                this.logger.log(
                  `✅ 已切换到账号登录tab(使用选择器: ${selector})`,
                );
                // tabClicked = true;
                await page.waitForTimeout(500);
                break;
              }
            } catch (e) {
              // 继续
            }
          }
        } catch (e) {
          this.logger.warn(`切换账号登录tab失败: ${e}，继续尝试登录...`);
        }

        // 填写账号（使用用户提供的特定选择器）
        this.logger.log(`正在填写账号: ${username}...`);
        try {
          const accountInput = await page.$(
            '#username_login_username, input#username_login_username, input.cook-input[id="username_login_username"]',
          );
          if (accountInput && (await accountInput.isVisible())) {
            await accountInput.fill('');
            await accountInput.fill(username);
            this.logger.log(`✅ 已填写账号: ${username} `);
            await page.waitForTimeout(200);
          } else {
            // 备用选择器
            await page.fill(
              'input[placeholder*="账号"], input[placeholder*="用户名"]',
              username,
            );
            this.logger.log(`✅ 已填写账号（使用备用选择器）: ${username} `);
            await page.waitForTimeout(200);
          }
        } catch (error: any) {
          this.logger.error(`填写账号失败: ${error.message} `);
          throw error;
        }

        // 填写密码（使用用户提供的特定选择器）
        this.logger.log('正在填写密码...');
        try {
          const passwordInput = await page.$(
            '#username_login_password, input#username_login_password, input.cook-input[id="username_login_password"]',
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
          this.logger.error(`填写密码失败: ${error.message} `);
          throw error;
        }

        // 勾选协议复选框（使用用户提供的特定选择器）
        this.logger.log('正在勾选协议复选框...');

        // 先按顺序尝试勾选“账号密码登录”的协议复选框（第一个）
        try {
          const allCheckboxes = await page.$$(
            'input.cook-checkbox-input, input[type="checkbox"].cook-checkbox-input',
          );
          this.logger.log(
            `按顺序检查协议复选框（账号密码登录），数量: ${allCheckboxes.length}`,
          );
          if (allCheckboxes.length >= 1) {
            const targetCheckbox = allCheckboxes[0]; // 第一个：账号密码登录
            const isVisible = await targetCheckbox.isVisible();
            const isChecked = await targetCheckbox.isChecked();
            if (isVisible && !isChecked) {
              await targetCheckbox.click();
              this.logger.log(
                '✅ 已按顺序勾选账号密码登录的协议复选框（第一个）',
              );
            } else if (isVisible && isChecked) {
              this.logger.log(
                '✅ 账号密码登录的协议复选框（第一个）已是勾选状态',
              );
            }
          }
        } catch (e) {
          this.logger.warn(
            `按顺序勾选账号密码登录协议复选框失败: ${String(e)}`,
          );
        }
        try {
          // 优先使用JavaScript精确查找带有data-spm-anchor-id的复选框
          const checkboxInfo = await page.evaluate(() => {
            // 优先查找带有data-spm-anchor-id属性的复选框（正确的协议复选框）
            const checkboxesWithAnchor = document.querySelectorAll(
              'input.cook-checkbox-input[data-spm-anchor-id], input[type="checkbox"].cook-checkbox-input[data-spm-anchor-id]',
            );

            if (checkboxesWithAnchor.length > 0) {
              // 找到第一个未勾选的
              for (const checkbox of checkboxesWithAnchor) {
                const cb = checkbox as HTMLInputElement;
                if (!cb.checked) {
                  cb.click();
                  cb.dispatchEvent(new Event('change', { bubbles: true }));
                  return { found: true, clicked: true, hasAnchor: true };
                }
              }
              // 如果都勾选了，返回第一个
              return { found: true, clicked: false, hasAnchor: true };
            }

            // 如果没有找到带data-spm-anchor-id的，查找所有cook-checkbox-input
            const allCookCheckboxes = document.querySelectorAll(
              'input.cook-checkbox-input, input[type="checkbox"].cook-checkbox-input',
            );

            // 优先选择value为空字符串的（协议复选框的特征）
            for (const checkbox of allCookCheckboxes) {
              const cb = checkbox as HTMLInputElement;
              if (cb.value === '' && !cb.checked) {
                cb.click();
                cb.dispatchEvent(new Event('change', { bubbles: true }));
                return { found: true, clicked: true, hasAnchor: false };
              }
            }

            // 如果都没找到，选择第一个未勾选的
            for (const checkbox of allCookCheckboxes) {
              const cb = checkbox as HTMLInputElement;
              if (!cb.checked) {
                cb.click();
                cb.dispatchEvent(new Event('change', { bubbles: true }));
                return { found: true, clicked: true, hasAnchor: false };
              }
            }

            return { found: false, clicked: false, hasAnchor: false };
          });

          if (checkboxInfo.found) {
            if (checkboxInfo.clicked) {
              this.logger.log(
                `✅ 已勾选协议复选框${checkboxInfo.hasAnchor ? ' (使用data-spm-anchor-id定位)' : ''} `,
              );
            } else {
              this.logger.log(
                `✅ 协议复选框已勾选${checkboxInfo.hasAnchor ? ' (使用data-spm-anchor-id定位)' : ''} `,
              );
            }
            await page.waitForTimeout(200);
          } else {
            // 如果JavaScript找不到，使用选择器方式（作为备用）
            const agreementSelectors = [
              'input.cook-checkbox-input[data-spm-anchor-id]',
              'input[type="checkbox"].cook-checkbox-input[data-spm-anchor-id]',
              'input.cook-checkbox-input[value=""]',
              'input[type="checkbox"].cook-checkbox-input[value=""]',
              '.cook-checkbox-input',
              'input.cook-checkbox-input',
              'input[type="checkbox"]',
            ];

            let agreementChecked = false;
            for (const selector of agreementSelectors) {
              try {
                const checkboxes = await page.$$(selector);
                if (checkboxes.length > 0) {
                  for (const checkbox of checkboxes) {
                    const value = await checkbox.getAttribute('value');
                    const isVisible = await checkbox.isVisible();
                    const isChecked = await checkbox.isChecked();

                    if (isVisible && value === '' && !isChecked) {
                      await checkbox.click();
                      this.logger.log(
                        `✅ 已勾选协议复选框(使用选择器: ${selector}, value为空)`,
                      );
                      agreementChecked = true;
                      await page.waitForTimeout(200);
                      break;
                    }
                  }

                  if (!agreementChecked) {
                    for (const checkbox of checkboxes) {
                      const isVisible = await checkbox.isVisible();
                      const isChecked = await checkbox.isChecked();

                      if (isVisible && !isChecked) {
                        await checkbox.click();
                        this.logger.log(
                          `✅ 已勾选协议复选框(使用选择器: ${selector})`,
                        );
                        agreementChecked = true;
                        await page.waitForTimeout(200);
                        break;
                      } else if (isVisible && isChecked) {
                        this.logger.log(
                          `✅ 协议复选框已勾选(使用选择器: ${selector})`,
                        );
                        agreementChecked = true;
                        break;
                      }
                    }
                  }

                  if (agreementChecked) {
                    break;
                  }
                }
              } catch (e) {
                // 继续
              }
            }
          }
        } catch (e) {
          this.logger.warn(`勾选协议复选框失败: ${e}，继续登录...`);
        }

        // 点击登录按钮（使用用户提供的特定选择器）
        this.logger.log('正在点击登录按钮...');
        try {
          const loginButton = await page.$(
            '.cook-btn-primary, button.cook-btn-primary, button:has-text("登 录")',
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
                `登录按钮不可用: visible = ${isVisible}, disabled = ${isDisabled} `,
              );
            }
          } else {
            // 备用选择器
            await page.click('button:has-text("登录")');
            this.logger.log('✅ 已点击登录按钮（使用备用选择器）');
            await page.waitForTimeout(1000);
          }
        } catch (error: any) {
          this.logger.error(`点击登录按钮失败: ${error.message} `);
          throw error;
        }
      } else {
        // 扫码登录：等待用户扫码
        this.logger.log('等待扫码登录（120秒）...');
      }

      // 等待登录完成
      try {
        await page.waitForFunction(
          () => {
            const cookies = document.cookie;
            const url = window.location.href;
            const hasLoginCookie =
              cookies.includes('USERID') ||
              cookies.includes('SID') ||
              cookies.includes('ELEME_KEY');
            const notInLoginPage = !url.includes('/login');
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
      this.logger.error(`登录流程失败: ${error.message} `);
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
      // 使用非 headless 模式，显示浏览器窗口以便调试
      await this.initBrowser(false, true);
    }

    // 从配置中获取headers和Cookie
    const config = await this.getSyncConfig(configName);
    const configHeaders = config?.headers || {};

    // 使用安全的方法创建页面，自动处理上下文关闭的情况
    let page;
    try {
      page = await this.createPageSafely();
    } catch (error: any) {
      this.logger.error(`❌ 创建页面失败: ${error.message}`);
      throw error;
    }

    try {
      // 使用持久化上下文，登录状态已保存
      this.logger.log('使用持久化上下文，登录状态已自动加载');

      // 先导航到订单页面，确保Cookie和上下文正确
      try {
        await page.goto('https://napos-order-pc.faas.ele.me/', {
          waitUntil: 'domcontentloaded',
          timeout: 30000,
        });
        await page.waitForTimeout(2000);
      } catch (error: any) {
        this.logger.warn(`导航到订单页面失败: ${error.message}，继续尝试请求`);
      }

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
        'x-shard': configHeaders['x-shard'] || `shopid = ${shopId} `,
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
              credentials: 'include',
            });

            if (!response.ok) {
              const text = await response.text();
              return {
                success: false,
                status: response.status,
                statusText: response.statusText,
                error: `HTTP ${response.status}: ${text.substring(0, 200)} `,
              };
            }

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
              error: error.message || String(error),
              stack: error.stack,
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
        throw new Error(`请求失败: ${response.error} `);
      }
    } catch (error: any) {
      await page.close();
      this.logger.error(`获取订单数据失败: ${error.message} `);
      throw error;
    }
  }

  /**
   * 保证返回有效的 Date 实例（始终 new Date(ts)），避免 Mongoose orderDate Cast 报错
   * @param value 解析出的日期（可能为 Invalid Date）
   * @param syncDateStr 同步日期 YYYY-MM-DD，用于兜底
   */
  private toValidOrderDate(value: any, syncDateStr: string): Date {
    let ts: number;
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      ts = value.getTime();
    } else {
      const s = String(syncDateStr || '')
        .trim()
        .slice(0, 10);
      const d = new Date(s + 'T12:00:00.000Z');
      ts = Number.isNaN(d.getTime()) ? Date.now() : d.getTime();
    }
    return new Date(ts);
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
      this.logger.warn(`订单数据键: ${Object.keys(order).join(', ')} `);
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
    const parseElemeTime = (timeStr: string): Date | null => {
      if (!timeStr || typeof timeStr !== 'string') return null;
      // 解析ISO格式时间字符串（无时区标识，当作北京时间）
      const match = timeStr.match(
        /(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/,
      );
      if (match) {
        const year = parseInt(match[1], 10);
        const month = parseInt(match[2], 10) - 1;
        const day = parseInt(match[3], 10);
        const hour = parseInt(match[4], 10);
        const minute = parseInt(match[5], 10);
        const second = parseInt(match[6], 10);
        // 将北京时间转换为UTC时间（减去8小时）
        const beijingTimestamp = Date.UTC(
          year,
          month,
          day,
          hour,
          minute,
          second,
        );
        return new Date(beijingTimestamp - 8 * 60 * 60 * 1000);
      }
      // 如果不是标准格式，尝试直接解析（向后兼容）
      const d = new Date(timeStr);
      return Number.isNaN(d.getTime()) ? null : d;
    };

    const rawTime =
      order.activeTime ?? order.createTime ?? order.orderTime ?? null;
    const parsedTime = rawTime ? parseElemeTime(String(rawTime)) : null;
    // 仅使用解析成功的时间，否则用当前时间（saveOrderData 中会用同步日期兜底 Invalid Date）
    const orderTime =
      parsedTime && !Number.isNaN(parsedTime.getTime())
        ? parsedTime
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

        // 强制有效 orderDate（始终用时间戳 new Date(ts)），避免 Mongoose Cast 报错
        const safeOrderDate = this.toValidOrderDate(parsed.orderDate, date);

        // 检查订单是否已存在
        const existing = await this.elemeOrderModel
          .findOne({ orderId: parsed.orderId })
          .exec();

        const now = new Date();
        // orderDate 始终用时间戳构造，确保 Mongoose 收到有效 Date
        const orderDateTs = safeOrderDate.getTime();
        const finalOrderDate =
          Number.isNaN(orderDateTs) || orderDateTs <= 0
            ? this.toValidOrderDate(null, date)
            : new Date(orderDateTs);
        const orderDataToSave: Record<string, any> = {
          orderId: parsed.orderId,
          orderDate: finalOrderDate,
          storeId: parsed.storeId,
          storeName: parsed.storeName,
          status: parsed.status,
          amount: parsed.amount,
          actualAmount: parsed.actualAmount,
          expectedIncome: parsed.expectedIncome,
          orderData: order,
          syncConfigId: configId,
          syncedAt: now,
        };

        if (existing) {
          // 订单已存在，更新数据（特别是状态可能会变化）
          const oldStatus = existing.status;
          Object.assign(existing, orderDataToSave);
          (existing as any).orderDate = orderDataToSave.orderDate;
          await existing.save();
          savedCount++; // 更新也算作保存
          const statusChanged = oldStatus !== parsed.status;
          this.logger.log(
            `🔄 订单已更新: ${parsed.orderId}, 状态: ${parsed.status}${statusChanged ? ` (原状态: ${oldStatus || '未知'})` : ''} `,
          );
        } else {
          // 创建新订单记录
          await this.elemeOrderModel.create(orderDataToSave);
          savedCount++;
          this.logger.log(
            `✅ 成功保存订单: ${parsed.orderId}, 门店: ${parsed.storeName}, 金额: ${parsed.actualAmount}, 预计收入: ${parsed.expectedIncome} `,
          );
        }
      } catch (error: any) {
        errorCount++;
        this.logger.error(
          `保存订单数据失败: ${error.message}, 订单ID: ${order.orderIdView?.orderId || order.orderId || '未知'} `,
        );
        this.logger.error(`错误堆栈: ${error.stack} `);
      }
    }

    this.logger.log(
      `日期 ${date} 订单数据保存完成 - 成功: ${savedCount}, 跳过: ${skippedCount}, 失败: ${errorCount} `,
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
        this.logger.log(`使用配置: ${configName} `);
        // 从配置中获取shopId（如果配置中有）
        if (config.bodyParams?.params?.shopId) {
          shopId = config.bodyParams.params.shopId;
          this.logger.log(`从配置中获取shopId: ${shopId} `);
        }
      }

      // 构建时间范围（格式必须为 YYYY-MM-DDTHH:mm:ss，无空格，否则 API 可能返回空）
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

        // 支持多种响应格式：优先使用 result.orders，兼容 queryAllOrders 多种返回结构
        const rawResult = response?.result;
        const orders =
          (Array.isArray(rawResult) ? rawResult : null) || // result 本身为数组
          response?.result?.orders ||
          response?.result?.recordList ||
          response?.result?.orderList ||
          response?.result?.data ||
          response?.result?.list ||
          response?.result?.items ||
          response?.data ||
          response?.orders ||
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
            // 记录响应结构以便调试（便于排查为何取不到订单）
            const topKeys =
              response && typeof response === 'object'
                ? Object.keys(response)
                : [];
            const resultKeys =
              response?.result &&
              typeof response.result === 'object' &&
              !Array.isArray(response.result)
                ? Object.keys(response.result)
                : Array.isArray(response?.result)
                  ? ['(array)']
                  : [];
            this.logger.warn(
              `日期 ${date} 没有获取到订单数据。响应顶层: ${topKeys.join(', ') || '(无)'}; result 键: ${resultKeys.join(', ') || '(空或非对象)'}`,
            );
            const sample = JSON.stringify(response).substring(0, 400);
            this.logger.debug(`响应示例: ${sample}`);
          }
        }
      }

      this.logger.log(`获取到 ${allOrders.length} 条订单数据`);

      if (allOrders.length > 0) {
        // 显示第一条订单的结构，便于调试
        this.logger.debug(
          `第一条订单的键: ${Object.keys(allOrders[0]).join(', ')} `,
        );
        if (allOrders[0].orderIdView) {
          this.logger.debug(
            `订单ID位置: orderIdView.orderId = ${allOrders[0].orderIdView.orderId} `,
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
      this.logger.error(`同步订单数据失败: ${error.message} `);
      return {
        success: false,
        message: `同步失败: ${error.message} `,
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
    const startDate = new Date(`${date} T00:00:00`);
    const endDate = new Date(`${date} T23: 59: 59`);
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
    const startDate = new Date(`${date} T00:00:00`);
    const endDate = new Date(`${date} T23: 59: 59`);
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
