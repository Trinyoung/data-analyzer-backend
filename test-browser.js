/**
 * Playwright浏览器启动测试脚本
 * 用于验证浏览器是否能正常启动和显示
 */

const { chromium } = require('playwright');

async function testBrowser() {
  console.log('');
  console.log('╔════════════════════════════════════════════════════════╗');
  console.log('║       🧪 Playwright浏览器启动测试                     ║');
  console.log('╚════════════════════════════════════════════════════════╝');
  console.log('');

  try {
    console.log('⏳ 步骤1：正在启动浏览器...');
    console.log('💡 提示：你应该很快看到一个浏览器窗口弹出');
    console.log('💡 如果没有看到，请检查任务栏中的Chrome图标');
    console.log('');

    const browser = await chromium.launch({
      headless: false,  // 显示浏览器界面
      slowMo: 500,      // 慢速执行，便于观察
    });

    console.log('✅ 浏览器已成功启动！');
    console.log('');

    console.log('⏳ 步骤2：正在打开新标签页...');
    const page = await browser.newPage();
    console.log('✅ 标签页已创建');
    console.log('');

    console.log('⏳ 步骤3：正在访问百度首页...');
    await page.goto('https://www.baidu.com', {
      waitUntil: 'networkidle',
      timeout: 30000,
    });
    console.log('✅ 页面加载成功');
    console.log('');

    console.log('⏳ 步骤4：等待5秒（请观察浏览器窗口）...');
    await page.waitForTimeout(5000);

    // 截图测试
    console.log('⏳ 步骤5：保存截图...');
    const fs = require('fs');
    const testDir = './debug-screenshots';
    if (!fs.existsSync(testDir)) {
      fs.mkdirSync(testDir, { recursive: true });
    }
    const screenshotPath = `${testDir}/browser-test-${Date.now()}.png`;
    await page.screenshot({ path: screenshotPath, fullPage: true });
    console.log(`✅ 截图已保存: ${screenshotPath}`);
    console.log('');

    console.log('⏳ 步骤6：关闭浏览器...');
    await browser.close();
    console.log('✅ 浏览器已关闭');
    console.log('');

    console.log('╔════════════════════════════════════════════════════════╗');
    console.log('║  🎉 测试成功！浏览器工作正常                         ║');
    console.log('╚════════════════════════════════════════════════════════╝');
    console.log('');
    console.log('✅ Playwright浏览器可以正常启动和显示');
    console.log('✅ 你应该已经看到了浏览器窗口（已关闭）');
    console.log('✅ 截图已保存，可以查看验证');
    console.log('');
    console.log('💡 现在你可以安全地使用登录功能了！');
    console.log('');

  } catch (error) {
    console.error('');
    console.error('╔════════════════════════════════════════════════════════╗');
    console.error('║  ❌ 测试失败                                          ║');
    console.error('╚════════════════════════════════════════════════════════╝');
    console.error('');
    console.error(`错误信息: ${error.message}`);
    console.error('');

    if (error.message.includes("Executable doesn't exist")) {
      console.error('💡 解决方案：');
      console.error('   Chromium未安装，请运行：');
      console.error('   npx playwright install chromium');
      console.error('');
    } else if (error.message.includes('timeout')) {
      console.error('💡 解决方案：');
      console.error('   网络超时，请检查：');
      console.error('   1. 网络连接是否正常');
      console.error('   2. 防火墙是否拦截');
      console.error('   3. 重试测试');
      console.error('');
    } else {
      console.error('💡 解决方案：');
      console.error('   1. 检查是否有Chrome进程残留');
      console.error('   2. 重启电脑');
      console.error('   3. 重新安装Playwright：');
      console.error('      npx playwright uninstall chromium');
      console.error('      npx playwright install chromium');
      console.error('');
    }

    console.error('完整错误堆栈:');
    console.error(error.stack);
    console.error('');
    
    process.exit(1);
  }
}

// 运行测试
console.log('');
console.log('开始测试...');
console.log('');

testBrowser().then(() => {
  console.log('测试结束');
  process.exit(0);
}).catch(err => {
  console.error('测试异常:', err);
  process.exit(1);
});
