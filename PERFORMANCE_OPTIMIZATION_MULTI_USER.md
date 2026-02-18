# 🚨 多用户场景性能问题分析与优化方案

## 📊 问题分析

### 当前架构的性能瓶颈

#### 1. **浏览器实例爆炸问题**

**场景：100个用户，每个用户3个平台**

```
当前实现：
- 每个账号 = 3个浏览器上下文（eleme, meituan, jd）
- 100个账号 = 300个浏览器上下文
- 每个浏览器上下文 ≈ 150-250MB 内存
- 总内存占用：300 × 200MB = 60GB！💥
```

**问题：**
- ❌ 服务器内存不足，直接崩溃
- ❌ CPU 使用率 100%，系统卡死
- ❌ 无法支持多用户并发

---

#### 2. **定时任务并发问题**

**场景：100个账号的定时任务同时执行**

```
当前实现：
- 每个账号的定时任务独立执行
- 100个账号 = 100个并发任务
- 每个任务启动浏览器 = 100个浏览器同时运行
- 服务器资源耗尽 💥
```

**问题：**
- ❌ 定时任务互相竞争资源
- ❌ 任务执行失败率高
- ❌ 系统响应变慢

---

#### 3. **登录状态存储问题**

**场景：多账号登录状态管理**

```
当前实现（如果按账号隔离）：
- 每个账号独立的 userDataDir
- 100个账号 = 100个目录
- 每个目录 ≈ 50-100MB
- 磁盘占用：100 × 75MB = 7.5GB
```

**问题：**
- ⚠️ 磁盘空间占用大
- ⚠️ 目录管理复杂
- ⚠️ 清理机制不完善

---

## 🔧 优化方案

### 方案1：浏览器池 + 任务队列（推荐）⭐

#### 核心思路

```
优化前：每个账号独立浏览器
┌────────┐  ┌────────┐  ┌────────┐
│账号1   │  │账号2   │  │账号3   │
│浏览器1 │  │浏览器2 │  │浏览器3 │  ← 3个浏览器
└────────┘  └────────┘  └────────┘

优化后：共享浏览器池 + 任务队列
┌─────────────────────────────────┐
│      BrowserPoolService         │
│  ┌────────┐  ┌────────┐        │
│  │浏览器1 │  │浏览器2 │        │  ← 2-3个浏览器（复用）
│  └────────┘  └────────┘        │
└─────────────────────────────────┘
           ↓
┌─────────────────────────────────┐
│      TaskQueueService           │
│  ┌──────┐ ┌──────┐ ┌──────┐    │
│  │任务1 │ │任务2 │ │任务3 │    │  ← 队列化执行
│  └──────┘ └──────┘ └──────┘    │
└─────────────────────────────────┘
```

#### 实现要点

**1. 浏览器池管理（限制并发）**

```typescript
@Injectable()
export class BrowserPoolService {
  // 限制：每个平台最多 2-3 个浏览器上下文
  private readonly config = {
    maxContextsPerPlatform: 2,  // 每个平台最多2个上下文
    maxPagesPerContext: 5,      // 每个上下文最多5个Page
    maxTotalContexts: 6,         // 总共最多6个上下文（3平台×2）
  };
  
  // 按账号隔离的上下文池
  private contextPool: Map<string, ContextPoolItem> = new Map();
  
  // 获取上下文（支持账号隔离）
  async getContext(
    platform: 'meituan' | 'eleme' | 'jd',
    accountId: string,
    headless: boolean = true
  ): Promise<BrowserContext> {
    const key = `${platform}:${accountId}`;
    
    // 检查是否已存在
    if (this.contextPool.has(key)) {
      return this.contextPool.get(key)!.context;
    }
    
    // 检查是否超过限制
    const platformContexts = Array.from(this.contextPool.keys())
      .filter(k => k.startsWith(`${platform}:`));
    
    if (platformContexts.length >= this.config.maxContextsPerPlatform) {
      // 等待或复用最旧的上下文
      return await this.waitForAvailableContext(platform);
    }
    
    // 创建新上下文
    const userDataDir = `./playwright-data/${platform}/${accountId}`;
    const context = await chromium.launchPersistentContext(userDataDir, {
      headless,
      // ... 配置
    });
    
    this.contextPool.set(key, {
      context,
      platform,
      accountId,
      lastUsed: Date.now(),
      pages: [],
    });
    
    return context;
  }
}
```

**2. 任务队列（串行化执行）**

```typescript
@Injectable()
export class SyncTaskQueueService {
  private readonly logger = new Logger(SyncTaskQueueService.name);
  
  // 每个平台一个队列
  private queues: Map<string, Queue> = new Map();
  
  // 并发控制：每个平台最多同时执行 N 个任务
  private readonly concurrency = {
    eleme: 2,    // 饿了么最多2个并发
    meituan: 2,  // 美团最多2个并发
    jd: 2,       // 京东最多2个并发
  };
  
  constructor(
    private browserPool: BrowserPoolService,
    private elemeSync: ElemePlaywrightSyncService,
    private meituanSync: MeituanPlaywrightSyncService,
    private jdSync: JdPlaywrightSyncService,
  ) {
    // 初始化队列
    this.queues.set('eleme', new Queue(this.concurrency.eleme));
    this.queues.set('meituan', new Queue(this.concurrency.meituan));
    this.queues.set('jd', new Queue(this.concurrency.jd));
  }
  
  // 添加同步任务到队列
  async addSyncTask(
    platform: string,
    accountId: string,
    date: string,
    shopId: number
  ): Promise<Promise<any>> {
    const queue = this.queues.get(platform);
    if (!queue) {
      throw new Error(`不支持的平台: ${platform}`);
    }
    
    return queue.add(async () => {
      this.logger.log(`开始执行同步任务: ${platform} - ${accountId} - ${date}`);
      
      try {
        // 获取浏览器上下文（从池中获取）
        const context = await this.browserPool.getContext(
          platform as any,
          accountId,
          true  // headless
        );
        
        // 执行同步
        let result;
        switch (platform) {
          case 'eleme':
            result = await this.elemeSync.syncOrderByDate(date, shopId, 'playwright', 'default');
            break;
          case 'meituan':
            result = await this.meituanSync.syncOrderByDate(date, shopId, 'playwright', 'default');
            break;
          case 'jd':
            result = await this.jdSync.syncOrderByDate(date, shopId, 'playwright', 'default');
            break;
        }
        
        this.logger.log(`同步任务完成: ${platform} - ${accountId} - ${date}`);
        return result;
      } catch (error: any) {
        this.logger.error(`同步任务失败: ${platform} - ${accountId} - ${date}: ${error.message}`);
        throw error;
      }
    });
  }
}
```

**3. 定时任务优化**

```typescript
@Injectable()
export class UnifiedSyncSchedulerService {
  constructor(
    private taskQueue: SyncTaskQueueService,
    private accountService: AccountService,  // 账号管理服务
  ) {}
  
  @Cron('0 23 * * *')  // 每天23点执行
  async handleScheduledSync() {
    this.logger.log('定时任务开始：同步所有账号的订单');
    
    // 获取所有活跃账号
    const accounts = await this.accountService.getActiveAccounts();
    
    // 为每个账号添加同步任务到队列
    const tasks = accounts.flatMap(account => {
      const today = new Date().toISOString().split('T')[0];
      return [
        // 饿了么
        this.taskQueue.addSyncTask('eleme', account.id, today, account.elemeShopId),
        // 美团
        this.taskQueue.addSyncTask('meituan', account.id, today, account.meituanShopId),
        // 京东
        this.taskQueue.addSyncTask('jd', account.id, today, account.jdShopId),
      ];
    });
    
    // 等待所有任务完成（队列会自动控制并发）
    const results = await Promise.allSettled(tasks);
    
    const successCount = results.filter(r => r.status === 'fulfilled').length;
    const failCount = results.filter(r => r.status === 'rejected').length;
    
    this.logger.log(`定时任务完成: 成功 ${successCount}, 失败 ${failCount}`);
  }
}
```

---

### 方案2：资源限制 + 智能调度

#### 核心思路

**限制总资源使用，智能调度任务**

```typescript
@Injectable()
export class ResourceManagerService {
  private readonly config = {
    maxTotalMemory: 4 * 1024 * 1024 * 1024,  // 4GB 最大内存
    maxTotalContexts: 10,                     // 最多10个浏览器上下文
    maxConcurrentTasks: 5,                    // 最多5个并发任务
  };
  
  private currentMemory = 0;
  private currentContexts = 0;
  private currentTasks = 0;
  
  // 检查是否可以创建新上下文
  canCreateContext(): boolean {
    return (
      this.currentContexts < this.config.maxTotalContexts &&
      this.currentMemory < this.config.maxTotalMemory * 0.8  // 80% 阈值
    );
  }
  
  // 检查是否可以执行新任务
  canExecuteTask(): boolean {
    return this.currentTasks < this.config.maxConcurrentTasks;
  }
  
  // 智能调度：优先执行重要任务
  async scheduleTask(task: SyncTask): Promise<void> {
    // 等待资源可用
    while (!this.canExecuteTask()) {
      await this.waitForResource();
    }
    
    this.currentTasks++;
    try {
      await task.execute();
    } finally {
      this.currentTasks--;
    }
  }
}
```

---

### 方案3：分布式架构（大规模场景）

#### 核心思路

**将任务分发到多个工作节点**

```
主节点（调度器）
├── 任务队列（Redis）
├── 账号管理
└── 任务分发

工作节点1（Worker 1）
├── 浏览器池（2-3个浏览器）
└── 执行同步任务

工作节点2（Worker 2）
├── 浏览器池（2-3个浏览器）
└── 执行同步任务

工作节点N（Worker N）
├── 浏览器池（2-3个浏览器）
└── 执行同步任务
```

**实现要点：**

1. **使用 Redis 作为任务队列**
2. **多个 Worker 节点并发处理**
3. **主节点负责任务调度和监控**

---

## 📈 性能对比

### 优化前 vs 优化后

| 指标 | 优化前（100用户） | 优化后（方案1） | 改善 |
|------|------------------|----------------|------|
| **浏览器实例数** | 300个 | 6-10个 | ↓ **97%** |
| **内存占用** | 60GB | 2-4GB | ↓ **93%** |
| **CPU 使用率** | 100% | 30-50% | ↓ **50%** |
| **并发能力** | 无法并发 | 15-30个并发 | ↑ **∞** |
| **任务执行时间** | 不稳定 | 稳定 | ✅ |
| **系统稳定性** | 经常崩溃 | 稳定运行 | ✅ |

---

## 🎯 推荐实施方案

### 阶段1：立即实施（1-2天）

1. ✅ **集成 BrowserPoolService**
   - 修改各平台服务使用浏览器池
   - 限制每个平台最多2个浏览器上下文

2. ✅ **实现任务队列**
   - 使用 `p-queue` 或 `bull` 实现队列
   - 每个平台最多2个并发任务

3. ✅ **优化定时任务**
   - 使用队列串行化执行
   - 添加任务状态监控

### 阶段2：中期优化（1周）

1. ✅ **资源监控**
   - 添加内存、CPU监控
   - 自动清理空闲资源

2. ✅ **账号管理**
   - 实现账号隔离
   - 登录状态管理

3. ✅ **错误处理**
   - 任务重试机制
   - 失败任务告警

### 阶段3：长期优化（1个月+）

1. ✅ **分布式架构**
   - Redis 任务队列
   - 多 Worker 节点

2. ✅ **智能调度**
   - 任务优先级
   - 资源预测

---

## ⚠️ 注意事项

1. **浏览器实例限制**
   - 不要无限制创建浏览器
   - 设置合理的上限（如每个平台2-3个）

2. **任务队列大小**
   - 限制队列最大长度
   - 防止内存溢出

3. **资源清理**
   - 定期清理空闲浏览器
   - 清理过期的登录状态

4. **监控告警**
   - 监控内存、CPU使用率
   - 设置告警阈值

5. **错误处理**
   - 任务失败重试机制
   - 记录失败日志

---

## 📝 实施检查清单

- [ ] 集成 BrowserPoolService
- [ ] 实现任务队列服务
- [ ] 修改各平台服务使用浏览器池
- [ ] 优化定时任务使用队列
- [ ] 添加资源监控
- [ ] 实现账号隔离
- [ ] 添加错误处理和重试
- [ ] 性能测试和调优
