// import { PartialType } from '@nestjs/mapped-types';
// import { CreateChannelDto } from './create-channel.dto';
// import { IsString, IsNotEmpty, IsBoolean, IsArray } from 'class-validator';
// export class UpdateChannelDto extends PartialType(CreateChannelDto) {
//   @IsString()
//   @IsNotEmpty()
//   name: string;

//   @IsString()
//   @IsNotEmpty()
//   type: string;

//   @IsBoolean()
//   @IsNotEmpty()
//   isDeleted: boolean;

//   @IsBoolean()
//   @IsNotEmpty()
//   isOnline: boolean;

//   @IsArray()
//   @IsNotEmpty()
//   paymentMethod: string[];
// }
export class UpdateChannelDto {
  name: string;
  type: string;
  isDeleted: boolean;
  isOnline: boolean;
  paymentMethod: string[];
}
