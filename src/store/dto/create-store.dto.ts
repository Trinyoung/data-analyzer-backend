import {
  IsString,
  IsOptional,
  IsObject,
  IsBoolean,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

class PlatformCodesDto {
  @IsString()
  @IsOptional()
  meituan?: string;

  @IsString()
  @IsOptional()
  eleme?: string;

  @IsString()
  @IsOptional()
  jd?: string;

  @IsString()
  @IsOptional()
  offline?: string;
}

export class CreateStoreDto {
  /** 门店名称 */
  @IsString()
  storeName: string;

  /** 门店地址 */
  @IsString()
  address: string;

  /** 门店店长 */
  @IsString()
  @IsOptional()
  manager?: string;

  /** 门店编号（内部编号） */
  @IsString()
  storeCode: string;

  /** 省份 */
  @IsString()
  @IsOptional()
  province?: string;

  /** 城市 */
  @IsString()
  @IsOptional()
  city?: string;

  /** 区县 */
  @IsString()
  @IsOptional()
  district?: string;

  /** 平台编号映射 */
  @IsObject()
  @IsOptional()
  @ValidateNested()
  @Type(() => PlatformCodesDto)
  platformCodes?: PlatformCodesDto;

  /** 备注 */
  @IsString()
  @IsOptional()
  remarks?: string;

  /** 是否启用 */
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
