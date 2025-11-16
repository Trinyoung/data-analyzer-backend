// 渠道
// 使用mongoose定义渠道的Schema
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
// 有如下字段，分别是渠道类型，渠道名称，渠道创建时间，是否被删除，是否为线上，支付方式。
// 渠道类型是枚举类型分为进货和销售，渠道名称是必填，渠道创建时间是自动生成，是否被删除是枚举类型0 和 1。 是否为线上也是枚举类型，分别为0 和 1，
// 支付方式也是是一个数组，它内部的值是枚举类型 1： 现金，2： 微信，3： 支付宝，4： 银行卡，5： 其他。
@Schema()
export class Channel {
  @Prop({ required: true, enum: ['import', 'sales'] })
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
    type: [Number],
    required: true,
    validate: {
      validator: function (paymentMethods: number[]) {
        // 验证数组中的每个值是否在允许的范围内
        return paymentMethods.every((method) =>
          [1, 2, 3, 4, 5].includes(method),
        );
      },
      message:
        '支付方式必须是 1(现金)、2(微信)、3(支付宝)、4(银行卡)、5(其他) 中的一个或多个',
    },
  })
  paymentMethod: number[];
}

export const ChannelSchema = SchemaFactory.createForClass(Channel);
