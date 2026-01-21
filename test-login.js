/**
 * 测试饿了么登录接口
 */
const http = require('http');

const JWT_TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI2OTVjODEwNmZkMTk3OWQ2ZjgwMDg1YzEiLCJ1c2VybmFtZSI6IlRyaW55b3VuZyIsInJvbGUiOiJ1c2VyIiwiaWF0IjoxNzY4OTE4NzM2LCJleHAiOjE3Njk1MjM1MzZ9.nFsmWHhP2HxXeEuRr5p_17sEXhU3FMrBTngCZSl6NmA';

console.log('========================================');
console.log('测试饿了么登录接口');
console.log('========================================\n');

const options = {
  hostname: 'localhost',
  port: 3000,
  path: '/playwright/login',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${JWT_TOKEN}`
  }
};

const postData = JSON.stringify({
  platform: 'eleme'
});

console.log('发送登录请求...');
console.log(`URL: http://localhost:3000/playwright/login`);
console.log(`Body: ${postData}\n`);

const req = http.request(options, (res) => {
  console.log(`状态码: ${res.statusCode} ${res.statusCode === 200 ? '✓' : '✗'}`);
  console.log(`响应头:`);
  Object.keys(res.headers).forEach(key => {
    console.log(`  ${key}: ${res.headers[key]}`);
  });
  console.log();
  
  let data = '';
  
  res.on('data', (chunk) => {
    data += chunk;
  });
  
  res.on('end', () => {
    console.log('响应体:');
    try {
      const jsonData = JSON.parse(data);
      console.log(JSON.stringify(jsonData, null, 2));
      
      console.log('\n========================================');
      if (jsonData.success) {
        console.log('✓ 登录成功！');
        console.log('========================================\n');
        console.log('提示：');
        console.log('  1. 如果浏览器已打开，请在浏览器中扫码登录');
        console.log('  2. 使用饿了么商家版 App 扫码');
        console.log('  3. 等待登录成功后，浏览器会自动关闭');
        console.log('  4. 然后可以调用同步接口测试订单同步\n');
      } else {
        console.log('✗ 登录失败');
        console.log('========================================\n');
        console.log('错误信息:', jsonData.message);
        console.log('\n请检查：');
        console.log('  1. 后端服务是否正常运行');
        console.log('  2. JWT Token 是否有效');
        console.log('  3. Playwright 浏览器是否已安装（运行 node check-playwright.js）');
        console.log('  4. 查看后端日志了解详细错误信息\n');
      }
    } catch (e) {
      console.log(data);
      console.log('\n解析响应失败，可能是服务器错误');
    }
  });
});

req.on('error', (error) => {
  console.error(`\n✗ 请求错误: ${error.message}`);
  console.error('\n请检查：');
  console.error('  1. 后端服务是否在运行 (pnpm start:dev)');
  console.error('  2. 端口 3000 是否被占用');
  console.error('  3. 防火墙设置\n');
  process.exit(1);
});

req.write(postData);
req.end();
