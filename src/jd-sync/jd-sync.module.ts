import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ScheduleModule } from '@nestjs/schedule';
import { JdSyncController } from './jd-sync.controller';
import { JdSyncService } from './services/jd-sync.service';
import { SyncSchedulerService } from './services/sync-scheduler.service';
import { SseService } from './services/sse.service';
import { JdSyncConfig, JdSyncConfigSchema } from './schemas/sync-config.schema';
import { FailedTask, FailedTaskSchema } from './schemas/failed-task.schema';
import { JdOrder, JdOrderSchema } from './schemas/jd-order.schema';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    MongooseModule.forFeature([
      { name: JdSyncConfig.name, schema: JdSyncConfigSchema },
      { name: FailedTask.name, schema: FailedTaskSchema },
      { name: JdOrder.name, schema: JdOrderSchema },
    ]),
  ],
  controllers: [JdSyncController],
  providers: [JdSyncService, SyncSchedulerService, SseService],
  exports: [JdSyncService, SseService],
})
export class JdSyncModule {}
