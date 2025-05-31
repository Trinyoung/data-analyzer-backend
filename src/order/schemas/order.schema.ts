import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

// 订单商品项
@Schema()
class OrderItem {
  @Prop({ type: Types.ObjectId, ref: 'Product', required: true })
  productId: Types.ObjectId;

  @Prop({ required: true })
  productName: string; // 冗余存储商品名称，防止商品信息变更

  @Prop({ required: true, min: 0 })
  originalPrice: number; // 原价

  @Prop({ required: true, min: 0 })
  sellingPrice: number; // 实际售价

  @Prop({ required: true, min: 1 })
  quantity: number; // 数量

  @Prop({
    type: Number,
    get: function () {
      return Number((this.sellingPrice * this.quantity).toFixed(2));
    },
  })
  subtotal: number; // 小计金额
}

// 支付信息
@Schema()
class PaymentInfo {
  @Prop({
    type: String,
    enum: ['cash', 'wechat', 'alipay', 'creditCard', 'other'],
    required: true,
  })
  paymentMethod: string; // 支付方式

  @Prop({ required: true, min: 0 })
  paidAmount: number; // 支付金额

  @Prop({ type: Date, default: Date.now })
  paidAt: Date; // 支付时间

  @Prop()
  transactionId: string; // 支付交易号
}

@Schema({
  timestamps: true, // 自动添加 createdAt 和 updatedAt
  collection: 'retail_orders', // 指定集合名称
})
export class RetailOrder {
  @Prop({
    required: true,
    unique: true,
    // 生成订单号：RO + 年月日时分 + 4位随机数
    default: () => {
      const now = new Date();
      const dateStr = now.toISOString().slice(0, 16).replace(/[-:T]/g, '');
      return `RO${dateStr}${Math.floor(1000 + Math.random() * 9000)}`;
    },
  })
  orderNo: string; // 订单编号

  @Prop({
    type: String,
    enum: ['pending', 'paid', 'completed', 'cancelled', 'refunded'],
    default: 'pending',
  })
  orderStatus: string; // 订单状态

  @Prop({ type: Types.ObjectId, ref: 'Store', required: true })
  storeId: Types.ObjectId; // 门店ID

  @Prop({ type: Types.ObjectId, ref: 'User' })
  customerId: Types.ObjectId; // 会员ID（可选）

  @Prop({ type: [OrderItem], required: true })
  orderItems: OrderItem[]; // 订单商品列表

  @Prop({ type: PaymentInfo })
  paymentInfo: PaymentInfo; // 支付信息

  @Prop({ type: Number, min: 0, default: 0 })
  totalOriginalAmount: number; // 总原价

  @Prop({ type: Number, min: 0, default: 0 })
  totalDiscountAmount: number; // 总优惠金额

  @Prop({
    type: Number,
    get: function () {
      return Number(
        (this.totalOriginalAmount - this.totalDiscountAmount).toFixed(2),
      );
    },
  })
  totalAmount: number; // 实付金额

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  cashierId: Types.ObjectId; // 收银员ID

  @Prop()
  remarks: string; // 备注

  @Prop({ type: Boolean, default: false })
  isRefunded: boolean; // 是否已退款

  @Prop({ type: Date })
  refundedAt: Date; // 退款时间

  @Prop({ type: String })
  refundReason: string; // 退款原因
}

export type RetailOrderDocument = RetailOrder & Document;
export const RetailOrderSchema = SchemaFactory.createForClass(RetailOrder);

// 添加索引
RetailOrderSchema.index({ orderNo: 1 }, { unique: true });
RetailOrderSchema.index({ storeId: 1, createdAt: -1 });
RetailOrderSchema.index({ customerId: 1, createdAt: -1 });
RetailOrderSchema.index({ orderStatus: 1 });
