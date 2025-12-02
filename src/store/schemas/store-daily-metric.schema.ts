import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type StoreDailyMetricDocument = StoreDailyMetric & Document;

/**
 * 门店日度经营数据 Schema
 * 用于存储门店每日的经营指标数据
 */
@Schema({
  timestamps: true, // 自动添加 createdAt 和 updatedAt
  collection: 'store_daily_metrics', // 指定集合名称
})
export class StoreDailyMetric {
  /** 门店ID */
  @Prop({ required: true })
  storeId: string;

  /** 门店名称 */
  @Prop({ required: true })
  storeName: string;

  /** 日期 */
  @Prop({ required: true })
  date: Date;

  /** 平台（数据来源） */
  @Prop({
    type: String,
    enum: ['美团', '饿了么', '京东', '线下'],
    default: '美团',
    required: true,
  })
  platform: string;

  /** 省份 */
  @Prop()
  province?: string;

  /** 门店所在城市 */
  @Prop()
  city?: string;

  /** 区县市 */
  @Prop()
  district?: string;

  /** 营业收入（元） */
  @Prop({ type: Number, default: 0 })
  revenue?: number;

  /** 顾客配送费（跑腿/自配送）（元） */
  @Prop({ type: Number, default: 0 })
  customerDeliveryFee?: number;

  /** 商家活动支出（元） */
  @Prop({ type: Number, default: 0 })
  merchantPromotionCost?: number;

  /** 顾客实付（元） */
  @Prop({ type: Number, default: 0 })
  customerPayment?: number;

  /** 有效订单数 */
  @Prop({ type: Number, default: 0 })
  validOrders?: number;

  /** 实付单均价（元） */
  @Prop({ type: Number, default: 0 })
  avgOrderPrice?: number;

  /** 佣金（元） */
  @Prop({ type: Number, default: 0 })
  commission?: number;

  /** 下单人数 */
  @Prop({ type: Number, default: 0 })
  orderCustomers?: number;

  /** 下单新客数 */
  @Prop({ type: Number, default: 0 })
  newCustomers?: number;

  /** 下单老客数 */
  @Prop({ type: Number, default: 0 })
  returningCustomers?: number;

  /** 取消订单数 */
  @Prop({ type: Number, default: 0 })
  cancelledOrders?: number;

  /** 商责取消订单数 */
  @Prop({ type: Number, default: 0 })
  merchantCancelledOrders?: number;

  /** 高峰营业时长得分 */
  @Prop({ type: Number, default: 0 })
  peakBusinessScore?: number;

  /**
   * 原始数据（用于存储导入时的完整原始数据）
   *
   * 对于饿了么平台，rawData 包含 Excel 文件中的所有字段（100+ 个字段），
   * 包括：曝光人数、进店人数、转化率、活动相关数据、复购数据、
   * 商品数据、服务质量数据等详细字段。
   *
   * 这些详细数据不会映射到 Schema 的字段中，但会完整保存在 rawData 中，
   * 需要时可以从此字段中提取进行分析。
   */
  @Prop({ type: Object })
  rawData?: Record<string, any>;
}

export const StoreDailyMetricSchema =
  SchemaFactory.createForClass(StoreDailyMetric);

/**
 * 创建唯一索引：日期 + 门店ID + 平台
 * 确保同一门店在同一天、同一平台只有一条记录
 * 如果导入数据时出现冲突（相同 date + storeId + platform），新数据会覆盖老数据
 */
StoreDailyMetricSchema.index(
  { date: 1, storeId: 1, platform: 1 },
  { unique: true },
);
