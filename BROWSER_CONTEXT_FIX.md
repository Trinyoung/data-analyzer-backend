# ✅ 浏览器上下文关闭错误修复

## 🐛 问题描述

在执行发送验证码接口时，遇到错误：
```
"Target page, context or browser has been closed"
```

## 🔍 问题原因

1. **上下文可能在使用前被关闭**：浏览器上下文可能在初始化后或使用过程中被意外关闭
2. **缺少上下文有效性检查**：代码直接使用 `this.context!.newPage()` 而没有检查上下文是否仍然有效
3. **错误处理不完善**：页面关闭时没有正确处理可能的错误

## ✅ 修复方案

### 1. 添加 `ensureContext()` 方法

在 `MeituanPlaywrightSyncService` 中添加了 `ensureContext()` 方法来确保上下文有效：

```typescript
/**
 * 检查并确保浏览器上下文有效
 */
private async ensureContext(): Promise<void> {
  // 检查上下文是否存在且未关闭
  if (this.context) {
    try {
      // 尝试获取页面列表来验证上下文是否有效
      const pages = this.context.pages();
      // 如果成功获取，说明上下文有效
      if (Array.isArray(pages)) {
        return;
      }
    } catch (e: any) {
      // 上下文已关闭，需要重新初始化
      this.logger.warn(`浏览器上下文已关闭: ${e.message}，重新初始化...`);
      this.context = null;
      this.browser = null;
    }
  }

  // 如果上下文不存在或已关闭，重新初始化
  if (!this.context) {
    this.logger.log('正在初始化浏览器上下文...');
    try {
      await this.initBrowser(true);
      this.logger.log('✅ 浏览器上下文初始化完成');
    } catch (error: any) {
      this.logger.error(`❌ 浏览器上下文初始化失败: ${error.message}`);
      throw error;
    }
  }
}
```

### 2. 修改 `sendVerificationCode()` 方法

在使用上下文前调用 `ensureContext()`：

```typescript
async sendVerificationCode(mobile: string): Promise<boolean> {
  // 确保上下文有效
  await this.ensureContext();

  if (!this.context) {
    this.logger.error('❌ 无法初始化浏览器上下文');
    return false;
  }

  let page: Page | null = null;
  try {
    page = await this.context.newPage();
    // ... 后续操作
  } catch (error: any) {
    // 错误处理
    if (page) {
      try {
        await page.close();
      } catch (e) {
        // 忽略关闭错误
      }
    }
    return false;
  }
}
```

### 3. 修改 `loginWithSMS()` 方法

同样在使用上下文前调用 `ensureContext()`：

```typescript
async loginWithSMS(mobile: string, code: string): Promise<boolean> {
  // 确保上下文有效
  await this.ensureContext();

  if (!this.context) {
    this.logger.error('❌ 无法初始化浏览器上下文');
    return false;
  }

  let page: Page | null = null;
  try {
    page = await this.context.newPage();
    // ... 后续操作
  } catch (error: any) {
    // 错误处理
    if (page) {
      try {
        await page.close();
      } catch (e) {
        // 忽略关闭错误
      }
    }
    return false;
  }
}
```

### 4. 改进错误处理

所有页面关闭操作都添加了安全检查：

```typescript
if (page) {
  try {
    await page.close();
  } catch (e) {
    // 忽略关闭错误（页面可能已经关闭）
  }
}
```

---

## 📝 修改的文件

- ✅ `src/meituan-sync/services/meituan-playwright-sync.service.ts`
  - 添加 `ensureContext()` 方法
  - 修改 `sendVerificationCode()` 方法
  - 修改 `loginWithSMS()` 方法
  - 改进所有错误处理

---

## 🎯 修复效果

### 修复前
- ❌ 如果上下文已关闭，直接使用会抛出错误
- ❌ 错误信息不明确
- ❌ 没有自动恢复机制

### 修复后
- ✅ 在使用前自动检查上下文有效性
- ✅ 如果上下文已关闭，自动重新初始化
- ✅ 完善的错误处理和日志记录
- ✅ 安全的页面关闭操作

---

## 🧪 测试建议

### 测试场景

1. **正常流程测试**
   ```bash
   POST /playwright/send-code
   {
     "platform": "meituan",
     "mobile": "13800138000"
   }
   ```

2. **上下文关闭后自动恢复**
   - 模拟上下文关闭的情况
   - 验证是否能自动重新初始化

3. **并发请求测试**
   - 同时发送多个请求
   - 验证上下文管理的正确性

---

## ⚠️ 注意事项

1. **上下文生命周期**：浏览器上下文可能会因为各种原因关闭（内存不足、超时等），现在会自动恢复
2. **初始化时间**：重新初始化上下文需要一些时间，可能会稍微增加响应时间
3. **资源管理**：确保在不需要时正确关闭上下文，避免资源泄漏

---

## 🔄 后续优化建议

1. **为其他平台添加相同修复**：饿了么和京东的服务也应该添加 `ensureContext()` 方法
2. **上下文池管理**：考虑使用上下文池来管理多个上下文实例
3. **健康检查**：定期检查上下文健康状态，提前发现问题

---

## ✅ 完成状态

- ✅ 美团服务已修复
- ⏳ 饿了么服务待修复（建议）
- ⏳ 京东服务待修复（建议）

**现在可以重新测试发送验证码接口了！** 🚀
