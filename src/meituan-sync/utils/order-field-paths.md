# 美团订单字段路径说明

根据 `meituan-order.json` 文件结构，以下是各个字段在 JSON 中的路径：

## 字段路径列表

### 1. 预计收入 (¥4.86)

**路径1（推荐，数字类型）：**

```
chargeInfo.fixedSettlementInfo.settleAmount
```

- 类型：`number`
- 值：`4.86`

**路径2（字符串类型，带货币符号）：**

```
chargeInfo.settleDynamic[] 中找到 chargeName === "预计收入" 的项
→ totalCharge 或 popupTotalCharge
```

- 类型：`string`
- 值：`"￥4.86"`

---

### 2. 商品列表

**路径：**

```
foodInfo.cartDetailVos[].details[]
```

**每个商品包含的字段：**

- `foodName`: 商品名称（如："水晶凉皮（口感偏硬）"）
- `foodPrice`: 商品价格（如：`2.88`）
- `count`: 数量（如：`1`）
- `originFoodPrice`: 原价（如：`2.88`）
- `foodDiscountPrice`: 折后价格（如：`2.88`）
- `discountPoint`: 折扣说明（如：`"5.0折"`）
- `foodId`: 商品ID
- `detailId`: 详情ID

**示例：**

```json
{
  "foodName": "水晶凉皮（口感偏硬）",
  "foodPrice": 2.88,
  "count": 1,
  "originFoodPrice": 2.88,
  "foodDiscountPrice": 2.88
}
```

---

### 3. 顾客实付金额 (¥10.42)

**路径1（推荐，数字类型）：**

```
chargeInfo.fixedSettlementInfo.userPayTotalAmount
```

- 类型：`number`
- 值：`10.42`

**路径2（字符串类型，带货币符号）：**

```
chargeInfo.settleDynamic[] 中找到 chargeName === "顾客商品实付" 的项
→ popupTotalCharge
```

- 类型：`string`
- 值：`"￥10.42"`

---

### 4. 商品折后总价 (¥23.42)

**路径：**

```
chargeInfo.settleDynamic[] 中找到 chargeName === "顾客商品实付" 的项
→ item[] 中找到 chargeDetailName === "商品折后总价" 的项
→ chargeDetailMoney
```

- 类型：`string`
- 值：`"￥23.42"`

**注意：** 这个值在 `chargeInfo.fixedSettlementInfo` 中也可以计算：

- `foodAmount` (商品金额) + `boxpriceTotal` (打包费) = `28.92 + 1.9 = 30.82`
- 但实际显示的是 `23.42`，可能是经过其他计算后的结果

---

### 5. 配送服务费 (¥4.9)

**路径：**

```
chargeInfo.settleDynamic[] 中找到 chargeName === "配送服务费" 的项
→ totalCharge
```

- 类型：`string`
- 值：`"-￥4.9"`（负号表示是商家需要支付的费用）

**详细分解：**

- 在同一个项的 `item[]` 中可以找到详细分解：
  - `chargeDetailName === "距离收费(导航距离4.93公里)"` → `chargeDetailMoney: "￥4.9"`
  - 其 `item[]` 中包含：
    - `"0-3公里": "￥2.9"`
    - `"3公里以上": "￥2"`

---

### 6. 商家给顾客的订单优惠 (¥8.0)

**路径：**

```
chargeInfo.settleDynamic[] 中找到 chargeName === "商家给顾客的订单优惠" 的项
→ totalCharge
```

- 类型：`string`
- 值：`"-￥8.0"`（负号表示是商家需要承担的优惠）

**详细分解：**

- 在同一个项的 `item[]` 中可以找到详细说明：
  - `chargeDetailName === "用户使用了膨胀档位神券和追加补贴"`
  - `chargeDetailMoney: "￥8.00"`

---

### 7. 佣金 (¥1.26)

**路径1（推荐，数字类型）：**

```
chargeInfo.fixedSettlementInfo.commisionAmount
```

- 类型：`number`
- 值：`1.26`

**路径2（字符串类型，带货币符号）：**

```
chargeInfo.settleDynamic[] 中找到 chargeName 包含 "佣金" 的项
→ totalCharge
```

- 类型：`string`
- 值：`"-￥1.26"`（负号表示是商家需要支付的费用）

**佣金详情：**

```
chargeInfo.fixedSettlementInfo.commisionDetails[]
```

- 包含佣金计算说明

---

### 8. 配送费（重复项）

**说明：** 这个字段与第5项相同，指的是配送服务费。

**路径：**

```
chargeInfo.settleDynamic[] 中找到 chargeName === "配送服务费" 的项
→ totalCharge
```

---

## 快速访问示例代码

```typescript
// 假设 orderData 是解析后的订单数据对象

// 1. 预计收入
const expectedIncome = orderData.chargeInfo.fixedSettlementInfo.settleAmount;

// 2. 商品列表
const products = orderData.foodInfo.cartDetailVos.flatMap(
  (cart) => cart.details,
);

// 3. 顾客实付金额
const customerPaid =
  orderData.chargeInfo.fixedSettlementInfo.userPayTotalAmount;

// 4. 商品折后总价
const customerPaidItem = orderData.chargeInfo.settleDynamic.find(
  (item) => item.chargeName === '顾客商品实付',
);
const discountedTotal = customerPaidItem?.item.find(
  (item) => item.chargeDetailName === '商品折后总价',
)?.chargeDetailMoney;

// 5. 配送服务费
const deliveryFee = orderData.chargeInfo.settleDynamic.find(
  (item) => item.chargeName === '配送服务费',
)?.totalCharge;

// 6. 商家给顾客的订单优惠
const merchantDiscount = orderData.chargeInfo.settleDynamic.find(
  (item) => item.chargeName === '商家给顾客的订单优惠',
)?.totalCharge;

// 7. 佣金
const commission = orderData.chargeInfo.fixedSettlementInfo.commisionAmount;
```

---

## 注意事项

1. **数据类型：**

   - `fixedSettlementInfo` 中的字段通常是 `number` 类型
   - `settleDynamic` 中的字段通常是 `string` 类型，包含货币符号

2. **负号含义：**

   - 在 `settleDynamic` 中，负号（`-`）表示这是商家需要支付的费用或承担的优惠

3. **数组查找：**

   - `settleDynamic` 是一个数组，需要通过 `chargeName` 来查找对应的项

4. **数据来源：**
   - 如果数据来自 API 响应，`chargeInfo` 可能在 `orderInfo.chargeInfo` 路径下
   - 如果数据已经解析，则直接在根路径下
