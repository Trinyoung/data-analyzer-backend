import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ScheduleModule } from '@nestjs/schedule';
import { MeituanSyncController } from './meituan-sync.controller';
import { MeituanSyncService } from './services/meituan-sync.service';
import { SyncSchedulerService } from './services/sync-scheduler.service';
import { SseService } from './services/sse.service';
import {
  MeituanSyncConfig,
  MeituanSyncConfigSchema,
} from './schemas/sync-config.schema';
import { FailedTask, FailedTaskSchema } from './schemas/failed-task.schema';
import {
  MeituanOrder,
  MeituanOrderSchema,
} from './schemas/meituan-order.schema';
import {
  MeituanOrderDetail,
  MeituanOrderDetailSchema,
} from './schemas/meituan-order-detail.schema';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    MongooseModule.forFeature([
      { name: MeituanSyncConfig.name, schema: MeituanSyncConfigSchema },
      { name: FailedTask.name, schema: FailedTaskSchema },
      { name: MeituanOrder.name, schema: MeituanOrderSchema },
      { name: MeituanOrderDetail.name, schema: MeituanOrderDetailSchema },
    ]),
  ],
  controllers: [MeituanSyncController],
  providers: [MeituanSyncService, SyncSchedulerService, SseService],
  exports: [MeituanSyncService, SseService],
})
export class MeituanSyncModule {}
