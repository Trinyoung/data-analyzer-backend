import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { StoreService } from './store.service';
import { CreateStoreDto } from './dto/create-store.dto';
import { UpdateStoreDto } from './dto/update-store.dto';

@Controller('store')
export class StoreController {
  constructor(private readonly storeService: StoreService) {}

  /**
   * 创建门店
   */
  @Post()
  create(@Body() createStoreDto: CreateStoreDto) {
    console.log(createStoreDto, 'createStoreDto========');
    return this.storeService.create(createStoreDto);
  }

  /**
   * 查询所有门-店
   * 支持按门店名称、城市、是否启用筛选
   */
  @Get()
  findAll(
    @Query('storeName') storeName?: string,
    @Query('city') city?: string,
    @Query('isActive') isActive?: string,
  ) {
    const query: any = {};
    if (storeName) query.storeName = storeName;
    if (city) query.city = city;
    if (isActive !== undefined) {
      query.isActive = isActive === 'true';
    }
    return this.storeService.findAll(query);
  }

  /**
   * 根据ID查询门店
   */
  @Get('id/:id')
  findOne(@Param('id') id: string) {
    return this.storeService.findOne(id);
  }

  /**
   * 根据门店编号查询门店
   */
  @Get('code/:storeCode')
  findByStoreCode(@Param('storeCode') storeCode: string) {
    return this.storeService.findByStoreCode(storeCode);
  }

  /**
   * 根据平台编号查询门店
   * 例如: /store/platform/meituan/123456
   */
  @Get('platform/:platform/:platformCode')
  findByPlatformCode(
    @Param('platform') platform: 'meituan' | 'eleme' | 'jd' | 'offline',
    @Param('platformCode') platformCode: string,
  ) {
    return this.storeService.findByPlatformCode(platform, platformCode);
  }

  /**
   * 更新门店
   */
  @Patch(':id')
  update(@Param('id') id: string, @Body() updateStoreDto: UpdateStoreDto) {
    return this.storeService.update(id, updateStoreDto);
  }

  /**
   * 删除门店（软删除）
   */
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.storeService.remove(id);
  }

  /**
   * 查询门店日度经营数据
   */
  @Get('metrics/daily')
  async findDailyMetrics(
    @Query('storeId') storeId?: string,
    @Query('storeName') storeName?: string,
    @Query('platform') platform?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('limit') limit?: string,
    @Query('skip') skip?: string,
  ) {
    const query: any = {};

    if (storeId) {
      query.storeId = storeId;
    }

    if (storeName) {
      query.storeName = storeName;
    }

    if (platform) {
      query.platform = platform;
    }

    if (startDate) {
      query.startDate = new Date(startDate);
    }

    if (endDate) {
      query.endDate = new Date(endDate);
    }

    if (limit) {
      query.limit = parseInt(limit, 10);
    }

    if (skip) {
      query.skip = parseInt(skip, 10);
    }

    return this.storeService.findDailyMetrics(query);
  }

  /**
   * 根据门店ID查询日度数据
   */
  @Get('metrics/store/:storeId')
  async findByStoreId(@Param('storeId') storeId: string) {
    return this.storeService.findByStoreId(storeId);
  }

  /**
   * 获取门店当日各平台数据汇总
   */
  @Get('summary/daily')
  async getDailySummary(
    @Query('storeId') storeId: string,
    @Query('date') date: string, // 格式: 2025-11-13
  ) {
    return this.storeService.getDailyPlatformSummary(storeId, date);
  }

  /**
   * 按时间维度查询门店经营数据
   * 返回指定日期范围内，按日期分组的各平台数据及汇总
   */
  @Get('metrics/by-date')
  async getStoreMetricsByDate(
    @Query('storeId') storeId: string,
    @Query('startDate') startDate: string, // 格式: 2025-11-01
    @Query('endDate') endDate: string, // 格式: 2025-11-30
  ) {
    console.log(
      // normalizedStartDate,
      // normalizedEndDate,
      'normalizedStartDate normalizedEndDate',
    );
    const result = await this.storeService.getStoreMetricsByDateRange(
      storeId,
      startDate,
      endDate,
    );
    // console.log(result, 'result==========>');
    return result;
  }

  /**
   * 按时间维度汇总门店经营数据（用于 ECharts 图表）
   * 支持按日、按周、按月、按季度汇总
   */
  @Get('metrics/by-period')
  async getStoreMetricsByPeriod(
    @Query('storeId') storeId: string,
    @Query('startDate') startDate: string, // 格式: 2025-11-01
    @Query('endDate') endDate: string, // 格式: 2025-11-30
    @Query('period') period: 'day' | 'week' | 'month' | 'quarter' = 'day', // 时间维度
  ) {
    return this.storeService.getStoreMetricsByPeriod(
      storeId,
      startDate,
      endDate,
      period,
    );
  }

  /**
   * 调试接口：查看门店的所有数据（用于排查日期问题）
   */
  @Get('debug/all-data')
  async debugAllData(@Query('storeId') storeId: string) {
    return this.storeService.debugStoreData(storeId);
  }

  /**
   * 查询单店配送商品明细
   */
  @Get('delivery-items')
  async getDeliveryItems(
    @Query('storeId') storeId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('productName') productName?: string,
    @Query('productCode') productCode?: string,
    @Query('category') category?: string,
    @Query('orderId') orderId?: string,
    @Query('channel') channel?: string,
    @Query('limit') limit?: string,
    @Query('skip') skip?: string,
  ) {
    if (!storeId) {
      throw new HttpException('storeId 参数必填', HttpStatus.BAD_REQUEST);
    }

    return this.storeService.findDeliveryItems({
      storeId,
      startDate,
      endDate,
      productName,
      productCode,
      category,
      orderId,
      channel,
      limit: limit ? Number(limit) : undefined,
      skip: skip ? Number(skip) : undefined,
    });
  }

  /**
   * 汇总单店配送商品明细
   */
  @Get('delivery-items/summary')
  async summarizeDeliveryItems(
    @Query('storeId') storeId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('groupBy') groupBy?: 'product' | 'category' | 'date',
  ) {
    if (!storeId || !startDate || !endDate) {
      throw new HttpException(
        'storeId、startDate、endDate 参数必填',
        HttpStatus.BAD_REQUEST,
      );
    }

    return this.storeService.summarizeDeliveryItems({
      storeId,
      startDate,
      endDate,
      groupBy,
    });
  }
}
