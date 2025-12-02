import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type StoreDeliveryItemDocument = StoreDeliveryItem & Document;

@Schema({
  timestamps: true,
  collection: 'store_delivery_items',
})
export class StoreDeliveryItem {
  @Prop({ required: true })
  storeId: string;

  @Prop({ required: true })
  storeName: string;

  @Prop()
  storeCode?: string;

  @Prop()
  storeRegion?: string;

  @Prop()
  storeType?: string;

  @Prop()
  storeBrand?: string;

  @Prop({ required: true })
  date: Date;

  @Prop()
  orderId?: string;

  @Prop()
  planCode?: string;

  @Prop()
  deliveryCompanyCode?: string;

  @Prop()
  deliveryCompanyName?: string;

  @Prop()
  deliveryTime?: Date;

  @Prop()
  settlementDate?: Date;

  @Prop()
  productCode?: string;

  @Prop({ required: true })
  productName: string;

  @Prop()
  unit?: string;

  @Prop()
  category?: string;

  @Prop()
  subCategory?: string;

  @Prop({ type: Number, default: 0 })
  quantity?: number;

  @Prop({ type: Number, default: 0 })
  packageWeight?: number;

  @Prop({ type: Number, default: 0 })
  wholesalePrice?: number;

  @Prop({ type: Number, default: 0 })
  wholesaleAmount?: number;

  @Prop({ type: Number, default: 0 })
  freightPrice?: number;

  @Prop({ type: Number, default: 0 })
  freightAmount?: number;

  @Prop({ type: Number, default: 0 })
  storeSettlePrice?: number;

  @Prop({ type: Number, default: 0 })
  storeSettleAmount?: number;

  @Prop()
  source?: string;

  @Prop()
  sortingType?: string;

  @Prop()
  requestQuantity?: string;

  @Prop()
  remark?: string;

  /** 进货渠道（关联 Channel 集合的 _id） */
  @Prop({ type: Types.ObjectId, ref: 'Channel' })
  channel?: Types.ObjectId | string;

  @Prop({ type: Object })
  rawData?: Record<string, any>;
}

export const StoreDeliveryItemSchema =
  SchemaFactory.createForClass(StoreDeliveryItem);

StoreDeliveryItemSchema.index(
  { storeId: 1, date: 1, orderId: 1, productCode: 1, channel: 1 },
  { unique: true, sparse: true },
);

StoreDeliveryItemSchema.index({ storeId: 1, date: 1 });
StoreDeliveryItemSchema.index({ storeId: 1, channel: 1 });
