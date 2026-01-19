import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UnifiedOrder, UnifiedOrderSchema } from './schemas/unified-order.schema';
import { UnifiedOrderSyncService } from './services/unified-order-sync.service';
import { UnifiedOrderSchedulerService } from './services/unified-order-scheduler.service';
import { UnifiedOrderController } from './unified-order.controller';

// 导入各平台的模块和服务
import { MeituanSyncModule } from '../meituan-sync/meituan-sync.module';
import { MeituanSyncService } from '../meituan-sync/services/meituan-sync.service';
import { ElemeSyncModule } from '../eleme-sync/eleme-sync.module';
import { ElemePlaywrightSyncService } from '../eleme-sync/services/eleme-playwright-sync.service';
import { JdSyncModule } from '../jd-sync/jd-sync.module';
import { JdSyncService } from '../jd-sync/services/jd-sync.service';

@Module({
  imports: [
    // 注册 UnifiedOrder Schema
    MongooseModule.forFeature([
      { name: UnifiedOrder.name, schema: UnifiedOrderSchema },
    ]),
    // 导入各平台的同步模块
    MeituanSyncModule,
    ElemeSyncModule,
    JdSyncModule,
  ],
  controllers: [UnifiedOrderController],
  providers: [
    UnifiedOrderSyncService,
    UnifiedOrderSchedulerService,
    // 提供各平台的同步服务别名
    {
      provide: 'MEITUAN_SYNC_SERVICE',
      useExisting: MeituanSyncService,
    },
    {
      provide: 'ELEME_SYNC_SERVICE',
      useExisting: ElemePlaywrightSyncService,
    },
    {
      provide: 'JD_SYNC_SERVICE',
      useExisting: JdSyncService,
    },
  ],
  exports: [UnifiedOrderSyncService],
})
export class UnifiedOrderModule {}
