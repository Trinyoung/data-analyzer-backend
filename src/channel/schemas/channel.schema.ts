// 渠道
// 使用mongoose定义渠道的Schema
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
// 有如下字段，分别是渠道类型，渠道名称，渠道创建时间，是否被删除，是否为线上，支付方式。
// 渠道类型是枚举类型分为进货和销售，渠道名称是必填，渠道创建时间是自动生成，是否被删除是枚举类型0 和 1。 是否为线上也是枚举类型，分别为0 和 1， 支付方式也是枚举类型1： 现金，2： 微信，3： 支付宝，4： 银行卡，5： 其他。
@Schema()
export class Channel {
  @Prop({ required: true, enum: ['import', 'sale'] })
  type: string;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true, default: Date.now })
  createdAt: Date;

  @Prop({ required: true, default: false })
  isDeleted: boolean;

  @Prop({ required: true, default: false })
  isOnline: boolean;

  @Prop({
    required: true,
    enum: ['cash', 'wechat', 'alipay', 'creditCard', 'other'],
  })
  paymentMethod: string[];
}

export const ChannelSchema = SchemaFactory.createForClass(Channel);
