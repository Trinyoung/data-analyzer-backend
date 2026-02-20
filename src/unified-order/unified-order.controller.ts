import { Controller, Get, Post, Query, Body, Logger } from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { UnifiedOrderSyncService } from './services/unified-order-sync.service';
// import { UnifiedOrderSchedulerService } from './services/unified-order-scheduler.service';

/**
 * 统一订单控制器
 * 提供统一订单的查询、统计和手动同步接口
 */
@Controller('unified-order')
export class UnifiedOrderController {
  private readonly logger = new Logger(UnifiedOrderController.name);

  constructor(
    private readonly unifiedOrderSyncService: UnifiedOrderSyncService,
    // private readonly schedulerService: UnifiedOrderSchedulerService,
  ) {}

  /**
   * 手动触发统一同步
   * POST /unified-order/sync
   *
   * 查询参数：
   * - date: 日期 (YYYY-MM-DD)，可选，默认今天
   * - platform: 平台 (meituan|eleme|jd)，可选，默认同步所有平台
   * - configName: 配置名称，可选，默认 'default'
   *
   * 示例：
   * POST /unified-order/sync?date=2026-01-13&platform=meituan
   * POST /unified-order/sync?date=2026-01-13  (同步所有平台)
   */
  // @Post('sync')
  // async triggerSync(
  //   @Query('date') date?: string,
  //   @Query('platform') platform?: string,
  //   @Query('configName') configName?: string,
  // ) {
  //   this.logger.log(
  //     `收到手动同步请求 - 日期: ${date || '今天'}, 平台: ${platform || '全部'}`,
  //   );
  //   try {
  //     const result = await this.schedulerService.manualSync(
  //       date,
  //       platform,
  //       configName || 'default',
  //     );
  //     return {
  //       success: result.success,
  //       message: '同步完成',
  //       data: result,
  //     };
  //   } catch (error: any) {
  //     this.logger.error(`手动同步失败: ${error.message}`, error.stack);
  //     return {
  //       success: false,
  //       message: error.message,
  //     };
  //   }
  // }

  /**
   * 上传订单列表（供 Electron 等客户端调用，无需 JWT）
   * POST /unified-order/upload
   * Body: { orders: UnifiedOrder[] } —— 仅接收前端已格式好的统一订单，格式化在前端完成，减小请求体
   */
  @Public()
  @Post('upload')
  async uploadOrderList(@Body() dto: UploadOrderListDto) {
    console.log('到这里来了吗？');
    try {
      const result = await this.unifiedOrderSyncService.uploadUnifiedOrderList(
        dto.orders,
      );
      return {
        success: true,
        message: `上传完成，共 ${result.total} 条，新增 ${result.saved}，更新 ${result.updated}，失败 ${result.failed}`,
        data: result,
      };
    } catch (error: any) {
      this.logger.error(`上传订单列表失败: ${error.message}`, error.stack);
      return {
        success: false,
        message: error.message,
        data: null,
      };
    }
  }

  /**
   * 查询统一订单列表
   * GET /unified-order/orders?platform=meituan&startDate=2026-01-01&endDate=2026-01-31&limit=100
   */
  @Get('orders')
  async getOrders(
    @Query('platform') platform?: string,
    @Query('storeId') storeId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('limit') limit?: string,
  ) {
    try {
      const query: any = {};

      if (platform) query.platform = platform;
      if (storeId) query.storeId = storeId;
      if (startDate) query.startDate = new Date(startDate);
      if (endDate) query.endDate = new Date(endDate);
      if (limit) query.limit = parseInt(limit);

      const orders = await this.unifiedOrderSyncService.findOrders(query);

      return {
        success: true,
        data: {
          count: orders.length,
          orders: orders.map((order) => {
            // 从 items 数组计算商品统计
            let productStatistics = '';
            if (order.items && order.items.length > 0) {
              const kinds = new Set(order.items.map((item) => item.name)).size;
              const total = order.items.reduce(
                (sum, item) => sum + (item.quantity || 0),
                0,
              );
              productStatistics = `${kinds}种商品，共${total}件`;
            }

            return {
              unifiedOrderId: order.unifiedOrderId,
              platform: order.platform,
              orderId: order.orderId,
              orderTime: order.orderTime,
              expectedIncome: order.expectedIncome,
              customerPaid: order.customerPaid,
              storeName: order.storeName,
              status: order.status,
              productStatistics,
              itemsCount: order.items?.length || 0,
              daySeq: order.daySeq, // 添加日期序号
            };
          }),
        },
      };
    } catch (error: any) {
      this.logger.error(`查询订单失败: ${error.message}`, error.stack);
      return {
        success: false,
        message: error.message,
      };
    }
  }

  /**
   * 获取订单详情
   * GET /unified-order/detail/:unifiedOrderId
   */
  @Get('detail')
  async getOrderDetail(@Query('unifiedOrderId') unifiedOrderId: string) {
    try {
      const orders = await this.unifiedOrderSyncService.findOrders({});
      const order = orders.find((o) => o.unifiedOrderId === unifiedOrderId);

      if (!order) {
        return {
          success: false,
          message: '订单不存在',
        };
      }

      return {
        success: true,
        data: order,
      };
    } catch (error: any) {
      this.logger.error(`获取订单详情失败: ${error.message}`, error.stack);
      return {
        success: false,
        message: error.message,
      };
    }
  }

  /**
   * 获取订单统计
   * GET /unified-order/statistics?platform=meituan&startDate=2026-01-01&endDate=2026-01-31
   */
  @Get('statistics')
  async getStatistics(
    @Query('platform') platform?: string,
    @Query('storeId') storeId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    try {
      const query: any = {};

      if (platform) query.platform = platform;
      if (storeId) query.storeId = storeId;
      if (startDate) query.startDate = new Date(startDate);
      if (endDate) query.endDate = new Date(endDate);

      const stats = await this.unifiedOrderSyncService.getStatistics(query);

      return {
        success: true,
        data: stats,
      };
    } catch (error: any) {
      this.logger.error(`获取统计失败: ${error.message}`, error.stack);
      return {
        success: false,
        message: error.message,
      };
    }
  }

  /**
   * 订单统计接口（按周几、按小时）
   * GET /unified-order/stats?statsType=dayOfWeek&startDate=2025-12-19&endDate=2026-01-18
   * GET /unified-order/stats?statsType=hour&startDate=2025-12-19&endDate=2026-01-18
   *
   * 查询参数：
   * - statsType: 统计类型（dayOfWeek | hour）
   * - platform: 平台筛选（meituan | eleme | jd），可选，默认全部
   * - startDate: 开始日期（YYYY-MM-DD）
   * - endDate: 结束日期（YYYY-MM-DD）
   * - storeId: 门店ID，可选
   */
  @Get('stats')
  async getOrderStats(
    @Query('statsType') statsType: string,
    @Query('platform') platform?: string,
    @Query('storeId') storeId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    try {
      if (!statsType || !['dayOfWeek', 'hour'].includes(statsType)) {
        return {
          success: false,
          message: 'statsType 参数必填，且必须是 dayOfWeek 或 hour',
        };
      }

      if (!startDate || !endDate) {
        return {
          success: false,
          message: 'startDate 和 endDate 参数必填',
        };
      }

      const query: any = {};

      if (platform) query.platform = platform;
      if (storeId) query.storeId = storeId;
      if (startDate) query.startDate = new Date(startDate);
      if (endDate) {
        const endDateTime = new Date(endDate);
        endDateTime.setHours(23, 59, 59, 999);
        query.endDate = endDateTime;
      }

      let result;
      if (statsType === 'dayOfWeek') {
        result = await this.unifiedOrderSyncService.getDayOfWeekStats(query);
      } else if (statsType === 'hour') {
        result = await this.unifiedOrderSyncService.getHourStats(query);
      }

      return {
        success: true,
        data: result,
      };
    } catch (error: any) {
      this.logger.error(`获取订单统计失败: ${error.message}`, error.stack);
      return {
        success: false,
        message: error.message,
      };
    }
  }

  /**
   * 删除指定日期范围的订单
   * POST /unified-order/delete
   * Body: { platform: 'meituan', startDate: '2026-01-01', endDate: '2026-01-31' }
   */
  @Post('delete')
  async deleteOrders(
    @Body('platform') platform: string,
    @Body('startDate') startDate: string,
    @Body('endDate') endDate: string,
  ) {
    try {
      if (!platform || !startDate || !endDate) {
        return {
          success: false,
          message: '缺少必要参数: platform, startDate, endDate',
        };
      }

      const count = await this.unifiedOrderSyncService.deleteOrdersByDateRange(
        platform,
        new Date(startDate),
        new Date(endDate),
      );

      return {
        success: true,
        message: `成功删除 ${count} 条订单`,
        data: { deletedCount: count },
      };
    } catch (error: any) {
      this.logger.error(`删除订单失败: ${error.message}`, error.stack);
      return {
        success: false,
        message: error.message,
      };
    }
  }

  /**
   * 健康检查
   * GET /unified-order/health
   */
  @Get('health')
  async healthCheck() {
    return {
      success: true,
      message: '统一订单服务运行正常',
      timestamp: new Date().toISOString(),
    };
  }
}
