import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type ProductDocument = Product & Document;

@Schema({
  timestamps: true, // 自动添加createdAt 和 updatedAt
})
export class Product {
  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  id: string;

  @Prop({
    required: true,
    type: Number,
    min: 0,
    get: (val: number) => Number(val.toFixed(2)),
  })
  costPrice: number;

  @Prop({
    required: true,
    type: Number,
    min: 0,
    get: (val: number) => Number(val.toFixed(2)), // 保留两位小数
    validate: {
      validator: function (value) {
        // 确保销售价格大于成本价
        return value >= this.costPrice;
      },
      message: '销售价格必须大于或等于成本价',
    },
  })
  sellingPrice: number;

  @Prop({
    required: true,
    min: 0,
    description: '保质期时长(天)',
  })
  shelfLife: number;
}

export const ProductSchema = SchemaFactory.createForClass(Product);
