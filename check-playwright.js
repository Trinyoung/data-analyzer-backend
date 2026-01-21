/**
 * Playwright 安装检查脚本
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

async function checkPlaywright() {
  console.log('========================================');
  console.log('Playwright 安装检查');
  console.log('========================================\n');

  // 1. 检查 playwright 模块是否安装
  console.log('✓ Playwright 模块已安装');
  console.log(`  版本: ${require('playwright/package.json').version}\n`);

  // 2. 检查浏览器是否安装
  console.log('检查浏览器安装状态...');
  try {
    const browser = await chromium.launch({ 
      headless: true,
      timeout: 10000 
    });
    console.log('✓ Chromium 浏览器已安装并可正常启动\n');
    await browser.close();
  } catch (error) {
    console.error('✗ Chromium 浏览器启动失败:');
    console.error(`  错误: ${error.message}\n`);
    
    if (error.message.includes('Executable doesn\'t exist') ||
        error.message.includes('browserType.launch') ||
        error.message.includes('Failed to launch')) {
      console.error('解决方案：');
      console.error('  请运行以下命令安装 Playwright 浏览器：');
      console.error('  npx playwright install chromium');
      console.error('  或者安装所有浏览器：');
      console.error('  npx playwright install\n');
      process.exit(1);
    }
    throw error;
  }

  // 3. 检查持久化上下文目录
  console.log('检查持久化上下文目录...');
  const userDataDirs = [
    './playwright-data/eleme',
    './playwright-data/meituan',
    './playwright-data/jd'
  ];

  for (const dir of userDataDirs) {
    if (fs.existsSync(dir)) {
      const stats = fs.statSync(dir);
      console.log(`✓ ${dir} 已存在`);
      console.log(`  创建时间: ${stats.birthtime.toLocaleString()}`);
      console.log(`  最后修改: ${stats.mtime.toLocaleString()}`);
    } else {
      console.log(`- ${dir} 不存在（将在首次使用时自动创建）`);
    }
  }
  console.log();

  // 4. 测试持久化上下文
  console.log('测试持久化上下文创建...');
  try {
    const testDir = './playwright-data/test-context';
    const context = await chromium.launchPersistentContext(testDir, {
      headless: true,
      timeout: 10000
    });
    console.log('✓ 持久化上下文创建成功');
    await context.close();
    
    // 清理测试目录
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
      console.log('✓ 测试清理完成\n');
    }
  } catch (error) {
    console.error('✗ 持久化上下文创建失败:');
    console.error(`  错误: ${error.message}\n`);
    throw error;
  }

  // 5. 检查网络连接
  console.log('检查网络连接...');
  try {
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    
    console.log('  测试访问饿了么商家后台...');
    await page.goto('https://napos-order-pc.faas.ele.me/', {
      waitUntil: 'domcontentloaded',
      timeout: 15000
    });
    console.log('  ✓ 饿了么商家后台可访问');
    
    await browser.close();
  } catch (error) {
    console.error('  ✗ 网络连接测试失败:');
    console.error(`    错误: ${error.message}`);
    console.error('    请检查网络连接或稍后重试\n');
  }

  console.log('\n========================================');
  console.log('✓ 所有检查已完成！');
  console.log('========================================');
  console.log('\n提示：现在可以尝试登录饿了么平台了');
  console.log('运行: POST http://localhost:3000/playwright/login');
  console.log('Body: { "platform": "eleme" }\n');
}

checkPlaywright().catch(error => {
  console.error('\n检查过程中出现错误:');
  console.error(error);
  process.exit(1);
});
