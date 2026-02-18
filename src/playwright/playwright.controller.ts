import { Controller, Post, Get, Body, Param } from '@nestjs/common';
import { MeituanPlaywrightSyncService } from '../meituan-sync/services/meituan-playwright-sync.service';
import { ElemePlaywrightSyncService } from '../eleme-sync/services/eleme-playwright-sync.service';
import { JdPlaywrightSyncService } from '../jd-sync/services/jd-playwright-sync.service';
import { PlaywrightConfigService } from '../common/services/playwright-config.service';

/**
 * Playwright统一控制器
 * 提供统一的接口管理三个平台的自动化同步
 */
@Controller('playwright')
export class PlaywrightController {
  constructor(
    private meituanSync: MeituanPlaywrightSyncService,
    private elemeSync: ElemePlaywrightSyncService,
    private jdSync: JdPlaywrightSyncService,
    private configService: PlaywrightConfigService,
  ) {}

  /**
   * 获取所有平台状态总览
   * GET /playwright/status
   */
  @Get('status')
  async getStatus() {
    return await this.configService.getStatusOverview();
  }

  /**
   * 获取指定平台的配置
   * GET /playwright/config/:platform
   */
  @Get('config/:platform')
  async getConfig(@Param('platform') platform: string) {
    const config = await this.configService.getConfig(platform);
    if (!config) {
      return {
        success: false,
        message: `未找到平台 ${platform} 的配置`,
      };
    }
    return {
      success: true,
      config,
    };
  }

  /**
   * 发送验证码
   * POST /playwright/send-code
   * Body: { platform: 'meituan' | 'eleme' | 'jd', mobile: string }
   */
  @Post('send-code')
  async sendCode(
    @Body()
    body: {
      platform: string;
      mobile: string;
    },
  ) {
    const { platform, mobile } = body;

    // 验证手机号格式
    if (!/^1[3-9]\d{9}$/.test(mobile)) {
      return {
        success: false,
        message: '手机号格式不正确',
        platform,
      };
    }

    try {
      let success = false;
      let message = '';

      switch (platform) {
        case 'meituan':
          success = await this.meituanSync.sendVerificationCode(mobile);
          message = success ? '验证码已发送' : '发送验证码失败';
          break;

        case 'eleme':
          success = await this.elemeSync.sendVerificationCode(mobile);
          message = success ? '验证码已发送' : '发送验证码失败';
          break;

        case 'jd':
          success = await this.jdSync.sendVerificationCode(mobile);
          message = success ? '验证码已发送' : '发送验证码失败';
          break;

        default:
          return {
            success: false,
            message: `不支持的平台: ${platform}`,
            platform,
          };
      }

      return {
        success,
        message,
        platform,
        mobile,
        timestamp: new Date().toISOString(),
      };
    } catch (error: any) {
      return {
        success: false,
        message: `发送验证码失败: ${error.message}`,
        platform,
        mobile,
      };
    }
  }

  /**
   * 登录指定平台
   * POST /playwright/login
   * Body: {
   *   platform: 'meituan' | 'eleme' | 'jd',
   *   username?: string,
   *   password?: string,
   *   mobile?: string,
   *   code?: string,
   *   loginType?: 'qrcode' | 'password' | 'sms'
   * }
   */
  @Post('login')
  async login(
    @Body()
    body: {
      platform: string;
      username?: string;
      password?: string;
      mobile?: string;
      code?: string;
      loginType?: 'qrcode' | 'password' | 'sms';
    },
  ) {
    const { platform, username, password, mobile, code, loginType } = body;

    let success = false;
    let message = '';

    try {
      switch (platform) {
        case 'meituan':
          if (loginType === 'sms' && mobile && code) {
            // 短信验证码登录
            success = await this.meituanSync.loginWithSMS(mobile, code);
            message = success ? '美团登录成功' : '美团登录失败';
          } else if (username && password) {
            // 账号密码登录
            success = await this.meituanSync.login(username, password);
            message = success ? '美团登录成功' : '美团登录失败';
          } else {
            // 扫码登录（默认）
            success = await this.meituanSync.login();
            message = success ? '美团登录成功' : '美团登录失败';
          }
          break;

        case 'eleme':
          if (loginType === 'sms' && mobile && code) {
            // 短信验证码登录
            success = await this.elemeSync.loginWithSMS(mobile, code);
            message = success ? '饿了么登录成功' : '饿了么登录失败';
          } else if (username && password) {
            // 账号密码登录
            success = await this.elemeSync.login(username, password);
            message = success ? '饿了么登录成功' : '饿了么登录失败';
          } else {
            // 扫码登录（默认）
            success = await this.elemeSync.login();
            message = success ? '饿了么登录成功' : '饿了么登录失败';
          }
          break;

        case 'jd':
          if (loginType === 'sms' && mobile && code) {
            // 短信验证码登录
            success = await this.jdSync.loginWithSMS(mobile, code);
            message = success ? '京东登录成功' : '京东登录失败';
          } else {
            // 扫码登录（默认）
            success = await this.jdSync.login();
            message = success ? '京东登录成功' : '京东登录失败';
          }
          break;

        default:
          return {
            success: false,
            message: `不支持的平台: ${platform}`,
          };
      }

      // 更新登录状态
      if (success) {
        await this.configService.updateLoginStatus(platform, true);
      }

      return {
        success,
        message,
        platform,
        loginType: loginType || 'qrcode',
        timestamp: new Date().toISOString(),
      };
    } catch (error: any) {
      return {
        success: false,
        message: `登录失败: ${error.message}`,
        platform,
      };
    }
  }

  /**
   * 同步指定平台的订单
   * POST /playwright/sync
   * Body: { platform: string, date: string, endDate?: string }
   */
  @Post('sync')
  async sync(
    @Body()
    body: {
      platform: string;
      date: string;
      endDate?: string;
    },
  ) {
    const { platform, date, endDate } = body;

    let result: any;

    try {
      switch (platform) {
        case 'meituan':
          if (endDate) {
            result = await this.meituanSync.syncDateRange(date, endDate);
          } else {
            result = await this.meituanSync.syncOrderByDate(date);
          }
          break;

        case 'eleme':
          if (endDate) {
            // 饿了么可以使用批量同步
            result = await this.elemeSync.syncOrderByDate(date);
            // 如果需要批量，可以循环调用或实现批量方法
          } else {
            result = await this.elemeSync.syncOrderByDate(date);
          }
          break;

        case 'jd':
          if (endDate) {
            result = await this.jdSync.syncDateRange(date, endDate);
          } else {
            result = await this.jdSync.syncOrderByDate(date);
          }
          break;

        default:
          return {
            success: false,
            message: `不支持的平台: ${platform}`,
          };
      }

      // 更新同步时间
      if (result.success) {
        await this.configService.updateSyncTime(platform);
      }

      return {
        ...result,
        platform,
        timestamp: new Date().toISOString(),
      };
    } catch (error: any) {
      return {
        success: false,
        message: `同步失败: ${error.message}`,
        platform,
        date,
      };
    }
  }

  /**
   * 一键同步所有平台（指定日期）
   * POST /playwright/sync-all
   * Body: { date: string }
   */
  @Post('sync-all')
  async syncAll(@Body() body: { date: string }) {
    const { date } = body;

    const results = await Promise.allSettled([
      this.meituanSync.syncOrderByDate(date),
      this.elemeSync.syncOrderByDate(date),
      this.jdSync.syncOrderByDate(date),
    ]);

    const response = {
      date,
      meituan:
        results[0].status === 'fulfilled'
          ? results[0].value
          : { success: false, message: (results[0] as any).reason?.message },
      eleme:
        results[1].status === 'fulfilled'
          ? results[1].value
          : { success: false, message: (results[1] as any).reason?.message },
      jd:
        results[2].status === 'fulfilled'
          ? results[2].value
          : { success: false, message: (results[2] as any).reason?.message },
    };

    // 更新成功平台的同步时间
    if (response.meituan.success) {
      await this.configService.updateSyncTime('meituan');
    }
    if (response.eleme.success) {
      await this.configService.updateSyncTime('eleme');
    }
    if (response.jd.success) {
      await this.configService.updateSyncTime('jd');
    }

    const allSuccess =
      response.meituan.success && response.eleme.success && response.jd.success;

    return {
      success: allSuccess,
      message: allSuccess ? '所有平台同步成功' : '部分平台同步失败，请查看详情',
      results: response,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * 批量同步日期范围（所有平台）
   * POST /playwright/sync-all-range
   * Body: { startDate: string, endDate: string }
   */
  @Post('sync-all-range')
  async syncAllRange(@Body() body: { startDate: string; endDate: string }) {
    const { startDate, endDate } = body;

    const results = await Promise.allSettled([
      this.meituanSync.syncDateRange(startDate, endDate),
      this.jdSync.syncDateRange(startDate, endDate),
      // 饿了么可以使用现有的批量API或循环调用
      this.elemeSync.syncOrderByDate(startDate),
    ]);

    const response = {
      startDate,
      endDate,
      meituan:
        results[0].status === 'fulfilled'
          ? results[0].value
          : { success: false, message: (results[0] as any).reason?.message },
      jd:
        results[1].status === 'fulfilled'
          ? results[1].value
          : { success: false, message: (results[1] as any).reason?.message },
      eleme:
        results[2].status === 'fulfilled'
          ? results[2].value
          : { success: false, message: (results[2] as any).reason?.message },
    };

    // 更新同步时间
    if (response.meituan.success) {
      await this.configService.updateSyncTime('meituan');
    }
    if (response.jd.success) {
      await this.configService.updateSyncTime('jd');
    }
    if (response.eleme.success) {
      await this.configService.updateSyncTime('eleme');
    }

    return {
      success: true,
      message: '批量同步完成',
      results: response,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * 同步今天的订单（所有平台）
   * POST /playwright/sync-today
   */
  @Post('sync-today')
  async syncToday() {
    const today = new Date().toISOString().split('T')[0];
    return await this.syncAll({ date: today });
  }

  /**
   * 启用/禁用平台
   * POST /playwright/platform/:platform/enable
   * Body: { enabled: boolean }
   */
  @Post('platform/:platform/enable')
  async setPlatformEnabled(
    @Param('platform') platform: string,
    @Body() body: { enabled: boolean },
  ) {
    try {
      await this.configService.setPlatformEnabled(platform, body.enabled);
      return {
        success: true,
        message: `${platform} ${body.enabled ? '已启用' : '已禁用'}`,
        platform,
        enabled: body.enabled,
      };
    } catch (error: any) {
      return {
        success: false,
        message: error.message,
      };
    }
  }

  /**
   * 设置自动同步
   * POST /playwright/platform/:platform/auto-sync
   * Body: { autoSync: boolean }
   */
  @Post('platform/:platform/auto-sync')
  async setAutoSync(
    @Param('platform') platform: string,
    @Body() body: { autoSync: boolean },
  ) {
    try {
      await this.configService.setAutoSync(platform, body.autoSync);
      return {
        success: true,
        message: `${platform} 自动同步${body.autoSync ? '已启用' : '已禁用'}`,
        platform,
        autoSync: body.autoSync,
      };
    } catch (error: any) {
      return {
        success: false,
        message: error.message,
      };
    }
  }

  /**
   * 重置平台配置
   * POST /playwright/platform/:platform/reset
   */
  @Post('platform/:platform/reset')
  async resetPlatform(@Param('platform') platform: string) {
    try {
      await this.configService.resetPlatform(platform);

      // 关闭浏览器会话
      switch (platform) {
        case 'meituan':
          await this.meituanSync.closeBrowser();
          break;
        case 'eleme':
          await this.elemeSync.closeBrowser();
          break;
        case 'jd':
          await this.jdSync.closeBrowser();
          break;
      }

      return {
        success: true,
        message: `${platform} 配置已重置`,
        platform,
      };
    } catch (error: any) {
      return {
        success: false,
        message: error.message,
      };
    }
  }

  /**
   * 导出配置
   * GET /playwright/export-config
   */
  @Get('export-config')
  async exportConfig() {
    try {
      const configJson = await this.configService.exportConfig();
      return {
        success: true,
        config: JSON.parse(configJson),
      };
    } catch (error: any) {
      return {
        success: false,
        message: error.message,
      };
    }
  }

  /**
   * 导入配置
   * POST /playwright/import-config
   * Body: { config: string }
   */
  @Post('import-config')
  async importConfig(@Body() body: { config: string }) {
    try {
      await this.configService.importConfig(body.config);
      return {
        success: true,
        message: '配置导入成功',
      };
    } catch (error: any) {
      return {
        success: false,
        message: `导入失败: ${error.message}`,
      };
    }
  }

  /**
   * 检查需要同步的平台
   * GET /playwright/check-sync-needed
   */
  @Get('check-sync-needed')
  async checkSyncNeeded() {
    const platforms = await this.configService.getPlatformsNeedingSync();
    return {
      success: true,
      needsSync: platforms.length > 0,
      platforms,
      message:
        platforms.length > 0
          ? `以下平台需要同步: ${platforms.join(', ')}`
          : '所有平台都是最新的',
    };
  }

  /**
   * 健康检查
   * GET /playwright/health
   */
  @Get('health')
  async healthCheck() {
    const status = await this.configService.getStatusOverview();

    return {
      success: true,
      healthy: status.summary.loggedIn > 0,
      status,
      message: `${status.summary.loggedIn}/${status.summary.total} 个平台已登录`,
      timestamp: new Date().toISOString(),
    };
  }
}
