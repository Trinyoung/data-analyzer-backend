import { IsEnum, IsOptional, IsString } from 'class-validator';

export class UploadExcelDto {
  @IsString()
  @IsOptional()
  platform?: 'meituan' | 'eleme' | 'jd' | 'offline' | 'auto' = 'auto';

  @IsString()
  @IsOptional()
  storeId?: string;
}




