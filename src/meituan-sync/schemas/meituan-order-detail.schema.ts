import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type MeituanOrderDetailDocument = MeituanOrderDetail & Document;

/**
 * 商品信息
 */
@Schema({ _id: false })
export class ProductItem {
  @Prop()
  foodName: string; // 商品名称

  @Prop({ type: Number })
  foodPrice: number; // 商品价格

  @Prop({ type: Number })
  count: number; // 数量

  @Prop({ type: Number })
  originFoodPrice: number; // 原价

  @Prop({ type: Number })
  foodDiscountPrice: number; // 折扣价

  @Prop()
  discountPoint: string; // 折扣说明

  @Prop()
  foodId: string; // 商品ID

  @Prop()
  detailId: string; // 详情ID
}

/**
 * 配送员信息
 */
@Schema({ _id: false })
export class RiderInfo {
  @Prop()
  name: string; // 配送员姓名

  @Prop()
  mobile: string; // 配送员电话

  @Prop()
  role: string; // 角色（配送员）

  @Prop()
  typeName: string; // 类型（专送骑手/众包骑手）
}

/**
 * 美团订单详情数据 Schema
 * 精简版，只保留必要字段
 */
@Schema({
  timestamps: true,
  collection: 'meituan_order_details',
})
export class MeituanOrderDetail {
  // ==================== 1. 基础信息字段 ====================
  
  @Prop({ required: true, unique: true, index: true })
  orderId: string; // 订单ID (wm_order_id_view)

  @Prop({ index: true })
  wmOrderId: string; // 订单号 (内部订单号)

  @Prop({ index: true })
  storeId: string; // 门店ID

  @Prop()
  storeName: string; // 门店名称

  @Prop()
  orderStatus: string; // 订单状态

  @Prop({ type: Number })
  daySeq: number; // 订单序号

  // ==================== 2. 时间字段 ====================
  
  @Prop({ type: Date, index: true })
  orderTime: Date; // 下单时间

  @Prop()
  orderTimeFmt: string; // 下单时间格式化 ("01-08 17:01")

  @Prop({ type: Date })
  confirmTime: Date; // 商家接单时间

  @Prop({ type: Date })
  sendTime: Date; // 商家发起配送时间

  @Prop({ type: Date })
  assignTime: Date; // 骑手接单时间

  @Prop({ type: Date })
  foodDoneTime: Date; // 出餐完成时间

  @Prop()
  foodDoneDuration: string; // 出餐用时 ("00:08:04")

  @Prop({ type: Date })
  fetchTime: Date; // 骑手取餐时间

  @Prop()
  deliveredTimeFmt: string; // 订单送达时间格式化 ("17:22")

  @Prop({ type: Date })
  updateTime: Date; // 订单更新时间

  @Prop({ type: Date })
  estimateArrivalTime: Date; // 预计到达时间

  @Prop()
  estimateArrivalTimeFmt: string; // 预计到达时间格式化 ("01-08 17:36")

  // ==================== 3. 金额字段 ====================
  
  @Prop({ type: Number, default: 0 })
  expectedIncome: number; // 预计收入

  @Prop({ type: Number, default: 0 })
  customerPaid: number; // 顾客实付金额

  @Prop()
  discountedTotal: string; // 商品折后总价 ("￥23.42")

  @Prop()
  deliveryFee: string; // 配送服务费 ("-￥4.9")

  @Prop()
  merchantDiscount: string; // 商家给顾客的订单优惠 ("-￥8.0")

  @Prop()
  deliverySubsidy: string; // 配送补贴 ("-￥4.4")

  @Prop({ type: Number, default: 0 })
  commission: number; // 佣金

  @Prop({ type: Number, default: 0 })
  packagingFee: number; // 打包费

  @Prop({ type: Number, default: 0 })
  foodAmount: number; // 商品金额

  @Prop({ type: Number, default: 0 })
  shippingFee: number; // 配送费

  @Prop({ type: Number, default: 0 })
  activityAmount: number; // 活动优惠金额

  // ==================== 4. 商品信息字段 ====================
  
  @Prop({ type: [ProductItem] })
  products: ProductItem[]; // 商品列表

  @Prop()
  foodKindsAndNum: string; // 商品种类和数量 ("9种商品，共9件")

  @Prop()
  remark: string; // 顾客备注

  // ==================== 5. 配送信息字段 ====================
  
  @Prop({ type: Number })
  deliveryStatus: number; // 配送状态 (40 = 已送达)

  @Prop({ type: RiderInfo })
  riderInfo: RiderInfo; // 配送员信息

  @Prop()
  dispatchOrderId: string; // 配送订单ID

  @Prop()
  deliveryType: string; // 配送类型 ("10061001")

  @Prop()
  deliveryTag: string; // 配送标签 ("美团配送")

  // ==================== 6. 用户信息字段 ====================
  
  @Prop()
  userId: string; // 用户ID

  @Prop()
  recipientName: string; // 收货人姓名

  @Prop()
  recipientPhone: string; // 收货人电话

  @Prop({ type: Number })
  orderDistance: number; // 配送距离（米）

  @Prop()
  distanceText: string; // 配送距离文本 ("4.93km")

  // ==================== 7. 其他字段 ====================
  
  @Prop({ type: Date })
  serverTime: Date; // 服务器时间

  @Prop({ type: Number })
  payStatus: number; // 支付状态 (3 = 已支付)

  @Prop({ type: Number })
  payType: number; // 支付方式 (2 = 在线支付)

  @Prop({ type: Number })
  shippingService: number; // 配送方式 (1006 = 美团配送)

  @Prop({ type: Boolean })
  isPreOrder: boolean; // 是否预订单

  @Prop({ type: Boolean })
  isSla: boolean; // 是否SLA订单

  // ==================== 同步信息 ====================
  
  @Prop()
  syncConfigId: string; // 同步配置ID

  @Prop({ default: Date.now })
  syncedAt: Date; // 同步时间
}

export const MeituanOrderDetailSchema =
  SchemaFactory.createForClass(MeituanOrderDetail);

// 创建复合索引
MeituanOrderDetailSchema.index({ storeId: 1, orderTime: -1 });
MeituanOrderDetailSchema.index({ orderTime: -1 });
MeituanOrderDetailSchema.index({ syncedAt: -1 });
