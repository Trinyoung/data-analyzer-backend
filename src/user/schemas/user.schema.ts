import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type UserDocument = User & Document;

/**
 * 用户数据 Schema
 * 用于存储用户信息和认证数据
 */
@Schema({
  timestamps: true, // 自动添加 createdAt 和 updatedAt
  collection: 'users', // 指定集合名称
})
export class User {
  /** 用户名（唯一） */
  @Prop({ required: true, unique: true, index: true })
  username: string;

  /** 邮箱（唯一，可选） */
  @Prop({ unique: true, sparse: true, index: true })
  email?: string;

  /** 手机号（唯一，可选） */
  @Prop({ unique: true, sparse: true, index: true })
  phone?: string;

  /** 密码（加密存储） */
  @Prop({ required: true, select: false }) // select: false 表示默认查询时不返回密码
  password: string;

  /** 真实姓名 */
  @Prop()
  realName?: string;

  /** 用户角色 */
  @Prop({
    type: String,
    enum: ['admin', 'manager', 'user'],
    default: 'user',
  })
  role: string;

  /** 用户状态 */
  @Prop({ type: Boolean, default: true })
  isActive: boolean;

  /** 最后登录时间 */
  @Prop()
  lastLoginAt?: Date;

  /** 最后登录IP */
  @Prop()
  lastLoginIp?: string;

  /** 备注 */
  @Prop()
  remarks?: string;
}

export const UserSchema = SchemaFactory.createForClass(User);

