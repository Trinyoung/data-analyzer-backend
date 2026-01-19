import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type MeituanSyncConfigDocument = MeituanSyncConfig & Document;

/**
 * 美团订单同步配置 Schema
 * 用于存储同步任务的curl参数配置
 * 
 * ⚠️ 配置策略：
 * - 每个日期一个配置（保留历史配置）
 * - 同一个 name + syncDate 组合是唯一的
 * - 更新同一天的配置会刷新 mtgsig 签名
 */
@Schema({
  timestamps: true,
  collection: 'meituan_sync_configs',
})
export class MeituanSyncConfig {
  /** 配置名称（用于区分不同门店或配置） */
  @Prop({ required: true, default: 'default' })
  name: string;

  /** 同步日期 (YYYY-MM-DD 格式)，从 bodyParams.startDate 提取 */
  @Prop({ required: true, index: true })
  syncDate: string;

  /** 请求URL */
  @Prop({ required: true })
  url: string;

  /** 请求方法 */
  @Prop({ required: true, default: 'POST' })
  method: string;

  /** 请求头（JSON格式存储） */
  @Prop({ type: Object, required: true })
  headers: Record<string, string>;

  /** 请求参数（URL参数） */
  @Prop({ type: Object, default: {} })
  queryParams?: Record<string, string>;

  /** 请求体参数（POST数据） */
  @Prop({ type: Object, default: {} })
  bodyParams?: Record<string, any>;

  /** 是否启用 */
  @Prop({ type: Boolean, default: true })
  isActive: boolean;

  /** 备注 */
  @Prop()
  remark?: string;

  /** mtgsig 生成时间（从 queryParams.mtgsig.a2 提取） */
  @Prop({ type: Date })
  mtgsigGeneratedAt?: Date;

  /** mtgsig 过期时间（用于提醒用户更新配置） */
  @Prop({ type: Date })
  mtgsigExpiresAt?: Date;
}

export const MeituanSyncConfigSchema =
  SchemaFactory.createForClass(MeituanSyncConfig);

// 创建复合唯一索引：name + syncDate
// 同一个 name 可以有多个配置，但每个日期只能有一个
MeituanSyncConfigSchema.index({ name: 1, syncDate: 1 }, { unique: true });
