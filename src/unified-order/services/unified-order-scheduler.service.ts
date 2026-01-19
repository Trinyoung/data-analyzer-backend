import { Injectable, Logger, OnModuleInit, Inject } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { UnifiedOrderSyncService } from './unified-order-sync.service';

/**
 * 统一订单定时同步调度服务
 * 每天22:30执行，从各平台同步订单数据
 */
@Injectable()
export class UnifiedOrderSchedulerService implements OnModuleInit {
  private readonly logger = new Logger(UnifiedOrderSchedulerService.name);

  constructor(
    private readonly unifiedOrderSyncService: UnifiedOrderSyncService,
    @Inject('MEITUAN_SYNC_SERVICE')
    private readonly meituanSyncService: any,
    @Inject('ELEME_SYNC_SERVICE')
    private readonly elemeSyncService: any,
    @Inject('JD_SYNC_SERVICE')
    private readonly jdSyncService: any,
  ) { }

  onModuleInit() {
    this.logger.log('🚀 统一订单同步服务已启动');
    this.logger.log('⏰ 定时任务设置为每天 22:30 执行');
    this.logger.log('📦 将同步美团、饿了么、京东三个平台的订单数据');
  }

  /**
   * 定时任务：同步所有平台订单数据
   * 每天 22:30 执行
   * Cron: 30 22 * * * (秒 分 时 日 月 周)
   */
  @Cron('0 23 * * *')
  async handleUnifiedSync(date?: string, configName: string = 'default') {
    const syncDate = date || new Date().toISOString().split('T')[0];
    const startTime = new Date();
    this.logger.log('='.repeat(60));
    this.logger.log(
      `定时任务触发 [${startTime.toLocaleString('zh-CN')}]：开始统一同步订单数据 (日期: ${syncDate})`,
    );
    this.logger.log('='.repeat(60));

    const results = {
      meituan: { success: false, message: '', count: 0 },
      eleme: { success: false, message: '', count: 0 },
      jd: { success: false, message: '', count: 0 },
    };

    // 1. 同步美团订单
    try {
      this.logger.log('\n📱 [1/3] 开始同步美团订单...');
      const meituanResult = await this.syncMeituanOrders(syncDate, configName);
      results.meituan = {
        success: true,
        message: `成功同步 ${meituanResult.saved + meituanResult.updated} 条订单`,
        count: meituanResult.saved + meituanResult.updated,
      };
      this.logger.log(`✅ 美团订单同步完成: ${results.meituan.message}`);
    } catch (error: any) {
      results.meituan = {
        success: false,
        message: error.message,
        count: 0,
      };
      this.logger.error(`❌ 美团订单同步失败: ${error.message}`, error.stack);
    }

    // 2. 同步饿了么订单
    try {
      this.logger.log('\n🍔 [2/3] 开始同步饿了么订单...');
      const elemeResult = await this.syncElemeOrders(syncDate, configName);
      results.eleme = {
        success: true,
        message: `成功同步 ${elemeResult.saved + elemeResult.updated} 条订单`,
        count: elemeResult.saved + elemeResult.updated,
      };
      this.logger.log(`✅ 饿了么订单同步完成: ${results.eleme.message}`);
    } catch (error: any) {
      results.eleme = {
        success: false,
        message: error.message,
        count: 0,
      };
      this.logger.error(`❌ 饿了么订单同步失败: ${error.message}`, error.stack);
    }

    // 3. 同步京东订单
    try {
      this.logger.log('\n🛒 [3/3] 开始同步京东订单...');
      const jdResult = await this.syncJdOrders(syncDate, configName);
      results.jd = {
        success: true,
        message: `成功同步 ${jdResult.saved + jdResult.updated} 条订单`,
        count: jdResult.saved + jdResult.updated,
      };
      this.logger.log(`✅ 京东订单同步完成: ${results.jd.message}`);
    } catch (error: any) {
      results.jd = {
        success: false,
        message: error.message,
        count: 0,
      };
      this.logger.error(`❌ 京东订单同步失败: ${error.message}`, error.stack);
    }

    // 总结
    const duration = Date.now() - startTime.getTime();
    const totalCount =
      results.meituan.count + results.eleme.count + results.jd.count;
    const successCount = [
      results.meituan.success,
      results.eleme.success,
      results.jd.success,
    ].filter(Boolean).length;

    this.logger.log('\n' + '='.repeat(60));
    this.logger.log('📊 同步任务完成汇总:');
    this.logger.log(
      `   美团: ${results.meituan.success ? '✅' : '❌'} ${results.meituan.message}`,
    );
    this.logger.log(
      `   饿了么: ${results.eleme.success ? '✅' : '❌'} ${results.eleme.message}`,
    );
    this.logger.log(
      `   京东: ${results.jd.success ? '✅' : '❌'} ${results.jd.message}`,
    );
    this.logger.log(`   成功平台: ${successCount}/3`);
    this.logger.log(`   订单总数: ${totalCount} 条`);
    this.logger.log(
      `   总耗时: ${duration}ms (${(duration / 1000).toFixed(1)}秒)`,
    );
    this.logger.log('='.repeat(60));

    return {
      success: successCount > 0,
      results,
      totalCount,
      duration,
    };
  }

  /**
   * 同步美团订单
   * @param date 日期 (YYYY-MM-DD)
   * @param configName 配置名称
   */
  private async syncMeituanOrders(
    date: string,
    configName: string = 'default',
  ) {
    // 美团需要先触发同步（如果该日期有配置）
    try {
      // 尝试同步指定日期（如果配置存在）
      await this.meituanSyncService.syncOrderByDate(date, configName);
    } catch (error: any) {
      // 如果配置不存在，只从数据库查询已存在的订单
      this.logger.warn(
        `[美团] 无法同步日期 ${date}，将从数据库查询已存在的订单: ${error.message}`,
      );
    }

    // 从数据库查询指定日期的美团订单
    const meituanOrders = await this.getMeituanOrdersFromService(date);

    // 转换并保存到统一订单表
    return await this.unifiedOrderSyncService.syncFromMeituan(
      meituanOrders,
      configName,
    );
  }

  /**
   * 同步饿了么订单
   * @param date 日期 (YYYY-MM-DD)
   * @param configName 配置名称
   */
  private async syncElemeOrders(date: string, configName: string = 'default') {
    // 先触发饿了么同步服务同步指定日期
    try {
      // 尝试获取配置中的shopId，如果没有则使用默认值
      let shopId = 527005321;
      try {
        const config = await this.elemeSyncService.syncConfigModel
          .findOne({ name: configName, isActive: true })
          .exec();
        if (config?.bodyParams?.params?.shopId) {
          shopId = config.bodyParams.params.shopId;
        }
      } catch (e) {
        // 忽略配置获取错误，使用默认shopId
      }

      await this.elemeSyncService.syncOrderByDate(
        date,
        shopId,
        'playwright',
        configName,
      );
    } catch (error: any) {
      this.logger.warn(
        `[饿了么] 无法同步日期 ${date}，将从数据库查询已存在的订单: ${error.message}`,
      );
    }

    // 从数据库查询指定日期的饿了么订单
    const elemeOrders = await this.getElemeOrdersFromService(date);

    // 转换并保存到统一订单表
    return await this.unifiedOrderSyncService.syncFromEleme(
      elemeOrders,
      configName,
    );
  }

  /**
   * 同步京东订单
   * @param date 日期 (YYYY-MM-DD)
   * @param configName 配置名称
   */
  private async syncJdOrders(date: string, configName: string = 'default') {
    // 先触发京东同步服务同步指定日期
    try {
      await this.jdSyncService.syncOrderByDate(date, configName);
    } catch (error: any) {
      this.logger.warn(
        `[京东] 无法同步日期 ${date}，将从数据库查询已存在的订单: ${error.message}`,
      );
    }

    // 从数据库查询指定日期的京东订单
    const jdOrders = await this.getJdOrdersFromService(date);

    // 转换并保存到统一订单表
    return await this.unifiedOrderSyncService.syncFromJd(jdOrders, configName);
  }

  /**
   * 从美团服务获取订单数据
   * @param date 日期 (YYYY-MM-DD)
   */
  private async getMeituanOrdersFromService(date: string): Promise<any[]> {
    try {
      this.logger.log(`[美团] 开始获取 ${date} 的订单数据`);

      // 从数据库查询当天的美团订单（使用 meituan_orders 集合）
      const MeituanOrder = this.meituanSyncService.meituanOrderModel;

      // 先查看数据库中有多少条订单
      this.logger.log(`[美团] 步骤2: 查询数据库`);
      const totalCount = await MeituanOrder.countDocuments({});
      this.logger.log(`[美团] 数据库中总订单数: ${totalCount}`);

      // 查看最近的几条订单的时间
      const recentOrders = await MeituanOrder.find({})
        .sort({ orderDate: -1 })
        .limit(5)
        .exec();

      this.logger.log(`[美团] 最近5条订单的时间:`);
      recentOrders.forEach((order, i) => {
        const orderTime = new Date(order.orderDate);
        this.logger.log(
          `  ${i + 1}. ID: ${order.orderId}, 时间: ${orderTime.toISOString()} (本地: ${orderTime.toLocaleString('zh-CN')})`,
        );
      });

      // 使用聚合查询，按日期字符串匹配
      this.logger.log(`[美团] 步骤3: 使用聚合查询，匹配日期: ${date}`);

      const orders = await MeituanOrder.aggregate([
        {
          $addFields: {
            orderDateStr: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$orderDate',
                timezone: 'Asia/Shanghai',
              },
            },
          },
        },
        {
          $match: {
            orderDateStr: date,
          },
        },
        {
          $limit: 100, // 限制最多返回100条
        },
      ]).exec();

      this.logger.log(`[美团] 聚合查询完成，匹配到 ${orders.length} 条订单`);

      if (orders.length > 0) {
        this.logger.log(
          `[美团] 查询到的订单ID列表: ${orders.map((o) => o.orderId).join(', ')}`,
        );
      } else {
        this.logger.warn(`[美团] ⚠️ 未查询到任何订单！`);

        // 尝试不带时区的查询
        this.logger.log(`[美团] 尝试方式2: 不指定时区`);
        const orders2 = await MeituanOrder.aggregate([
          {
            $addFields: {
              orderDateStr: {
                $dateToString: {
                  format: '%Y-%m-%d',
                  date: '$orderDate',
                },
              },
            },
          },
          {
            $match: {
              orderDateStr: date,
            },
          },
        ]).exec();
        this.logger.log(`[美团] 方式2查询结果: ${orders2.length} 条`);

        if (orders2.length > 0) {
          this.logger.log(`[美团] 方式2成功！使用方式2的结果`);
          return orders2;
        }
      }

      this.logger.log(`📦 从美团服务获取到 ${orders.length} 条订单`);
      return orders;
    } catch (error: any) {
      this.logger.error(`[美团] 获取订单失败: ${error.message}`, error.stack);
      throw error;
    }
  }

  /**
   * 从饿了么服务获取订单数据
   * @param date 日期 (YYYY-MM-DD)
   */
  private async getElemeOrdersFromService(date: string): Promise<any[]> {
    try {
      // 从数据库查询当天的饿了么订单
      const ElemeOrder = this.elemeSyncService.elemeOrderModel;

      // 使用聚合查询，按日期字符串匹配
      const orders = await ElemeOrder.aggregate([
        {
          $addFields: {
            orderDateStr: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$orderDate',
                timezone: 'Asia/Shanghai',
              },
            },
          },
        },
        {
          $match: {
            orderDateStr: date,
          },
        },
      ]).exec();

      this.logger.log(`📦 从饿了么服务获取到 ${orders.length} 条订单`);
      return orders;
    } catch (error: any) {
      this.logger.error(`获取饿了么订单失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 从京东服务获取订单数据
   * @param date 日期 (YYYY-MM-DD)
   */
  private async getJdOrdersFromService(date: string): Promise<any[]> {
    try {
      // 从数据库查询当天的京东订单
      const JdOrder = this.jdSyncService.jdOrderModel;

      // 使用聚合查询，按日期字符串匹配
      const orders = await JdOrder.aggregate([
        {
          $addFields: {
            orderDateStr: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$orderDate',
                timezone: 'Asia/Shanghai',
              },
            },
          },
        },
        {
          $match: {
            orderDateStr: date,
          },
        },
      ]).exec();

      this.logger.log(`📦 从京东服务获取到 ${orders.length} 条订单`);
      return orders;
    } catch (error: any) {
      this.logger.error(`获取京东订单失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 手动触发同步（用于测试或手动同步）
   * @param date 日期 (YYYY-MM-DD)，可选，默认今天
   * @param platform 平台 (meituan|eleme|jd)，可选，默认同步所有平台
   * @param configName 配置名称，默认 'default'
   */
  async manualSync(
    date?: string,
    platform?: string,
    configName: string = 'default',
  ) {
    const syncDate = date || new Date().toISOString().split('T')[0];
    this.logger.log(
      `手动触发统一订单同步 - 日期: ${syncDate}, 平台: ${platform || '全部'}`,
    );

    // 如果指定了平台，只同步该平台
    if (platform) {
      return await this.syncSinglePlatform(platform, syncDate, configName);
    }

    // 否则同步所有平台
    return await this.handleUnifiedSync(syncDate, configName);
  }

  /**
   * 同步单个平台
   */
  private async syncSinglePlatform(
    platform: string,
    date: string,
    configName: string,
  ) {
    const startTime = new Date();
    this.logger.log('='.repeat(60));
    this.logger.log(
      `手动同步触发 [${startTime.toLocaleString('zh-CN')}]：同步 ${platform} 平台 ${date} 的订单数据`,
    );
    this.logger.log('='.repeat(60));

    let result: any = { success: false, message: '', count: 0 };

    try {
      switch (platform.toLowerCase()) {
        case 'meituan':
          this.logger.log(`\n📱 开始同步美团订单...`);
          result = await this.syncMeituanOrders(date, configName);
          result = {
            success: true,
            message: `成功同步 ${result.saved + result.updated} 条订单`,
            count: result.saved + result.updated,
          };
          break;
        case 'eleme':
          this.logger.log(`\n🍔 开始同步饿了么订单...`);
          result = await this.syncElemeOrders(date, configName);
          result = {
            success: true,
            message: `成功同步 ${result.saved + result.updated} 条订单`,
            count: result.saved + result.updated,
          };
          break;
        case 'jd':
          this.logger.log(`\n🛒 开始同步京东订单...`);
          result = await this.syncJdOrders(date, configName);
          result = {
            success: true,
            message: `成功同步 ${result.saved + result.updated} 条订单`,
            count: result.saved + result.updated,
          };
          break;
        default:
          throw new Error(
            `不支持的平台: ${platform}，支持的平台: meituan, eleme, jd`,
          );
      }

      const duration = Date.now() - startTime.getTime();
      this.logger.log(`\n✅ ${platform} 平台同步完成: ${result.message}`);
      this.logger.log(
        `总耗时: ${duration}ms (${(duration / 1000).toFixed(1)}秒)`,
      );
      this.logger.log('='.repeat(60));

      return {
        success: result.success,
        results: {
          [platform]: result,
        },
        totalCount: result.count,
        duration,
      };
    } catch (error: any) {
      this.logger.error(
        `❌ ${platform} 平台同步失败: ${error.message}`,
        error.stack,
      );
      return {
        success: false,
        results: {
          [platform]: {
            success: false,
            message: error.message,
            count: 0,
          },
        },
        totalCount: 0,
        duration: Date.now() - startTime.getTime(),
      };
    }
  }
}
