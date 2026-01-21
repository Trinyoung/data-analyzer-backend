# 美团订单保存逻辑更新

## 📋 更新内容

本次更新优化了美团订单的提取和保存逻辑，使其能够正确处理新版美团API返回的订单数据结构。

---

## 🔄 新版美团订单结构

### 完整订单JSON结构

```json
{
  "commonInfo": {
    "confirmTime": 1767862885,
    "order_time": 1767862875,
    "order_time_fmt": "01-08 17:01",
    "wmPoiId": 26595393,
    "wm_order_id_view": "3201942140005220584"
  },
  "orderInfo": {
    "unifiedOrderInfo": {
      "wmOrderViewId": "3201942140005220584",
      "wmOrderId": 2525884767883860,
      "poiName": "渝拌川重庆凉拌菜（湖滨花园店）",
      "statusDesc": "用户已收餐",
      "orderTimeFmt": "01-08 17:01",
      "dayseq": 1,
      "basicVo": {
        "status": 8,
        "orderTime": 1767862875,
        "wmPoiId": 26595393
      }
    },
    "chargeInfo": {
      "fixedSettlementInfo": {
        "userPayTotalAmount": 10.42,    // 用户实付金额
        "settleAmount": 4.86,            // 商家预计收入
        "orderSettleAmount": "4.86",     // 商家预计收入（字符串）
        "foodAmount": 28.92,             // 商品金额
        "boxpriceTotal": 1.9,            // 打包费
        "shippingFee": 4.4,              // 配送费
        "activityAmount": 17.9,          // 优惠金额
        "commisionAmount": 1.26          // 佣金
      }
    }
  }
}
```

---

## ✅ 更新的功能

### 1. **订单ID提取逻辑优化**

**之前：**
```typescript
const orderId = 
  order.wmOrderViewId ||
  order.orderId ||
  order.id;
```

**现在：**
```typescript
const orderId =
  order.orderInfo?.unifiedOrderInfo?.wmOrderViewId ||  // 新版主要路径
  order.orderInfo?.unifiedOrderInfo?.wmOrderId ||      // 新版备用路径
  order.commonInfo?.wm_order_id_view ||                // commonInfo路径
  order.wmOrderViewId ||                                // 兼容旧版
  order.orderId ||
  order.id;
```

### 2. **订单时间提取优化**

**支持多种时间格式：**
- Unix时间戳（秒）：`commonInfo.order_time`
- 格式化字符串：`unifiedOrderInfo.orderTimeFmt` ("01-08 17:01")
- 基础VO时间：`basicVo.orderTime`

**代码实现：**
```typescript
if (commonInfo.order_time) {
  // Unix时间戳（秒）转毫秒
  orderTime = new Date(commonInfo.order_time * 1000);
} else if (basicVo.orderTime) {
  orderTime = new Date(basicVo.orderTime * 1000);
} else if (unifiedOrderInfo.orderTimeFmt) {
  // 格式: "01-08 17:01" -> "2026-01-08 17:01"
  const currentYear = new Date().getFullYear();
  const [monthDay, time] = unifiedOrderInfo.orderTimeFmt.split(' ');
  orderTime = new Date(`${currentYear}-${monthDay} ${time}`);
}
```

### 3. **金额信息提取完善**

**提取的金额字段：**

| 字段 | 来源 | 说明 |
|------|------|------|
| `actualAmount` | `fixedSettlementInfo.userPayTotalAmount` | 用户实付金额 |
| `amount` | `fixedSettlementInfo.settleAmount` | 商家预计收入 |

**代码实现：**
```typescript
const chargeInfo = orderInfo.chargeInfo || {};
const fixedSettlementInfo = chargeInfo.fixedSettlementInfo || {};

// 用户实付金额
actualAmount = fixedSettlementInfo.userPayTotalAmount || 0;

// 商家预计收入 (可能是数字或字符串)
amount = fixedSettlementInfo.settleAmount || 
         parseFloat(fixedSettlementInfo.orderSettleAmount) || 
         0;
```

### 4. **门店和状态信息提取**

**新增字段：**
```typescript
// 门店信息
storeId = (basicVo.wmPoiId || commonInfo.wmPoiId || '').toString();
storeName = unifiedOrderInfo.poiName || '';

// 订单状态
status = unifiedOrderInfo.statusDesc || ''; // "用户已收餐"
```

### 5. **订单去重逻辑更新**

**支持新版订单结构的ID提取：**
```typescript
private deduplicateOrders(orders: any[]): any[] {
  const seen = new Set<string>();
  return orders.filter((order) => {
    const orderId =
      order.orderInfo?.unifiedOrderInfo?.wmOrderViewId ||
      order.orderInfo?.unifiedOrderInfo?.wmOrderId ||
      order.commonInfo?.wm_order_id_view ||
      // ... 兼容旧版
      
    if (seen.has(orderId.toString())) {
      return false; // 过滤重复
    }
    seen.add(orderId.toString());
    return true;
  });
}
```

### 6. **改进的日志输出**

**更详细的保存日志：**
```typescript
this.logger.debug(
  `✓ 保存订单成功: ${orderId} | 日期: ${orderTime.toLocaleString('zh-CN')} | 实付: ¥${actualAmount} | 收入: ¥${amount}`,
);
```

**示例输出：**
```
[MeituanPlaywrightSyncService] ✓ 保存订单成功: 3201942140005220584 | 日期: 2026-01-08 17:01:15 | 实付: ¥10.42 | 收入: ¥4.86
```

---

## 🗄️ 数据库Schema

保存到MongoDB的字段：

```typescript
{
  orderId: "3201942140005220584",           // 订单ID (唯一索引)
  orderDate: new Date("2026-01-08 17:01"),  // 订单时间
  amount: 4.86,                              // 商家预计收入
  actualAmount: 10.42,                       // 用户实付金额
  storeId: "26595393",                       // 门店ID
  storeName: "渝拌川重庆凉拌菜",             // 门店名称
  status: "用户已收餐",                      // 订单状态
  orderData: { ... },                        // 完整订单JSON
  syncConfigId: "playwright",                // 同步配置ID
  syncedAt: new Date()                       // 同步时间
}
```

---

## 🔍 字段映射详解

### 订单ID (orderId)

**优先级（从高到低）：**
1. `order.orderInfo.unifiedOrderInfo.wmOrderViewId` ⭐ 最常用
2. `order.orderInfo.unifiedOrderInfo.wmOrderId`
3. `order.commonInfo.wm_order_id_view`
4. `order.wmOrderViewId` (兼容旧版)

**示例值：** `"3201942140005220584"`

### 订单时间 (orderTime)

**优先级（从高到低）：**
1. `order.commonInfo.order_time` (Unix时间戳，秒) ⭐ 最精确
2. `order.orderInfo.unifiedOrderInfo.basicVo.orderTime` (Unix时间戳，秒)
3. `order.orderInfo.unifiedOrderInfo.orderTimeFmt` (格式化字符串)

**处理逻辑：**
```typescript
// Unix时间戳（秒）需要转换为毫秒
order_time: 1767862875  →  new Date(1767862875 * 1000)

// 格式化字符串需要添加年份
orderTimeFmt: "01-08 17:01"  →  new Date("2026-01-08 17:01")
```

### 用户实付金额 (actualAmount)

**路径：** `order.orderInfo.chargeInfo.fixedSettlementInfo.userPayTotalAmount`

**说明：** 用户实际支付的金额，扣除优惠后的总价

**示例值：** `10.42`

### 商家预计收入 (amount)

**路径：** 
- `order.orderInfo.chargeInfo.fixedSettlementInfo.settleAmount` (数字)
- `order.orderInfo.chargeInfo.fixedSettlementInfo.orderSettleAmount` (字符串)

**说明：** 商家扣除佣金、配送补贴等后的预计收入

**示例值：** `4.86`

### 门店ID (storeId)

**路径：** 
- `order.orderInfo.unifiedOrderInfo.basicVo.wmPoiId`
- `order.commonInfo.wmPoiId`

**示例值：** `"26595393"`

### 门店名称 (storeName)

**路径：** `order.orderInfo.unifiedOrderInfo.poiName`

**示例值：** `"渝拌川重庆凉拌菜（湖滨花园店）"`

### 订单状态 (status)

**路径：** `order.orderInfo.unifiedOrderInfo.statusDesc`

**常见值：**
- "用户已收餐"
- "商家已接单"
- "骑手已取餐"
- "已取消"

---

## 🧪 测试验证

### 测试步骤

1. **重启服务**
```bash
npm run start:dev
```

2. **同步美团订单**
```bash
curl -X POST http://localhost:3000/playwright/sync \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your_token" \
  -d '{
    "platform": "meituan",
    "date": "2026-01-20"
  }'
```

3. **查看日志输出**

期待看到：
```
[MeituanPlaywrightSyncService] 开始同步美团订单 - 日期: 2026-01-20
[MeituanPlaywrightSyncService] [请求1] 拦截到 2 条订单，累计: 2
[MeituanPlaywrightSyncService] 共获取到 2 条订单（处理了 1 页）
[MeituanPlaywrightSyncService] 去重后剩余 2 条订单
[MeituanPlaywrightSyncService] 开始保存 2 条订单...
[MeituanPlaywrightSyncService] ✓ 保存订单成功: 3201942140005220584 | 日期: 2026-01-08 17:01:15 | 实付: ¥10.42 | 收入: ¥4.86
[MeituanPlaywrightSyncService] 订单保存完成 - 成功: 2, 跳过: 0, 失败: 0
```

4. **验证数据库**

连接MongoDB查看：
```javascript
db.meituanorders.find({
  orderDate: { $gte: new Date("2026-01-20T00:00:00") }
}).pretty()
```

应该看到：
```json
{
  "_id": ObjectId("..."),
  "orderId": "3201942140005220584",
  "orderDate": ISODate("2026-01-08T09:01:15.000Z"),
  "amount": 4.86,
  "actualAmount": 10.42,
  "storeId": "26595393",
  "storeName": "渝拌川重庆凉拌菜（湖滨花园店）",
  "status": "用户已收餐",
  "orderData": { ... },
  "syncConfigId": "playwright",
  "syncedAt": ISODate("2026-01-20T...")
}
```

---

## 🐛 调试技巧

### 1. 查看拦截到的订单结构

如果订单没有被正确保存，查看日志中的调试信息：

```
[MeituanPlaywrightSyncService] 订单数据缺少orderId，跳过
[MeituanPlaywrightSyncService] 订单结构: ["commonInfo","orderInfo","chargeInfo"]
```

这说明订单结构可能与预期不同，需要调整提取逻辑。

### 2. 检查字段提取

添加临时调试日志：
```typescript
this.logger.debug(`订单原始数据: ${JSON.stringify(order).substring(0, 500)}`);
this.logger.debug(`提取的orderId: ${orderId}`);
this.logger.debug(`提取的orderTime: ${orderTime}`);
```

### 3. 验证API响应

查看首次拦截的API URL和响应结构：
```
[MeituanPlaywrightSyncService] 首次拦截到订单API: https://waimaie.meituan.com/...
[MeituanPlaywrightSyncService] 响应数据结构: ["code","msg","data"]
[MeituanPlaywrightSyncService] data字段结构: ["orderList","total"]
```

---

## 📊 性能优化

### 批量保存

当前实现是逐条保存，如果订单量大可以考虑批量插入：

```typescript
// 替代逐条 create
await this.meituanOrderModel.insertMany(orderDocuments, {
  ordered: false, // 继续插入，即使有重复
});
```

### 索引优化

确保以下字段有索引：
```typescript
orderId: { unique: true, index: true }  // 唯一索引
orderDate: { index: true }               // 日期索引
storeId: { index: true }                 // 门店索引
```

---

## 🔄 向后兼容

代码同时支持新版和旧版订单结构：

**新版优先：**
- `order.orderInfo.unifiedOrderInfo.wmOrderViewId`
- `order.orderInfo.chargeInfo.fixedSettlementInfo`

**旧版兼容：**
- `order.wmOrderViewId`
- `order.orderData.chargeInfo`

这样即使美团再次更新接口，也能平滑过渡。

---

## 💡 总结

本次更新：

✅ **支持新版美团订单结构** - 正确提取所有关键字段  
✅ **改进时间处理** - 支持多种时间格式  
✅ **完善金额提取** - 准确获取实付和收入  
✅ **增强日志** - 详细的保存信息便于调试  
✅ **向后兼容** - 同时支持新旧版本  
✅ **错误处理** - 友好的错误提示和降级处理  

现在美团订单能够正确同步到数据库，包含所有必要的业务字段！
