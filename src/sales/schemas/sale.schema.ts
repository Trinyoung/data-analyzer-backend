import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type SalesDocument = Sales & Document;

export type Platform = 'meituan' | 'eleme' | 'jd' | 'offline';

@Schema({
  timestamps: true, // 自动添加 createdAt 和 updatedAt
})
export class Sales {
  @Prop({ required: true })
  name: string; // 商品名称

  @Prop({ required: true })
  productId: string; // 商品ID

  @Prop({ required: true, min: 0 })
  quantity: number; // 销售数量

  @Prop({ required: true, min: 0 })
  amount: number; // 销售金额

  @Prop({ required: true })
  orderDate: Date; // 订单日期

  @Prop({ required: true })
  storeName: string; // 门店名称

  @Prop({
    type: String,
    enum: ['meituan', 'eleme', 'jd', 'offline'],
    required: true,
  })
  platform: Platform; // 销售平台

  @Prop({ type: String })
  orderId?: string; // 订单ID

  @Prop({ type: Number })
  unitPrice?: number; // 单价

  @Prop({ type: String })
  category?: string; // 商品分类

  @Prop({ type: Object })
  rawData?: any; // 原始数据
}

export const SalesSchema = SchemaFactory.createForClass(Sales);

// 添加索引
SalesSchema.index({ platform: 1, orderDate: -1 });
SalesSchema.index({ productId: 1 });
SalesSchema.index({ storeName: 1 });




