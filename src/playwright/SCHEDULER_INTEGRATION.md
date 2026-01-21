# 定时任务集成Playwright自动化

## 📝 说明

本文档说明如何将Playwright自动化集成到现有的定时任务系统中。

## 🔄 集成方式（推荐）

### 方案1：直接使用Playwright服务（推荐）

在 `unified-order-scheduler.service.ts` 中注入Playwright控制器：

```typescript
import { Injectable, Logger, Inject } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PlaywrightController } from '../../playwright/playwright.controller';

@Injectable()
export class UnifiedOrderSchedulerService {
  private readonly logger = new Logger(UnifiedOrderSchedulerService.name);

  constructor(
    private readonly playwrightController: PlaywrightController,
    // ... 其他依赖
  ) {}

  /**
   * 定时任务：使用Playwright自动同步
   * 每天 23:00 执行
   */
  @Cron('0 0 23 * * *')
  async handlePlaywrightSync() {
    const startTime = new Date();
    this.logger.log('='.repeat(60));
    this.logger.log(
      `🤖 Playwright自动同步触发 [${startTime.toLocaleString('zh-CN')}]`
    );
    this.logger.log('='.repeat(60));

    try {
      // 使用Playwright一键同步所有平台
      const result = await this.playwrightController.syncToday();

      const duration = Date.now() - startTime.getTime();
      
      if (result.success) {
        this.logger.log('\n✅ Playwright自动同步成功！');
        this.logger.log(`   美团: ${result.results.meituan.success ? '✅' : '❌'} ${result.results.meituan.message || result.results.meituan.data?.savedCount + ' 条'}`);
        this.logger.log(`   饿了么: ${result.results.eleme.success ? '✅' : '❌'} ${result.results.eleme.message || result.results.eleme.data?.savedCount + ' 条'}`);
        this.logger.log(`   京东: ${result.results.jd.success ? '✅' : '❌'} ${result.results.jd.message || result.results.jd.data?.savedCount + ' 条'}`);
      } else {
        this.logger.error('\n❌ Playwright自动同步部分失败');
        this.logger.error(`详情: ${result.message}`);
      }

      this.logger.log(`总耗时: ${duration}ms (${(duration / 1000).toFixed(1)}秒)`);
      this.logger.log('='.repeat(60));

      return result;
    } catch (error: any) {
      this.logger.error(`Playwright自动同步失败: ${error.message}`, error.stack);
      throw error;
    }
  }
}
```

### 方案2：混合模式（兼容旧方式）

保留原有的curl同步方式，同时添加Playwright作为备选：

```typescript
@Injectable()
export class UnifiedOrderSchedulerService {
  constructor(
    private readonly playwrightController: PlaywrightController,
    private readonly meituanSyncService: any,
    private readonly elemeSyncService: any,
    private readonly jdSyncService: any,
  ) {}

  /**
   * 智能同步：优先使用Playwright，失败时回退到curl方式
   */
  @Cron('0 0 23 * * *')
  async handleIntelligentSync() {
    const date = new Date().toISOString().split('T')[0];
    
    // 检查Playwright登录状态
    const status = await this.playwrightController.getStatus();
    const loggedInCount = status.summary.loggedIn;

    if (loggedInCount === 3) {
      // 所有平台都已登录，使用Playwright
      this.logger.log('✅ 使用Playwright自动同步（推荐）');
      return await this.playwrightController.syncToday();
    } else {
      // 部分平台未登录，使用传统方式
      this.logger.warn(`⚠️ 只有 ${loggedInCount}/3 个平台已登录`);
      this.logger.log('📌 使用传统curl方式同步');
      return await this.handleTraditionalSync(date);
    }
  }

  /**
   * 传统同步方式（使用curl配置）
   */
  private async handleTraditionalSync(date: string) {
    // 原有的同步逻辑
    const results = {
      meituan: await this.meituanSyncService.syncOrderByDate(date, 'default'),
      eleme: await this.elemeSyncService.syncOrderByDate(date, 'default'),
      jd: await this.jdSyncService.syncOrderByDate(date, 'default'),
    };

    return results;
  }
}
```

## 🎯 推荐配置

### 完整的定时任务配置

```typescript
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PlaywrightController } from '../../playwright/playwright.controller';
import { PlaywrightConfigService } from '../../common/services/playwright-config.service';

@Injectable()
export class PlaywrightSchedulerService {
  private readonly logger = new Logger(PlaywrightSchedulerService.name);

  constructor(
    private readonly playwrightController: PlaywrightController,
    private readonly configService: PlaywrightConfigService,
  ) {}

  /**
   * 每天23:00同步今天的订单
   */
  @Cron('0 0 23 * * *', {
    name: 'daily-sync',
    timeZone: 'Asia/Shanghai',
  })
  async dailySync() {
    this.logger.log('⏰ 定时任务：每日自动同步');
    
    try {
      const result = await this.playwrightController.syncToday();
      
      if (result.success) {
        this.logger.log('✅ 每日自动同步成功');
      } else {
        this.logger.error('❌ 每日自动同步失败');
        // 发送告警通知（可选）
        await this.sendAlertNotification(result);
      }
      
      return result;
    } catch (error: any) {
      this.logger.error(`定时同步异常: ${error.message}`, error.stack);
      // 发送告警通知
      await this.sendAlertNotification({ error: error.message });
    }
  }

  /**
   * 每周一凌晨1:00补录上周数据（可选）
   */
  @Cron('0 0 1 * * 1', {
    name: 'weekly-backfill',
    timeZone: 'Asia/Shanghai',
  })
  async weeklyBackfill() {
    this.logger.log('⏰ 定时任务：每周数据补录');
    
    // 计算上周日期范围
    const today = new Date();
    const lastWeek = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
    const startDate = lastWeek.toISOString().split('T')[0];
    const endDate = today.toISOString().split('T')[0];

    try {
      const result = await this.playwrightController.syncAllRange({
        startDate,
        endDate,
      });

      this.logger.log(`✅ 每周数据补录完成: ${startDate} 至 ${endDate}`);
      return result;
    } catch (error: any) {
      this.logger.error(`每周数据补录失败: ${error.message}`, error.stack);
    }
  }

  /**
   * 每天早上8:00检查登录状态
   */
  @Cron('0 0 8 * * *', {
    name: 'login-check',
    timeZone: 'Asia/Shanghai',
  })
  async checkLoginStatus() {
    this.logger.log('⏰ 定时任务：检查登录状态');
    
    try {
      const status = await this.playwrightController.getStatus();
      const { loggedIn, total } = status.summary;

      if (loggedIn < total) {
        this.logger.warn(`⚠️ 登录状态异常: ${loggedIn}/${total} 平台已登录`);
        
        // 列出未登录的平台
        const notLoggedIn = status.platforms
          .filter(p => !p.loginStatus)
          .map(p => p.platform);

        this.logger.warn(`未登录平台: ${notLoggedIn.join(', ')}`);
        
        // 发送告警通知
        await this.sendAlertNotification({
          type: 'login-expired',
          platforms: notLoggedIn,
        });
      } else {
        this.logger.log(`✅ 所有平台登录状态正常 (${loggedIn}/${total})`);
      }
    } catch (error: any) {
      this.logger.error(`检查登录状态失败: ${error.message}`);
    }
  }

  /**
   * 每天凌晨2:00清理浏览器缓存（可选）
   */
  @Cron('0 0 2 * * *', {
    name: 'cleanup-cache',
    timeZone: 'Asia/Shanghai',
  })
  async cleanupCache() {
    this.logger.log('⏰ 定时任务：清理浏览器缓存');
    
    // 实现缓存清理逻辑
    // 例如：删除 playwright-data/*/Cache 目录
  }

  /**
   * 发送告警通知（可自定义实现）
   */
  private async sendAlertNotification(data: any) {
    // 实现告警通知逻辑
    // 例如：发送邮件、钉钉、企业微信通知等
    this.logger.warn(`告警通知: ${JSON.stringify(data)}`);
  }
}
```

## 📅 定时任务时间表

| 时间 | 任务 | 说明 |
|------|------|------|
| 23:00 | 每日同步 | 同步今天的订单 |
| 08:00 | 登录检查 | 检查各平台登录状态 |
| 01:00 (周一) | 周数据补录 | 补录上周数据 |
| 02:00 | 缓存清理 | 清理浏览器缓存 |

## 🔧 在现有项目中启用

### 步骤1：更新 `unified-order.module.ts`

```typescript
import { Module } from '@nestjs/common';
import { PlaywrightModule } from '../playwright/playwright.module';
import { UnifiedOrderSchedulerService } from './services/unified-order-scheduler.service';

@Module({
  imports: [
    PlaywrightModule, // 导入Playwright模块
    // ... 其他模块
  ],
  providers: [
    UnifiedOrderSchedulerService,
    // ... 其他服务
  ],
})
export class UnifiedOrderModule {}
```

### 步骤2：更新 `unified-order-scheduler.service.ts`

在构造函数中注入PlaywrightController：

```typescript
import { PlaywrightController } from '../../playwright/playwright.controller';

constructor(
  private readonly playwrightController: PlaywrightController,
  // ... 其他依赖
) {}
```

### 步骤3：修改定时任务方法

```typescript
@Cron('0 0 23 * * *')
async handleUnifiedSync() {
  // 使用Playwright自动同步
  return await this.playwrightController.syncToday();
}
```

## 🎯 迁移建议

### 阶段1：并行运行（1-2周）

- 保留原有curl同步方式
- 添加Playwright同步作为备选
- 对比两种方式的结果
- 验证Playwright的稳定性

### 阶段2：优先使用Playwright（2-4周）

- Playwright作为主要同步方式
- curl方式作为降级备选
- 监控同步成功率

### 阶段3：完全迁移（4周后）

- 移除curl同步方式
- 只使用Playwright自动同步
- 简化配置管理

## 📊 监控指标

### 1. 同步成功率

```typescript
// 记录每次同步的结果
const successRate = {
  total: 30,  // 30天
  succeeded: 29,
  failed: 1,
  rate: '96.7%'
};
```

### 2. 平台稳定性

```typescript
// 各平台的成功率
{
  meituan: { success: 28, failed: 2, rate: '93.3%' },
  eleme: { success: 30, failed: 0, rate: '100%' },
  jd: { success: 29, failed: 1, rate: '96.7%' }
}
```

### 3. 性能指标

```typescript
// 同步耗时统计
{
  avg: 45000,  // 平均45秒
  min: 30000,  // 最快30秒
  max: 90000,  // 最慢90秒
}
```

## 🚨 故障处理

### 场景1：Playwright同步失败

```typescript
@Cron('0 0 23 * * *')
async handleSyncWithFallback() {
  try {
    // 尝试Playwright同步
    return await this.playwrightController.syncToday();
  } catch (error) {
    this.logger.error('Playwright同步失败，使用备用方案');
    // 降级到curl方式
    return await this.handleTraditionalSync();
  }
}
```

### 场景2：登录过期自动处理

```typescript
async autoReloginIfNeeded(platform: string) {
  const status = await this.configService.checkLoginStatus(platform);
  
  if (!status) {
    this.logger.warn(`${platform} 登录已过期，尝试自动重新登录`);
    
    // 发送通知，提醒管理员手动登录
    await this.sendAlertNotification({
      type: 'login-required',
      platform,
      message: '请访问管理后台重新登录'
    });
  }
}
```

## ✅ 完成检查清单

- [ ] 已安装Playwright依赖
- [ ] 已创建Playwright模块
- [ ] 已更新定时任务服务
- [ ] 已配置定时任务时间
- [ ] 已测试定时任务执行
- [ ] 已设置告警通知
- [ ] 已配置监控指标

## 📚 相关文档

- [Playwright API指南](./PLAYWRIGHT_API_GUIDE.md)
- [快速启动指南](../../PLAYWRIGHT_QUICKSTART.md)
- [模块README](./README.md)

---

**最后更新：** 2026-01-19
**版本：** 1.0.0
