/**
 * 强制跳过"加载账号"，直接进入登录界面
 * 用于解决账号查询接口卡住的问题
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

async function forceSkipAccountLoading() {
  console.log('========================================');
  console.log('强制跳过"加载账号"测试');
  console.log('========================================\n');

  const loginUrl = 'https://melody.shop.ele.me/login';
  const userDataDir = './playwright-data/eleme-clean';
  
  // 使用新的数据目录，避免旧数据干扰
  console.log(`使用全新的数据目录: ${userDataDir}`);
  console.log('提示：这样可以避免旧 Cookie 或缓存导致的问题\n');

  const screenshotDir = './debug-screenshots';
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  let context;
  try {
    console.log('正在启动浏览器...\n');
    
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

    console.log('✓ 浏览器启动成功\n');

    const page = await context.newPage();
    
    // 拦截可能卡住的账号查询接口
    console.log('设置接口拦截规则...');
    await page.route('**/*', (route) => {
      const url = route.request().url();
      
      // 如果是账号查询相关接口，直接返回空数据（模拟成功）
      if (url.includes('/account/') || url.includes('/user/query') || 
          url.includes('/merchant/list')) {
        console.log(`🚫 拦截接口: ${url.substring(0, 80)}...`);
        console.log('   返回模拟数据（空账号列表）\n');
        
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: {
            'Access-Control-Allow-Origin': '*',
          },
          body: JSON.stringify({
            success: true,
            code: 0,
            data: [],
            message: 'success'
          })
        });
      } else {
        // 其他请求正常通过
        route.continue();
      }
    });
    console.log('✓ 接口拦截规则已设置\n');

    console.log(`访问登录页: ${loginUrl}\n`);

    await page.goto(loginUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });

    console.log('✓ 页面导航完成\n');
    console.log('等待10秒，观察页面状态...\n');

    // 等待10秒，看页面是否正常显示
    for (let i = 1; i <= 10; i++) {
      await page.waitForTimeout(1000);
      
      const state = await page.evaluate(() => {
        const bodyText = document.body?.innerText || '';
        return {
          hasLoadingText: bodyText.includes('加载账号') || bodyText.includes('加载中'),
          hasQRCode: !!document.querySelector('img[src*="qrcode"], canvas'),
          bodyPreview: bodyText.substring(0, 200)
        };
      });
      
      if (state.hasQRCode) {
        console.log(`✅ [${i}秒] 检测到二维码！页面加载成功！\n`);
        break;
      }
      
      if (i % 2 === 0) {
        console.log(`[${i}秒] 加载中: ${state.hasLoadingText ? '是' : '否'}, 有二维码: ${state.hasQRCode ? '是' : '否'}`);
      }
    }

    // 最终状态检查
    console.log('\n========================================');
    console.log('最终页面状态');
    console.log('========================================\n');

    const finalState = await page.evaluate(() => {
      const bodyText = document.body?.innerText || '';
      return {
        url: window.location.href,
        title: document.title,
        bodyText: bodyText.substring(0, 500),
        hasLoadingText: bodyText.includes('加载账号') || bodyText.includes('加载中'),
        hasQRCode: !!document.querySelector('img[src*="qrcode"], canvas'),
        hasAccountList: !!document.querySelector('[class*="account"], [class*="shop"]'),
      };
    });

    console.log(`URL: ${finalState.url}`);
    console.log(`标题: ${finalState.title}`);
    console.log(`显示"加载账号": ${finalState.hasLoadingText ? '❌ 是（仍在加载）' : '✓ 否'}`);
    console.log(`有二维码: ${finalState.hasQRCode ? '✓ 是' : '❌ 否'}`);
    console.log(`有账号列表: ${finalState.hasAccountList ? '✓ 是' : '❌ 否'}\n`);

    console.log('页面内容:');
    console.log('----------------------------------------');
    console.log(finalState.bodyText);
    console.log('----------------------------------------\n');

    // 截图
    const screenshotPath = path.join(screenshotDir, `eleme-force-skip-${Date.now()}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: true });
    console.log(`📸 页面截图: ${screenshotPath}\n`);

    console.log('========================================');
    console.log('测试结论');
    console.log('========================================\n');

    if (finalState.hasQRCode) {
      console.log('✅ 成功！通过拦截接口跳过了"加载账号"');
      console.log('\n建议：');
      console.log('  1. 将拦截规则添加到正式的登录代码中');
      console.log('  2. 或者清除浏览器数据后重试（rm -rf ./playwright-data/eleme）');
      console.log('  3. 现在可以在浏览器中扫码登录\n');
      
      console.log('浏览器将保持打开，可以尝试扫码登录');
      console.log('登录成功后按 Ctrl+C 退出\n');
      
      // 保持打开
      await new Promise(() => {});
    } else if (!finalState.hasLoadingText) {
      console.log('⚠️  "加载账号"文本消失了，但没有看到二维码');
      console.log('请检查：');
      console.log('  1. 浏览器窗口中实际显示的内容');
      console.log('  2. 截图文件');
      console.log('  3. 是否有错误提示\n');
    } else {
      console.log('❌ 拦截方案无效，页面仍在"加载账号"');
      console.log('\n可能的原因：');
      console.log('  1. 拦截的接口URL不对（需要找到实际的接口）');
      console.log('  2. 使用了 WebSocket 或其他通信方式');
      console.log('  3. 前端逻辑问题（即使接口返回也不继续）\n');
      
      console.log('建议：');
      console.log('  1. 先运行 node test-eleme-account-api.js 找到实际的接口URL');
      console.log('  2. 在普通浏览器中打开开发者工具，查看Network标签');
      console.log('  3. 提供卡住的接口URL，我来更新拦截规则\n');
    }

    console.log('浏览器将在 30 秒后关闭...');
    await page.waitForTimeout(30000);
    await context.close();
    
  } catch (error) {
    console.error(`\n测试失败: ${error.message}`);
    console.error(error.stack);
    
    if (context) {
      await context.close();
    }
    process.exit(1);
  }
}

forceSkipAccountLoading().catch((error) => {
  console.error('测试过程中出现错误:', error);
  process.exit(1);
});
