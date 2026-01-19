import { IsOptional, IsString, IsNumber, Min, IsEnum, IsBoolean } from 'class-validator';
import { Type } from 'class-transformer';

export class QueryUsersDto {
  /** 页码 */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  /** 每页数量 */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  pageSize?: number = 20;

  /** 搜索关键词（用户名、邮箱、手机号、真实姓名） */
  @IsOptional()
  @IsString()
  keyword?: string;

  /** 角色筛选 */
  @IsOptional()
  @IsEnum(['admin', 'manager', 'user'])
  role?: string;

  /** 状态筛选 */
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isActive?: boolean;
}

