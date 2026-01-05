import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { SpiderModule } from './spider/spider.module';
import { MongooseModule } from '@nestjs/mongoose';
import { SalesModule } from './sales/sales.module';
import { ProductModule } from './product/product.module';
import { StoreModule } from './store/store.module';
import { OrderModule } from './order/order.module';
import { ChannelModule } from './channel/channel.module';
import { DataUploadModule } from './data-upload/data-upload.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { AiImportModule } from './ai-import/ai-import.module';
import { MeituanSyncModule } from './meituan-sync/meituan-sync.module';
import { JdSyncModule } from './jd-sync/jd-sync.module';
import { ElemeSyncModule } from './eleme-sync/eleme-sync.module';

@Module({
  imports: [
    SpiderModule,
    MongooseModule.forRoot('mongodb://localhost:27017/'),
    SalesModule,
    StoreModule,
    ProductModule,
    OrderModule,
    ChannelModule,
    DataUploadModule,
    AnalyticsModule,
    AiImportModule,
    MeituanSyncModule,
    JdSyncModule,
    ElemeSyncModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
