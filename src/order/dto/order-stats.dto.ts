import {
  IsOptional,
  IsString,
  IsEnum,
  IsDateString,
  IsArray,
  IsNumber,
  Min,
  Max,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { Platform, transformToNumberArray } from './query-orders.dto';

export enum StatsType {
  BY_DAY_OF_WEEK = 'dayOfWeek', // 按周几统计
  BY_HOUR = 'hour', // 按小时统计
  BY_DATE = 'date', // 按日期统计
}

export class OrderStatsDto {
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

  /** 统计类型：dayOfWeek | hour | date */
  @IsOptional()
  @IsEnum(StatsType)
  statsType?: StatsType = StatsType.BY_DATE;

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
}

