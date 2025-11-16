import { Injectable } from '@nestjs/common';
import { CreateChannelDto } from './dto/create-channel.dto';
import { UpdateChannelDto } from './dto/update-channel.dto';
import { InjectModel } from '@nestjs/mongoose';
import { Channel } from 'diagnostics_channel';
import { Model } from 'mongoose';

@Injectable()
export class ChannelService {
  constructor(
    @InjectModel(Channel.name) private channelModel: Model<Channel>,
  ) {}
  create(createChannelDto: CreateChannelDto) {
    // return 'This action adds a new channel';
    console.log(createChannelDto, 'createChannelDto-------');
    const channel = new this.channelModel(createChannelDto);
    return channel.save();
  }

  findAll(query) {
    // return `This action returns all channel`;
    return this.channelModel.find({ ...query, isDeleted: false });
  }

  findOne(id: string) {
    // return `This action returns a #${id} channel`;
    return this.channelModel.findOne({ _id: id });
  }

  groupChannel() {
    console.log(' hahahhahdhaha');
    return this.channelModel.aggregate([
      {
        $match: {
          isDeleted: false,
        },
      },
      {
        $group: {
          _id: {
            type: '$type',
            isOnline: '$isOnline',
          },
          count: { $sum: 1 },
          channels: { $push: '$$ROOT' },
        },
      },
      {
        $group: {
          _id: '$_id.type',
          stats: {
            $push: {
              isOnline: '$_id.isOnline',
              count: '$count',
              channels: '$channels',
            },
          },
          totalCount: { $sum: '$count' },
        },
      },
      {
        $project: {
          _id: 0,
          type: '$_id',
          stats: 1,
          totalCount: 1,
        },
      },
    ]);
  }
  update(id: string, updateChannelDto: UpdateChannelDto) {
    // return `This action updates a #${id} channel`;
    console.log(updateChannelDto, '修改的channelDto');
    const channel = this.channelModel.findOneAndUpdate(
      { _id: id },
      updateChannelDto,
      { new: true },
    );
    console.log(channel);
    return channel;
  }

  remove(id: string) {
    // return `This action removes a #${id} channel`;
    return this.channelModel.updateOne({ _id: id }, { isDeleted: true });
  }
}
