/**
 * 诊断饿了么"账号查询接口卡住"问题
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

async function diagnoseAccountAPI() {
  console.log('========================================');
  console.log('饿了么账号查询接口诊断');
  console.log('========================================\n');

  const loginUrl = 'https://melody.shop.ele.me/login';
  const userDataDir = './playwright-data/eleme';
  
  // 确保截图目录存在
  const screenshotDir = './debug-screenshots';
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  let context;
  try {
    console.log('正在启动浏览器（持久化上下文）...\n');
    
    context = await chromium.launchPersistentContext(userDataDir, {
      headless: false,  // 显示浏览器，方便观察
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

    // 收集所有网络请求
    const requests = [];
    const responses = [];
    let accountApiRequests = [];
    
    page.on('request', (request) => {
      const url = request.url();
      const method = request.method();
      const timestamp = new Date().toISOString();
      
      requests.push({ url, method, timestamp });
      
      // 检测可能的账号查询接口
      if (url.includes('account') || url.includes('user') || 
          url.includes('login') || url.includes('query') || 
          url.includes('shop') || url.includes('merchant')) {
        console.log(`📡 [${timestamp}] 请求: ${method} ${url.substring(0, 80)}...`);
        accountApiRequests.push({ url, method, timestamp, status: 'pending' });
      }
    });
    
    page.on('response', async (response) => {
      const url = response.url();
      const status = response.status();
      const timestamp = new Date().toISOString();
      
      responses.push({ url, status, timestamp });
      
      // 检测账号查询接口的响应
      if (url.includes('account') || url.includes('user') || 
          url.includes('login') || url.includes('query') ||
          url.includes('shop') || url.includes('merchant')) {
        console.log(`📥 [${timestamp}] 响应: ${status} ${url.substring(0, 80)}...`);
        
        // 更新请求状态
        const req = accountApiRequests.find(r => r.url === url && r.status === 'pending');
        if (req) {
          req.status = status;
          req.responseTime = timestamp;
        }
        
        // 如果是 200，尝试获取响应内容
        if (status === 200) {
          try {
            const contentType = response.headers()['content-type'] || '';
            if (contentType.includes('json')) {
              const data = await response.json();
              console.log(`   响应数据: ${JSON.stringify(data).substring(0, 200)}...\n`);
            }
          } catch (e) {
            console.log('   (无法解析响应数据)\n');
          }
        } else if (status >= 400) {
          console.log(`   ❌ 错误状态码: ${status}\n`);
        }
      }
    });
    
    page.on('requestfailed', (request) => {
      const url = request.url();
      const failure = request.failure();
      console.log(`❌ 请求失败: ${url.substring(0, 80)}...`);
      console.log(`   失败原因: ${failure?.errorText || '未知'}\n`);
      
      // 标记账号查询接口失败
      const req = accountApiRequests.find(r => r.url === url && r.status === 'pending');
      if (req) {
        req.status = 'failed';
        req.error = failure?.errorText || '未知错误';
      }
    });

    console.log(`访问登录页: ${loginUrl}\n`);
    console.log('----------------------------------------');
    console.log('网络请求监听已启动');
    console.log('----------------------------------------\n');

    // 访问页面
    await page.goto(loginUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });

    console.log('✓ 页面初始导航完成\n');
    console.log('等待60秒，观察网络请求...\n');

    // 等待60秒，期间持续输出状态
    for (let i = 0; i < 60; i++) {
      await page.waitForTimeout(1000);
      
      // 每5秒输出一次状态
      if (i % 5 === 0) {
        console.log(`[${i}秒] 总请求: ${requests.length}, 总响应: ${responses.length}, 账号相关: ${accountApiRequests.length}`);
        
        // 检查是否还有pending的账号查询请求
        const pending = accountApiRequests.filter(r => r.status === 'pending');
        if (pending.length > 0) {
          console.log(`   ⏳ 等待响应的账号接口: ${pending.length} 个`);
          pending.forEach(r => {
            const waitTime = (Date.now() - new Date(r.timestamp).getTime()) / 1000;
            console.log(`      - ${r.url.substring(0, 60)}... (等待 ${waitTime.toFixed(0)}秒)`);
          });
        }
      }
      
      // 检查页面状态
      const pageState = await page.evaluate(() => {
        const bodyText = document.body?.innerText || '';
        return {
          hasLoadingText: bodyText.includes('加载账号') || bodyText.includes('加载中'),
          hasQRCode: !!document.querySelector('img[src*="qrcode"], canvas'),
          hasAccountList: !!document.querySelector('[class*="account"], [class*="shop"]'),
        };
      });
      
      if (pageState.hasQRCode) {
        console.log(`\n✅ [${i}秒] 检测到二维码，页面加载完成！\n`);
        break;
      }
      
      if (pageState.hasAccountList) {
        console.log(`\n✅ [${i}秒] 检测到账号列表！\n`);
        break;
      }
      
      if (!pageState.hasLoadingText && i > 10) {
        console.log(`\n✓ [${i}秒] "加载账号"文本已消失\n`);
        break;
      }
    }

    console.log('\n========================================');
    console.log('诊断结果');
    console.log('========================================\n');

    // 总结网络请求
    console.log(`总网络请求数: ${requests.length}`);
    console.log(`总响应数: ${responses.length}`);
    console.log(`账号相关接口数: ${accountApiRequests.length}\n`);

    if (accountApiRequests.length > 0) {
      console.log('账号相关接口详情:');
      console.log('----------------------------------------');
      accountApiRequests.forEach((req, index) => {
        console.log(`${index + 1}. ${req.method} ${req.url}`);
        console.log(`   状态: ${req.status}`);
        console.log(`   请求时间: ${req.timestamp}`);
        if (req.responseTime) {
          const duration = (new Date(req.responseTime).getTime() - new Date(req.timestamp).getTime()) / 1000;
          console.log(`   响应时间: ${req.responseTime} (耗时 ${duration.toFixed(2)}秒)`);
        } else if (req.status === 'pending') {
          console.log(`   ❌ 状态: 仍在等待响应（可能卡住了！）`);
        }
        if (req.error) {
          console.log(`   ❌ 错误: ${req.error}`);
        }
        console.log();
      });
      
      // 检查是否有卡住的请求
      const stuck = accountApiRequests.filter(r => r.status === 'pending');
      if (stuck.length > 0) {
        console.log('⚠️  警告：以下接口可能卡住了（一直没有响应）:');
        stuck.forEach(r => {
          console.log(`   - ${r.url}`);
        });
        console.log();
      }
    } else {
      console.log('⚠️  未检测到任何账号查询相关的接口调用');
      console.log('可能的原因：');
      console.log('  1. 接口URL不包含 account/user/login/query 等关键词');
      console.log('  2. 页面根本没有发起账号查询请求');
      console.log('  3. 使用了 WebSocket 或其他方式通信\n');
    }

    // 获取最终页面状态
    console.log('最终页面状态:');
    console.log('----------------------------------------');
    const finalUrl = page.url();
    const title = await page.title();
    console.log(`URL: ${finalUrl}`);
    console.log(`标题: ${title}\n`);

    const finalState = await page.evaluate(() => {
      const bodyText = document.body?.innerText || '';
      return {
        bodyText: bodyText.substring(0, 500),
        hasLoadingText: bodyText.includes('加载账号') || bodyText.includes('加载中'),
        hasQRCode: !!document.querySelector('img[src*="qrcode"], canvas'),
        hasAccountList: !!document.querySelector('[class*="account"], [class*="shop"]'),
      };
    });

    if (finalState.hasLoadingText) {
      console.log('❌ 页面仍然显示"加载账号"或"加载中"');
    } else {
      console.log('✓ 页面不再显示加载文本');
    }

    if (finalState.hasQRCode) {
      console.log('✓ 页面有二维码（可以扫码登录）');
    }

    if (finalState.hasAccountList) {
      console.log('✓ 页面有账号列表（可能需要选择账号）');
    }

    console.log('\n页面内容预览:');
    console.log('----------------------------------------');
    console.log(finalState.bodyText);
    console.log('----------------------------------------\n');

    // 截图
    const screenshotPath = path.join(screenshotDir, `eleme-account-debug-${Date.now()}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: true });
    console.log(`📸 页面截图已保存: ${screenshotPath}\n`);

    console.log('========================================');
    console.log('建议');
    console.log('========================================\n');

    const stuckRequests = accountApiRequests.filter(r => r.status === 'pending');
    if (stuckRequests.length > 0) {
      console.log('🔧 检测到接口卡住，建议解决方案：\n');
      console.log('1. 清除浏览器缓存和数据');
      console.log('   rm -rf ./playwright-data/eleme\n');
      
      console.log('2. 使用无痕模式（不使用持久化上下文）');
      console.log('   修改代码: await this.initBrowser(false, false)\n');
      
      console.log('3. 检查网络连接和防火墙设置\n');
      
      console.log('4. 手动访问登录页，看是否能正常加载');
      console.log(`   浏览器访问: ${loginUrl}\n`);
      
      console.log('5. 如果接口URL已知，可以手动调用测试');
      stuckRequests.forEach(r => {
        console.log(`   curl "${r.url}"\n`);
      });
    } else if (accountApiRequests.length === 0) {
      console.log('ℹ️  未检测到账号查询接口，可能：\n');
      console.log('1. 不需要查询账号（直接显示登录界面）');
      console.log('2. 使用了不同的接口命名');
      console.log('3. 使用了 WebSocket 或其他通信方式\n');
      console.log('建议：查看浏览器开发者工具的 Network 标签，找到实际的接口URL\n');
    } else {
      console.log('✓ 所有账号查询接口都已成功响应\n');
      console.log('如果页面仍有问题，请：');
      console.log('1. 检查浏览器窗口的实际显示');
      console.log('2. 查看截图文件');
      console.log('3. 检查是否需要手动选择账号\n');
    }

    console.log('浏览器将保持打开状态，方便你检查');
    console.log('按 Ctrl+C 退出\n');

    // 保存诊断报告
    const reportPath = './debug-screenshots/eleme-account-api-report.json';
    fs.writeFileSync(reportPath, JSON.stringify({
      timestamp: new Date().toISOString(),
      loginUrl,
      finalUrl,
      title,
      requests: requests.length,
      responses: responses.length,
      accountApiRequests,
      finalState,
      stuckRequests: stuckRequests.map(r => ({
        url: r.url,
        method: r.method,
        waitingTime: (Date.now() - new Date(r.timestamp).getTime()) / 1000 + '秒'
      }))
    }, null, 2));
    console.log(`📄 诊断报告已保存: ${reportPath}\n`);

    // 保持浏览器打开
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

diagnoseAccountAPI().catch((error) => {
  console.error('诊断过程中出现错误:', error);
  process.exit(1);
});
