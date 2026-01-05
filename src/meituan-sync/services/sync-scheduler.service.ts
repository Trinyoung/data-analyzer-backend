import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { MeituanSyncService } from './meituan-sync.service';

/**
 * 同步任务调度服务
 * 负责定时执行订单同步任务
 */
@Injectable()
export class SyncSchedulerService implements OnModuleInit {
  private readonly logger = new Logger(SyncSchedulerService.name);
  private readonly isDevelopment = process.env.NODE_ENV !== 'production';

  constructor(private meituanSyncService: MeituanSyncService) {}

  onModuleInit() {
    this.logger.log('定时任务设置为每天22:00执行');
  }

  /**
   * 定时任务：同步订单数据
   * 每天22:00执行
   *
   * 执行逻辑：
   * 1. 先同步当天的订单数据
   * 2. 然后重试所有失败的任务
   */
  @Cron('*/30 * * * * *')
  async handleSyncOrder() {
    this.logger.log('定时任务触发：开始同步订单数据');
    try {
      // 1. 先同步当天的订单数据
      await this.meituanSyncService.syncTodayOrders('default');

      // 2. 然后重试所有失败的任务
      await this.meituanSyncService.retryFailedTasks('default');
    } catch (error) {
      this.logger.error(`定时任务执行失败: ${error.message}`, error.stack);
    }
  }
}
