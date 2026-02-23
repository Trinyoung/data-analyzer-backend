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
import { JdSyncService } from './services/jd-sync.service';
import { SseService } from './services/sse.service';
import { UpdateConfigDto } from './dto/update-config.dto';
import { Public } from '../auth/decorators/public.decorator';

@Controller('jd-sync')
export class JdSyncController {
  constructor(
    private jdSyncService: JdSyncService,
    private sseService: SseService,
  ) {}

  /**
   * 更新同步配置（接收新的curl命令）
   * POST /jd-sync/config
   */
  @Post('config')
  async updateConfig(@Body() dto: UpdateConfigDto) {
    try {
      const configName = dto.name || 'default';
      const config = await this.jdSyncService.updateSyncConfig(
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
   * 手动触发同步任务
   * POST /jd-sync/sync
   *
   * 查询参数：
   * - date: 日期（单日查询）或开始日期（跨天查询），格式：YYYY-MM-DD
   * - endDate: 结束日期（可选，用于跨天查询），格式：YYYY-MM-DD
   * - configName: 配置名称（可选，默认为 'default'）
   *
   * 示例：
   * - 单日查询：POST /jd-sync/sync?date=2026-01-15
   * - 跨天查询：POST /jd-sync/sync?date=2026-01-06&endDate=2026-01-15
   */
  @Post('sync')
  async manualSync(
    @Query('date') date?: string,
    @Query('endDate') endDate?: string,
    @Query('configName') configName?: string,
  ) {
    try {
      const syncDate = date || new Date().toISOString().split('T')[0];
      const result = await this.jdSyncService.syncOrderByDate(
        syncDate,
        configName || 'default',
        endDate,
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
   * GET /jd-sync/failed-tasks
   */
  @Get('failed-tasks')
  async getFailedTasks(@Query('configName') configName?: string) {
    const tasks = await this.jdSyncService.getFailedTasks(configName);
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
   * POST /jd-sync/retry-failed
   */
  @Post('retry-failed')
  async retryFailed(@Query('configName') configName?: string) {
    try {
      await this.jdSyncService.retryFailedTasks(configName || 'default');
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
   * GET /jd-sync/config
   */
  @Get('config')
  async getConfig(@Query('name') name?: string) {
    const configName = name || 'default';
    const configInfo = await this.jdSyncService.getConfigInfo(configName);
    return {
      success: true,
      data: configInfo,
      message: configInfo.exists
        ? configInfo.isActive
          ? '配置已存在且已激活'
          : '配置已存在但未激活'
        : '配置不存在，请先通过 POST /jd-sync/config 接口配置',
    };
  }

  /**
   * 生成curl命令（用于Postman测试）
   * GET /jd-sync/generate-curl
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
      const curlCommand = await this.jdSyncService.generateCurlCommand(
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
   * GET /jd-sync/notifications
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
   * 从JSON文件导入订单数据
   * POST /jd-sync/import-from-file
   *
   * 请求体：
   * {
   *   "filePath": "jd-order-list.json",  // 文件路径（相对于项目根目录或绝对路径）
   *   "configId": "json-import",         // 可选，同步配置ID，默认为 'json-import'
   *   "date": "2026-01-15"                // 可选，订单日期，如果不提供则从订单数据中提取
   * }
   */
  @Public()
  @Post('import-from-file')
  async importFromFile(
    @Body() body: { filePath: string; configId?: string; date?: string },
  ) {
    try {
      if (!body.filePath) {
        throw new HttpException(
          {
            success: false,
            message: '请提供文件路径 (filePath)',
          },
          HttpStatus.BAD_REQUEST,
        );
      }

      const result = await this.jdSyncService.importOrdersFromJsonFile(
        body.filePath,
        body.configId || 'json-import',
        body.date,
      );

      if (result.success) {
        return {
          success: true,
          message: result.message,
          data: result.data,
        };
      } else {
        throw new HttpException(
          {
            success: false,
            message: result.message,
          },
          HttpStatus.INTERNAL_SERVER_ERROR,
        );
      }
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: `导入失败: ${error.message}`,
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
