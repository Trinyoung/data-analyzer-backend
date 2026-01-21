# Playwright自动化模块

## 📦 模块说明

本模块提供了三个主要电商平台（美团、饿了么、京东）的订单自动化同步功能，通过Playwright浏览器自动化技术彻底解决了手动配置管理的痛点。

## 🏗️ 架构设计

```
playwright/
├── playwright.controller.ts          # 统一API控制器
├── playwright.module.ts              # 模块定义
├── PLAYWRIGHT_API_GUIDE.md          # API使用指南
└── README.md                         # 本文档

common/services/
└── playwright-config.service.ts     # 配置管理服务

meituan-sync/services/
└── meituan-playwright-sync.service.ts  # 美团自动化服务

eleme-sync/services/
└── eleme-playwright-sync.service.ts    # 饿了么自动化服务

jd-sync/services/
└── jd-playwright-sync.service.ts       # 京东自动化服务
```

## 🔧 安装和配置

### 1. 安装Playwright

```bash
# 安装Playwright
npm install playwright

# 安装Chromium浏览器
npx playwright install chromium

# 安装系统依赖（Linux）
npx playwright install-deps
```

### 2. 项目依赖

确保 `package.json` 包含：

```json
{
  "dependencies": {
    "playwright": "^1.40.0"
  }
}
```

### 3. 配置文件结构

运行后会自动创建以下目录：

```
project-root/
├── config/
│   └── playwright-config.json      # 平台配置
├── playwright-data/
│   ├── meituan/                    # 美团浏览器数据（登录状态）
│   ├── eleme/                      # 饿了么浏览器数据
│   └── jd/                         # 京东浏览器数据
```

**重要：** 将以下内容添加到 `.gitignore`：

```gitignore
# Playwright数据（包含登录信息，不要提交）
playwright-data/
config/playwright-config.json
```

### 4. 环境要求

- Node.js >= 16
- 操作系统：Windows/Linux/MacOS
- 浏览器：Chromium（自动安装）

## 🚀 使用方式

### 方式1：通过API使用（推荐）

详见 [PLAYWRIGHT_API_GUIDE.md](./PLAYWRIGHT_API_GUIDE.md)

```bash
# 1. 登录平台
POST /playwright/login
{"platform": "meituan"}

# 2. 同步订单
POST /playwright/sync-today

# 3. 查看状态
GET /playwright/status
```

### 方式2：在代码中使用

```typescript
import { PlaywrightController } from './playwright/playwright.controller';

// 注入控制器
constructor(private playwrightController: PlaywrightController) {}

// 同步今天的订单
async syncOrders() {
  const result = await this.playwrightController.syncToday();
  console.log(result);
}
```

### 方式3：定时任务中使用

```typescript
import { Cron } from '@nestjs/schedule';
import { PlaywrightController } from '../playwright/playwright.controller';

export class SchedulerService {
  constructor(private playwrightController: PlaywrightController) {}

  @Cron('0 0 23 * * *') // 每天23点
  async dailySync() {
    await this.playwrightController.syncToday();
  }
}
```

## 🎯 核心功能

### 1. 美团自动化 (MeituanPlaywrightSyncService)

**解决的问题：**
- ❌ 旧方案：mtgsig签名与日期绑定，每天都要重新抓取curl
- ✅ 新方案：浏览器自动化，自动生成签名，无需手动操作

**功能：**
- ✅ 自动登录（扫码/账号密码）
- ✅ 持久化登录状态
- ✅ 自动处理分页
- ✅ 订单去重
- ✅ 批量同步日期范围

### 2. 饿了么自动化 (ElemePlaywrightSyncService)

**优势：**
- ✅ 可跨天同步（动态修改日期参数）
- ✅ 自动拦截API响应
- ✅ 支持批量日期范围

### 3. 京东自动化 (JdPlaywrightSyncService)

**优势：**
- ✅ 支持分页自动翻页
- ✅ 自动解析订单时间
- ✅ 提取详细金额信息

### 4. 统一配置管理 (PlaywrightConfigService)

**功能：**
- ✅ 统一管理三个平台的配置
- ✅ 记录登录状态和同步时间
- ✅ 支持启用/禁用平台
- ✅ 配置导出/导入
- ✅ 健康检查

## 📊 数据流程

```
用户请求
   ↓
PlaywrightController
   ↓
各平台Service (Meituan/Eleme/Jd)
   ↓
Playwright浏览器自动化
   ↓
拦截API响应 → 提取订单数据
   ↓
保存到MongoDB
   ↓
更新配置状态
```

## 🔐 安全性

### 1. 登录状态保护

- 使用持久化上下文保存登录状态
- 数据存储在本地 `playwright-data/` 目录
- 不要将该目录提交到代码仓库

### 2. 配置文件保护

```json
// config/playwright-config.json
[
  {
    "platform": "meituan",
    "loginStatus": true,
    "lastLoginTime": "2026-01-19T10:00:00.000Z",
    "lastSyncTime": "2026-01-19T23:00:00.000Z",
    "autoSync": true,
    "enabled": true
  }
]
```

### 3. API访问控制

- 生产环境启用JWT认证
- 使用 `@Public()` 装饰器排除公开接口
- 记录所有操作日志

## 🐛 调试技巧

### 1. 查看浏览器操作

```typescript
// 设置 headless: false 可以看到浏览器操作
await meituanSync.initBrowser(false); // 显示浏览器
```

### 2. 查看详细日志

```typescript
// Service中已包含详细的日志输出
this.logger.log('开始同步订单...');
this.logger.debug('拦截到API响应...');
this.logger.error('同步失败...');
```

### 3. 测试单个功能

```bash
# 只测试登录
POST /playwright/login
{"platform": "meituan"}

# 只测试同步
POST /playwright/sync
{"platform": "meituan", "date": "2026-01-19"}
```

## ⚡ 性能优化

### 1. 浏览器实例复用

- 使用持久化上下文，减少启动时间
- 多次请求共享同一个浏览器实例
- 长时间不使用时自动关闭

### 2. 并发处理

```typescript
// 三个平台并发同步
const results = await Promise.allSettled([
  meituanSync.syncOrderByDate(date),
  elemeSync.syncOrderByDate(date),
  jdSync.syncOrderByDate(date),
]);
```

### 3. 资源清理

```typescript
// 定期清理浏览器缓存
await meituanSync.cleanup();
await elemeSync.cleanup();
await jdSync.cleanup();
```

## 📈 监控指标

### 1. 同步成功率

```typescript
const status = await configService.getStatusOverview();
console.log(`登录平台数: ${status.summary.loggedIn}/${status.summary.total}`);
console.log(`需要更新: ${status.summary.needsUpdate}`);
```

### 2. 性能指标

- 单日同步时间：约30-60秒
- 批量同步7天：约5-10分钟
- 内存占用：约200-500MB（包含浏览器）

### 3. 错误监控

- 登录失败告警
- 同步失败重试
- 超时处理

## 🔄 升级和维护

### 1. 升级Playwright

```bash
npm update playwright
npx playwright install chromium
```

### 2. 清理旧数据

```bash
# 清理浏览器缓存
rm -rf playwright-data/*/Cache
rm -rf playwright-data/*/Code\ Cache
```

### 3. 重置配置

```bash
# 通过API重置
POST /playwright/platform/meituan/reset

# 或手动删除
rm -rf playwright-data/meituan
rm config/playwright-config.json
```

## 📚 扩展开发

### 添加新平台

1. 创建新的Service：

```typescript
// src/newplatform-sync/services/newplatform-playwright-sync.service.ts
@Injectable()
export class NewPlatformPlaywrightSyncService {
  async login() { /* 实现登录逻辑 */ }
  async syncOrderByDate() { /* 实现同步逻辑 */ }
}
```

2. 在PlaywrightModule中注册

3. 在PlaywrightController中添加路由

### 自定义配置项

修改 `PlatformConfig` 接口：

```typescript
export interface PlatformConfig {
  platform: string;
  loginStatus: boolean;
  // 添加自定义字段
  customField?: string;
}
```

## 🤝 贡献指南

1. Fork项目
2. 创建特性分支
3. 提交代码
4. 创建Pull Request

## 📄 许可证

MIT License

## 📧 联系方式

如有问题或建议，请提交Issue。

---

**最后更新：** 2026-01-19
**版本：** 1.0.0
**作者：** Data Analyzer Team
