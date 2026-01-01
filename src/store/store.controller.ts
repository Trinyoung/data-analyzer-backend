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

  /**
   * 按时间统计进货记录：进货量和平均单价
   * GET /store/delivery-items/statistics
   *
   * 查询参数：
   * - storeId: 门店ID（必填）
   * - startDate: 开始日期，格式：2025-11-01（必填）
   * - endDate: 结束日期，格式：2025-11-30（必填）
   * - channel: 渠道ID（可选）
   *
   * 返回按日期分组的统计数据：
   * - date: 日期
   * - quantity: 进货量（数量总和）
   * - avgPrice: 平均单价（总金额/总数量）
   * - totalAmount: 总批发金额
   * - itemCount: 记录数
   */
  @Get('delivery-items/statistics')
  async getDeliveryItemsStatistics(
    @Query('storeId') storeId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('channel') channel?: string,
  ) {
    if (!storeId || !startDate || !endDate) {
      throw new HttpException(
        'storeId、startDate、endDate 参数必填',
        HttpStatus.BAD_REQUEST,
      );
    }

    return this.storeService.getDeliveryItemsStatisticsByDate({
      storeId,
      startDate,
      endDate,
      channel,
    });
  }

  /**
   * 统计各种商品的进货情况
   * GET /store/delivery-items/product-statistics
   *
   * 查询参数：
   * - storeId: 门店ID（可选，不传则统计所有门店）
   * - startDate: 开始日期，格式：2025-11-01（可选）
   * - endDate: 结束日期，格式：2025-11-30（可选）
   * - category: 商品分类（可选）
   * - channel: 渠道ID（可选）
   *
   * 返回按商品分组的进货统计：
   * - productCode: 商品编码
   * - productName: 商品名称
   * - category: 商品分类
   * - unit: 单位
   * - purchaseCount: 进货次数
   * - totalQuantity: 总进货量
   * - totalWholesaleAmount: 总批发金额
   * - totalStoreAmount: 总结算金额
   * - totalFreightAmount: 总运费
   * - avgPrice: 平均单价（总金额/总数量）
   * - avgWholesalePrice: 平均批发单价
   * - maxWholesalePrice: 最高批发单价
   * - minWholesalePrice: 最低批发单价
   * - lastPurchaseDate: 最近进货日期
   *
   * summary 汇总信息：
   * - productCount: 商品种类数
   * - totalPurchaseCount: 总进货次数
   * - totalQuantity: 总进货量
   * - totalWholesaleAmount: 商品总额（总批发金额）
   * - totalStoreAmount: 总结算金额
   * - totalFreightAmount: 总运费
   * - overallAvgPrice: 总体平均单价
   */
  @Get('delivery-items/product-statistics')
  async getProductPurchaseStatistics(
    @Query('storeId') storeId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('category') category?: string,
    @Query('channel') channel?: string,
  ) {
    return this.storeService.getProductPurchaseStatistics({
      storeId,
      startDate,
      endDate,
      category,
      channel,
    });
  }

  /**
   * 根据日期汇总所有商品的进货情况
   * GET /store/delivery-items/purchase-by-date
   *
   * 查询参数：
   * - storeId: 门店ID（可选，不传则统计所有门店）
   * - startDate: 开始日期，格式：2025-11-01（可选）
   * - endDate: 结束日期，格式：2025-11-30（可选）
   * - category: 商品分类（可选）
   * - channel: 渠道ID（可选）
   * - productCode: 商品编码（可选，用于筛选特定商品）
   *
   * 返回数据包含三部分：
   * 1. byDate: 按日期分组的数据，每天包含所有商品的进货情况
   * 2. byProduct: 按商品分组的数据，每个商品包含每日进货情况和单价变化趋势
   * 3. summary: 总体汇总信息
   *
   * 每个商品的单价变化信息包括：
   * - firstPrice: 首次进货单价
   * - lastPrice: 最近进货单价
   * - priceChange: 单价变化金额
   * - priceChangePercent: 单价变化百分比
   */
  @Get('delivery-items/purchase-by-date')
  async getProductPurchaseByDate(
    @Query('storeId') storeId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('category') category?: string,
    @Query('channel') channel?: string,
    @Query('productCode') productCode?: string,
  ) {
    return this.storeService.getProductPurchaseByDate({
      storeId,
      startDate,
      endDate,
      category,
      channel,
      productCode,
    });
  }
}
