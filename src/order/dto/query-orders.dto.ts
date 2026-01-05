import {
  IsOptional,
  IsString,
  IsArray,
  IsNumber,
  IsEnum,
  IsDateString,
  Min,
  Max,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';

export enum Platform {
  MEITUAN = 'meituan',
  ELEME = 'eleme',
  JD = 'jd',
  ALL = 'all',
}

/**
 * 将字符串或字符串数组转换为数字数组
 * 支持格式：'3' 或 '3,4,5' 或 ['3', '4', '5']
 */
export function transformToNumberArray(value: any): number[] | undefined {
  if (!value) return undefined;
  if (Array.isArray(value)) {
    return value.map((v) => parseInt(v, 10)).filter((v) => !isNaN(v));
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((v) => parseInt(v.trim(), 10))
      .filter((v) => !isNaN(v));
  }
  if (typeof value === 'number') {
    return [value];
  }
  return undefined;
}

export class QueryOrdersDto {
  /** 平台筛选：meituan | eleme | jd | all（全部） */
  @IsOptional()
  @IsEnum(Platform)
  platform?: Platform = Platform.ALL;

  /** 开始日期（YYYY-MM-DD 或 ISO日期字符串） */
  @IsOptional()
  @IsDateString()
  startDate?: string;

  /** 结束日期（YYYY-MM-DD 或 ISO日期字符串） */
  @IsOptional()
  @IsDateString()
  endDate?: string;

  /** 周几筛选（0=周日, 1=周一, ..., 6=周六），可以传多个，如：3 或 3,4,5 */
  @IsOptional()
  @Transform(({ value }) => transformToNumberArray(value))
  @IsArray()
  @IsNumber({}, { each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  dayOfWeek?: number[];

  /** 小时筛选（0-23），可以传多个，如：10 或 10,11,12 */
  @IsOptional()
  @Transform(({ value }) => transformToNumberArray(value))
  @IsArray()
  @IsNumber({}, { each: true })
  @Min(0, { each: true })
  @Max(23, { each: true })
  hours?: number[];

  /** 门店ID筛选 */
  @IsOptional()
  @IsString()
  storeId?: string;

  /** 分页：页码（从1开始） */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  /** 分页：每页数量 */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(1000)
  pageSize?: number = 20;

  /** 排序字段：orderDate | amount | actualAmount */
  @IsOptional()
  @IsString()
  sortBy?: string = 'orderDate';

  /** 排序方向：asc | desc */
  @IsOptional()
  @IsString()
  sortOrder?: 'asc' | 'desc' = 'desc';
}

