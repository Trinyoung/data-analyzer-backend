import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { MeituanSyncService } from './meituan-sync.service';
import { SseService } from './sse.service';

/**
 * 同步任务调度服务
 * 负责定时执行订单同步任务
 */
@Injectable()
export class SyncSchedulerService implements OnModuleInit {
  private readonly logger = new Logger(SyncSchedulerService.name);
  private readonly isDevelopment = process.env.NODE_ENV !== 'production';

  constructor(
    private meituanSyncService: MeituanSyncService,
    private sseService: SseService,
  ) { }

  onModuleInit() {
    this.logger.log('定时任务设置为每天22:00执行');
    this.sseService.sendInfo('定时同步任务已启动，间隔：每10分钟');
  }

  /**
   * 定时任务：同步订单数据
   * 每10分钟执行一次
   *
   * ⚠️ 重要说明：
   * 1. 美团 mtgsig 签名与请求参数绑定，只能同步配置中curl指定的日期
   * 2. mtgsig 有效期通常为 5-30 分钟，过期后需要重新抓取 curl 并更新配置
   * 3. 美团有反爬虫机制，频繁请求会触发 403 限流
   * 4. 建议：每天手动更新一次 curl 配置，然后执行同步
   *
   * 执行逻辑：
   * 1. 同步配置中指定日期的订单数据
   * 2. 然后重试所有失败的任务
   */
  @Cron('0 23 * * *')
  async handleSyncOrder() {
    const startTime = new Date();
    this.logger.log('定时任务触发：开始同步订单数据');
    this.sseService.sendInfo('定时任务开始执行订单同步');

    try {
      // 1. 同步配置中指定日期的订单数据
      // ⚠️ 由于美团 mtgsig 签名限制，我们只能同步配置中curl指定的日期
      this.logger.log('步骤1：同步配置中指定日期的订单数据');
      try {
        await this.meituanSyncService.syncTodayOrders('default');
        this.logger.log('订单同步完成');
      } catch (syncError: any) {
        // 同步订单失败，记录并通知
        const errorMsg = `同步订单失败: ${syncError.message}`;
        this.logger.error(errorMsg, syncError.stack);
        this.sseService.sendError(errorMsg, {
          error: syncError.message,
          step: 'syncTodayOrders',
          timestamp: new Date(),
        });
        // 继续执行重试任务
      }

      // 2. 然后重试所有失败的任务
      this.logger.log('步骤2：重试失败的任务');
      try {
        await this.meituanSyncService.retryFailedTasks('default');
        this.logger.log('失败任务重试完成');
      } catch (retryError: any) {
        // 重试失败任务出错，记录并通知
        const errorMsg = `重试失败任务出错: ${retryError.message}`;
        this.logger.error(errorMsg, retryError.stack);
        this.sseService.sendError(errorMsg, {
          error: retryError.message,
          step: 'retryFailedTasks',
          timestamp: new Date(),
        });
      }

      const duration = Date.now() - startTime.getTime();
      this.logger.log(`定时任务执行完成，耗时: ${duration}ms`);
      this.sseService.sendInfo(`定时任务执行完成，耗时: ${duration}ms`);
    } catch (error: any) {
      // 捕获意外错误
      const errorMsg = `定时任务执行失败: ${error.message}`;
      this.logger.error(errorMsg, error.stack);
      this.sseService.sendError(errorMsg, {
        error: error.message,
        stack: error.stack,
        timestamp: new Date(),
      });
    }
  }
}
