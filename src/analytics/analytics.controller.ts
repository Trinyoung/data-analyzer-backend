import { Controller, Get, Query, Param } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  /**
   * 获取跨平台销售统计
   */
  @Get('cross-platform')
  async getCrossPlatformStats(
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    return this.analyticsService.getCrossPlatformStats(start, end);
  }

  /**
   * 获取单平台销售统计
   */
  @Get('platform/:platform')
  async getPlatformStats(
    @Param('platform') platform: 'meituan' | 'eleme' | 'jd' | 'offline',
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    return this.analyticsService.getPlatformStats(platform, start, end);
  }

  /**
   * 获取综合统计
   */
  @Get('overall')
  async getOverallStats(
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    return this.analyticsService.getOverallStats(start, end);
  }

  /**
   * 获取平台对比数据
   */
  @Get('comparison')
  async getPlatformComparison(
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    return this.analyticsService.getPlatformComparison(start, end);
  }
}




