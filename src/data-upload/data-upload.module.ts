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
import { AiImportModule } from '../ai-import/ai-import.module';
import { ProductModule } from '../product/product.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Sales.name, schema: SalesSchema },
      { name: StoreDailyMetric.name, schema: StoreDailyMetricSchema },
      { name: Store.name, schema: StoreSchema },
      { name: StoreDeliveryItem.name, schema: StoreDeliveryItemSchema },
    ]),
    AiImportModule, // 导入 AiImportModule 以便 DataUploadService 可以使用 AiImportService
    ProductModule, // 导入 ProductModule 以便 DataUploadService 可以使用 ProductService
  ],
  controllers: [DataUploadController],
  providers: [DataUploadService],
})
export class DataUploadModule {}
