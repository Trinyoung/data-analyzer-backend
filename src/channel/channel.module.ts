import { Module } from '@nestjs/common';
import { ChannelService } from './channel.service';
import { ChannelController } from './channel.controller';
// import { Channel } from 'diagnostics_channel';
import { ChannelSchema } from './schemas/channel.schema';
import { MongooseModule } from '@nestjs/mongoose';

@Module({
  controllers: [ChannelController],
  providers: [ChannelService],
  imports: [
    MongooseModule.forFeature([{ name: 'Channel', schema: ChannelSchema }]), // 注册Channel模型， name 是模型名称， schema 是模型定义
  ],
})
export class ChannelModule {}
