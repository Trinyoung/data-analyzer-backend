import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  UnifiedOrder,
  UnifiedOrderDocument,
} from '../schemas/unified-order.schema';
import { MeituanOrderConverter } from '../converters/meituan.converter';
import { ElemeOrderConverter } from '../converters/eleme.converter';
import { JdOrderConverter } from '../converters/jd.converter';

/**
 * 统一订单同步服务
 * 从各平台同步订单数据并转换为统一格式
 */
@Injectable()
export class UnifiedOrderSyncService {
  private readonly logger = new Logger(UnifiedOrderSyncService.name);

  constructor(
    @InjectModel(UnifiedOrder.name)
    private unifiedOrderModel: Model<UnifiedOrderDocument>,
  ) { }

  /**
   * 保存统一格式的订单
   * @param orderData 统一格式的订单数据
   * @returns 保存的订单文档
   */
  async saveUnifiedOrder(
    orderData: Partial<UnifiedOrder>,
  ): Promise<UnifiedOrderDocument> {
    try {
      // 确保 syncedAt 是最新的
      const dataToSave = {
        ...orderData,
        syncedAt: new Date(),
      };

      // 先检查订单是否已存在
      const existing = await this.unifiedOrderModel
        .findOne({
          unifiedOrderId: orderData.unifiedOrderId,
        })
        .select('_id')
        .lean()
        .exec();

      // 使用 findOneAndUpdate 实现完全覆盖（upsert: true 表示不存在则创建）
      const savedOrder = await this.unifiedOrderModel
        .findOneAndUpdate(
          { unifiedOrderId: orderData.unifiedOrderId },
          { $set: dataToSave }, // 完全替换所有字段，新订单覆盖旧订单
          {
            upsert: true, // 不存在则创建
            new: true, // 返回更新后的文档
            runValidators: true, // 运行验证
          },
        )
        .exec();

      if (savedOrder) {
        const action = existing ? '更新' : '创建';
        this.logger.log(
          `✓ 订单已${action}: ${orderData.unifiedOrderId} (平台: ${orderData.platform}, 金额: ${orderData.expectedIncome})`,
        );
      }

      return savedOrder;
    } catch (error: any) {
      this.logger.error(
        `保存订单失败: ${orderData.unifiedOrderId} - ${error.message}`,
      );
      throw error;
    }
  }

  /**
   * 批量保存统一格式的订单
   * 如果订单已存在，新订单数据会完全覆盖旧订单数据
   * 按照平台和日期分组，按下单时间排序并分配当日序号
   * @param orders 统一格式的订单数据数组
   * @returns 保存结果统计
   */
  async saveBatchUnifiedOrders(orders: Partial<UnifiedOrder>[]): Promise<{
    total: number;
    saved: number;
    updated: number;
    failed: number;
    errors: string[];
  }> {
    const result = {
      total: orders.length,
      saved: 0,
      updated: 0,
      failed: 0,
      errors: [] as string[],
    };

    if (orders.length === 0) {
      return result;
    }

    // 按照平台和日期分组，按下单时间排序并分配序号
    const ordersWithSeq = await this.assignDaySequence(orders);

    const now = new Date();

    for (const order of ordersWithSeq) {
      try {
        // 确保 syncedAt 是最新的
        const dataToSave = {
          ...order,
          syncedAt: now,
        };

        // 检查订单是否已存在
        const existing = await this.unifiedOrderModel
          .findOne({
            unifiedOrderId: order.unifiedOrderId,
          })
          .select('_id createdAt')
          .lean()
          .exec();

        // 使用 findOneAndUpdate 实现完全覆盖
        await this.unifiedOrderModel
          .findOneAndUpdate(
            { unifiedOrderId: order.unifiedOrderId },
            { $set: dataToSave }, // 完全替换所有字段，新订单覆盖旧订单
            {
              upsert: true, // 不存在则创建
              runValidators: true, // 运行验证
            },
          )
          .exec();

        // 判断是新增还是更新
        if (existing) {
          result.updated++;
        } else {
          result.saved++;
        }
      } catch (error: any) {
        result.failed++;
        result.errors.push(`${order.unifiedOrderId}: ${error.message}`);
        this.logger.error(
          `保存订单失败: ${order.unifiedOrderId} - ${error.message}`,
        );
      }
    }

    this.logger.log(
      `批量保存完成 - 总数: ${result.total}, 新增: ${result.saved}, 更新: ${result.updated}, 失败: ${result.failed}`,
    );

    // 打印错误详情
    if (result.errors.length > 0) {
      this.logger.error(`保存失败的订单详情：`);
      result.errors.forEach((error, index) => {
        this.logger.error(`  ${index + 1}. ${error}`);
      });
    }

    return result;
  }

  /**
   * 按照平台和日期分组，按下单时间排序并分配当日序号
   * 每天从1开始编号，时间越早序号越小
   * @param orders 订单数组
   * @returns 带序号的订单数组
   */
  private async assignDaySequence(
    orders: Partial<UnifiedOrder>[],
  ): Promise<Partial<UnifiedOrder>[]> {
    if (orders.length === 0) {
      return orders;
    }

    // 按照平台和日期分组
    const groupedOrders = new Map<string, Partial<UnifiedOrder>[]>();

    for (const order of orders) {
      if (!order.platform || !order.orderTime) {
        continue;
      }

      // 获取日期字符串（YYYY-MM-DD），使用中国时区
      const orderDate = new Date(order.orderTime);
      const year = orderDate.getFullYear();
      const month = String(orderDate.getMonth() + 1).padStart(2, '0');
      const day = String(orderDate.getDate()).padStart(2, '0');
      const dateStr = `${year}-${month}-${day}`;

      // 分组键：平台-日期
      const groupKey = `${order.platform}-${dateStr}`;

      if (!groupedOrders.has(groupKey)) {
        groupedOrders.set(groupKey, []);
      }

      groupedOrders.get(groupKey)!.push(order);
    }

    // 对每个分组内的订单按下单时间排序，并分配序号
    const result: Partial<UnifiedOrder>[] = [];

    for (const [groupKey, groupOrders] of groupedOrders.entries()) {
      // 按下单时间升序排序（时间越早，序号越小）
      const sortedOrders = groupOrders.sort((a, b) => {
        const timeA = a.orderTime ? new Date(a.orderTime).getTime() : 0;
        const timeB = b.orderTime ? new Date(b.orderTime).getTime() : 0;
        return timeA - timeB;
      });

      // 查询数据库中该平台该日期已存在的订单，获取最大序号
      const [platform, dateStr] = groupKey.split('-');
      const startOfDay = new Date(`${dateStr}T00:00:00.000Z`);
      const endOfDay = new Date(`${dateStr}T23:59:59.999Z`);

      const existingOrders = await this.unifiedOrderModel
        .find({
          platform,
          orderTime: {
            $gte: startOfDay,
            $lte: endOfDay,
          },
        })
        .select('orderTime daySeq')
        .sort({ orderTime: 1 })
        .lean()
        .exec();

      // 合并已有订单和待同步订单，重新排序并分配序号
      const existingOrderItems = existingOrders.map((o) => ({
        orderTime: o.orderTime,
        daySeq: o.daySeq,
        isExisting: true as const,
      }));

      const newOrderItems = sortedOrders.map((o) => ({
        orderTime: o.orderTime!,
        order: o,
        isExisting: false as const,
      }));

      const allOrders = [...existingOrderItems, ...newOrderItems].sort(
        (a, b) => {
          const timeA = a.orderTime ? new Date(a.orderTime).getTime() : 0;
          const timeB = b.orderTime ? new Date(b.orderTime).getTime() : 0;
          return timeA - timeB;
        },
      );

      // 重新分配所有订单的序号（从1开始）
      allOrders.forEach((item, index) => {
        const newSeq = index + 1;
        if (item.isExisting) {
          // 更新已有订单的序号（如果变化了）
          const existingItem = item as {
            orderTime: Date;
            daySeq?: number;
            isExisting: true;
          };
          if (existingItem.daySeq !== newSeq) {
            this.unifiedOrderModel
              .updateMany(
                {
                  platform,
                  orderTime: existingItem.orderTime,
                },
                { $set: { daySeq: newSeq } },
              )
              .exec()
              .catch((err) => {
                this.logger.warn(`更新订单序号失败: ${err.message}`);
              });
          }
        } else {
          // 为新订单分配序号
          const newItem = item as {
            orderTime: Date;
            order: Partial<UnifiedOrder>;
            isExisting: false;
          };
          newItem.order.daySeq = newSeq;
          result.push(newItem.order);
        }
      });

      this.logger.debug(
        `分组 ${groupKey}: 已有 ${existingOrders.length} 条，新增 ${sortedOrders.length} 条，共 ${allOrders.length} 条订单`,
      );
    }

    return result;
  }

  /**
   * 从美团订单数据同步
   * @param meituanOrders 美团原始订单数据数组
   * @param syncConfigId 同步配置ID
   * @returns 同步结果
   */
  async syncFromMeituan(meituanOrders: any[], syncConfigId?: string) {
    this.logger.log(`开始同步美团订单 - 数量: ${meituanOrders.length}`);

    const unifiedOrders = MeituanOrderConverter.convertBatch(
      meituanOrders,
      syncConfigId,
    );
    const result = await this.saveBatchUnifiedOrders(unifiedOrders);

    this.logger.log(
      `美团订单同步完成 - 新增: ${result.saved}, 更新: ${result.updated}, 失败: ${result.failed}`,
    );

    return result;
  }

  /**
   * 从饿了么订单数据同步
   * @param elemeOrders 饿了么原始订单数据数组
   * @param syncConfigId 同步配置ID
   * @returns 同步结果
   */
  async syncFromEleme(elemeOrders: any[], syncConfigId?: string) {
    this.logger.log(`开始同步饿了么订单 - 数量: ${elemeOrders.length}`);

    const unifiedOrders = ElemeOrderConverter.convertBatch(
      elemeOrders,
      syncConfigId,
    );
    const result = await this.saveBatchUnifiedOrders(unifiedOrders);

    this.logger.log(
      `饿了么订单同步完成 - 新增: ${result.saved}, 更新: ${result.updated}, 失败: ${result.failed}`,
    );

    return result;
  }

  /**
   * 从京东订单数据同步
   * @param jdOrders 京东原始订单数据数组
   * @param syncConfigId 同步配置ID
   * @returns 同步结果
   */
  async syncFromJd(jdOrders: any[], syncConfigId?: string) {
    this.logger.log(`开始同步京东订单 - 数量: ${jdOrders.length}`);

    const unifiedOrders = JdOrderConverter.convertBatch(jdOrders, syncConfigId);
    const result = await this.saveBatchUnifiedOrders(unifiedOrders);

    this.logger.log(
      `京东订单同步完成 - 新增: ${result.saved}, 更新: ${result.updated}, 失败: ${result.failed}`,
    );

    return result;
  }

  /**
   * 上传已格式好的统一订单列表（前端完成格式化后上传，避免大 payload）
   * @param orders 已为统一格式的订单数组（Partial<UnifiedOrder>[]）
   * @returns 保存结果统计
   */
  async uploadUnifiedOrderList(
    orders: Partial<UnifiedOrder>[],
  ): Promise<{ total: number; saved: number; updated: number; failed: number; errors: string[] }> {
    if (!Array.isArray(orders) || orders.length === 0) {
      this.logger.log('上传订单列表为空，跳过');
      return { total: 0, saved: 0, updated: 0, failed: 0, errors: [] };
    }

    this.logger.log(`上传统一订单列表 - 数量: ${orders.length} 条`);
    return this.saveBatchUnifiedOrders(orders);
  }

  /**
   * 查询统一订单
   * @param query 查询条件
   * @returns 订单列表
   */
  async findOrders(query: {
    platform?: string;
    storeId?: string;
    startDate?: Date;
    endDate?: Date;
    limit?: number;
  }): Promise<UnifiedOrderDocument[]> {
    const filter: any = {};

    if (query.platform) {
      filter.platform = query.platform;
    }

    if (query.storeId) {
      filter.storeId = query.storeId;
    }

    if (query.startDate || query.endDate) {
      filter.orderTime = {};
      if (query.startDate) {
        filter.orderTime.$gte = query.startDate;
      }
      if (query.endDate) {
        filter.orderTime.$lte = query.endDate;
      }
    }

    return this.unifiedOrderModel
      .find(filter)
      .sort({ orderTime: -1 })
      .limit(query.limit || 100)
      .exec();
  }

  /**
   * 获取订单统计
   * @param query 查询条件
   * @returns 统计结果
   */
  async getStatistics(query: {
    platform?: string;
    storeId?: string;
    startDate?: Date;
    endDate?: Date;
  }): Promise<{
    totalOrders: number;
    totalIncome: number;
    totalCustomerPaid: number;
    totalOrderAmount: number;
    totalDiscountAmount: number;
    totalPlatformFee: number;
    avgCustomerPaid: number;
    platformStats: any[];
  }> {
    const filter: any = {};

    if (query.platform) {
      filter.platform = query.platform;
    }

    if (query.storeId) {
      filter.storeId = query.storeId;
    }

    if (query.startDate || query.endDate) {
      filter.orderTime = {};
      if (query.startDate) {
        filter.orderTime.$gte = query.startDate;
      }
      if (query.endDate) {
        filter.orderTime.$lte = query.endDate;
      }
    }

    // 聚合统计
    const stats = await this.unifiedOrderModel
      .aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            totalIncome: { $sum: '$expectedIncome' },
            totalCustomerPaid: { $sum: '$customerPaid' },
            totalOrderAmount: { $sum: '$orderAmount' },
            totalDiscountAmount: { $sum: '$discountAmount' },
          },
        },
      ])
      .exec();

    // 按平台统计
    const platformStats = await this.unifiedOrderModel
      .aggregate([
        { $match: filter },
        {
          $group: {
            _id: '$platform',
            orderCount: { $sum: 1 },
            totalIncome: { $sum: '$expectedIncome' },
            avgIncome: { $avg: '$expectedIncome' },
          },
        },
      ])
      .exec();

    const result = stats[0] || {
      totalOrders: 0,
      totalIncome: 0,
      totalCustomerPaid: 0,
      totalOrderAmount: 0,
      totalDiscountAmount: 0,
    };

    // 计算平台抽成（顾客实付 - 预计收入）
    const totalPlatformFee = result.totalCustomerPaid - result.totalIncome;

    return {
      totalOrders: result.totalOrders,
      totalIncome: result.totalIncome,
      totalCustomerPaid: result.totalCustomerPaid,
      totalOrderAmount: result.totalOrderAmount || 0,
      totalDiscountAmount: result.totalDiscountAmount || 0,
      totalPlatformFee, // 平台抽成（佣金+配送费等）
      avgCustomerPaid:
        result.totalOrders > 0
          ? result.totalCustomerPaid / result.totalOrders
          : 0,
      platformStats: platformStats.map((stat) => ({
        platform: stat._id,
        orderCount: stat.orderCount,
        totalIncome: stat.totalIncome,
        avgIncome: stat.avgIncome,
      })),
    };
  }

  /**
   * 删除指定日期范围的订单
   * @param platform 平台
   * @param startDate 开始日期
   * @param endDate 结束日期
   * @returns 删除数量
   */
  async deleteOrdersByDateRange(
    platform: string,
    startDate: Date,
    endDate: Date,
  ): Promise<number> {
    const result = await this.unifiedOrderModel
      .deleteMany({
        platform,
        orderTime: {
          $gte: startDate,
          $lte: endDate,
        },
      })
      .exec();

    this.logger.log(
      `删除 ${platform} 订单 ${result.deletedCount} 条 (${startDate.toISOString().split('T')[0]} - ${endDate.toISOString().split('T')[0]})`,
    );

    return result.deletedCount;
  }

  /**
   * 按周几统计订单
   * @param query 查询条件
   * @returns 按周几统计的结果
   */
  async getDayOfWeekStats(query: {
    platform?: string;
    storeId?: string;
    startDate?: Date;
    endDate?: Date;
  }): Promise<{
    statsType: string;
    stats: Record<string, any>;
    summary: any;
  }> {
    const filter: any = {};

    if (query.platform) {
      filter.platform = query.platform;
    }

    if (query.storeId) {
      filter.storeId = query.storeId;
    }

    if (query.startDate || query.endDate) {
      filter.orderTime = {};
      if (query.startDate) {
        filter.orderTime.$gte = query.startDate;
      }
      if (query.endDate) {
        const endDateTime = new Date(query.endDate);
        endDateTime.setHours(23, 59, 59, 999);
        filter.orderTime.$lte = endDateTime;
      }
    }

    // 按平台和周几分组统计
    // 注意：MongoDB 的 $dayOfWeek 默认返回 UTC 时间的周几
    // 需要转换为中国时区（UTC+8），使用 timezone 参数
    const platformStats = await this.unifiedOrderModel
      .aggregate([
        { $match: filter },
        {
          $addFields: {
            // 转换为中国时区（UTC+8）的周几
            // MongoDB $dayOfWeek: 1=周日, 2=周一, ..., 7=周六
            chinaDayOfWeek: {
              $dayOfWeek: {
                date: '$orderTime',
                timezone: '+08:00', // 中国时区
              },
            },
          },
        },
        {
          $group: {
            _id: {
              platform: '$platform',
              dayOfWeek: '$chinaDayOfWeek', // 中国时区的周几（1=周日, 2=周一, ..., 7=周六）
            },
            count: { $sum: 1 },
            amount: { $sum: { $ifNull: ['$orderAmount', 0] } },
            actualAmount: { $sum: { $ifNull: ['$expectedIncome', 0] } },
          },
        },
        { $sort: { '_id.platform': 1, '_id.dayOfWeek': 1 } },
      ])
      .exec();

    // 初始化结果结构
    const stats: Record<string, any> = {};
    const platforms = query.platform
      ? [query.platform]
      : ['meituan', 'eleme', 'jd'];

    for (const platform of platforms) {
      const dayStats: any[] = [];
      // 初始化7天（0=周日, 1=周一, ..., 6=周六）
      for (let i = 0; i < 7; i++) {
        dayStats.push({
          day: i,
          dayName: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][i],
          count: 0,
          amount: 0,
          actualAmount: 0,
        });
      }

      // 填充统计数据
      platformStats
        .filter((s) => s._id.platform === platform)
        .forEach((stat) => {
          // MongoDB dayOfWeek: 1=周日, 2=周一, ..., 7=周六
          // 转换为 JavaScript: 0=周日, 1=周一, ..., 6=周六
          const jsDayOfWeek =
            stat._id.dayOfWeek === 1 ? 0 : stat._id.dayOfWeek - 1;
          dayStats[jsDayOfWeek].count = stat.count;
          dayStats[jsDayOfWeek].amount = stat.amount;
          dayStats[jsDayOfWeek].actualAmount = stat.actualAmount;
        });

      stats[platform] = { dayOfWeek: dayStats };
    }

    // 计算汇总
    const summary = this.calculateSummary(stats, filter);

    return {
      statsType: 'dayOfWeek',
      stats,
      summary,
    };
  }

  /**
   * 按小时统计订单
   * @param query 查询条件
   * @returns 按小时统计的结果
   */
  async getHourStats(query: {
    platform?: string;
    storeId?: string;
    startDate?: Date;
    endDate?: Date;
  }): Promise<{
    statsType: string;
    stats: Record<string, any>;
    summary: any;
  }> {
    const filter: any = {};

    if (query.platform) {
      filter.platform = query.platform;
    }

    if (query.storeId) {
      filter.storeId = query.storeId;
    }

    if (query.startDate || query.endDate) {
      filter.orderTime = {};
      if (query.startDate) {
        filter.orderTime.$gte = query.startDate;
      }
      if (query.endDate) {
        const endDateTime = new Date(query.endDate);
        endDateTime.setHours(23, 59, 59, 999);
        filter.orderTime.$lte = endDateTime;
      }
    }

    // 按平台和小时分组统计
    // 注意：MongoDB 的 $hour 返回 UTC 时间的小时数
    // 需要转换为中国时区（UTC+8），使用 $dateToString 和时区参数
    const platformStats = await this.unifiedOrderModel
      .aggregate([
        { $match: filter },
        {
          $addFields: {
            // 转换为中国时区（UTC+8）的小时数
            chinaHour: {
              $toInt: {
                $substr: [
                  {
                    $dateToString: {
                      date: '$orderTime',
                      timezone: '+08:00', // 中国时区
                      format: '%H',
                    },
                  },
                  0,
                  2,
                ],
              },
            },
          },
        },
        {
          $group: {
            _id: {
              platform: '$platform',
              hour: '$chinaHour', // 中国时区的小时数（0-23）
            },
            count: { $sum: 1 },
            amount: { $sum: { $ifNull: ['$orderAmount', 0] } },
            actualAmount: { $sum: { $ifNull: ['$customerPaid', 0] } },
          },
        },
        { $sort: { '_id.platform': 1, '_id.hour': 1 } },
      ])
      .exec();

    // 初始化结果结构
    const stats: Record<string, any> = {};
    const platforms = query.platform
      ? [query.platform]
      : ['meituan', 'eleme', 'jd'];

    for (const platform of platforms) {
      const hourStats: any[] = [];
      // 初始化24小时（0-23）
      for (let i = 0; i < 24; i++) {
        hourStats.push({
          hour: i,
          count: 0,
          amount: 0,
          actualAmount: 0,
        });
      }

      // 填充统计数据
      platformStats
        .filter((s) => s._id.platform === platform)
        .forEach((stat) => {
          hourStats[stat._id.hour].count = stat.count;
          hourStats[stat._id.hour].amount = stat.amount;
          hourStats[stat._id.hour].actualAmount = stat.actualAmount;
        });

      stats[platform] = { hour: hourStats };
    }

    // 计算汇总
    const summary = this.calculateSummary(stats, filter);

    return {
      statsType: 'hour',
      stats,
      summary,
    };
  }

  /**
   * 计算统计摘要
   */
  private calculateSummary(
    stats: Record<string, any>,
    filter: any,
  ): {
    totalCount: number;
    totalAmount: number;
    totalActualAmount: number;
    platformCounts: Record<string, any>;
  } {
    const summary: any = {
      totalCount: 0,
      totalAmount: 0,
      totalActualAmount: 0,
      platformCounts: {},
    };

    for (const [platform, platformData] of Object.entries(stats)) {
      let platformCount = 0;
      let platformAmount = 0;
      let platformActualAmount = 0;

      if (platformData.dayOfWeek) {
        // 按周几统计
        platformData.dayOfWeek.forEach((day: any) => {
          platformCount += day.count || 0;
          platformAmount += day.amount || 0;
          platformActualAmount += day.actualAmount || 0;
        });
      } else if (platformData.hour) {
        // 按小时统计
        platformData.hour.forEach((hour: any) => {
          platformCount += hour.count || 0;
          platformAmount += hour.amount || 0;
          platformActualAmount += hour.actualAmount || 0;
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
    }

    return summary;
  }
}
