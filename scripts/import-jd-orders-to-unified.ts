/**
 * 将 jd-orders.json 导入到 unified_orders 集合
 * 数据格式：直接数组（即之前的 resultList 内容），或 { resultList: [...] }
 *
 * 使用方式（在项目根目录执行）：
 *   pnpm exec ts-node -r tsconfig-paths/register scripts/import-jd-orders-to-unified.ts
 *   pnpm exec ts-node -r tsconfig-paths/register scripts/import-jd-orders-to-unified.ts jd-orders.json
 *   pnpm run import:jd-to-unified
 */
import * as fs from 'fs';
import * as path from 'path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { UnifiedOrderSyncService } from '../src/unified-order/services/unified-order-sync.service';

function loadJdOrdersFromFile(filePath: string): any[] {
  const absolutePath = path.isAbsolute(filePath)
    ? filePath
    : path.join(process.cwd(), filePath);

  if (!fs.existsSync(absolutePath)) {
    throw new Error(`文件不存在: ${absolutePath}`);
  }

  const content = fs.readFileSync(absolutePath, 'utf-8');
  if (!content || content.trim().length === 0) {
    throw new Error(`文件为空: ${absolutePath}`);
  }

  const parsed = JSON.parse(content);
  if (Array.isArray(parsed)) {
    return parsed;
  }
  if (parsed.resultList && Array.isArray(parsed.resultList)) {
    return parsed.resultList;
  }
  throw new Error(
    'JSON 格式不正确：期望是订单数组或 { resultList: [...] }',
  );
}

async function main() {
  // 过滤掉 npm/pnpm 传过来的 "--"，避免 "pnpm run import:jd-to-unified -- jd-order-list.json" 时把 "--" 当文件路径
  const args = process.argv.slice(2).filter((a) => a !== '--');
  const filePath = args[0] || 'jd-order-list.json';
  const syncConfigId = args[1] || 'jd-orders-import';

  console.log('========================================');
  console.log('京东订单 -> unified_orders 导入脚本');
  console.log('========================================');
  console.log(`文件: ${filePath}`);
  console.log(`syncConfigId: ${syncConfigId}`);
  console.log('');

  const orders = loadJdOrdersFromFile(filePath);
  console.log(`读取到 ${orders.length} 条京东订单`);
  if (orders.length === 0) {
    console.log('没有数据，退出');
    return;
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const unifiedOrderSyncService = app.get(UnifiedOrderSyncService);
    const result = await unifiedOrderSyncService.syncFromJd(
      orders,
      syncConfigId,
    );

    console.log('');
    console.log('========================================');
    console.log('导入完成');
    console.log('========================================');
    console.log(`新增: ${result.saved}`);
    console.log(`更新: ${result.updated}`);
    console.log(`失败: ${result.failed}`);
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
