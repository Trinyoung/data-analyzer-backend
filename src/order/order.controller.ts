import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
} from '@nestjs/common';
import { OrderService } from './order.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { QueryOrdersDto } from './dto/query-orders.dto';
import { OrderStatsDto } from './dto/order-stats.dto';

@Controller('order')
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  @Post()
  create(@Body() createOrderDto: CreateOrderDto) {
    return this.orderService.create(createOrderDto);
  }

  @Get()
  findAll() {
    return this.orderService.findAll();
  }

  /**
   * 查询订单列表
   * GET /order/query
   *
   * 查询参数：
   * - platform: 平台筛选（meituan | eleme | jd | all）
   * - startDate: 开始日期（YYYY-MM-DD）
   * - endDate: 结束日期（YYYY-MM-DD）
   * - dayOfWeek: 周几筛选（0-6，可传多个，如：0,1,2）
   * - hours: 小时筛选（0-23，可传多个，如：10,11,12）
   * - storeId: 门店ID
   * - page: 页码（默认1）
   * - pageSize: 每页数量（默认20）
   * - sortBy: 排序字段（默认orderDate）
   * - sortOrder: 排序方向（asc | desc，默认desc）
   *
   * 示例：
   * GET /order/query?platform=all&startDate=2026-01-01&endDate=2026-01-31&dayOfWeek=3&hours=10,11,12
   */
  @Get('query')
  queryOrders(@Query() queryDto: QueryOrdersDto) {
    return this.orderService.queryOrders(queryDto);
  }

  /**
   * 订单统计
   * GET /order/stats
   *
   * 查询参数：
   * - platform: 平台筛选（meituan | eleme | jd | all）
   * - startDate: 开始日期（YYYY-MM-DD）
   * - endDate: 结束日期（YYYY-MM-DD）
   * - statsType: 统计类型（dayOfWeek | hour | date）
   * - dayOfWeek: 周几筛选（0-6，可传多个，如：3 或 3,4,5）
   * - hours: 小时筛选（0-23，可传多个，如：10 或 10,11,12）
   * - storeId: 门店ID
   *
   * 示例：
   * GET /order/stats?platform=all&startDate=2026-01-01&endDate=2026-01-31&statsType=dayOfWeek
   * GET /order/stats?platform=all&startDate=2026-01-01&endDate=2026-01-31&statsType=hour
   * GET /order/stats?platform=all&statsType=hour&dayOfWeek=3&hours=10,11,12
   */
  @Get('stats')
  getOrderStats(@Query() statsDto: OrderStatsDto) {
    return this.orderService.getOrderStats(statsDto);
  }

  /**
   * 获取订单详情
   * GET /order/detail?orderId=xxx&platform=meituan
   *
   * 查询参数：
   * - orderId: 订单ID（必填）
   * - platform: 平台（meituan | eleme | jd，必填）
   *
   * 示例：
   * GET /order/detail?orderId=123456789&platform=meituan
   * GET /order/detail?orderId=987654321&platform=eleme
   * GET /order/detail?orderId=3376429003348309&platform=jd
   */
  @Get('detail')
  getOrderDetail(
    @Query('orderId') orderId: string,
    @Query('platform') platform: string,
  ) {
    return this.orderService.getOrderDetail(orderId, platform);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.orderService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateOrderDto: UpdateOrderDto) {
    return this.orderService.update(+id, updateOrderDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.orderService.remove(+id);
  }
}
