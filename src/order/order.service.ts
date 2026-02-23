import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { QueryOrdersDto, Platform } from './dto/query-orders.dto';
import { OrderStatsDto, StatsType } from './dto/order-stats.dto';
import { OrderFieldConverterService } from './services/order-field-converter.service';
import { JdOrder, JdOrderDocument } from '../jd-sync/schemas/jd-order.schema';
import {
  ElemeOrder,
  ElemeOrderDocument,
} from '../eleme-sync/schemas/eleme-order.schema';
import {
  MeituanOrder,
  MeituanOrderDocument,
} from '../meituan-sync/schemas/meituan-order.schema';

@Injectable()
export class OrderService {
  private readonly logger = new Logger(OrderService.name);

  constructor(
    @InjectModel(JdOrder.name)
    private jdOrderModel: Model<JdOrderDocument>,
    @InjectModel(ElemeOrder.name)
    private elemeOrderModel: Model<ElemeOrderDocument>,
    @InjectModel(MeituanOrder.name)
    private meituanOrderModel: Model<MeituanOrderDocument>,
    private orderFieldConverter: OrderFieldConverterService,
  ) {}

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  create(_createOrderDto: CreateOrderDto) {
    // TODO: Implement order creation logic
    return 'This action adds a new order';
  }

  findAll() {
    return `This action returns all order`;
  }

  findOne(id: number) {
    return `This action returns a #${id} order`;
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  update(id: number, _updateOrderDto: UpdateOrderDto) {
    // TODO: Implement order update logic
    return `This action updates a #${id} order`;
  }

  remove(id: number) {
    return `This action removes a #${id} order`;
  }

  /**
   * 查询订单列表（支持多平台、时间段、周几、小时筛选）
   */
  async queryOrders(queryDto: QueryOrdersDto) {
    const {
      platform = Platform.ALL,
      startDate,
      endDate,
      dayOfWeek,
      hours,
      storeId,
      page = 1,
      pageSize = 20,
      sortBy = 'orderDate',
      sortOrder = 'desc',
    } = queryDto;

    this.logger.log(
      `查询订单 - 平台: ${platform}, 日期: ${startDate || '不限'} ~ ${endDate || '不限'}, 周几: ${dayOfWeek?.join(',') || '不限'}, 小时: ${hours?.join(',') || '不限'}, 门店: ${storeId || '不限'}`,
    );

    // 构建时间筛选条件
    const dateFilter: any = {};
    if (startDate || endDate) {
      dateFilter.orderDate = {};
      if (startDate) {
        dateFilter.orderDate.$gte = new Date(startDate);
      }
      if (endDate) {
        // 结束日期包含整天，所以设置为当天的23:59:59
        const endDateTime = new Date(endDate);
        endDateTime.setHours(23, 59, 59, 999);
        dateFilter.orderDate.$lte = endDateTime;
      }
    }

    // 构建门店筛选条件
    if (storeId) {
      dateFilter.storeId = storeId;
    }

    // 构建周几筛选条件（基于orderDate）
    // 注意：JavaScript的getDay(): 0=周日, 1=周一, ..., 6=周六
    // MongoDB的$dayOfWeek: 1=周日, 2=周一, ..., 7=周六
    // 所以需要将JavaScript的dayOfWeek转换为MongoDB的dayOfWeek: day + 1
    if (dayOfWeek && dayOfWeek.length > 0) {
      const mongoDayOfWeek = dayOfWeek.map((d) => d + 1); // 转换为MongoDB格式
      if (!dateFilter.$expr) {
        dateFilter.$expr = {};
      }
      dateFilter.$expr.$and = dateFilter.$expr.$and || [];
      dateFilter.$expr.$and.push({
        $in: [{ $dayOfWeek: '$orderDate' }, mongoDayOfWeek],
      });
    }

    // 构建小时筛选条件（基于orderDate）
    if (hours && hours.length > 0) {
      if (!dateFilter.$expr) {
        dateFilter.$expr = {};
      }
      if (!dateFilter.$expr.$and) {
        dateFilter.$expr.$and = [];
      }
      dateFilter.$expr.$and.push({
        $in: [{ $hour: '$orderDate' }, hours],
      });
    }

    // 构建排序条件
    const sort: any = {};
    sort[sortBy] = sortOrder === 'asc' ? 1 : -1;

    const skip = (page - 1) * pageSize;

    // 根据平台选择查询的集合
    const platforms =
      platform === Platform.ALL
        ? [Platform.MEITUAN, Platform.ELEME, Platform.JD]
        : [platform];

    const allOrders: any[] = [];
    const totalCounts: Record<string, number> = {};

    // 查询各个平台的订单
    for (const p of platforms) {
      let model: Model<any>;
      let platformName: string;

      switch (p) {
        case Platform.MEITUAN:
          model = this.meituanOrderModel;
          platformName = 'meituan';
          break;
        case Platform.ELEME:
          model = this.elemeOrderModel;
          platformName = 'eleme';
          break;
        case Platform.JD:
          model = this.jdOrderModel;
          platformName = 'jd';
          break;
        default:
          continue;
      }

      try {
        // 使用聚合管道进行更精确的筛选和统计
        const pipeline: any[] = [
          // 匹配基础条件（日期范围、门店）
          { $match: dateFilter },
        ];

        // 如果指定了周几或小时，使用$expr在数据库层筛选（更高效）
        // 注意：由于MongoDB的$expr已经处理了周几和小时筛选，这里不需要再次过滤

        // 添加平台标识字段
        pipeline.push({
          $addFields: {
            platform: platformName,
          },
        });

        // 排序
        pipeline.push({ $sort: sort });

        // 执行聚合查询
        const orders = await model.aggregate(pipeline).exec();

        // 由于MongoDB的$expr可能在某些版本中不够精确，在应用层再次验证周几和小时
        let filteredOrders = orders;
        if (dayOfWeek && dayOfWeek.length > 0) {
          filteredOrders = filteredOrders.filter((order) => {
            const orderDate = new Date(order.orderDate);
            const day = orderDate.getDay(); // 0=周日, 1=周一, ..., 6=周六
            return dayOfWeek.includes(day);
          });
        }

        if (hours && hours.length > 0) {
          filteredOrders = filteredOrders.filter((order) => {
            const orderDate = new Date(order.orderDate);
            const hour = orderDate.getHours();
            return hours.includes(hour);
          });
        }

        // 记录该平台的总数（筛选后）
        totalCounts[platformName] = filteredOrders.length;

        // 添加平台标识并转换为普通对象
        filteredOrders.forEach((order) => {
          allOrders.push({
            ...order,
            platform: platformName,
          });
        });
      } catch (error: any) {
        this.logger.error(`查询${platformName}订单失败: ${error.message}`);
        this.logger.error(`错误堆栈: ${error.stack}`);
        totalCounts[platformName] = 0;
      }
    }

    // 对所有订单进行排序（跨平台排序）
    allOrders.sort((a, b) => {
      const aValue = a[sortBy];
      const bValue = b[sortBy];

      // 处理null/undefined值
      if (aValue == null && bValue == null) return 0;
      if (aValue == null) return 1;
      if (bValue == null) return -1;

      if (sortOrder === 'asc') {
        return aValue > bValue ? 1 : aValue < bValue ? -1 : 0;
      } else {
        return aValue < bValue ? 1 : aValue > bValue ? -1 : 0;
      }
    });

    // 分页
    const total = allOrders.length;

    // 计算分页参数
    // skip: 跳过的记录数
    const actualSkip = Math.max(0, Math.min(skip, total));
    // 计算本页应该返回的数量（最后一页可能少于pageSize）
    const endIndex = Math.min(actualSkip + pageSize, total);
    const expectedCount = endIndex - actualSkip;

    // 分页切片：从 actualSkip 到 endIndex（不包括 endIndex）
    const paginatedOrders = allOrders.slice(actualSkip, endIndex);

    // 验证返回数量是否符合预期
    if (paginatedOrders.length !== expectedCount) {
      this.logger.warn(
        `分页数量异常 - 期望: ${expectedCount}, 实际: ${paginatedOrders.length}, skip: ${actualSkip}, endIndex: ${endIndex}, total: ${total}, pageSize: ${pageSize}`,
      );
    }

    // 确保返回的数量不超过pageSize（正常情况下应该等于expectedCount，但添加额外检查）
    const finalOrders = paginatedOrders.slice(0, pageSize);

    // 使用统一的字段转换服务格式化订单数据
    const formattedOrders = finalOrders.map((order) => {
      const platformName = order.platform || 'unknown';
      const unifiedOrder = this.orderFieldConverter.convertToUnifiedFormat(
        order,
        platformName,
      );

      // 转换为API响应格式（日期转为ISO字符串）
      return {
        ...unifiedOrder,
        orderDate:
          unifiedOrder.orderDate instanceof Date
            ? unifiedOrder.orderDate.toISOString()
            : unifiedOrder.orderDate,
        pickupTime:
          unifiedOrder.pickupTime instanceof Date
            ? unifiedOrder.pickupTime.toISOString()
            : unifiedOrder.pickupTime,
        deliveryTime:
          unifiedOrder.deliveryTime instanceof Date
            ? unifiedOrder.deliveryTime.toISOString()
            : unifiedOrder.deliveryTime,
        syncedAt:
          unifiedOrder.syncedAt instanceof Date
            ? unifiedOrder.syncedAt.toISOString()
            : unifiedOrder.syncedAt,
      };
    });

    this.logger.log(
      `订单查询完成 - 平台: ${platform}, 总数: ${total}, 分页: ${page}/${Math.ceil(total / pageSize)}, 返回数量: ${formattedOrders.length} (pageSize: ${pageSize}), 各平台数量: ${JSON.stringify(totalCounts)}`,
    );

    return {
      success: true,
      data: {
        orders: formattedOrders,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
          platformCounts: totalCounts,
        },
        filters: {
          platform,
          startDate,
          endDate,
          dayOfWeek,
          hours,
          storeId,
        },
      },
    };
  }

  /**
   * 订单统计（按周几、按小时、按日期）
   */
  async getOrderStats(statsDto: OrderStatsDto) {
    const {
      platform = Platform.ALL,
      startDate,
      endDate,
      statsType = StatsType.BY_DATE,
      storeId,
      dayOfWeek,
      hours,
    } = statsDto;

    this.logger.log(
      `订单统计 - 平台: ${platform}, 统计类型: ${statsType}, 日期: ${startDate || '不限'} ~ ${endDate || '不限'}, 周几: ${dayOfWeek?.join(',') || '不限'}, 小时: ${hours?.join(',') || '不限'}`,
    );

    // 构建时间筛选条件
    const dateFilter: any = {};
    if (startDate || endDate) {
      dateFilter.orderDate = {};
      if (startDate) {
        dateFilter.orderDate.$gte = new Date(startDate);
      }
      if (endDate) {
        const endDateTime = new Date(endDate);
        endDateTime.setHours(23, 59, 59, 999);
        dateFilter.orderDate.$lte = endDateTime;
      }
    }

    if (storeId) {
      dateFilter.storeId = storeId;
    }

    // 构建周几筛选条件（基于orderDate）
    if (dayOfWeek && dayOfWeek.length > 0) {
      const mongoDayOfWeek = dayOfWeek.map((d) => d + 1); // 转换为MongoDB格式
      if (!dateFilter.$expr) {
        dateFilter.$expr = {};
      }
      dateFilter.$expr.$and = dateFilter.$expr.$and || [];
      dateFilter.$expr.$and.push({
        $in: [{ $dayOfWeek: '$orderDate' }, mongoDayOfWeek],
      });
    }

    // 构建小时筛选条件（基于orderDate）
    if (hours && hours.length > 0) {
      if (!dateFilter.$expr) {
        dateFilter.$expr = {};
      }
      if (!dateFilter.$expr.$and) {
        dateFilter.$expr.$and = [];
      }
      dateFilter.$expr.$and.push({
        $in: [{ $hour: '$orderDate' }, hours],
      });
    }

    const platforms =
      platform === Platform.ALL
        ? [Platform.MEITUAN, Platform.ELEME, Platform.JD]
        : [platform];

    const stats: any = {};

    for (const p of platforms) {
      let model: Model<any>;
      let platformName: string;

      switch (p) {
        case Platform.MEITUAN:
          model = this.meituanOrderModel;
          platformName = 'meituan';
          break;
        case Platform.ELEME:
          model = this.elemeOrderModel;
          platformName = 'eleme';
          break;
        case Platform.JD:
          model = this.jdOrderModel;
          platformName = 'jd';
          break;
        default:
          continue;
      }

      try {
        const orders = await model.find(dateFilter).exec();

        // 应用周几和小时筛选（如果指定了，在应用层再次验证）
        let filteredOrders = orders;
        if (dayOfWeek && dayOfWeek.length > 0) {
          filteredOrders = filteredOrders.filter((order) => {
            const orderDate = new Date(order.orderDate);
            const day = orderDate.getDay(); // 0=周日, 1=周一, ..., 6=周六
            return dayOfWeek.includes(day);
          });
        }

        if (hours && hours.length > 0) {
          filteredOrders = filteredOrders.filter((order) => {
            const orderDate = new Date(order.orderDate);
            const hour = orderDate.getHours();
            return hours.includes(hour);
          });
        }

        if (statsType === StatsType.BY_DAY_OF_WEEK) {
          // 按周几统计
          const dayStats: Record<
            number,
            { count: number; amount: number; actualAmount: number }
          > = {};
          for (let i = 0; i < 7; i++) {
            dayStats[i] = { count: 0, amount: 0, actualAmount: 0 };
          }

          filteredOrders.forEach((order) => {
            const orderDate = new Date(order.orderDate);
            const day = orderDate.getDay(); // 0=周日, 1=周一, ..., 6=周六
            dayStats[day].count++;
            dayStats[day].amount += order.amount || 0;
            dayStats[day].actualAmount += order.actualAmount || 0;
          });

          stats[platformName] = {
            dayOfWeek: Object.entries(dayStats).map(([day, data]) => ({
              day: parseInt(day),
              dayName: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][
                parseInt(day)
              ],
              ...data,
            })),
          };
        } else if (statsType === StatsType.BY_HOUR) {
          // 按小时统计
          const hourStats: Record<
            number,
            { count: number; amount: number; actualAmount: number }
          > = {};
          for (let i = 0; i < 24; i++) {
            hourStats[i] = { count: 0, amount: 0, actualAmount: 0 };
          }

          filteredOrders.forEach((order) => {
            const orderDate = new Date(order.orderDate);
            const hour = orderDate.getHours();
            hourStats[hour].count++;
            hourStats[hour].amount += order.amount || 0;
            hourStats[hour].actualAmount += order.actualAmount || 0;
          });

          stats[platformName] = {
            hour: Object.entries(hourStats).map(([hour, data]) => ({
              hour: parseInt(hour),
              ...data,
            })),
          };
        } else {
          // 按日期统计
          const dateStats: Record<
            string,
            { count: number; amount: number; actualAmount: number }
          > = {};

          filteredOrders.forEach((order) => {
            const orderDate = new Date(order.orderDate);
            const dateStr = orderDate.toISOString().split('T')[0]; // YYYY-MM-DD
            if (!dateStats[dateStr]) {
              dateStats[dateStr] = { count: 0, amount: 0, actualAmount: 0 };
            }
            dateStats[dateStr].count++;
            dateStats[dateStr].amount += order.amount || 0;
            dateStats[dateStr].actualAmount += order.actualAmount || 0;
          });

          stats[platformName] = {
            date: Object.entries(dateStats)
              .map(([date, data]) => ({
                date,
                ...data,
              }))
              .sort((a, b) => a.date.localeCompare(b.date)),
          };
        }
      } catch (error: any) {
        this.logger.error(`统计${platformName}订单失败: ${error.message}`);
      }
    }

    return {
      success: true,
      data: {
        statsType,
        stats,
        summary: this.calculateSummary(stats),
      },
    };
  }

  /**
   * 计算统计摘要
   */
  private calculateSummary(stats: any) {
    const summary: any = {
      totalCount: 0,
      totalAmount: 0,
      totalActualAmount: 0,
      platformCounts: {},
    };

    Object.entries(stats).forEach(([platform, data]: [string, any]) => {
      let platformCount = 0;
      let platformAmount = 0;
      let platformActualAmount = 0;

      if (data.dayOfWeek) {
        data.dayOfWeek.forEach((item: any) => {
          platformCount += item.count;
          platformAmount += item.amount;
          platformActualAmount += item.actualAmount;
        });
      } else if (data.hour) {
        data.hour.forEach((item: any) => {
          platformCount += item.count;
          platformAmount += item.amount;
          platformActualAmount += item.actualAmount;
        });
      } else if (data.date) {
        data.date.forEach((item: any) => {
          platformCount += item.count;
          platformAmount += item.amount;
          platformActualAmount += item.actualAmount;
        });
      }

      summary.platformCounts[platform] = {
        count: platformCount,
        amount: platformAmount,
        actualAmount: platformActualAmount,
      };

      summary.totalCount += platformCount;
      summary.totalAmount += platformAmount;
      summary.totalActualAmount += platformActualAmount;
    });

    return summary;
  }

  /**
   * 获取订单详情
   * @param orderId 订单ID
   * @param platform 平台（meituan | eleme | jd）
   */
  async getOrderDetail(orderId: string, platform: string) {
    this.logger.log(
      `获取订单详情 - orderId: ${orderId}, platform: ${platform}`,
    );

    if (!orderId) {
      return {
        success: false,
        message: '订单ID不能为空',
      };
    }

    if (!platform) {
      return {
        success: false,
        message: '平台参数不能为空',
      };
    }

    let model: Model<any>;
    let platformName: string;

    switch (platform) {
      case 'meituan':
        model = this.meituanOrderModel;
        platformName = 'meituan';
        break;
      case 'eleme':
        model = this.elemeOrderModel;
        platformName = 'eleme';
        break;
      case 'jd':
        model = this.jdOrderModel;
        platformName = 'jd';
        break;
      default:
        return {
          success: false,
          message: `不支持的平台: ${platform}，支持的平台：meituan, eleme, jd`,
        };
    }

    try {
      const order = await model.findOne({ orderId }).exec();

      if (!order) {
        return {
          success: false,
          message: `订单不存在：orderId=${orderId}, platform=${platform}`,
        };
      }

      // 转换为普通对象
      const orderObj = order.toObject ? order.toObject() : order;

      // 使用字段转换服务转换为统一格式
      const unifiedOrder = this.orderFieldConverter.convertToUnifiedFormat(
        orderObj,
        platformName,
      );

      // 格式化日期字段为ISO字符串
      const formattedOrder = {
        ...unifiedOrder,
        orderDate:
          unifiedOrder.orderDate instanceof Date
            ? unifiedOrder.orderDate.toISOString()
            : unifiedOrder.orderDate,
        pickupTime:
          unifiedOrder.pickupTime instanceof Date
            ? unifiedOrder.pickupTime.toISOString()
            : unifiedOrder.pickupTime,
        deliveryTime:
          unifiedOrder.deliveryTime instanceof Date
            ? unifiedOrder.deliveryTime.toISOString()
            : unifiedOrder.deliveryTime,
        syncedAt:
          unifiedOrder.syncedAt instanceof Date
            ? unifiedOrder.syncedAt.toISOString()
            : unifiedOrder.syncedAt,
      };

      // 返回统一格式 + 完整原始数据
      return {
        success: true,
        data: {
          ...formattedOrder,
          // 包含完整的原始数据，方便前端查看详细信息
          rawOrderData: orderObj.orderData || orderObj,
        },
      };
    } catch (error: any) {
      this.logger.error(`获取订单详情失败: ${error.message}`, error.stack);
      return {
        success: false,
        message: `获取订单详情失败: ${error.message}`,
      };
    }
  }
}
