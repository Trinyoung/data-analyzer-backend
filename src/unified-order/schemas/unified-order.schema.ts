import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type UnifiedOrderDocument = UnifiedOrder & Document;

/**
 * 商品信息子文档
 */
export class OrderItem {
  /** 商品名称 */
  name: string;

  /** 数量 */
  quantity: number;

  /** 单价 */
  price: number;
}

/**
 * 统一外卖订单 Schema
 * 整合美团、京东、饿了么三个平台的订单数据
 *
 * 设计原则：
 * 1. 只保留订单字段提取文档中定义的字段，减少数据冗余
 * 2. 统一字段命名，方便跨平台分析
 * 3. 保留平台标识字段
 * 4. 完整保存原始数据（orderData）用于深度分析
 * 5. 支持统一查询和统计
 */
@Schema({
  timestamps: true,
  collection: 'unified_orders',
})
export class UnifiedOrder {
  // ==================== 平台标识 ====================

  /** 平台：meituan | jd | eleme */
  @Prop({ required: true, index: true })
  platform: string;

  /** 平台特定的配置ID */
  @Prop()
  syncConfigId?: string;

  // ==================== 订单标识 ====================

  /** 订单ID（各平台唯一）*/
  @Prop({ required: true, index: true })
  orderId: string;

  /** 统一订单ID（全局唯一：platform-orderId）*/
  @Prop({ required: true, unique: true, index: true })
  unifiedOrderId: string;

  /** 当日订单序号（按平台和日期分组，按下单时间排序，从1开始）*/
  @Prop({ type: Number, index: true })
  daySeq?: number;

  // ==================== 门店信息 ====================

  /** 门店ID（不同平台字段名不同：shopId/stationNo/wmPoiId）*/
  @Prop({ required: true, index: true })
  storeId: string;

  /** 门店名称 */
  @Prop()
  storeName?: string;

  // ==================== 订单金额 ====================

  /** 订单金额（单位：元），包含商品金额、打包费等，未扣除优惠 */
  @Prop({ type: Number })
  orderAmount?: number;

  // ==================== 时间信息 ====================

  /** 下单时间 */
  @Prop({ required: true, index: true })
  orderTime: Date;

  /** 送达时间 */
  @Prop()
  deliveryTime?: Date;

  // ==================== 顾客信息 ====================

  /** 用户ID（不同平台不一致，如果有的话）*/
  @Prop()
  userId?: string;

  /** 手机尾号 */
  @Prop()
  phoneTail?: string;

  /** 收货人名称 */
  @Prop()
  recipientName?: string;

  // ==================== 金额信息 ====================

  /** 顾客实付金额（单位：元）*/
  @Prop({ type: Number, required: true })
  customerPaid: number;

  /** 预计收入（单位：元）*/
  @Prop({ type: Number, required: true, index: true })
  expectedIncome: number;

  /** 优惠金额（单位：元）*/
  @Prop({ type: Number })
  discountAmount?: number;

  // ==================== 订单状态 ====================

  /** 订单状态 */
  @Prop()
  status?: string;

  // ==================== 配送信息 ====================

  /** 配送员名称 */
  @Prop()
  deliveryPersonName?: string;

  /** 配送距离（如果有）*/
  @Prop()
  distance?: string;

  // ==================== 商品信息 ====================

  /** 商品列表 */
  @Prop({ type: [Object], default: [] })
  items: OrderItem[];

  // ==================== 完整备份（必须）====================

  /** 完整原始JSON数据 */
  @Prop({ type: Object, required: true })
  orderData: any;

  // ==================== 元数据 ====================

  /** 同步时间 */
  @Prop({ default: Date.now, index: true })
  syncedAt: Date;

  /** 数据版本 */
  @Prop({ default: '2.0' })
  dataVersion: string;
}

export const UnifiedOrderSchema = SchemaFactory.createForClass(UnifiedOrder);

// 创建复合索引：平台 + 订单ID
UnifiedOrderSchema.index({ platform: 1, orderId: 1 }, { unique: true });

// 创建索引：门店ID + 下单时间（用于门店订单查询）
UnifiedOrderSchema.index({ storeId: 1, orderTime: -1 });

// 创建索引：下单时间（用于时间范围查询）
UnifiedOrderSchema.index({ orderTime: -1 });

// 创建索引：平台 + 下单时间
UnifiedOrderSchema.index({ platform: 1, orderTime: -1 });

// 创建索引：平台 + 日期 + 序号（用于按日期查询和排序）
UnifiedOrderSchema.index({ platform: 1, orderTime: 1, daySeq: 1 });

// 创建索引：预计收入（用于排序）
UnifiedOrderSchema.index({ expectedIncome: -1 });
