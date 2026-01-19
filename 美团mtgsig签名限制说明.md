# 美团 mtgsig 签名限制说明与解决方案

## 问题背景

在使用美团外卖商家后台API进行订单同步时，遇到了持续的 **403 Forbidden** 错误。通过深入分析发现，这不是简单的权限问题，而是美团的**防篡改签名机制**导致的。

## 核心问题

### 1. mtgsig 签名机制

美团API的URL中包含一个 `mtgsig` 参数，例如：
```
mtgsig=%7B%22a1%22%3A%221.2%22%2C%22a2%22%3A1768115442376%2C...%7D
```

URL解码后：
```json
{
  "a1": "1.2",           // 签名版本
  "a2": 1768115442376,   // 时间戳（签名生成时间）
  "a3": "...",           // 设备指纹
  "a5": "...",           // 加密签名
  "a6": "...",           // 额外验证信息
  "a8": "...",           // 请求特征值
  "a9": "4.1.1,7,135",   // 客户端版本信息
  "a10": "99",           // 签名类型
  "x0": 4,               // 加密算法标识
  "d1": "..."            // 请求摘要
}
```

### 2. 签名的关键特性

1. **时效性**：`a2` 字段是时间戳，签名通常只有 **5-30分钟** 的有效期
2. **绑定性**：签名与**所有请求参数**绑定，包括：
   - URL 查询参数（如 `region_id`）
   - **请求体参数**（如 `startDate`, `endDate`, `pageParam`）
   - Cookie 中的关键字段
3. **不可篡改**：修改任何请求参数后，签名都会失效，导致 403 错误

### 3. 我们的错误做法

**原始设计思路**（错误）：
```typescript
// ❌ 错误：尝试修改日期参数
bodyParams.startDate = date;  // 想要同步不同日期
bodyParams.endDate = date;
```

**问题**：
- curl 命令中的 `mtgsig` 签名是针对 `startDate=2026-01-11` 生成的
- 我们修改为 `startDate=2026-01-06` 后，签名失效
- 美团服务器验证签名失败，返回 403

## 根本原因总结

### 为什么 Postman 可以成功，但我们的代码失败？

| 维度 | Postman | 我们的代码 | 结果 |
|-----|---------|----------|------|
| 请求参数 | 使用curl中的原始参数（包括日期） | ❌ 修改了日期参数 | 签名失效 |
| 执行时间 | ✅ 抓取后立即测试 | ❌ 延迟执行（可能几十分钟后） | 签名过期 |
| Cookie | ✅ 完整且新鲜 | ✅ 完整（从curl解析） | 通过 |

**关键差异**：
1. **参数篡改**：我们修改了 `startDate` 和 `endDate`，Postman 没有修改
2. **时间延迟**：定时任务可能在签名过期后才执行

## 解决方案

### 方案一：不修改日期参数（已实施）✅

**代码修改**：
```typescript
// 不再修改日期参数，只使用curl中原始的日期
const bodyParams = { ...config.bodyParams };

// 如果请求的日期与配置中的日期不一致，记录警告
if (bodyParams.startDate && bodyParams.startDate !== date) {
  this.logger.warn(
    `⚠️ 警告：尝试同步日期 ${date}，但配置中的日期是 ${bodyParams.startDate}。` +
    `由于 mtgsig 签名限制，只能同步配置中的日期。`
  );
}
```

**优点**：
- ✅ 签名不会因参数修改而失效
- ✅ 实现简单，风险低

**缺点**：
- ❌ 只能同步curl中指定的日期
- ❌ 需要手动更新配置来同步不同日期

### 方案二：反向工程签名算法（不推荐）❌

尝试破解 `mtgsig` 的生成算法，自己生成签名。

**问题**：
- 签名算法通常经过混淆和加密，难度极高
- 美团可能使用了**设备指纹**、**环境特征**等动态参数
- 违反服务条款，可能导致账号被封

### 方案三：使用浏览器自动化（不推荐）❌

使用 Puppeteer/Selenium 模拟真实浏览器操作。

**问题**：
- 性能开销大
- 维护成本高（页面结构变化需要更新脚本）
- 可能被检测为自动化行为

## 最佳实践

### 1. 每日工作流程

```
1. 早上/晚上登录美团商家后台
   ↓
2. 打开订单列表，筛选目标日期
   ↓
3. F12 打开开发者工具，复制当天的 curl 命令
   ↓
4. POST http://localhost:3000/meituan-sync/config
   更新配置（使用最新的 curl）
   ↓
5. 手动触发同步或等待定时任务执行
```

### 2. curl 命令示例

```bash
curl 'https://waimaie.meituan.com/gw/api/unified/r/order/list/page/history?region_id=1000320500&region_version=1739423915&yodaReady=h5&csecplatform=4&csecversion=4.1.1&mtgsig=%7B%22a1%22%3A%221.2%22%2C%22a2%22%3A1768115442376%2C...%7D' \
  -H 'Cookie: _lxsdk_cuid=...; token=...; wmPoiId=...' \
  --data-raw 'tag=allOrder&pageParam=%7B...%7D&extParam=%7B...%7D&startDate=2026-01-11&endDate=2026-01-11'
```

**关键要素**：
- ✅ URL 中包含 `mtgsig` 参数
- ✅ Cookie 中包含 `token`、`wmPoiId` 等认证信息
- ✅ `--data-raw` 中包含 `startDate` 和 `endDate`（这是要同步的日期）

### 3. 配置更新频率建议

| 场景 | 更新频率 | 说明 |
|-----|---------|------|
| 测试环境 | 每次测试前 | 确保签名有效 |
| 生产环境 | **每天1次** | 建议每天晚上更新，然后执行同步 |
| 历史数据补全 | 按需 | 每个日期需要单独抓取 curl |

### 4. 定时任务配置

```typescript
// 每10分钟执行一次（用于开发测试）
@Cron('0 */10 * * * *')

// 推荐：每天晚上10点执行一次
@Cron('0 0 22 * * *')
```

**注意**：
- 执行前确保配置已更新（curl 在有效期内）
- 如果定时任务失败，检查签名是否过期

## 检测签名是否过期

可以通过解析 `mtgsig` 中的时间戳来检测：

```javascript
// mtgsig 解码后的 a2 字段是时间戳
const mtgsig = JSON.parse(decodeURIComponent(mtgsigParam));
const signTime = new Date(mtgsig.a2);
const now = new Date();
const ageMinutes = (now - signTime) / 1000 / 60;

if (ageMinutes > 30) {
  console.warn('签名可能已过期，建议更新配置');
}
```

## 常见错误与解决方案

### 错误1：403 Forbidden

**原因**：
- mtgsig 签名过期（超过30分钟）
- 请求参数被篡改（如修改了日期）
- Cookie 失效

**解决**：
1. 重新抓取最新的 curl 命令
2. 立即更新配置
3. 不要修改请求参数

### 错误2：同步的日期不正确

**原因**：
配置中的日期与期望同步的日期不一致。

**解决**：
1. 在美团后台筛选目标日期
2. 抓取该页面的 curl 命令
3. 更新配置

### 错误3：定时任务一直失败

**原因**：
- curl 配置在定时任务执行时已过期
- 定时任务间隔太短，触发频率限制

**解决**：
1. 增加定时任务间隔（至少10分钟）
2. 在每次定时任务前手动更新配置（通过UI或API）
3. 或者改为手动触发同步

## 技术深度分析

### mtgsig 的可能实现方式

根据参数结构推测：

```javascript
// 伪代码：美团可能的签名生成逻辑
function generateMtgsig(request) {
  const timestamp = Date.now();
  const deviceFingerprint = getDeviceFingerprint();
  
  // 将所有请求参数排序并序列化
  const paramString = sortAndSerialize({
    ...request.queryParams,
    ...request.bodyParams,
    timestamp,
    deviceFingerprint
  });
  
  // 使用密钥和算法生成签名
  const signature = hmacSha256(paramString, SECRET_KEY);
  
  return {
    a1: '1.2',              // 版本
    a2: timestamp,          // 时间戳
    a3: deviceFingerprint,  // 设备指纹
    a5: signature,          // 签名
    a6: additionalCheck,    // 额外校验
    a8: requestFeature,     // 请求特征
    a9: clientVersion,      // 客户端版本
    a10: '99',              // 签名类型
    x0: 4,                  // 算法标识
    d1: requestDigest       // 请求摘要
  };
}
```

**验证流程**：
1. 服务端解析 `mtgsig`
2. 提取时间戳，检查是否过期
3. 重新计算签名，与 `a5` 对比
4. 验证设备指纹和请求特征
5. 全部通过才允许访问

## 总结

美团的 `mtgsig` 签名机制是一个**强防护措施**，设计目标是：
1. 防止 API 滥用和爬虫
2. 确保请求的完整性和时效性
3. 绑定设备和环境特征

**我们的策略**：
- ✅ 不尝试破解签名算法
- ✅ 遵循官方的使用方式（从浏览器获取有效的 curl）
- ✅ 接受"每天手动更新配置"的工作流程
- ✅ 在签名有效期内完成数据同步

这是在**合规前提下**实现订单同步的**最稳定、最可靠**的方案。
