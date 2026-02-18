/**
 * 检查和清除饿了么前端本地存储
 * 解决"账号加载中"问题
 */
const { chromium } = require('playwright');
const fs = require('fs');

async function checkAndClearLocalStorage() {
  console.log('========================================');
  console.log('饿了么前端本地存储诊断');
  console.log('========================================\n');

  const loginUrl = 'https://melody.shop.ele.me/login';
  const userDataDir = './playwright-data/eleme';
  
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

    console.log(`访问登录页: ${loginUrl}\n`);

    await page.goto(loginUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });

    console.log('✓ 页面加载完成\n');
    
    // 等待页面稳定
    await page.waitForTimeout(3000);

    console.log('========================================');
    console.log('检查前端本地存储');
    console.log('========================================\n');

    // 检查所有本地存储
    const storageData = await page.evaluate(() => {
      const results = {
        localStorage: {},
        sessionStorage: {},
        cookies: document.cookie,
        cookieCount: document.cookie.split(';').filter(c => c.trim()).length
      };

      // LocalStorage
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key) {
            let value = localStorage.getItem(key) || '';
            // 如果值太长，截断
            if (value.length > 200) {
              value = value.substring(0, 200) + '... (截断)';
            }
            results.localStorage[key] = value;
          }
        }
      } catch (e) {
        results.localStorage = { error: e.message };
      }

      // SessionStorage
      try {
        for (let i = 0; i < sessionStorage.length; i++) {
          const key = sessionStorage.key(i);
          if (key) {
            let value = sessionStorage.getItem(key) || '';
            if (value.length > 200) {
              value = value.substring(0, 200) + '... (截断)';
            }
            results.sessionStorage[key] = value;
          }
        }
      } catch (e) {
        results.sessionStorage = { error: e.message };
      }

      return results;
    });

    console.log('📦 LocalStorage 内容:');
    console.log('----------------------------------------');
    if (Object.keys(storageData.localStorage).length > 0) {
      for (const [key, value] of Object.entries(storageData.localStorage)) {
        console.log(`  ${key}: ${value}\n`);
      }
    } else {
      console.log('  (空)\n');
    }

    console.log('📦 SessionStorage 内容:');
    console.log('----------------------------------------');
    if (Object.keys(storageData.sessionStorage).length > 0) {
      for (const [key, value] of Object.entries(storageData.sessionStorage)) {
        console.log(`  ${key}: ${value}\n`);
      }
    } else {
      console.log('  (空)\n');
    }

    console.log('🍪 Cookie 内容:');
    console.log('----------------------------------------');
    console.log(`  总数: ${storageData.cookieCount} 个`);
    console.log(`  内容: ${storageData.cookies.substring(0, 300)}...\n`);

    // 保存完整数据到文件
    const reportPath = './debug-screenshots/eleme-storage-report.json';
    fs.writeFileSync(reportPath, JSON.stringify(storageData, null, 2));
    console.log(`📄 完整存储数据已保存: ${reportPath}\n`);

    console.log('========================================');
    console.log('方案 1：尝试清除本地存储');
    console.log('========================================\n');

    console.log('是否清除本地存储？(y/n)');
    console.log('提示：清除后页面可能会跳过"加载账号"，直接显示登录界面\n');
    console.log('手动操作：');
    console.log('  1. 在浏览器中按 F12 打开开发者工具');
    console.log('  2. 切换到 Console 标签');
    console.log('  3. 输入以下命令：\n');
    console.log('     localStorage.clear();');
    console.log('     sessionStorage.clear();');
    console.log('     location.reload();\n');

    console.log('或者，我可以自动执行清除...\n');

    // 自动清除
    console.log('自动清除本地存储...\n');
    
    await page.evaluate(() => {
      try {
        localStorage.clear();
        console.log('✓ LocalStorage 已清除');
      } catch (e) {
        console.error('清除 LocalStorage 失败:', e.message);
      }
      
      try {
        sessionStorage.clear();
        console.log('✓ SessionStorage 已清除');
      } catch (e) {
        console.error('清除 SessionStorage 失败:', e.message);
      }
    });

    console.log('✓ 本地存储已清除\n');
    console.log('正在刷新页面...\n');

    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(5000);

    console.log('========================================');
    console.log('清除后的页面状态');
    console.log('========================================\n');

    const afterState = await page.evaluate(() => {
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

    console.log(`URL: ${afterState.url}`);
    console.log(`标题: ${afterState.title}`);
    console.log(`显示"加载账号": ${afterState.hasLoadingText ? '❌ 仍在显示' : '✓ 已消失'}`);
    console.log(`有二维码: ${afterState.hasQRCode ? '✓ 是' : '❌ 否'}`);
    console.log(`有账号列表: ${afterState.hasAccountList ? '✓ 是' : '❌ 否'}\n`);

    console.log('页面内容:');
    console.log('----------------------------------------');
    console.log(afterState.bodyText);
    console.log('----------------------------------------\n');

    // 截图
    const screenshotDir = './debug-screenshots';
    const screenshotPath = `${screenshotDir}/eleme-after-clear-${Date.now()}.png`;
    await page.screenshot({ path: screenshotPath, fullPage: true });
    console.log(`📸 清除后截图: ${screenshotPath}\n`);

    console.log('========================================');
    console.log('方案 2：尝试点击"其他账号登录"');
    console.log('========================================\n');

    if (afterState.hasLoadingText) {
      console.log('页面仍在加载，尝试点击"其他账号登录"按钮...\n');
      
      const clicked = await page.evaluate(() => {
        // 查找所有按钮和链接
        const elements = Array.from(document.querySelectorAll('button, a, div, span'));
        
        for (const el of elements) {
          const text = (el as HTMLElement).innerText || '';
          // 查找"其他账号登录"相关的按钮
          if (text.includes('其他账号') || text.includes('清空') || text.includes('重新登录')) {
            console.log('找到按钮:', text);
            (el as HTMLElement).click();
            return { success: true, text };
          }
        }
        
        return { success: false };
      });

      if (clicked.success) {
        console.log(`✓ 已点击按钮: ${clicked.text}\n`);
        console.log('等待页面响应...\n');
        await page.waitForTimeout(3000);
        
        const finalState = await page.evaluate(() => {
          const bodyText = document.body?.innerText || '';
          return {
            bodyText: bodyText.substring(0, 500),
            hasLoadingText: bodyText.includes('加载账号') || bodyText.includes('加载中'),
            hasQRCode: !!document.querySelector('img[src*="qrcode"], canvas'),
          };
        });
        
        console.log('点击后的状态:');
        console.log(`  显示"加载账号": ${finalState.hasLoadingText ? '❌ 仍在显示' : '✓ 已消失'}`);
        console.log(`  有二维码: ${finalState.hasQRCode ? '✓ 是' : '❌ 否'}\n`);
        
        const afterClickPath = `${screenshotDir}/eleme-after-click-${Date.now()}.png`;
        await page.screenshot({ path: afterClickPath, fullPage: true });
        console.log(`📸 点击后截图: ${afterClickPath}\n`);
      } else {
        console.log('❌ 未找到"其他账号登录"按钮\n');
      }
    }

    console.log('========================================');
    console.log('结论和建议');
    console.log('========================================\n');

    if (!afterState.hasLoadingText) {
      console.log('✅ 成功！清除本地存储后，"加载账号"文本已消失');
      console.log('\n建议：在登录代码中添加清除本地存储的逻辑\n');
    } else {
      console.log('⚠️  清除本地存储后仍在加载');
      console.log('\n可能的原因：');
      console.log('  1. 前端 JavaScript 在等待某个异步操作');
      console.log('  2. IndexedDB 中还有数据');
      console.log('  3. 前端逻辑问题\n');
      console.log('建议：');
      console.log('  1. 点击"其他账号登录"按钮手动跳过');
      console.log('  2. 或者使用完全新的数据目录');
      console.log('  3. 或者注入 JavaScript 强制跳过加载状态\n');
    }

    console.log('浏览器将保持打开，可以手动操作');
    console.log('按 Ctrl+C 退出\n');

    // 保持打开
    await new Promise(() => {});
    
  } catch (error) {
    console.error(`\n诊断失败: ${error.message}`);
    console.error(error.stack);
    
    if (context) {
      await context.close();
    }
    process.exit(1);
  }
}

checkAndClearLocalStorage().catch((error) => {
  console.error('过程中出现错误:', error);
  process.exit(1);
});
