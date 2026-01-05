import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { QueryOrdersDto, Platform } from './dto/query-orders.dto';
import { OrderStatsDto, StatsType } from './dto/order-stats.dto';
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
    const platforms = platform === Platform.ALL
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
    const paginatedOrders = allOrders.slice(skip, skip + pageSize);
    
    // 格式化订单数据，只返回需要的字段
    const formattedOrders = paginatedOrders.map((order) =>
      this.formatOrderForList(order),
    );
    
    this.logger.log(
      `订单查询完成 - 平台: ${platform}, 总数: ${total}, 分页: ${page}/${Math.ceil(total / pageSize)}, 各平台数量: ${JSON.stringify(totalCounts)}`,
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
   * 格式化订单数据，只返回列表需要的字段
   * 返回字段：平台名称、订单编号、下单时间、商品、送达时间、支付金额、预计收入、商品优惠后金额、配送金额、订单状态
   */
  private formatOrderForList(order: any): any {
    const platform = order.platform || 'unknown';
    const orderData = order.orderData || {};

    // 提取订单编号
    const orderNo = this.extractOrderNo(order, platform);

    // 提取商品信息
    const products = this.extractProducts(order, platform);

    // 提取下单时间
    const orderTime = order.orderDate || order.createTime || null;

    // 提取送达时间
    const deliveryTime = this.extractDeliveryTime(order, platform);

    // 支付金额
    const paymentAmount = order.actualAmount || 0;

    // 预计收入（从 estimatedAmount 字段提取）
    const expectedIncome = this.extractEstimatedAmount(order, platform);

    // 商品优惠后金额
    const discountedAmount = this.extractDiscountedAmount(order, platform);

    // 配送金额
    const deliveryFee = this.extractDeliveryFee(order, platform);

    // 订单状态
    const status = order.status || '未知';

    return {
      platform: this.getPlatformName(platform),
      orderNo,
      orderTime: orderTime ? new Date(orderTime).toISOString() : null,
      products,
      deliveryTime: deliveryTime ? new Date(deliveryTime).toISOString() : null,
      paymentAmount,
      expectedIncome,
      discountedAmount,
      deliveryFee,
      status,
    };
  }

  /**
   * 提取商品信息
   */
  private extractProducts(order: any, platform: string): string {
    const orderData = order.orderData || {};

    try {
      if (platform === 'eleme') {
        // 饿了么：orderData.foodInfo.groups[].items[]
        const foodInfo = orderData.foodInfo;
        if (foodInfo && foodInfo.groups) {
          const items: string[] = [];
          foodInfo.groups.forEach((group: any) => {
            if (group.items && Array.isArray(group.items)) {
              group.items.forEach((item: any) => {
                const name = item.name || '未知商品';
                const quantity = item.quantity || 1;
                items.push(`${name} x${quantity}`);
              });
            }
          });
          return items.join('; ') || '无商品信息';
        }
      } else if (platform === 'meituan') {
        // 美团：orderData.orderInfo 或 orderData.commonInfo
        const orderInfo = orderData.orderInfo || {};
        const commonInfo = orderData.commonInfo || {};
        
        // 尝试从不同位置提取商品信息
        const detail = orderInfo.detail || commonInfo.detail || {};
        const foodList = detail.foodList || detail.foods || [];
        
        if (foodList.length > 0) {
          const items = foodList.map((food: any) => {
            const name = food.name || food.foodName || '未知商品';
            const quantity = food.quantity || food.count || 1;
            return `${name} x${quantity}`;
          });
          return items.join('; ') || '无商品信息';
        }
      } else if (platform === 'jd') {
        // 京东：orderData 中可能有商品信息
        const basicVo = orderData.basicVo || order.basicVo || {};
        // 京东订单的商品信息可能在 orderData 的其他字段中
        // 如果找不到，返回订单编号
        if (basicVo.orderNo) {
          return `订单号: ${basicVo.orderNo}`;
        }
      }
    } catch (error: any) {
      this.logger.warn(`提取商品信息失败: ${error.message}`);
    }

    return '无商品信息';
  }

  /**
   * 提取送达时间
   */
  private extractDeliveryTime(order: any, platform: string): Date | null {
    const orderData = order.orderData || {};

    try {
      if (platform === 'eleme') {
        // 饿了么：orderData.finishTime
        if (orderData.finishTime) {
          return new Date(orderData.finishTime);
        }
      } else if (platform === 'meituan') {
        // 美团：orderData.orderInfo.finishTime 或 commonInfo.finishTime
        const orderInfo = orderData.orderInfo || {};
        const commonInfo = orderData.commonInfo || {};
        const finishTime = orderInfo.finishTime || commonInfo.finishTime;
        if (finishTime) {
          return new Date(finishTime);
        }
      } else if (platform === 'jd') {
        // 京东：order.finishTime 或 orderData.basicVo.finishTime
        if (order.finishTime) {
          return new Date(order.finishTime);
        }
        const basicVo = orderData.basicVo || order.basicVo || {};
        if (basicVo.finishTime) {
          return new Date(basicVo.finishTime);
        }
      }
    } catch (error: any) {
      this.logger.warn(`提取送达时间失败: ${error.message}`);
    }

    return null;
  }

  /**
   * 提取订单编号
   */
  private extractOrderNo(order: any, platform: string): string {
    const orderData = order.orderData || {};

    try {
      if (platform === 'eleme') {
        // 饿了么：orderData.orderSn
        if (orderData.orderSn) {
          return orderData.orderSn.toString();
        }
      } else if (platform === 'meituan') {
        // 美团：orderData.orderInfo 或 commonInfo 中可能有订单编号
        const orderInfo = orderData.orderInfo || {};
        const commonInfo = orderData.commonInfo || {};
        const orderNo =
          orderInfo.orderNo ||
          orderInfo.order_id_view ||
          commonInfo.wm_order_id_view ||
          commonInfo.orderIdView;
        if (orderNo) {
          return orderNo.toString();
        }
      } else if (platform === 'jd') {
        // 京东：order.orderNo 或 orderData.basicVo.orderNo
        if (order.orderNo) {
          return order.orderNo.toString();
        }
        const basicVo = orderData.basicVo || order.basicVo || {};
        if (basicVo.orderNo) {
          return basicVo.orderNo.toString();
        }
      }
    } catch (error: any) {
      this.logger.warn(`提取订单编号失败: ${error.message}`);
    }

    // 如果找不到订单编号，使用订单ID
    return order.orderId?.toString() || '';
  }

  /**
   * 提取预计收入（从 estimatedAmount 字段）
   */
  private extractEstimatedAmount(order: any, platform: string): number {
    const orderData = order.orderData || {};

    try {
      // 首先尝试从 orderData 中查找 estimatedAmount 字段
      if (orderData.estimatedAmount !== undefined && orderData.estimatedAmount !== null) {
        return parseFloat(orderData.estimatedAmount.toString()) || 0;
      }

      // 饿了么：从 settlementInfo.expectedIncomeInfo.total 提取
      if (platform === 'eleme') {
        const settlementInfo = orderData.settlementInfo;
        if (settlementInfo && settlementInfo.expectedIncomeInfo) {
          const total = settlementInfo.expectedIncomeInfo.total;
          if (total !== undefined && total !== null) {
            return parseFloat(total.toString()) || 0;
          }
        }
      }

      // 其他平台使用 actualAmount 作为预计收入
      return order.actualAmount || 0;
    } catch (error: any) {
      this.logger.warn(`提取预计收入失败: ${error.message}`);
      return order.actualAmount || 0;
    }
  }

  /**
   * 提取商品优惠后金额
   */
  private extractDiscountedAmount(order: any, platform: string): number {
    const orderData = order.orderData || {};

    try {
      if (platform === 'eleme') {
        // 饿了么：orderData.settlementInfo.subTotalFeeInfo.total
        const settlementInfo = orderData.settlementInfo;
        if (settlementInfo && settlementInfo.subTotalFeeInfo) {
          const total = settlementInfo.subTotalFeeInfo.total;
          if (total !== undefined && total !== null) {
            return parseFloat(total.toString()) || 0;
          }
        }
      } else if (platform === 'meituan') {
        // 美团：从 orderData.orderInfo.chargeInfo 中提取
        const orderInfo = orderData.orderInfo || {};
        const chargeInfo = orderInfo.chargeInfo || {};
        const fixedSettlementInfo = chargeInfo.fixedSettlementInfo || {};
        const settleAmount =
          fixedSettlementInfo.settleAmount ||
          fixedSettlementInfo.orderSettleAmount;
        if (settleAmount !== undefined && settleAmount !== null) {
          return parseFloat(settleAmount.toString()) || 0;
        }
      } else if (platform === 'jd') {
        // 京东：从 orderData.chargeInfo 或 basicVo 中提取
        const chargeInfo = orderData.chargeInfo || order.chargeInfo || {};
        const basicVo = orderData.basicVo || order.basicVo || {};
        const amount = chargeInfo.orderAmount || basicVo.orderAmount;
        if (amount !== undefined && amount !== null) {
          return parseFloat(amount.toString()) || 0;
        }
      }

      // 如果找不到，使用 amount 字段
      return order.amount || 0;
    } catch (error: any) {
      this.logger.warn(`提取商品优惠后金额失败: ${error.message}`);
      return order.amount || 0;
    }
  }

  /**
   * 提取配送金额
   */
  private extractDeliveryFee(order: any, platform: string): number {
    const orderData = order.orderData || {};

    try {
      if (platform === 'eleme') {
        // 饿了么：orderData.foodInfo.deliveryFee 或 settlementInfo.shopDeliveryFeeInfo.total
        const foodInfo = orderData.foodInfo;
        if (foodInfo && foodInfo.deliveryFee !== undefined) {
          return parseFloat(foodInfo.deliveryFee.toString()) || 0;
        }
        const settlementInfo = orderData.settlementInfo;
        if (settlementInfo && settlementInfo.shopDeliveryFeeInfo) {
          const total = settlementInfo.shopDeliveryFeeInfo.total;
          if (total !== undefined && total !== null) {
            return parseFloat(total.toString()) || 0;
          }
        }
      } else if (platform === 'meituan') {
        // 美团：从 orderData.orderInfo.chargeInfo 中提取配送费
        const orderInfo = orderData.orderInfo || {};
        const chargeInfo = orderInfo.chargeInfo || {};
        const deliveryFee = chargeInfo.deliveryFee || chargeInfo.delivery_fee;
        if (deliveryFee !== undefined && deliveryFee !== null) {
          return parseFloat(deliveryFee.toString()) || 0;
        }
      } else if (platform === 'jd') {
        // 京东：从 orderData.chargeInfo 中提取配送费
        const chargeInfo = orderData.chargeInfo || order.chargeInfo || {};
        const deliveryFee = chargeInfo.deliveryFee || chargeInfo.delivery_fee;
        if (deliveryFee !== undefined && deliveryFee !== null) {
          return parseFloat(deliveryFee.toString()) || 0;
        }
      }
    } catch (error: any) {
      this.logger.warn(`提取配送金额失败: ${error.message}`);
    }

    return 0;
  }

  /**
   * 获取平台中文名称
   */
  private getPlatformName(platform: string): string {
    const platformMap: Record<string, string> = {
      meituan: '美团',
      eleme: '饿了么',
      jd: '京东',
    };
    return platformMap[platform] || platform;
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

    const platforms = platform === Platform.ALL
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
          const dayStats: Record<number, { count: number; amount: number; actualAmount: number }> = {};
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
              dayName: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][parseInt(day)],
              ...data,
            })),
          };
        } else if (statsType === StatsType.BY_HOUR) {
          // 按小时统计
          const hourStats: Record<number, { count: number; amount: number; actualAmount: number }> = {};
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
          const dateStats: Record<string, { count: number; amount: number; actualAmount: number }> = {};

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
}
