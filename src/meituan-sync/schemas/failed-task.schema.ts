import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type FailedTaskDocument = FailedTask & Document;

/**
 * 失败任务 Schema
 * 用于存储同步失败的日期和错误信息
 */
@Schema({
  timestamps: true,
  collection: 'meituan_failed_tasks',
})
export class FailedTask {
  /** 配置ID（关联 SyncConfig） */
  @Prop()
  configId?: string;

  /** 配置名称 */
  @Prop()
  configName?: string;

  /** 失败的日期（YYYY-MM-DD格式） */
  @Prop({ required: true, index: true })
  date: string;

  /** 错误消息 */
  @Prop({ required: true })
  errorMessage: string;

  /** 错误详情（JSON格式） */
  @Prop({ type: Object })
  errorDetails?: any;

  /** 重试次数 */
  @Prop({ type: Number, default: 0 })
  retryCount: number;

  /** 是否已处理（成功同步后标记为true） */
  @Prop({ type: Boolean, default: false })
  isResolved: boolean;

  /** 最后重试时间 */
  @Prop()
  lastRetryAt?: Date;
}

export const FailedTaskSchema = SchemaFactory.createForClass(FailedTask);
