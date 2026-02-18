/**
 * 从京东订单 JSON 文件导入到数据库
 * 默认文件：jd-order-list.json（与接口文档一致）
 * 使用方式：在项目根目录执行
 *   pnpm run import:jd
 *   pnpm exec ts-node -r tsconfig-paths/register scripts/import-jd-orders.ts
 *   pnpm exec ts-node -r tsconfig-paths/register scripts/import-jd-orders.ts jd-orders.json
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { JdSyncService } from '../src/jd-sync/services/jd-sync.service';

async function main() {
  const filePath = process.argv[2] || 'jd-order-list.json';
  const configId = process.argv[3] || 'json-import';
  const date = process.argv[4]; // 可选，如 2026-01-24

  console.log(`开始导入京东订单: ${filePath}, configId: ${configId}${date ? `, date: ${date}` : ''}`);

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const jdSyncService = app.get(JdSyncService);
    const result = await jdSyncService.importOrdersFromJsonFile(
      filePath,
      configId,
      date || undefined,
    );

    if (result.success) {
      console.log('导入成功:', result.message);
      if (result.data) {
        console.log('  总数:', result.data.total);
        console.log('  成功保存:', result.data.saved);
        console.log('  跳过(已存在):', result.data.skipped);
        console.log('  失败:', result.data.failed);
      }
    } else {
      console.error('导入失败:', result.message);
      process.exit(1);
    }
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
