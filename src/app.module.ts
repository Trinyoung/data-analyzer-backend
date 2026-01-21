import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { SpiderModule } from './spider/spider.module';
import { MongooseModule } from '@nestjs/mongoose';
import { ScheduleModule } from '@nestjs/schedule';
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
import { UnifiedOrderModule } from './unified-order/unified-order.module';
import { UserModule } from './user/user.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { PlaywrightModule } from './playwright/playwright.module';

@Module({
  imports: [
    SpiderModule,
    MongooseModule.forRoot('mongodb://localhost:27017/'),
    ScheduleModule.forRoot(), // 启用定时任务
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
    UnifiedOrderModule, // 统一订单模块
    PlaywrightModule, // Playwright自动化模块
    UserModule,
    AuthModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard, // 全局JWT守卫，所有路由默认需要认证
    },
  ],
})
export class AppModule {}
