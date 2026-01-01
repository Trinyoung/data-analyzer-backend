import { IsString, IsNotEmpty, IsOptional, IsObject } from 'class-validator';

/**
 * 智能导入请求 DTO
 */
export class SmartImportDto {
  /** 门店ID */
  @IsString()
  @IsNotEmpty()
  storeId: string;

  /** 覆盖 AI 识别结果的平台类型 */
  @IsString()
  @IsOptional()
  platform?: string;

  /** 用户自定义字段映射（覆盖 AI 映射结果） */
  @IsObject()
  @IsOptional()
  fieldMappings?: Record<string, string>;
}
