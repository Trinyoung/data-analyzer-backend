import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { chromium, BrowserContext, Page } from 'playwright';

/**
 * 浏览器池配置
 */
export interface BrowserPoolConfig {
  maxContexts?: number; // 最大浏览器上下文数量
  maxPagesPerContext?: number; // 每个上下文最大 Page 数量
  pageIdleTimeout?: number; // Page 空闲超时时间（毫秒）
  contextIdleTimeout?: number; // Context 空闲超时时间（毫秒）
}

/**
 * Context 池项
 */
interface ContextPoolItem {
  context: BrowserContext;
  platform: string;
  inUse: boolean;
  lastUsed: number;
  pages: PagePoolItem[];
}

/**
 * Page 池项
 */
interface PagePoolItem {
  page: Page;
  inUse: boolean;
  lastUsed: number;
}

/**
 * 浏览器池管理服务
 * 统一管理所有平台的浏览器实例，提供复用和自动清理
 */
@Injectable()
export class BrowserPoolService implements OnModuleDestroy {
  private readonly logger = new Logger(BrowserPoolService.name);
  
  // Context 池
  private contextPool: Map<string, ContextPoolItem> = new Map();
  
  // 配置
  private readonly config: Required<BrowserPoolConfig> = {
    maxContexts: 3, // 三个平台各一个
    maxPagesPerContext: 5, // 每个平台最多5个并发 Page
    pageIdleTimeout: 5 * 60 * 1000, // 5分钟
    contextIdleTimeout: 30 * 60 * 1000, // 30分钟
  };
  
  // 清理定时器
  private cleanupTimer: NodeJS.Timeout | null = null;
  
  constructor() {
    // 启动定期清理任务
    this.startCleanupTask();
  }
  
  /**
   * 模块销毁时关闭所有浏览器
   */
  async onModuleDestroy() {
    this.logger.log('正在关闭所有浏览器实例...');
    await this.closeAll();
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
    }
  }
  
  /**
   * 获取或创建浏览器上下文
   */
  async getContext(platform: 'meituan' | 'eleme' | 'jd', headless: boolean = true): Promise<BrowserContext> {
    const poolItem = this.contextPool.get(platform);
    
    // 如果已存在且未关闭，直接返回
    if (poolItem && !poolItem.context.pages().length) {
      poolItem.lastUsed = Date.now();
      this.logger.debug(`复用 ${platform} 的浏览器上下文`);
      return poolItem.context;
    }
    
    // 创建新的上下文
    this.logger.log(`创建 ${platform} 的浏览器上下文 (headless: ${headless})`);
    const userDataDir = `./playwright-data/${platform}`;
    
    const context = await chromium.launchPersistentContext(userDataDir, {
      headless: headless,
      viewport: { width: 1920, height: 1080 },
      userAgent: this.getUserAgent(),
      locale: 'zh-CN',
      args: this.getBrowserArgs(),
      ignoreDefaultArgs: ['--enable-automation'],
    });
    
    // 注入反检测脚本
    await this.injectAntiDetection(context);
    
    // 添加到池中
    this.contextPool.set(platform, {
      context,
      platform,
      inUse: true,
      lastUsed: Date.now(),
      pages: [],
    });
    
    this.logger.log(`✅ ${platform} 浏览器上下文已创建`);
    return context;
  }
  
  /**
   * 获取或创建 Page
   */
  async getPage(platform: 'meituan' | 'eleme' | 'jd', headless: boolean = true): Promise<Page> {
    const poolItem = this.contextPool.get(platform);
    
    if (!poolItem) {
      // 如果上下文不存在，先创建上下文
      const context = await this.getContext(platform, headless);
      return await this.createNewPage(platform, context);
    }
    
    // 尝试从池中获取空闲 Page
    const idlePage = poolItem.pages.find(p => !p.inUse && !p.page.isClosed());
    if (idlePage) {
      idlePage.inUse = true;
      idlePage.lastUsed = Date.now();
      this.logger.debug(`复用 ${platform} 的 Page`);
      return idlePage.page;
    }
    
    // 检查是否超过最大 Page 数量
    const activePages = poolItem.pages.filter(p => !p.page.isClosed());
    if (activePages.length >= this.config.maxPagesPerContext) {
      this.logger.warn(`${platform} Page 数量已达上限，等待空闲 Page...`);
      // 等待有 Page 释放（简单实现，实际可以用队列）
      await this.waitForIdlePage(platform);
      return await this.getPage(platform, headless);
    }
    
    // 创建新 Page
    return await this.createNewPage(platform, poolItem.context);
  }
  
  /**
   * 释放 Page（不关闭，返回池中）
   */
  async releasePage(platform: string, page: Page): Promise<void> {
    const poolItem = this.contextPool.get(platform);
    if (!poolItem) {
      await page.close();
      return;
    }
    
    const pageItem = poolItem.pages.find(p => p.page === page);
    if (pageItem) {
      // 清理 Page 状态
      try {
        await page.evaluate(() => {
          // 清除定时器
          const highestTimeoutId = setTimeout(';');
          for (let i = 0; i < highestTimeoutId; i++) {
            clearTimeout(i);
          }
          // 清除监听器（保留必要的）
          // window.removeEventListener 等...
        });
      } catch (error) {
        // 忽略清理错误
      }
      
      pageItem.inUse = false;
      pageItem.lastUsed = Date.now();
      this.logger.debug(`释放 ${platform} 的 Page`);
    } else {
      // 如果不在池中，直接关闭
      await page.close();
    }
  }
  
  /**
   * 关闭指定平台的浏览器上下文
   */
  async closeContext(platform: string): Promise<void> {
    const poolItem = this.contextPool.get(platform);
    if (!poolItem) {
      return;
    }
    
    this.logger.log(`关闭 ${platform} 的浏览器上下文`);
    
    // 关闭所有 Page
    for (const pageItem of poolItem.pages) {
      if (!pageItem.page.isClosed()) {
        await pageItem.page.close();
      }
    }
    
    // 关闭上下文
    await poolItem.context.close();
    this.contextPool.delete(platform);
    
    this.logger.log(`✅ ${platform} 浏览器上下文已关闭`);
  }
  
  /**
   * 关闭所有浏览器
   */
  async closeAll(): Promise<void> {
    const platforms = Array.from(this.contextPool.keys());
    await Promise.all(platforms.map(p => this.closeContext(p)));
    this.logger.log('所有浏览器已关闭');
  }
  
  /**
   * 获取池状态
   */
  getStatus() {
    const status: any = {
      totalContexts: this.contextPool.size,
      contexts: [],
    };
    
    for (const [platform, item] of this.contextPool.entries()) {
      const activePages = item.pages.filter(p => p.inUse && !p.page.isClosed()).length;
      const idlePages = item.pages.filter(p => !p.inUse && !p.page.isClosed()).length;
      
      status.contexts.push({
        platform,
        inUse: item.inUse,
        lastUsed: new Date(item.lastUsed).toLocaleString('zh-CN'),
        totalPages: item.pages.length,
        activePages,
        idlePages,
      });
    }
    
    return status;
  }
  
  // ==================== 私有方法 ====================
  
  /**
   * 创建新 Page
   */
  private async createNewPage(platform: string, context: BrowserContext): Promise<Page> {
    const page = await context.newPage();
    
    const poolItem = this.contextPool.get(platform);
    if (poolItem) {
      poolItem.pages.push({
        page,
        inUse: true,
        lastUsed: Date.now(),
      });
    }
    
    this.logger.debug(`创建 ${platform} 的新 Page`);
    return page;
  }
  
  /**
   * 等待空闲 Page
   */
  private async waitForIdlePage(platform: string, timeout: number = 30000): Promise<void> {
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeout) {
      const poolItem = this.contextPool.get(platform);
      if (!poolItem) {
        throw new Error(`平台 ${platform} 的上下文不存在`);
      }
      
      const idlePage = poolItem.pages.find(p => !p.inUse && !p.page.isClosed());
      if (idlePage) {
        return;
      }
      
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    
    throw new Error(`等待 ${platform} 空闲 Page 超时`);
  }
  
  /**
   * 定期清理空闲资源
   */
  private startCleanupTask(): void {
    this.cleanupTimer = setInterval(async () => {
      const now = Date.now();
      
      for (const [platform, poolItem] of this.contextPool.entries()) {
        // 清理超时的 Page
        const pagesToClose = poolItem.pages.filter(
          p => !p.inUse && 
               !p.page.isClosed() && 
               (now - p.lastUsed) > this.config.pageIdleTimeout
        );
        
        for (const pageItem of pagesToClose) {
          this.logger.debug(`清理 ${platform} 超时的 Page`);
          await pageItem.page.close();
        }
        
        // 移除已关闭的 Page
        poolItem.pages = poolItem.pages.filter(p => !p.page.isClosed());
        
        // 如果上下文长时间未使用且没有活跃 Page，关闭它
        const hasActivePages = poolItem.pages.some(p => p.inUse);
        if (!hasActivePages && 
            (now - poolItem.lastUsed) > this.config.contextIdleTimeout) {
          this.logger.log(`清理 ${platform} 超时的上下文`);
          await this.closeContext(platform);
        }
      }
    }, 60 * 1000); // 每分钟清理一次
  }
  
  /**
   * 获取 User Agent
   */
  private getUserAgent(): string {
    return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
  }
  
  /**
   * 获取浏览器启动参数
   */
  private getBrowserArgs(): string[] {
    return [
      '--disable-blink-features=AutomationControlled',
      '--disable-dev-shm-usage',
      '--disable-setuid-sandbox',
      '--no-sandbox',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
    ];
  }
  
  /**
   * 注入反检测脚本
   */
  private async injectAntiDetection(context: BrowserContext): Promise<void> {
    await context.addInitScript(() => {
      // 删除 webdriver 标识
      Object.defineProperty(navigator, 'webdriver', {
        get: () => undefined,
      });
      
      // 修改 plugins
      Object.defineProperty(navigator, 'plugins', {
        get: () => [1, 2, 3, 4, 5],
      });
      
      // 修改 languages
      Object.defineProperty(navigator, 'languages', {
        get: () => ['zh-CN', 'zh', 'en-US', 'en'],
      });
      
      // 添加 chrome 对象
      (window as any).chrome = { runtime: {} };
      
      // 修改权限查询
      const originalQuery = window.navigator.permissions.query;
      (window.navigator.permissions as any).query = (parameters: any) =>
        parameters.name === 'notifications'
          ? Promise.resolve({ state: Notification.permission } as any)
          : originalQuery(parameters);
    });
  }
}
