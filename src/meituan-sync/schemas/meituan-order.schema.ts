import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type MeituanOrderDocument = MeituanOrder & Document;

/**
 * 美团订单数据 Schema
 * 用于存储从美团接口同步的订单数据
 */
@Schema({
  timestamps: true,
  collection: 'meituan_orders',
})
export class MeituanOrder {
  /** 订单ID（美团订单号） */
  @Prop({ required: true, unique: true, index: true })
  orderId: string;

  /** 订单日期 */
  @Prop({ required: true, index: true })
  orderDate: Date;

  /** 门店ID */
  @Prop({ index: true })
  storeId?: string;

  /** 门店名称 */
  @Prop()
  storeName?: string;

  /** 订单状态 */
  @Prop()
  status?: string;

  /** 订单金额 */
  @Prop({ type: Number, default: 0 })
  amount?: number;

  /** 实付金额 */
  @Prop({ type: Number, default: 0 })
  actualAmount?: number;

  /** 订单详情（JSON格式，存储完整的订单数据） */
  @Prop({ type: Object })
  orderData?: any;

  /** 同步配置ID（记录是从哪个配置同步的） */
  @Prop()
  syncConfigId?: string;

  /** 同步时间 */
  @Prop({ default: Date.now })
  syncedAt: Date;
}

export const MeituanOrderSchema = SchemaFactory.createForClass(MeituanOrder);
