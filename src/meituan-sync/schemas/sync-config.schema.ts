import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type MeituanSyncConfigDocument = MeituanSyncConfig & Document;

/**
 * 美团订单同步配置 Schema
 * 用于存储同步任务的curl参数配置
 */
@Schema({
  timestamps: true,
  collection: 'meituan_sync_configs',
})
export class MeituanSyncConfig {
  /** 配置名称（用于区分不同门店或配置） */
  @Prop({ required: true, default: 'default' })
  name: string;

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
}

export const MeituanSyncConfigSchema =
  SchemaFactory.createForClass(MeituanSyncConfig);
