import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type StoreDocument = Store & Document;

/**
 * 门店信息 Schema
 * 用于存储门店的基本信息和各平台的编号映射
 */
@Schema({
  timestamps: true, // 自动添加 createdAt 和 updatedAt
  collection: 'stores', // 指定集合名称
})
export class Store {
  /** 门店名称 */
  @Prop({ required: true })
  storeName: string;

  /** 门店地址 */
  @Prop({ required: true })
  address: string;

  /** 门店店长 */
  @Prop()
  manager?: string;

  /** 门店编号（内部编号） */
  @Prop({ required: true, unique: true })
  storeCode: string;

  /** 省份 */
  @Prop()
  province?: string;

  /** 城市 */
  @Prop()
  city?: string;

  /** 区县 */
  @Prop()
  district?: string;

  /** 平台编号映射 */
  @Prop({
    type: {
      meituan: String, // 美团平台编号
      eleme: String, // 饿了么平台编号
      jd: String, // 京东平台编号
      offline: String, // 线下编号（如果有）
    },
    default: {},
  })
  platformCodes?: {
    meituan?: string;
    eleme?: string;
    jd?: string;
    offline?: string;
  };

  /** 备注 */
  @Prop()
  remarks?: string;

  /** 是否启用 */
  @Prop({ type: Boolean, default: true })
  isActive?: boolean;
}

export const StoreSchema = SchemaFactory.createForClass(Store);

/**
 * 创建索引
 */
// 门店编号唯一索引（已在字段定义中设置 unique: true）
StoreSchema.index({ storeCode: 1 }, { unique: true });

// 门店名称索引（用于搜索）
StoreSchema.index({ storeName: 1 });

// 平台编号索引（用于根据平台编号查找门店）
StoreSchema.index({ 'platformCodes.meituan': 1 });
StoreSchema.index({ 'platformCodes.eleme': 1 });
StoreSchema.index({ 'platformCodes.jd': 1 });

