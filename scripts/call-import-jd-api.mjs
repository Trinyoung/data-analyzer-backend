/**
 * 调用后端接口将京东订单 JSON 导入数据库
 * 默认文件：jd-order-list.json（与接口文档一致）
 * 使用前请先启动后端：pnpm run start:dev
 * 使用方式：pnpm run import:jd
 * 或：node scripts/call-import-jd-api.mjs [文件路径] [日期可选]
 * 示例：node scripts/call-import-jd-api.mjs jd-orders.json
 */
const baseUrl = process.env.API_BASE_URL || 'http://localhost:3000';
const filePath = process.argv[2] || 'jd-order-list.json';
const date = process.argv[3]; // 可选，如 2026-01-24

const body = { filePath };
if (date) body.date = date;

async function main() {
  console.log('正在调用导入接口:', baseUrl + '/jd-sync/import-from-file');
  console.log('文件路径:', filePath, date ? ', 日期: ' + date : '');

  const res = await fetch(baseUrl + '/jd-sync/import-from-file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));
  if (res.ok && data.success) {
    console.log('导入成功:', data.message);
    if (data.data) {
      console.log('  总数:', data.data.total);
      console.log('  成功保存:', data.data.saved);
      console.log('  跳过(已存在):', data.data.skipped);
      console.log('  失败:', data.data.failed);
    }
  } else {
    console.error('导入失败:', data.message || res.statusText, data);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('请求失败:', err.message);
  console.error('请确保后端已启动: pnpm run start:dev');
  process.exit(1);
});
