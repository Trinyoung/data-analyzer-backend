import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { StoreService } from './store.service';
import { StoreController } from './store.controller';
import {
  StoreDailyMetric,
  StoreDailyMetricSchema,
} from './schemas/store-daily-metric.schema';
import { Store, StoreSchema } from './schemas/store.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: StoreDailyMetric.name, schema: StoreDailyMetricSchema },
      { name: Store.name, schema: StoreSchema },
    ]),
  ],
  controllers: [StoreController],
  providers: [StoreService],
  exports: [MongooseModule],
})
export class StoreModule {}
