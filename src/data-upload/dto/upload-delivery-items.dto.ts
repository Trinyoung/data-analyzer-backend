import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class UploadDeliveryItemsDto {
  @IsString()
  @IsNotEmpty()
  storeId: string;

  @IsString()
  @IsOptional()
  storeName?: string;

  @IsString()
  @IsOptional()
  channel?: string;
}
