import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PlaywrightController } from './playwright.controller';
import { PlaywrightConfigService } from '../common/services/playwright-config.service';

// 美团相关
import { MeituanSyncModule } from '../meituan-sync/meituan-sync.module';
import { MeituanPlaywrightSyncService } from '../meituan-sync/services/meituan-playwright-sync.service';
import {
  MeituanOrder,
  MeituanOrderSchema,
} from '../meituan-sync/schemas/meituan-order.schema';
import {
  MeituanSyncConfig,
  MeituanSyncConfigSchema,
} from '../meituan-sync/schemas/sync-config.schema';

// 饿了么相关
import { ElemePlaywrightSyncService } from '../eleme-sync/services/eleme-playwright-sync.service';
import {
  ElemeOrder,
  ElemeOrderSchema,
} from '../eleme-sync/schemas/eleme-order.schema';
import {
  ElemeSyncConfig,
  ElemeSyncConfigSchema,
} from '../eleme-sync/schemas/sync-config.schema';

// 京东相关
import { JdPlaywrightSyncService } from '../jd-sync/services/jd-playwright-sync.service';
import {
  JdOrder,
  JdOrderSchema,
} from '../jd-sync/schemas/jd-order.schema';
import {
  JdSyncConfig,
  JdSyncConfigSchema,
} from '../jd-sync/schemas/sync-config.schema';

/**
 * Playwright自动化模块
 * 统一管理三个平台的Playwright自动化服务
 */
@Module({
  imports: [
    // 导入美团同步模块，以使用 MeituanSyncService
    MeituanSyncModule,
    // 美团Schemas（由于已导入MeituanSyncModule，这里可以保留用于playwright服务）
    MongooseModule.forFeature([
      { name: MeituanOrder.name, schema: MeituanOrderSchema },
      { name: MeituanSyncConfig.name, schema: MeituanSyncConfigSchema },
    ]),
    // 饿了么Schemas
    MongooseModule.forFeature([
      { name: ElemeOrder.name, schema: ElemeOrderSchema },
      { name: ElemeSyncConfig.name, schema: ElemeSyncConfigSchema },
    ]),
    // 京东Schemas
    MongooseModule.forFeature([
      { name: JdOrder.name, schema: JdOrderSchema },
      { name: JdSyncConfig.name, schema: JdSyncConfigSchema },
    ]),
  ],
  controllers: [PlaywrightController],
  providers: [
    PlaywrightConfigService,
    MeituanPlaywrightSyncService,
    ElemePlaywrightSyncService,
    JdPlaywrightSyncService,
  ],
  exports: [
    PlaywrightConfigService,
    MeituanPlaywrightSyncService,
    ElemePlaywrightSyncService,
    JdPlaywrightSyncService,
  ],
})
export class PlaywrightModule {}
