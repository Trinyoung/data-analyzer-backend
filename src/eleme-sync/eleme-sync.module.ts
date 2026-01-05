import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ScheduleModule } from '@nestjs/schedule';
import { ElemeSyncController } from './eleme-sync.controller';
import { ElemeSyncService } from './services/eleme-sync.service';
import { ElemePlaywrightSyncService } from './services/eleme-playwright-sync.service';
import { SyncSchedulerService } from './services/sync-scheduler.service';
import { SseService } from './services/sse.service';
import {
  ElemeSyncConfig,
  ElemeSyncConfigSchema,
} from './schemas/sync-config.schema';
import { FailedTask, FailedTaskSchema } from './schemas/failed-task.schema';
import { ElemeOrder, ElemeOrderSchema } from './schemas/eleme-order.schema';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    MongooseModule.forFeature([
      { name: ElemeSyncConfig.name, schema: ElemeSyncConfigSchema },
      { name: FailedTask.name, schema: FailedTaskSchema },
      { name: ElemeOrder.name, schema: ElemeOrderSchema },
    ]),
  ],
  controllers: [ElemeSyncController],
  providers: [
    ElemeSyncService,
    ElemePlaywrightSyncService,
    SyncSchedulerService,
    SseService,
  ],
  exports: [ElemeSyncService, ElemePlaywrightSyncService, SseService],
})
export class ElemeSyncModule {}
