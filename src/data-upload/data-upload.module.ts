import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DataUploadController } from './data-upload.controller';
import { DataUploadService } from './data-upload.service';
import { Sales, SalesSchema } from '../sales/schemas/sale.schema';
import {
  StoreDailyMetric,
  StoreDailyMetricSchema,
} from '../store/schemas/store-daily-metric.schema';
import { Store, StoreSchema } from '../store/schemas/store.schema';
import {
  StoreDeliveryItem,
  StoreDeliveryItemSchema,
} from '../store/schemas/store-delivery-item.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Sales.name, schema: SalesSchema },
      { name: StoreDailyMetric.name, schema: StoreDailyMetricSchema },
      { name: Store.name, schema: StoreSchema },
      { name: StoreDeliveryItem.name, schema: StoreDeliveryItemSchema },
    ]),
  ],
  controllers: [DataUploadController],
  providers: [DataUploadService],
})
export class DataUploadModule {}
