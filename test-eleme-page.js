/**
 * 测试饿了么页面访问和登录页面状态
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

async function testElemePage() {
  console.log('========================================');
  console.log('测试饿了么页面访问');
  console.log('========================================\n');

  // 确保截图目录存在
  const screenshotDir = './debug-screenshots';
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
    console.log(`✓ 创建截图目录: ${screenshotDir}\n`);
  }

  const userDataDir = './playwright-data/eleme';
  console.log(`使用持久化上下文: ${userDataDir}\n`);

  let context;
  try {
    // 启动持久化浏览器上下文（有界面）
    context = await chromium.launchPersistentContext(userDataDir, {
      headless: false,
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
      window.chrome = { runtime: {} };
    });

    console.log('✓ 浏览器启动成功\n');

    const page = await context.newPage();
    console.log('✓ 创建新页面\n');

    // 测试多个可能的 URL（优先测试用户提供的正确 URL）
    const urls = [
      'https://melody.shop.ele.me/logined?add=1', // ⭐ 正确的登录页面
      'https://napos-order-pc.faas.ele.me/',
      'https://h5.ele.me/login/',
      'https://napos.ele.me/',
      'https://e.ele.me/login',
    ];

    for (const url of urls) {
      console.log(`\n尝试访问: ${url}`);
      console.log('----------------------------------------');

      try {
        await page.goto(url, {
          waitUntil: 'networkidle',
          timeout: 30000,
        });

        // 等待页面稳定
        await page.waitForTimeout(3000);

        // 获取页面信息
        const currentUrl = page.url();
        const title = await page.title();

        console.log(`✓ 页面加载成功`);
        console.log(`  当前URL: ${currentUrl}`);
        console.log(`  页面标题: ${title}`);

        // 检查页面内容
        const pageInfo = await page.evaluate(() => {
          const bodyText = document.body?.innerText || '';
          const hasQRCode = !!document.querySelector(
            'img[src*="qrcode"], canvas, .qrcode, [class*="qr"], [class*="QR"]'
          );
          const hasLoginButton = !!document.querySelector(
            'button[type="submit"], .login-btn, [class*="login"], [class*="Login"]'
          );
          const hasInputField = !!document.querySelector(
            'input[type="text"], input[type="password"], input[name*="user"], input[name*="phone"]'
          );
          const hasScanText = bodyText.includes('扫码') || bodyText.includes('扫描');

          return {
            bodyTextPreview: bodyText.substring(0, 300),
            bodyLength: bodyText.length,
            hasQRCode,
            hasLoginButton,
            hasInputField,
            hasScanText,
          };
        });

        console.log(`\n页面内容分析:`);
        console.log(`  - 页面文本长度: ${pageInfo.bodyLength} 字符`);
        console.log(`  - 有二维码元素: ${pageInfo.hasQRCode ? '✓ 是' : '✗ 否'}`);
        console.log(`  - 有登录按钮: ${pageInfo.hasLoginButton ? '✓ 是' : '✗ 否'}`);
        console.log(`  - 有输入框: ${pageInfo.hasInputField ? '✓ 是' : '✗ 否'}`);
        console.log(`  - 包含"扫码"文本: ${pageInfo.hasScanText ? '✓ 是' : '✗ 否'}`);

        if (pageInfo.bodyTextPreview) {
          console.log(`\n页面文本预览:`);
          console.log(`"${pageInfo.bodyTextPreview}"`);
        }

        // 检查 Cookie
        const cookies = await context.cookies();
        console.log(`\n当前 Cookie 数量: ${cookies.length}`);
        if (cookies.length > 0) {
          console.log('Cookie 列表:');
          cookies.forEach((cookie) => {
            console.log(`  - ${cookie.name}: ${cookie.value.substring(0, 20)}...`);
          });
        }

        // 截图
        const screenshotPath = path.join(
          screenshotDir,
          `eleme-${url.replace(/[^a-z0-9]/gi, '_')}-${Date.now()}.png`
        );
        await page.screenshot({ path: screenshotPath, fullPage: true });
        console.log(`\n📸 页面截图已保存: ${screenshotPath}`);

        // 如果这是一个登录页面，停止测试
        if (pageInfo.hasQRCode || pageInfo.hasScanText || pageInfo.hasLoginButton) {
          console.log('\n✓ 这似乎是一个登录页面！');
          console.log('\n提示：');
          console.log('  1. 请检查浏览器窗口中的页面');
          console.log('  2. 如果看到二维码，可以尝试扫码登录');
          console.log('  3. 登录成功后，下次访问将自动使用登录状态');
          console.log('\n浏览器将保持打开状态，按 Ctrl+C 关闭...');

          // 保持浏览器打开
          await new Promise(() => {}); // 永久等待
        }
      } catch (error) {
        console.log(`✗ 访问失败: ${error.message}`);
      }
    }

    console.log('\n所有 URL 测试完成');
    console.log('提示：如果所有 URL 都无法加载登录页面，可能是：');
    console.log('  1. 网络连接问题');
    console.log('  2. 饿了么网站维护');
    console.log('  3. 需要使用特定的域名或入口');
    console.log('\n浏览器将在 30 秒后自动关闭...');

    await page.waitForTimeout(30000);
    await context.close();
  } catch (error) {
    console.error(`\n测试失败: ${error.message}`);
    if (context) {
      await context.close();
    }
    process.exit(1);
  }
}

// 运行测试
testElemePage().catch((error) => {
  console.error('测试过程中出现错误:', error);
  process.exit(1);
});
