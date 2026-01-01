import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type ProductDocument = Product & Document;

@Schema({
  timestamps: true, // 自动添加createdAt 和 updatedAt
  collection: 'products',
})
export class Product {
  /** 商品编码（唯一标识，从进货记录中的 productCode 提取） */
  @Prop({ required: true, unique: true, index: true })
  productCode: string;

  /** 商品名称 */
  @Prop({ required: true })
  name: string;

  /** 商品ID（兼容旧字段，使用 productCode） */
  @Prop()
  id?: string;

  /** 商品分类 */
  @Prop()
  category?: string;

  /** 商品子分类 */
  @Prop()
  subCategory?: string;

  /** 单位 */
  @Prop()
  unit?: string;

  /** 成本价（从进货记录中的批发价提取，可手动调整） */
  @Prop({
    type: Number,
    min: 0,
    default: 0,
    get: (val: number) => Number(val.toFixed(2)),
  })
  costPrice?: number;

  /** 销售价格（可手动设置） */
  @Prop({
    type: Number,
    min: 0,
    get: (val: number) => Number(val.toFixed(2)),
    validate: {
      validator: function (value) {
        // 如果设置了销售价格，确保大于或等于成本价
        if (value && this.costPrice) {
          return value >= this.costPrice;
        }
        return true;
      },
      message: '销售价格必须大于或等于成本价',
    },
  })
  sellingPrice?: number;

  /** 保质期时长(天) */
  @Prop({
    type: Number,
    min: 0,
    description: '保质期时长(天)',
  })
  shelfLife?: number;

  /** 最近进货价（从进货记录中自动更新） */
  @Prop({
    type: Number,
    min: 0,
    default: 0,
  })
  lastWholesalePrice?: number;

  /** 最近进货日期 */
  @Prop()
  lastPurchaseDate?: Date;

  /** 备注 */
  @Prop()
  remark?: string;
}

export const ProductSchema = SchemaFactory.createForClass(Product);

// 创建唯一索引：productCode
ProductSchema.index({ productCode: 1 }, { unique: true });
// 创建索引：商品名称（用于搜索）
ProductSchema.index({ name: 1 });
// 创建索引：分类（用于筛选）
ProductSchema.index({ category: 1 });
