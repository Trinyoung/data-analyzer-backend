import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type JdOrderDocument = JdOrder & Document;

/**
 * 京东订单数据 Schema
 * 用于存储从京东接口同步的订单数据
 * 
 * 京东订单数据结构：
 * {
 *   basicVo: {
 *     orderId: string,      // 订单ID
 *     orderTime: string,     // 订单时间
 *     stationNo: string,     // 门店ID
 *     stationName: string,   // 门店名称
 *     orderStatus: string,   // 订单状态
 *     orderAmount: number,   // 订单金额
 *     payAmount: number,     // 实付金额
 *     ...
 *   },
 *   chargeInfo: {
 *     orderAmount: number,
 *     payAmount: number,
 *     ...
 *   },
 *   ...
 * }
 */
@Schema({
  timestamps: true,
  collection: 'jd_orders',
})
export class JdOrder {
  /** 订单ID（京东订单号，从basicVo.orderId提取） */
  @Prop({ required: true, unique: true, index: true })
  orderId: string;

  /** 订单日期 */
  @Prop({ required: true, index: true })
  orderDate: Date;

  /** 门店ID（stationNo，从basicVo.stationNo提取） */
  @Prop({ index: true })
  storeId?: string;

  /** 门店名称（从basicVo.stationName提取） */
  @Prop()
  storeName?: string;

  /** 订单状态（从basicVo.orderStatus或basicVo.status提取） */
  @Prop()
  status?: string;

  /** 订单状态码（从basicVo.orderStatus提取） */
  @Prop()
  statusCode?: number;

  /** 订单金额（从basicVo.orderAmount或chargeInfo提取） */
  @Prop({ type: Number, default: 0 })
  amount?: number;

  /** 实付金额（从basicVo.payAmount或chargeInfo提取） */
  @Prop({ type: Number, default: 0 })
  actualAmount?: number;

  /** 订单编号（从basicVo.orderNo提取，如果有） */
  @Prop()
  orderNo?: string;

  /** 订单创建时间（从basicVo.createTime或basicVo.orderTime提取） */
  @Prop()
  createTime?: Date;

  /** 订单完成时间（从basicVo.finishTime提取，如果有） */
  @Prop()
  finishTime?: Date;

  /** basicVo数据（存储basicVo对象，便于查询） */
  @Prop({ type: Object })
  basicVo?: any;

  /** chargeInfo数据（存储费用信息，便于查询） */
  @Prop({ type: Object })
  chargeInfo?: any;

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

export const JdOrderSchema = SchemaFactory.createForClass(JdOrder);
