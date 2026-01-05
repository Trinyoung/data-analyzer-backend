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
import { ElemeSyncService } from './services/eleme-sync.service';
import { SseService } from './services/sse.service';
import { UpdateConfigDto } from './dto/update-config.dto';

@Controller('eleme-sync')
export class ElemeSyncController {
  constructor(
    private elemeSyncService: ElemeSyncService,
    private sseService: SseService,
  ) {}

  /**
   * 更新同步配置（接收新的curl命令）
   * POST /eleme-sync/config
   */
  @Post('config')
  async updateConfig(@Body() dto: UpdateConfigDto) {
    try {
      const configName = dto.name || 'default';
      const config = await this.elemeSyncService.updateSyncConfig(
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
   * POST /eleme-sync/sync
   */
  @Post('sync')
  async manualSync(
    @Query('date') date?: string,
    @Query('configName') configName?: string,
  ) {
    try {
      const syncDate = date || new Date().toISOString().split('T')[0];
      const result = await this.elemeSyncService.syncOrderByDate(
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
   * GET /eleme-sync/failed-tasks
   */
  @Get('failed-tasks')
  async getFailedTasks(@Query('configName') configName?: string) {
    const tasks = await this.elemeSyncService.getFailedTasks(configName);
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
   * POST /eleme-sync/retry-failed
   */
  @Post('retry-failed')
  async retryFailed(@Query('configName') configName?: string) {
    try {
      await this.elemeSyncService.retryFailedTasks(configName || 'default');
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
   * GET /eleme-sync/config
   */
  @Get('config')
  async getConfig(@Query('name') name?: string) {
    const configName = name || 'default';
    const configInfo = await this.elemeSyncService.getConfigInfo(configName);
    return {
      success: true,
      data: configInfo,
      message: configInfo.exists
        ? configInfo.isActive
          ? '配置已存在且已激活'
          : '配置已存在但未激活'
        : '配置不存在，请先通过 POST /eleme-sync/config 接口配置',
    };
  }

  /**
   * 生成curl命令（用于Postman测试）
   * GET /eleme-sync/generate-curl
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
      const curlCommand = await this.elemeSyncService.generateCurlCommand(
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
   * GET /eleme-sync/notifications
   */
  @Sse('notifications')
  getNotifications(): Observable<MessageEvent> {
    return this.sseService.getNotificationStream().pipe(
      map((notification) => ({
        data: JSON.stringify(notification),
      })),
    );
  }
}
