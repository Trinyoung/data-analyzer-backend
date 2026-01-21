/**
 * 测试正确的饿了么登录页面
 * URL: https://melody.shop.ele.me/logined?add=1
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

async function testCorrectElemeURL() {
  console.log('========================================');
  console.log('测试饿了么正确的登录页面');
  console.log('========================================\n');

  const loginUrl = 'https://melody.shop.ele.me/logined?add=1';
  console.log(`登录 URL: ${loginUrl}\n`);

  // 确保截图目录存在
  const screenshotDir = './debug-screenshots';
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
    console.log(`✓ 创建截图目录: ${screenshotDir}\n`);
  }

  const userDataDir = './playwright-data/eleme';
  console.log(`使用持久化上下文: ${userDataDir}`);
  console.log('提示：登录状态会自动保存到此目录\n');

  let context;
  try {
    console.log('正在启动浏览器...');
    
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

    console.log(`访问登录页面: ${loginUrl}`);
    console.log('等待页面加载...\n');

    await page.goto(loginUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });

    console.log('✓ 页面初始导航完成\n');

    // 等待"加载账号"过程
    console.log('等待页面加载完成...');
    console.log('提示：如果页面显示"加载账号"或转圈，请耐心等待\n');
    
    await page.waitForTimeout(3000);
    
    // 智能等待加载完成
    try {
      console.log('检测页面加载状态（最多等待45秒）...');
      await Promise.race([
        // 等待加载文本消失或二维码出现
        page.waitForFunction(
          () => {
            const loadingTexts = ['加载账号', '加载中', 'loading', 'Loading', '加载', '请稍候'];
            const bodyText = document.body?.innerText || '';
            const hasLoadingText = loadingTexts.some(text => bodyText.includes(text));
            
            const hasQRCode = !!document.querySelector(
              'img[src*="qrcode"], img[src*="qr"], canvas, .qrcode, [class*="qr"]'
            );
            
            return hasQRCode || !hasLoadingText;
          },
          { timeout: 45000, polling: 1000 }
        ),
        // 或者等待二维码出现
        page.waitForSelector('img[src*="qrcode"], img[src*="qr"], canvas', { 
          timeout: 45000,
          state: 'visible'
        }).catch(() => null),
        // 或者最多45秒
        page.waitForTimeout(45000)
      ]);
      console.log('✓ 页面加载检测完成\n');
    } catch (error) {
      console.log('⚠️  加载检测超时，继续执行...\n');
    }

    // 额外等待页面稳定
    console.log('等待页面完全稳定...');
    await page.waitForTimeout(5000);

    console.log('✓ 页面加载完成\n');
    console.log('========================================');
    console.log('页面信息');
    console.log('========================================\n');

    // 获取页面信息
    const currentUrl = page.url();
    const title = await page.title();

    console.log(`当前 URL: ${currentUrl}`);
    console.log(`页面标题: ${title}\n`);

    // 检查是否重定向
    if (currentUrl !== loginUrl) {
      console.log(`⚠️  页面发生了重定向`);
      console.log(`   从: ${loginUrl}`);
      console.log(`   到: ${currentUrl}\n`);
    }

    // 检查页面内容
    console.log('页面内容分析:');
    const pageInfo = await page.evaluate(() => {
      const bodyText = document.body?.innerText || '';
      
      // 检查各种登录元素
      const hasQRCode = !!document.querySelector(
        'img[src*="qrcode"], img[src*="qr"], canvas, .qrcode, .qr-code, [class*="qr"], [class*="QR"]'
      );
      
      const hasLoginButton = !!document.querySelector(
        'button[type="submit"], .login-btn, [class*="login"], [class*="Login"]'
      );
      
      const hasInputField = !!document.querySelector(
        'input[type="text"], input[type="password"], input[name*="user"], input[name*="phone"], input[name*="account"]'
      );
      
      const hasScanText = 
        bodyText.includes('扫码') || 
        bodyText.includes('扫描') || 
        bodyText.includes('二维码') ||
        bodyText.includes('商家版') ||
        bodyText.includes('App');

      // 查找特定的登录相关文本
      const loginKeywords = ['登录', '扫码', '商家', 'App', '二维码'];
      const foundKeywords = loginKeywords.filter(keyword => bodyText.includes(keyword));

      return {
        bodyTextPreview: bodyText.substring(0, 500),
        bodyLength: bodyText.length,
        hasQRCode,
        hasLoginButton,
        hasInputField,
        hasScanText,
        foundKeywords,
      };
    });

    console.log(`  - 页面文本长度: ${pageInfo.bodyLength} 字符`);
    console.log(`  - 有二维码元素: ${pageInfo.hasQRCode ? '✓ 是' : '✗ 否'}`);
    console.log(`  - 有登录按钮: ${pageInfo.hasLoginButton ? '✓ 是' : '✗ 否'}`);
    console.log(`  - 有输入框: ${pageInfo.hasInputField ? '✓ 是' : '✗ 否'}`);
    console.log(`  - 包含登录相关文本: ${pageInfo.hasScanText ? '✓ 是' : '✗ 否'}`);
    
    if (pageInfo.foundKeywords.length > 0) {
      console.log(`  - 找到的关键词: ${pageInfo.foundKeywords.join(', ')}`);
    }

    if (pageInfo.bodyTextPreview) {
      console.log(`\n页面文本预览:`);
      console.log('----------------------------------------');
      console.log(pageInfo.bodyTextPreview);
      console.log('----------------------------------------');
    }

    // 检查 Cookie
    const cookies = await context.cookies();
    console.log(`\n当前 Cookie 数量: ${cookies.length}`);
    
    if (cookies.length > 0) {
      console.log('\nCookie 列表（前10个）:');
      cookies.slice(0, 10).forEach((cookie) => {
        const value = cookie.value.length > 30 ? cookie.value.substring(0, 30) + '...' : cookie.value;
        console.log(`  - ${cookie.name}: ${value}`);
      });
    }

    // 检查登录状态
    const isLoggedIn = await page.evaluate(() => {
      const cookies = document.cookie;
      return (
        cookies.includes('USERID') ||
        cookies.includes('SID') ||
        cookies.includes('ELEME_KEY') ||
        cookies.includes('ubt_ssid') ||
        cookies.includes('track_id')
      );
    });

    console.log(`\n登录状态: ${isLoggedIn ? '✅ 已登录' : '❌ 未登录'}`);

    // 截图
    const screenshotPath = path.join(screenshotDir, `eleme-melody-${Date.now()}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: true });
    console.log(`\n📸 页面截图已保存: ${screenshotPath}`);

    console.log('\n========================================');
    console.log('测试结果');
    console.log('========================================\n');

    if (pageInfo.hasQRCode || pageInfo.hasScanText) {
      console.log('✅ 成功！这是一个有效的登录页面\n');
      
      if (isLoggedIn) {
        console.log('✅ 检测到已登录状态，无需重新登录！');
        console.log('\n下一步：可以直接测试订单同步');
        console.log('运行: node test-login.js');
      } else {
        console.log('提示：');
        console.log('  1. 请查看浏览器窗口中的登录页面');
        console.log('  2. 使用饿了么商家版 App 扫描二维码');
        console.log('  3. 完成登录后，登录状态会自动保存');
        console.log('  4. 然后可以测试正式的登录接口');
        console.log('\n现在可以在浏览器中登录，程序将保持运行...');
        console.log('登录完成后按 Ctrl+C 退出\n');
        
        // 等待用户登录
        console.log('等待登录（最多等待 120 秒）...\n');
        
        try {
          await page.waitForFunction(
            () => {
              const cookies = document.cookie;
              return (
                cookies.includes('USERID') ||
                cookies.includes('SID') ||
                cookies.includes('ELEME_KEY') ||
                cookies.includes('ubt_ssid') ||
                cookies.includes('track_id')
              );
            },
            { timeout: 120000, polling: 1000 }
          );
          
          console.log('✅ 检测到登录成功！');
          console.log('登录状态已自动保存\n');
          
          const finalCookies = await context.cookies();
          console.log(`已保存 ${finalCookies.length} 个 Cookie\n`);
          
          console.log('下一步：测试正式的登录接口');
          console.log('运行: node test-login.js\n');
          
          await page.waitForTimeout(3000);
        } catch (error) {
          console.log('\n⏱️  等待超时（120秒）');
          console.log('提示：如果已经登录，登录状态已保存');
          console.log('如果还未登录，请重新运行此脚本\n');
        }
      }
    } else {
      console.log('⚠️  警告：页面可能不是预期的登录页面');
      console.log('请查看截图和浏览器窗口确认\n');
    }

    console.log('浏览器将在 5 秒后关闭...');
    await page.waitForTimeout(5000);
    
    await context.close();
    console.log('\n✓ 测试完成');
    
  } catch (error) {
    console.error(`\n✗ 测试失败: ${error.message}`);
    console.error('\n错误详情:');
    console.error(error.stack);
    
    if (context) {
      await context.close();
    }
    process.exit(1);
  }
}

// 运行测试
testCorrectElemeURL().catch((error) => {
  console.error('测试过程中出现错误:', error);
  process.exit(1);
});
