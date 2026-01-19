import {
  Controller,
  Post,
  Get,
  Body,
  Query,
  Sse,
  MessageEvent,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { MeituanSyncService } from './services/meituan-sync.service';
import { SseService } from './services/sse.service';
import { UpdateConfigDto } from './dto/update-config.dto';
import {
  parseMeituanOrder,
  parseMeituanOrders,
  extractOrderKeyInfo,
} from './utils/meituan-order-parser.util';

@Controller('meituan-sync')
export class MeituanSyncController {
  constructor(
    private meituanSyncService: MeituanSyncService,
    private sseService: SseService,
  ) {}

  /**
   * 更新同步配置（接收新的curl命令）
   * POST /meituan-sync/config
   */
  @Post('config')
  async updateConfig(@Body() dto: UpdateConfigDto) {
    try {
      const configName = dto.name || 'default';
      const config = await this.meituanSyncService.updateSyncConfig(
        configName,
        dto.curlCommand,
      );
      return {
        success: true,
        message: '配置更新成功',
        data: {
          id: config._id,
          name: config.name,
          url: config.url,
        },
      };
    } catch (error: any) {
      throw new HttpException(
        {
          success: false,
          message: `配置更新失败: ${error.message}`,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /**
   * 迁移旧配置（为没有 syncDate 的配置添加日期字段）
   * POST /meituan-sync/migrate-configs
   *
   * 用途：
   * - 当数据库中存在旧配置（没有 syncDate 字段）时手动触发迁移
   * - 通常在首次升级到新版本时使用
   * - 也可以重启服务器，系统会自动迁移
   */
  @Post('migrate-configs')
  async migrateConfigs() {
    try {
      await this.meituanSyncService.migrateOldConfigs();
      return {
        success: true,
        message: '配置迁移完成，请查看日志了解详情',
      };
    } catch (error: any) {
      throw new HttpException(
        {
          success: false,
          message: `配置迁移失败: ${error.message}`,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * 手动触发同步任务
   * POST /meituan-sync/sync
   */
  @Post('sync')
  async manualSync(
    @Query('date') date?: string,
    @Query('configName') configName?: string,
  ) {
    try {
      const syncDate = date || new Date().toISOString().split('T')[0];
      const result = await this.meituanSyncService.syncOrderByDate(
        syncDate,
        configName || 'default',
      );
      return result;
    } catch (error: any) {
      throw new HttpException(
        {
          success: false,
          message: `同步失败: ${error.message}`,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * 获取失败任务列表
   * GET /meituan-sync/failed-tasks
   */
  @Get('failed-tasks')
  async getFailedTasks(@Query('configName') configName?: string) {
    const tasks = await this.meituanSyncService.getFailedTasks(configName);
    return {
      success: true,
      data: tasks.map((task) => ({
        id: task._id,
        date: task.date,
        errorMessage: task.errorMessage,
        errorDetails: task.errorDetails,
        retryCount: task.retryCount,
        lastRetryAt: task.lastRetryAt,
        createdAt: (task as any).createdAt,
      })),
    };
  }

  /**
   * 重试失败的任务
   * POST /meituan-sync/retry-failed
   */
  @Post('retry-failed')
  async retryFailed(@Query('configName') configName?: string) {
    try {
      await this.meituanSyncService.retryFailedTasks(configName || 'default');
      return {
        success: true,
        message: '失败任务重试已启动',
      };
    } catch (error: any) {
      throw new HttpException(
        {
          success: false,
          message: `重试失败: ${error.message}`,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * 获取配置信息
   * GET /meituan-sync/config
   */
  @Get('config')
  async getConfig(@Query('name') name?: string) {
    const configName = name || 'default';
    const configInfo = await this.meituanSyncService.getConfigInfo(configName);
    return {
      success: true,
      data: configInfo,
      message: configInfo.exists
        ? configInfo.isActive
          ? '配置已存在且已激活'
          : '配置已存在但未激活'
        : '配置不存在，请先通过 POST /meituan-sync/config 接口配置',
    };
  }

  /**
   * 生成curl命令（用于Postman测试）
   * GET /meituan-sync/generate-curl
   *
   * 查询参数：
   * - name: 配置名称（可选，默认为 'default'）
   * - date: 日期（可选，格式：YYYY-MM-DD，默认为当天）
   */
  @Get('generate-curl')
  async generateCurl(
    @Query('name') name?: string,
    @Query('date') date?: string,
  ) {
    try {
      const configName = name || 'default';
      const curlCommand = await this.meituanSyncService.generateCurlCommand(
        configName,
        date,
      );
      return {
        success: true,
        data: {
          curlCommand,
          configName,
          date: date || new Date().toISOString().split('T')[0],
          usage:
            '复制上面的curlCommand到Postman中，选择"Import" -> "Raw text"，粘贴curl命令即可',
        },
        message: 'curl命令生成成功',
      };
    } catch (error: any) {
      throw new HttpException(
        {
          success: false,
          message: `生成curl命令失败: ${error.message}`,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /**
   * SSE 事件流：接收同步任务通知
   * GET /meituan-sync/notifications
   */
  @Sse('notifications')
  getNotifications(): Observable<MessageEvent> {
    return this.sseService.getNotificationStream().pipe(
      map((notification) => ({
        data: JSON.stringify(notification),
      })),
    );
  }

  /**
   * 解析美团订单数据
   * POST /meituan-sync/parse-order
   *
   * 接收原始订单数据（包含 businessType、commonInfo、orderInfo），
   * 解析 commonInfo 和 orderInfo 字符串为完整的 JSON 对象
   */
  @Post('parse-order')
  async parseOrder(@Body() rawOrder: any) {
    try {
      const parsedOrder = parseMeituanOrder(rawOrder);
      const keyInfo = extractOrderKeyInfo(parsedOrder);
      return {
        success: true,
        message: '订单数据解析成功',
        data: {
          parsed: parsedOrder,
          keyInfo,
        },
      };
    } catch (error: any) {
      throw new HttpException(
        {
          success: false,
          message: `解析失败: ${error.message}`,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /**
   * 批量解析美团订单数据
   * POST /meituan-sync/parse-orders
   *
   * 接收订单数据数组，批量解析
   */
  @Post('parse-orders')
  async parseOrders(@Body() body: { orders: any[] }) {
    try {
      if (!Array.isArray(body.orders)) {
        throw new Error('orders 必须是数组');
      }

      const result = parseMeituanOrders(body.orders);
      return {
        success: true,
        message: `解析完成：成功 ${result.success.length} 条，失败 ${result.failed.length} 条`,
        data: {
          success: result.success.map((order) => ({
            parsed: order,
            keyInfo: extractOrderKeyInfo(order),
          })),
          failed: result.failed,
          summary: {
            total: body.orders.length,
            successCount: result.success.length,
            failedCount: result.failed.length,
          },
        },
      };
    } catch (error: any) {
      throw new HttpException(
        {
          success: false,
          message: `批量解析失败: ${error.message}`,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}
