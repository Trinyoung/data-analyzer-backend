import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ElemePlaywrightSyncService } from './eleme-playwright-sync.service';

/**
 * 同步任务调度服务
 * 负责定时执行订单同步任务（使用 Playwright 方式）
 */
@Injectable()
export class SyncSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SyncSchedulerService.name);
  private readonly isDevelopment = process.env.NODE_ENV !== 'production';
  private readonly shopId: number = parseInt(
    process.env.ELEME_SHOP_ID || '527005321',
    10,
  );
  // 强制使用无头模式（不显示浏览器窗口）
  // 可以通过环境变量 ELEME_HEADLESS=false 来禁用无头模式（仅用于调试）
  private readonly headless: boolean = process.env.ELEME_HEADLESS !== 'false';

  constructor(private playwrightSyncService: ElemePlaywrightSyncService) {}

  async onModuleInit() {
    // 可以通过环境变量 ELEME_SYNC_CRON 自定义cron表达式
    // 默认：每天晚上22:00（10点）执行
    const customCron = process.env.ELEME_SYNC_CRON;
    if (customCron) {
      this.logger.log(`定时任务设置为自定义时间: ${customCron}`);
    } else {
      this.logger.log('定时任务设置为每天22:00（晚上10点）执行');
      if (this.isDevelopment) {
        this.logger.log(
          '提示：开发环境可通过设置 ELEME_SYNC_CRON 环境变量来修改执行频率',
        );
      }
    }

    // 初始化浏览器（默认使用无头模式，不显示窗口）
    this.logger.log('正在初始化浏览器...');
    try {
      await this.playwrightSyncService.initBrowser(this.headless);
      if (this.headless) {
        this.logger.log('浏览器初始化成功（无头模式，不显示窗口）');
      } else {
        this.logger.log('浏览器初始化成功（显示窗口模式，仅用于调试）');
      }
    } catch (error: any) {
      this.logger.error(`浏览器初始化失败: ${error.message}`);
    }
  }

  async onModuleDestroy() {
    // 清理浏览器资源
    this.logger.log('正在清理浏览器资源...');
    await this.playwrightSyncService.cleanup();
  }

  /**
   * 定时任务：同步订单数据
   * 默认：每天晚上22:00（10点）执行
   * 可以通过环境变量 ELEME_SYNC_CRON 自定义cron表达式
   *
   * Cron表达式说明：
   * - '0 22 * * *' - 每天22:00执行（晚上10点）- 默认
   * - 每30秒执行一次的表达式（仅用于开发测试）
   *
   * 执行逻辑：
   * 1. 同步当天的订单数据
   * 2. 如果同步失败，记录错误日志
   */
  @Cron(process.env.ELEME_SYNC_CRON || '0 22 * * *')
  async handleSyncOrder() {
    this.logger.log('定时任务触发：开始同步订单数据（Playwright方式）');
    try {
      // 获取今天的日期
      const today = new Date();
      const dateStr = today.toISOString().split('T')[0];

      this.logger.log(`开始同步日期 ${dateStr} 的订单数据`);

      // 使用 Playwright 同步订单（使用配置中的Cookie和token）
      const result = await this.playwrightSyncService.syncOrderByDate(
        dateStr,
        this.shopId,
        'playwright-scheduler',
        'default', // 使用 default 配置
      );

      if (result.success) {
        this.logger.log(`✅ 同步成功: ${result.message}`);
        if (result.data) {
          this.logger.log(
            `   订单总数: ${result.data.orderCount}, 成功保存: ${result.data.savedCount}, 跳过: ${result.data.skippedCount}, 失败: ${result.data.errorCount}`,
          );
        }
      } else {
        this.logger.error(`❌ 同步失败: ${result.message}`);
      }
    } catch (error: any) {
      this.logger.error(`定时任务执行失败: ${error.message}`, error.stack);
    }
  }

  /**
   * 同步昨天的订单数据（备用方法）
   * 可以用于补漏或手动触发
   */
  async syncYesterdayOrders(): Promise<void> {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const dateStr = yesterday.toISOString().split('T')[0];

    this.logger.log(`开始同步昨天（${dateStr}）的订单数据`);

    const result = await this.playwrightSyncService.syncOrderByDate(
      dateStr,
      this.shopId,
      'playwright-scheduler',
      'default', // 使用 default 配置
    );

    if (result.success) {
      this.logger.log(`✅ 同步成功: ${result.message}`);
    } else {
      this.logger.error(`❌ 同步失败: ${result.message}`);
    }
  }
}
