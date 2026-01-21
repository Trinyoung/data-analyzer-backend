import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

/**
 * 平台配置接口
 */
export interface PlatformConfig {
  platform: 'meituan' | 'eleme' | 'jd';
  loginStatus: boolean;
  lastLoginTime?: Date;
  lastSyncTime?: Date;
  autoSync: boolean;
  syncSchedule?: string; // cron表达式
  enabled: boolean; // 是否启用该平台
}

/**
 * Playwright配置管理服务
 * 统一管理三个平台的登录状态和同步配置
 */
@Injectable()
export class PlaywrightConfigService {
  private readonly logger = new Logger(PlaywrightConfigService.name);
  private readonly configPath = './config/playwright-config.json';

  constructor() {
    // 确保配置目录存在
    this.ensureConfigDirectory();
    // 初始化默认配置
    this.initDefaultConfigs();
  }

  /**
   * 确保配置目录存在
   */
  private ensureConfigDirectory(): void {
    const dir = path.dirname(this.configPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      this.logger.log(`创建配置目录: ${dir}`);
    }
  }

  /**
   * 初始化默认配置
   */
  private async initDefaultConfigs(): Promise<void> {
    try {
      if (!fs.existsSync(this.configPath)) {
        const defaultConfigs: PlatformConfig[] = [
          {
            platform: 'meituan',
            loginStatus: false,
            autoSync: true,
            syncSchedule: '0 0 23 * * *', // 每天23点
            enabled: true,
          },
          {
            platform: 'eleme',
            loginStatus: false,
            autoSync: true,
            syncSchedule: '0 0 23 * * *',
            enabled: true,
          },
          {
            platform: 'jd',
            loginStatus: false,
            autoSync: true,
            syncSchedule: '0 0 23 * * *',
            enabled: true,
          },
        ];

        fs.writeFileSync(
          this.configPath,
          JSON.stringify(defaultConfigs, null, 2),
        );
        this.logger.log('初始化默认配置成功');
      }
    } catch (error: any) {
      this.logger.error(`初始化配置失败: ${error.message}`);
    }
  }

  /**
   * 获取所有平台配置
   */
  async getAllConfigs(): Promise<PlatformConfig[]> {
    try {
      if (fs.existsSync(this.configPath)) {
        const data = fs.readFileSync(this.configPath, 'utf-8');
        return JSON.parse(data);
      }
      return [];
    } catch (error: any) {
      this.logger.error(`读取配置失败: ${error.message}`);
      return [];
    }
  }

  /**
   * 获取指定平台的配置
   */
  async getConfig(platform: string): Promise<PlatformConfig | null> {
    const configs = await this.getAllConfigs();
    return configs.find((c) => c.platform === platform) || null;
  }

  /**
   * 更新平台配置
   */
  async updateConfig(
    platform: string,
    config: Partial<PlatformConfig>,
  ): Promise<void> {
    try {
      const configs = await this.getAllConfigs();
      const index = configs.findIndex((c) => c.platform === platform);

      if (index >= 0) {
        // 更新现有配置
        configs[index] = { ...configs[index], ...config };
        this.logger.log(`更新 ${platform} 配置`);
      } else {
        // 添加新配置
        configs.push({ platform, ...config } as PlatformConfig);
        this.logger.log(`新增 ${platform} 配置`);
      }

      fs.writeFileSync(this.configPath, JSON.stringify(configs, null, 2));
      this.logger.log(`${platform} 配置保存成功`);
    } catch (error: any) {
      this.logger.error(`更新配置失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 检查登录状态
   */
  async checkLoginStatus(platform: string): Promise<boolean> {
    const config = await this.getConfig(platform);
    return config?.loginStatus || false;
  }

  /**
   * 更新登录状态
   */
  async updateLoginStatus(
    platform: string,
    loginStatus: boolean,
  ): Promise<void> {
    await this.updateConfig(platform, {
      loginStatus,
      lastLoginTime: loginStatus ? new Date() : undefined,
    });
  }

  /**
   * 更新同步时间
   */
  async updateSyncTime(platform: string): Promise<void> {
    await this.updateConfig(platform, {
      lastSyncTime: new Date(),
    });
  }

  /**
   * 获取配置状态总览
   */
  async getStatusOverview(): Promise<{
    platforms: {
      platform: string;
      loginStatus: boolean;
      lastLoginTime?: string;
      lastSyncTime?: string;
      needsUpdate: boolean;
      autoSync: boolean;
      enabled: boolean;
      daysSinceLastSync?: number;
    }[];
    summary: {
      total: number;
      loggedIn: number;
      needsUpdate: number;
      autoSyncEnabled: number;
    };
  }> {
    const configs = await this.getAllConfigs();
    const now = new Date();
    const platforms = configs.map((config) => {
      // 计算距离上次同步的天数
      let daysSinceLastSync: number | undefined;
      let needsUpdate = true;

      if (config.lastSyncTime) {
        const lastSync = new Date(config.lastSyncTime);
        const diffMs = now.getTime() - lastSync.getTime();
        daysSinceLastSync = Math.floor(diffMs / (24 * 60 * 60 * 1000));
        needsUpdate = daysSinceLastSync > 0; // 超过1天需要更新
      }

      return {
        platform: config.platform,
        loginStatus: config.loginStatus,
        lastLoginTime: config.lastLoginTime
          ? new Date(config.lastLoginTime).toLocaleString('zh-CN')
          : undefined,
        lastSyncTime: config.lastSyncTime
          ? new Date(config.lastSyncTime).toLocaleString('zh-CN')
          : undefined,
        needsUpdate,
        autoSync: config.autoSync,
        enabled: config.enabled,
        daysSinceLastSync,
      };
    });

    // 计算汇总信息
    const summary = {
      total: configs.length,
      loggedIn: configs.filter((c) => c.loginStatus).length,
      needsUpdate: platforms.filter((p) => p.needsUpdate).length,
      autoSyncEnabled: configs.filter((c) => c.autoSync && c.enabled).length,
    };

    return { platforms, summary };
  }

  /**
   * 获取需要同步的平台列表
   */
  async getPlatformsNeedingSync(): Promise<string[]> {
    const configs = await this.getAllConfigs();
    const now = new Date();
    const needSync: string[] = [];

    for (const config of configs) {
      // 只有启用且登录的平台才考虑同步
      if (!config.enabled || !config.loginStatus) {
        continue;
      }

      // 如果从未同步过，需要同步
      if (!config.lastSyncTime) {
        needSync.push(config.platform);
        continue;
      }

      // 如果距离上次同步超过1天，需要同步
      const lastSync = new Date(config.lastSyncTime);
      const diffHours =
        (now.getTime() - lastSync.getTime()) / (1000 * 60 * 60);

      if (diffHours >= 24) {
        needSync.push(config.platform);
      }
    }

    return needSync;
  }

  /**
   * 启用/禁用平台
   */
  async setPlatformEnabled(
    platform: string,
    enabled: boolean,
  ): Promise<void> {
    await this.updateConfig(platform, { enabled });
    this.logger.log(`${platform} ${enabled ? '已启用' : '已禁用'}`);
  }

  /**
   * 设置自动同步
   */
  async setAutoSync(platform: string, autoSync: boolean): Promise<void> {
    await this.updateConfig(platform, { autoSync });
    this.logger.log(`${platform} 自动同步${autoSync ? '已启用' : '已禁用'}`);
  }

  /**
   * 设置同步计划
   */
  async setSyncSchedule(
    platform: string,
    syncSchedule: string,
  ): Promise<void> {
    await this.updateConfig(platform, { syncSchedule });
    this.logger.log(`${platform} 同步计划已更新: ${syncSchedule}`);
  }

  /**
   * 重置平台配置
   */
  async resetPlatform(platform: string): Promise<void> {
    await this.updateConfig(platform, {
      loginStatus: false,
      lastLoginTime: undefined,
      lastSyncTime: undefined,
    });
    this.logger.log(`${platform} 配置已重置`);
  }

  /**
   * 导出配置
   */
  async exportConfig(): Promise<string> {
    const configs = await this.getAllConfigs();
    return JSON.stringify(configs, null, 2);
  }

  /**
   * 导入配置
   */
  async importConfig(configJson: string): Promise<void> {
    try {
      const configs = JSON.parse(configJson);

      if (!Array.isArray(configs)) {
        throw new Error('配置格式错误：期望是数组');
      }

      fs.writeFileSync(this.configPath, JSON.stringify(configs, null, 2));
      this.logger.log('配置导入成功');
    } catch (error: any) {
      this.logger.error(`导入配置失败: ${error.message}`);
      throw error;
    }
  }
}
