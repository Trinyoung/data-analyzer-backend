import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DataUploadController } from './data-upload.controller';
import { DataUploadService } from './data-upload.service';
import { Sales, SalesSchema } from '../sales/schemas/sale.schema';
import {
  StoreDailyMetric,
  StoreDailyMetricSchema,
} from '../store/schemas/store-daily-metric.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Sales.name, schema: SalesSchema },
      { name: StoreDailyMetric.name, schema: StoreDailyMetricSchema },
    ]),
  ],
  controllers: [DataUploadController],
  providers: [DataUploadService],
})
export class DataUploadModule {}
