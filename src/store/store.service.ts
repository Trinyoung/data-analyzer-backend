import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CreateStoreDto } from './dto/create-store.dto';
import { UpdateStoreDto } from './dto/update-store.dto';
import {
  StoreDailyMetric,
  StoreDailyMetricDocument,
} from './schemas/store-daily-metric.schema';
import { Store, StoreDocument } from './schemas/store.schema';
import {
  StoreDeliveryItem,
  StoreDeliveryItemDocument,
} from './schemas/store-delivery-item.schema';
import { Channel } from '../channel/schemas/channel.schema';
import { Document } from 'mongoose';

@Injectable()
export class StoreService {
  constructor(
    @InjectModel(StoreDailyMetric.name)
    private storeDailyMetricModel: Model<StoreDailyMetricDocument>,
    @InjectModel(Store.name)
    private storeModel: Model<StoreDocument>,
    @InjectModel(StoreDeliveryItem.name)
    private storeDeliveryItemModel: Model<StoreDeliveryItemDocument>,
    @InjectModel(Channel.name)
    private channelModel: Model<Channel & Document>,
  ) {}

  /**
   * 创建门店
   */
  async create(createStoreDto: CreateStoreDto) {
    // 检查门店编号是否已存在
    const existingStore = await this.storeModel.findOne({
      storeCode: createStoreDto.storeCode,
    });
    if (existingStore) {
      throw new NotFoundException(
        `门店编号 ${createStoreDto.storeCode} 已存在`,
      );
    }

    const store = new this.storeModel(createStoreDto);
    return store.save();
  }

  /**
   * 查询所有门店
   */
  async findAll(query?: {
    storeName?: string;
    city?: string;
    isActive?: boolean;
  }) {
    const filter: any = {};
    if (query?.storeName) {
      filter.storeName = { $regex: query.storeName, $options: 'i' };
    }
    if (query?.city) {
      filter.city = query.city;
    }
    if (query?.isActive !== undefined) {
      filter.isActive = query.isActive;
    }

    return this.storeModel.find(filter).sort({ createdAt: -1 }).exec();
  }

  /**
   * 根据ID查询门店
   */
  async findOne(id: string) {
    const store = await this.storeModel.findById(id).exec();
    if (!store) {
      throw new NotFoundException(`门店 ID ${id} 不存在`);
    }
    return store;
  }

  /**
   * 根据门店编号查询门店
   */
  async findByStoreCode(storeCode: string) {
    const store = await this.storeModel.findOne({ storeCode }).exec();
    if (!store) {
      throw new NotFoundException(`门店编号 ${storeCode} 不存在`);
    }
    return store;
  }

  /**
   * 根据平台编号查询门店
   */
  async findByPlatformCode(
    platform: 'meituan' | 'eleme' | 'jd' | 'offline',
    platformCode: string,
  ) {
    const filter: any = {};
    filter[`platformCodes.${platform}`] = platformCode;

    const store = await this.storeModel.findOne(filter).exec();
    if (!store) {
      throw new NotFoundException(
        `平台 ${platform} 编号 ${platformCode} 对应的门店不存在`,
      );
    }
    return store;
  }

  /**
   * 更新门店
   */
  async update(id: string, updateStoreDto: UpdateStoreDto) {
    // 如果更新门店编号，检查是否重复
    if (updateStoreDto.storeCode) {
      const existingStore = await this.storeModel.findOne({
        storeCode: updateStoreDto.storeCode,
        _id: { $ne: id },
      });
      if (existingStore) {
        throw new NotFoundException(
          `门店编号 ${updateStoreDto.storeCode} 已被其他门店使用`,
        );
      }
    }

    // 构建更新对象：去掉 _id，platformCodes 用 $set 点号形式逐项更新，确保 jd 等字段不丢失
    const updatePayload: Record<string, any> = { ...updateStoreDto };
    delete updatePayload._id;

    if (
      updatePayload.platformCodes &&
      typeof updatePayload.platformCodes === 'object'
    ) {
      const pc = updatePayload.platformCodes;
      const $set: Record<string, any> = { ...updatePayload };
      delete $set.platformCodes;
      if ('meituan' in pc) $set['platformCodes.meituan'] = pc.meituan;
      if ('eleme' in pc) $set['platformCodes.eleme'] = pc.eleme;
      if ('jd' in pc) $set['platformCodes.jd'] = pc.jd;
      if ('offline' in pc) $set['platformCodes.offline'] = pc.offline;
      const store = await this.storeModel
        .findByIdAndUpdate(id, { $set }, { new: true })
        .exec();
      if (!store) {
        throw new NotFoundException(`门店 ID ${id} 不存在`);
      }
      return store;
    }

    const store = await this.storeModel
      .findByIdAndUpdate(id, updatePayload, { new: true })
      .exec();
    if (!store) {
      throw new NotFoundException(`门店 ID ${id} 不存在`);
    }
    return store;
  }

  /**
   * 删除门店（软删除，设置为不启用）
   */
  async remove(id: string) {
    const store = await this.storeModel
      .findByIdAndUpdate(id, { isActive: false }, { new: true })
      .exec();
    if (!store) {
      throw new NotFoundException(`门店 ID ${id} 不存在`);
    }
    return store;
  }

  /**
   * 物理删除门店（谨慎使用）
   */
  async delete(id: string) {
    const store = await this.storeModel.findByIdAndDelete(id).exec();
    if (!store) {
      throw new NotFoundException(`门店 ID ${id} 不存在`);
    }
    return store;
  }

  /**
   * 查询门店日度经营数据
   */
  async findDailyMetrics(query: {
    storeId?: string;
    storeName?: string;
    platform?: string;
    startDate?: Date;
    endDate?: Date;
    limit?: number;
    skip?: number;
  }) {
    const filter: any = {};

    if (query.storeId) {
      filter.storeId = query.storeId;
    }

    if (query.storeName) {
      filter.storeName = { $regex: query.storeName, $options: 'i' };
    }

    if (query.platform) {
      filter.platform = query.platform;
    }

    if (query.startDate || query.endDate) {
      filter.date = {};
      if (query.startDate) {
        filter.date.$gte = query.startDate;
      }
      if (query.endDate) {
        filter.date.$lte = query.endDate;
      }
    }

    const limit = query.limit || 100;
    const skip = query.skip || 0;

    const [data, total] = await Promise.all([
      this.storeDailyMetricModel
        .find(filter)
        .sort({ date: -1 })
        .limit(limit)
        .skip(skip)
        .exec(),
      this.storeDailyMetricModel.countDocuments(filter).exec(),
    ]);

    return {
      data,
      total,
      limit,
      skip,
    };
  }

  /**
   * 根据门店ID查询
   */
  async findByStoreId(storeId: string) {
    return this.storeDailyMetricModel
      .find({ storeId })
      .sort({ date: -1 })
      .exec();
  }

  /**
   * 获取门店当日各平台数据汇总
   */
  async getDailyPlatformSummary(storeId: string, date: string) {
    const normalizedDate = this.normalizeDate(date);
    const start = new Date(`${normalizedDate}T00:00:00.000Z`);
    const end = new Date(start);
    end.setDate(start.getDate() + 1);

    if (isNaN(start.getTime())) {
      throw new Error(`日期无效: ${date}`);
    }

    const platforms = [
      { key: 'meituan', label: '美团' },
      { key: 'elem', label: '饿了么' },
      { key: 'jingdong', label: '京东' },
      { key: 'offline', label: '线下' },
    ];

    // 查询该门店当天所有平台的数据
    const items = await this.storeDailyMetricModel
      .find({
        storeId,
        date: { $gte: start, $lt: end },
      })
      .sort({ updatedAt: -1 })
      .lean()
      .exec();

    const summary: any = {};

    for (const { key, label } of platforms) {
      const rec = items.find((v) => v.platform === label);
      summary[key] = {
        revenue: rec?.revenue ?? 0,
        validOrders: rec?.validOrders ?? 0,
      };
    }

    summary.date = date;
    return summary;
  }

  /**
   * 标准化日期格式为 YYYY-MM-DD
   * 支持多种输入格式：
   * - YYYYMMDD (如: 20251111)
   * - YYYY-M-D (如: 2025-11-7)
   * - YYYY-MM-DD (如: 2025-11-07)
   */
  private normalizeDate(dateStr: string): string {
    // 移除所有空格
    const cleaned = dateStr.trim().replace(/\s/g, '');

    // 处理 YYYYMMDD 格式 (8位数字)
    if (/^\d{8}$/.test(cleaned)) {
      const year = cleaned.slice(0, 4);
      const month = cleaned.slice(4, 6);
      const day = cleaned.slice(6, 8);
      return `${year}-${month}-${day}`;
    }

    // 处理带分隔符的格式 (YYYY-M-D 或 YYYY-MM-DD)
    const parts = cleaned.split('-');
    if (parts.length === 3) {
      const year = parts[0];
      const month = parts[1].padStart(2, '0');
      const day = parts[2].padStart(2, '0');
      return `${year}-${month}-${day}`;
    }

    throw new Error(
      `日期格式不正确: ${dateStr}，支持格式: YYYYMMDD 或 YYYY-MM-DD`,
    );
  }

  /**
   * 按时间维度查询门店经营数据（按日期分组，返回各平台数据及汇总）
   */
  async getStoreMetricsByDateRange(
    storeId: string,
    startDate: string,
    endDate: string,
  ) {
    const normalizedStartDate = this.normalizeDate(startDate);
    const normalizedEndDate = this.normalizeDate(endDate);

    const platforms = [
      { key: 'meituan', label: '美团' },
      { key: 'elem', label: '饿了么' },
      { key: 'jingdong', label: '京东' },
      { key: 'offline', label: '线下' },
    ];

    // 使用聚合查询，通过日期字符串匹配，避免时区问题
    // 使用 UTC 时区进行日期字符串转换，确保匹配
    const pipeline = [
      {
        $match: {
          storeId,
        },
      },
      {
        $addFields: {
          dateStr: {
            $dateToString: {
              format: '%Y-%m-%d',
              date: '$date',
              timezone: 'UTC', // 明确指定 UTC 时区
            },
          },
        },
      },
      {
        $match: {
          dateStr: { $gte: normalizedStartDate, $lte: normalizedEndDate },
        },
      },
      {
        $sort: { date: 1, updatedAt: -1 } as any,
      },
    ];

    const items = await this.storeDailyMetricModel.aggregate(pipeline).exec();

    // 按日期和平台分组，取每个平台最新的数据
    const datePlatformMap = new Map<string, any>();

    for (const item of items) {
      // 使用聚合查询中添加的 dateStr 字段，或从 date 字段提取
      const dateStr =
        item.dateStr ||
        (item.date ? new Date(item.date).toISOString().split('T')[0] : null);

      if (!dateStr) {
        continue;
      }

      const platformKey = platforms.find((p) => p.label === item.platform)?.key;

      if (!platformKey) {
        continue;
      }

      const key = `${dateStr}_${platformKey}`;

      // 如果该日期+平台组合还没有数据，或者当前数据更新，则更新
      const itemUpdatedAt = (item as any).updatedAt;
      const existingUpdatedAt = datePlatformMap.get(key)?.updatedAt;
      if (
        !datePlatformMap.has(key) ||
        (itemUpdatedAt &&
          existingUpdatedAt &&
          new Date(itemUpdatedAt) > new Date(existingUpdatedAt))
      ) {
        datePlatformMap.set(key, {
          date: dateStr,
          platform: platformKey,
          orderCount: item.validOrders ?? 0,
          customerCount: item.orderCustomers ?? 0,
          orderTimes: item.validOrders ?? 0,
          revenue: item.revenue ?? 0,
          updatedAt: itemUpdatedAt,
        });
      }
    }

    // 按日期重新组织数据
    const dateMap = new Map<string, any>();

    for (const [, value] of datePlatformMap) {
      const { date, platform, orderCount, customerCount, orderTimes, revenue } =
        value;

      if (!dateMap.has(date)) {
        dateMap.set(date, {
          date,
          platforms: {},
          summary: {
            totalRevenue: 0,
            totalOrders: 0,
            purchaseCost: {
              total: 0,
              channels: {} as Record<
                string,
                { code: string; name: string; amount: number }
              >,
            },
            profit: 0,
          },
        });
      }

      const dayData = dateMap.get(date);
      dayData.platforms[platform] = {
        orderCount,
        customerCount,
        orderTimes,
        revenue,
      };

      // 累加汇总数据
      dayData.summary.totalRevenue += revenue;
      dayData.summary.totalOrders += orderCount;
    }

    // 确保每个日期都有所有平台的数据（没有数据的平台显示为0）
    const result = Array.from(dateMap.values())
      .sort((a, b) => a.date.localeCompare(b.date)) // 按日期排序
      .map((dayData) => {
        const platformsData: any = {};

        for (const { key } of platforms) {
          platformsData[key] = dayData.platforms[key] || {
            orderCount: 0,
            customerCount: 0,
            orderTimes: 0,
            revenue: 0,
          };
        }

        return {
          date: dayData.date,
          platforms: platformsData,
          summary: dayData.summary,
        };
      });

    // 获取进货成本数据（按日期汇总 wholesaleAmount）
    const purchaseMap = await this.getDailyPurchaseCostByDate(
      storeId,
      normalizedStartDate,
      normalizedEndDate,
    );

    // 将进货成本归并到同一天的销售数据中
    for (const day of result) {
      const purchaseInfo = purchaseMap.get(day.date) ?? {
        total: 0,
        channels: {},
      };
      // 设置进货成本
      day.summary.purchaseCost = purchaseInfo;
      // 计算利润：营业收入 - 进货成本
      day.summary.profit = Number(
        (day.summary.totalRevenue ?? 0) - (purchaseInfo.total ?? 0),
      );
    }

    return result;
  }

  /**
   * 获取周数（ISO 8601 标准）
   */
  private getWeekNumber(date: Date): string {
    const d = new Date(
      Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
    );
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil(
      ((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
    );
    return `${d.getUTCFullYear()}-W${weekNo.toString().padStart(2, '0')}`;
  }

  /**
   * 获取季度
   */
  private getQuarter(date: Date): string {
    const month = date.getMonth() + 1;
    const quarter = Math.ceil(month / 3);
    return `${date.getFullYear()}-Q${quarter}`;
  }

  /**
   * 获取指定日期范围内的每日进货成本
   * 按日期汇总 wholesaleAmount，并按渠道分组，关联渠道集合获取渠道名称
   */
  private async getDailyPurchaseCostByDate(
    storeId: string,
    startDate: string,
    endDate: string,
  ): Promise<
    Map<
      string,
      {
        total: number;
        channels: Record<
          string,
          { code: string; name: string; amount: number }
        >;
      }
    >
  > {
    // 构建日期范围查询条件
    const start = new Date(`${startDate}T00:00:00.000Z`);
    const end = new Date(`${endDate}T00:00:00.000Z`);
    end.setDate(end.getDate() + 1);

    // 聚合查询：按日期和渠道分组，汇总 wholesaleAmount，并关联渠道集合获取渠道名称
    const pipeline = [
      {
        $match: {
          storeId,
          date: {
            $gte: start,
            $lt: end,
          },
        },
      },
      // 关联渠道集合，将 channel _id 转换为渠道名称
      // 注意：如果 channel 是字符串，需要转换为 ObjectId 进行匹配
      {
        $addFields: {
          channelObjectId: {
            $cond: {
              if: {
                $and: [
                  { $ne: ['$channel', null] },
                  { $eq: [{ $type: '$channel' }, 'string'] },
                ],
              },
              then: {
                $cond: {
                  if: { $eq: [{ $strLenCP: '$channel' }, 24] }, // ObjectId 字符串长度为 24
                  then: { $toObjectId: '$channel' },
                  else: null,
                },
              },
              else: '$channel',
            },
          },
        },
      },
      {
        $lookup: {
          from: 'channels', // MongoDB 集合名称
          localField: 'channelObjectId',
          foreignField: '_id',
          as: 'channelInfo',
        },
      },
      // 展开渠道信息
      {
        $unwind: {
          path: '$channelInfo',
          preserveNullAndEmptyArrays: true, // 如果 channel 为 null 或没有匹配，保留该文档
        },
      },
      // 按日期和渠道分组，汇总 wholesaleAmount
      {
        $group: {
          _id: {
            date: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$date',
                timezone: 'UTC',
              },
            },
            channelId: { $ifNull: ['$channel', null] },
            channelName: {
              $ifNull: ['$channelInfo.name', '未指定渠道'],
            },
          },
          // 累加 wholesaleAmount（批发金额，即进货成本）
          purchaseAmount: { $sum: { $ifNull: ['$wholesaleAmount', 0] } },
        },
      },
    ];

    const items = await this.storeDeliveryItemModel.aggregate(pipeline).exec();

    // 按日期归并数据
    const purchaseMap = new Map<
      string,
      {
        total: number;
        channels: Record<
          string,
          { code: string; name: string; amount: number }
        >;
      }
    >();

    for (const item of items) {
      const date = item._id?.date;
      const channelId = item._id?.channelId ? String(item._id.channelId) : null;
      const channelName = item._id?.channelName || '未指定渠道';
      const amount = item.purchaseAmount ?? 0;

      if (!date || typeof date !== 'string') {
        console.warn('进货数据缺少有效日期:', item);
        continue;
      }

      // 初始化该日期的数据（如果还没有）
      if (!purchaseMap.has(date)) {
        purchaseMap.set(date, {
          total: 0,
          channels: {},
        });
      }

      // 使用 channelName 作为 key（而不是 channelId）
      const channelKey = channelName;

      // 累加总成本和渠道成本
      const entry = purchaseMap.get(date)!;
      entry.total += amount;

      // 如果该渠道还没有数据，初始化
      if (!entry.channels[channelKey]) {
        entry.channels[channelKey] = {
          code: channelId || '未指定渠道',
          name: channelName,
          amount: 0,
        };
      }
      entry.channels[channelKey].amount += amount;
    }

    return purchaseMap;
  }

  /**
   * 按时间维度汇总门店经营数据（用于 ECharts 图表）
   * @param storeId 门店ID
   * @param startDate 开始日期
   * @param endDate 结束日期
   * @param period 时间维度：day(按日)、week(按周)、month(按月)、quarter(按季度)
   */
  async getStoreMetricsByPeriod(
    storeId: string,
    startDate: string,
    endDate: string,
    period: 'day' | 'week' | 'month' | 'quarter',
  ) {
    const normalizedStartDate = this.normalizeDate(startDate);
    const normalizedEndDate = this.normalizeDate(endDate);

    const start = new Date(`${normalizedStartDate}T00:00:00.000Z`);
    const end = new Date(`${normalizedEndDate}T23:59:59.999Z`);

    if (isNaN(start.getTime())) {
      throw new Error(`开始日期无效: ${startDate}`);
    }
    if (isNaN(end.getTime())) {
      throw new Error(`结束日期无效: ${endDate}`);
    }

    // 先按日期和平台去重，获取最新数据
    const pipeline = [
      {
        $match: {
          storeId,
          date: { $gte: start, $lte: end },
        },
      },
      {
        $sort: { date: 1 as const, updatedAt: -1 as const },
      },
      // 按日期和平台去重，取最新的数据
      {
        $group: {
          _id: {
            date: {
              $dateToString: { format: '%Y-%m-%d', date: '$date' },
            },
            platform: '$platform',
          },
          revenue: { $first: '$revenue' },
          validOrders: { $first: '$validOrders' },
          orderCustomers: { $first: '$orderCustomers' },
          dateValue: { $first: '$date' },
        },
      },
    ];
    const dailyData = await this.storeDailyMetricModel
      .aggregate(pipeline)
      .exec();

    // 在应用层按时间维度分组
    const periodMap = new Map<string, any>();
    const platforms = [
      { key: 'meituan', label: '美团' },
      { key: 'elem', label: '饿了么' },
      { key: 'jingdong', label: '京东' },
      { key: 'offline', label: '线下' },
    ];

    for (const item of dailyData) {
      const date = new Date(item.dateValue);
      let periodKey: string;

      switch (period) {
        case 'day':
          periodKey = item._id.date;
          break;
        case 'week':
          periodKey = this.getWeekNumber(date);
          break;
        case 'month':
          const month = (date.getMonth() + 1).toString().padStart(2, '0');
          periodKey = `${date.getFullYear()}-${month}`;
          break;
        case 'quarter':
          periodKey = this.getQuarter(date);
          break;
        default:
          periodKey = item._id.date;
      }

      const platformKey = platforms.find(
        (p) => p.label === item._id.platform,
      )?.key;

      if (!platformKey) continue;

      if (!periodMap.has(periodKey)) {
        periodMap.set(periodKey, {
          period: periodKey,
          platforms: {},
          summary: {
            totalRevenue: 0,
            totalOrders: 0,
            totalCustomers: 0,
          },
        });
      }

      const periodData = periodMap.get(periodKey);

      // 累加数据（同一时间段同一平台可能有多天数据）
      if (!periodData.platforms[platformKey]) {
        periodData.platforms[platformKey] = {
          revenue: 0,
          validOrders: 0,
          orderCustomers: 0,
        };
      }

      periodData.platforms[platformKey].revenue += item.revenue ?? 0;
      periodData.platforms[platformKey].validOrders += item.validOrders ?? 0;
      periodData.platforms[platformKey].orderCustomers +=
        item.orderCustomers ?? 0;

      // 累加汇总
      periodData.summary.totalRevenue += item.revenue ?? 0;
      periodData.summary.totalOrders += item.validOrders ?? 0;
      periodData.summary.totalCustomers += item.orderCustomers ?? 0;
    }

    // 确保每个时间段都有所有平台的数据
    const result = Array.from(periodMap.values())
      .map((periodData) => {
        const platformsData: any = {};

        for (const { key } of platforms) {
          platformsData[key] = periodData.platforms[key] || {
            revenue: 0,
            validOrders: 0,
            orderCustomers: 0,
          };
        }

        return {
          period: periodData.period,
          platforms: platformsData,
          summary: periodData.summary,
        };
      })
      .sort((a, b) => a.period.localeCompare(b.period));

    return result;
  }

  /**
   * 查询单店配送商品明细
   */
  async findDeliveryItems(query: {
    storeId: string;
    startDate?: string;
    endDate?: string;
    productName?: string;
    productCode?: string;
    category?: string;
    orderId?: string;
    channel?: string;
    limit?: number;
    skip?: number;
  }) {
    if (!query.storeId) {
      throw new Error('storeId 参数必填');
    }

    const filter: Record<string, any> = { storeId: query.storeId };

    if (query.productName) {
      filter.productName = { $regex: query.productName, $options: 'i' };
    }

    if (query.productCode) {
      filter.productCode = query.productCode;
    }

    if (query.category) {
      filter.category = query.category;
    }

    if (query.orderId) {
      filter.orderId = query.orderId;
    }

    if (query.channel) {
      filter.channel = query.channel;
    }

    if (query.startDate || query.endDate) {
      filter.date = {};
      if (query.startDate) {
        const normalized = this.normalizeDate(query.startDate);
        filter.date.$gte = new Date(`${normalized}T00:00:00.000Z`);
      }
      if (query.endDate) {
        const normalized = this.normalizeDate(query.endDate);
        const endDateValue = new Date(`${normalized}T00:00:00.000Z`);
        endDateValue.setDate(endDateValue.getDate() + 1);
        filter.date.$lt = endDateValue;
      }
    }

    const limit =
      typeof query.limit === 'number' && query.limit > 0 ? query.limit : 100;
    const skip =
      typeof query.skip === 'number' && query.skip > 0 ? query.skip : 0;

    const [data, total] = await Promise.all([
      this.storeDeliveryItemModel
        .find(filter)
        .sort({ date: -1, orderId: -1 })
        .limit(limit)
        .skip(skip)
        .lean()
        .exec(),
      this.storeDeliveryItemModel.countDocuments(filter).exec(),
    ]);

    return {
      data,
      total,
      limit,
      skip,
    };
  }

  /**
   * 汇总单店配送商品数据
   */
  async summarizeDeliveryItems(params: {
    storeId: string;
    startDate: string;
    endDate: string;
    groupBy?: 'product' | 'category' | 'date';
    channel?: string;
  }) {
    if (!params.storeId) {
      throw new Error('storeId 参数必填');
    }

    const normalizedStart = this.normalizeDate(params.startDate);
    const normalizedEnd = this.normalizeDate(params.endDate);

    const start = new Date(`${normalizedStart}T00:00:00.000Z`);
    const end = new Date(`${normalizedEnd}T00:00:00.000Z`);
    end.setDate(end.getDate() + 1);

    const match: Record<string, any> = {
      storeId: params.storeId,
      date: {
        $gte: start,
        $lt: end,
      },
    };

    if (params.channel) {
      match.channel = params.channel;
    }

    const groupBy = params.groupBy || 'product';
    let groupId: Record<string, any>;
    let projectionFields: Record<string, any>;
    let sortFields: Record<string, any>;

    if (groupBy === 'category') {
      groupId = { category: '$category' };
      projectionFields = { category: '$_id.category' };
      sortFields = { totalStoreAmount: -1 };
    } else if (groupBy === 'date') {
      groupId = {
        date: {
          $dateToString: {
            format: '%Y-%m-%d',
            date: '$date',
            timezone: 'UTC',
          },
        },
      };
      projectionFields = { date: '$_id.date' };
      sortFields = { date: 1 };
    } else {
      groupId = {
        productCode: '$productCode',
        productName: '$productName',
      };
      projectionFields = {
        productCode: '$_id.productCode',
        productName: '$_id.productName',
      };
      sortFields = { totalStoreAmount: -1 };
    }

    const pipeline = [
      { $match: match },
      {
        $group: {
          _id: groupId,
          totalQuantity: { $sum: '$quantity' },
          totalWholesaleAmount: { $sum: '$wholesaleAmount' },
          totalStoreAmount: { $sum: '$storeSettleAmount' },
        },
      },
      {
        $project: {
          _id: 0,
          ...projectionFields,
          totalQuantity: 1,
          totalWholesaleAmount: 1,
          totalStoreAmount: 1,
        },
      },
      { $sort: sortFields },
    ];

    const data = await this.storeDeliveryItemModel.aggregate(pipeline).exec();

    const totals = data.reduce(
      (acc, cur) => {
        acc.totalQuantity += cur.totalQuantity || 0;
        acc.totalWholesaleAmount += cur.totalWholesaleAmount || 0;
        acc.totalStoreAmount += cur.totalStoreAmount || 0;
        return acc;
      },
      {
        totalQuantity: 0,
        totalWholesaleAmount: 0,
        totalStoreAmount: 0,
      },
    );

    return {
      data,
      ...totals,
    };
  }

  /**
   * 按时间统计进货记录：进货量和平均单价
   * @param storeId 门店ID
   * @param startDate 开始日期
   * @param endDate 结束日期
   * @param channel 渠道ID（可选）
   * @returns 按日期分组的统计数据，包括进货量和平均单价
   */
  async getDeliveryItemsStatisticsByDate(params: {
    storeId: string;
    startDate: string;
    endDate: string;
    channel?: string;
  }) {
    if (!params.storeId) {
      throw new Error('storeId 参数必填');
    }

    const normalizedStart = this.normalizeDate(params.startDate);
    const normalizedEnd = this.normalizeDate(params.endDate);

    const start = new Date(`${normalizedStart}T00:00:00.000Z`);
    const end = new Date(`${normalizedEnd}T00:00:00.000Z`);
    end.setDate(end.getDate() + 1);

    const match: Record<string, any> = {
      storeId: params.storeId,
      date: {
        $gte: start,
        $lt: end,
      },
    };

    if (params.channel) {
      match.channel = params.channel;
    }

    const pipeline = [
      { $match: match },
      {
        $group: {
          _id: {
            date: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$date',
                timezone: 'UTC',
              },
            },
          },
          // 总进货量（数量总和）
          totalQuantity: { $sum: '$quantity' },
          // 总批发金额
          totalWholesaleAmount: { $sum: '$wholesaleAmount' },
          // 记录数
          itemCount: { $sum: 1 },
        },
      },
      {
        $project: {
          _id: 0,
          date: '$_id.date',
          // 进货量
          quantity: '$totalQuantity',
          // 平均单价 = 总批发金额 / 总数量
          avgPrice: {
            $cond: {
              if: { $gt: ['$totalQuantity', 0] },
              then: { $divide: ['$totalWholesaleAmount', '$totalQuantity'] },
              else: 0,
            },
          },
          // 总批发金额
          totalAmount: '$totalWholesaleAmount',
          // 记录数
          itemCount: '$itemCount',
        },
      },
      { $sort: { date: 1 as 1 | -1 } },
    ];

    const data = await this.storeDeliveryItemModel.aggregate(pipeline).exec();

    // 计算总计
    const totals = data.reduce(
      (acc, cur) => {
        acc.totalQuantity += cur.quantity || 0;
        acc.totalAmount += cur.totalAmount || 0;
        acc.itemCount += cur.itemCount || 0;
        return acc;
      },
      {
        totalQuantity: 0,
        totalAmount: 0,
        itemCount: 0,
      },
    );

    // 计算总体平均单价
    const overallAvgPrice =
      totals.totalQuantity > 0 ? totals.totalAmount / totals.totalQuantity : 0;

    return {
      data,
      summary: {
        totalQuantity: totals.totalQuantity,
        totalAmount: totals.totalAmount,
        avgPrice: overallAvgPrice,
        itemCount: totals.itemCount,
        dateRange: {
          startDate: normalizedStart,
          endDate: normalizedEnd,
        },
      },
    };
  }

  /**
   * 统计各种商品的进货情况
   * @param params 查询参数
   * @returns 按商品分组的进货统计，包括进货次数、总数量、总金额、平均单价等
   */
  async getProductPurchaseStatistics(params: {
    storeId?: string;
    startDate?: string;
    endDate?: string;
    category?: string;
    channel?: string;
  }) {
    const match: Record<string, any> = {};

    if (params.storeId) {
      match.storeId = params.storeId;
    }

    if (params.startDate && params.endDate) {
      const normalizedStart = this.normalizeDate(params.startDate);
      const normalizedEnd = this.normalizeDate(params.endDate);
      const start = new Date(`${normalizedStart}T00:00:00.000Z`);
      const end = new Date(`${normalizedEnd}T00:00:00.000Z`);
      end.setDate(end.getDate() + 1);

      match.date = {
        $gte: start,
        $lt: end,
      };
    }

    if (params.category) {
      match.category = params.category;
    }

    if (params.channel) {
      match.channel = params.channel;
    }

    const pipeline = [
      { $match: match },
      {
        $group: {
          _id: {
            productCode: '$productCode',
            productName: '$productName',
            category: '$category',
            unit: '$unit',
          },
          // 进货次数
          purchaseCount: { $sum: 1 },
          // 总进货量
          totalQuantity: { $sum: '$quantity' },
          // 总批发金额
          totalWholesaleAmount: { $sum: '$wholesaleAmount' },
          // 总结算金额
          totalStoreAmount: { $sum: '$storeSettleAmount' },
          // 总运费
          totalFreightAmount: { $sum: '$freightAmount' },
          // 平均批发单价
          avgWholesalePrice: { $avg: '$wholesalePrice' },
          // 最高批发单价
          maxWholesalePrice: { $max: '$wholesalePrice' },
          // 最低批发单价
          minWholesalePrice: { $min: '$wholesalePrice' },
          // 最近进货日期
          lastPurchaseDate: { $max: '$date' },
        },
      },
      {
        $project: {
          _id: 0,
          productCode: '$_id.productCode',
          productName: '$_id.productName',
          category: '$_id.category',
          unit: '$_id.unit',
          purchaseCount: 1,
          totalQuantity: 1,
          totalWholesaleAmount: {
            $round: ['$totalWholesaleAmount', 2],
          },
          totalStoreAmount: {
            $round: ['$totalStoreAmount', 2],
          },
          totalFreightAmount: {
            $round: ['$totalFreightAmount', 2],
          },
          avgWholesalePrice: {
            $round: [{ $ifNull: ['$avgWholesalePrice', 0] }, 2],
          },
          maxWholesalePrice: {
            $round: [{ $ifNull: ['$maxWholesalePrice', 0] }, 2],
          },
          minWholesalePrice: {
            $round: [{ $ifNull: ['$minWholesalePrice', 0] }, 2],
          },
          // 平均单价 = 总金额 / 总数量
          avgPrice: {
            $cond: {
              if: { $gt: ['$totalQuantity', 0] },
              then: {
                $round: [
                  { $divide: ['$totalWholesaleAmount', '$totalQuantity'] },
                  2,
                ],
              },
              else: 0,
            },
          },
          lastPurchaseDate: 1,
        },
      },
      { $sort: { totalWholesaleAmount: -1 as 1 | -1 } }, // 按总金额降序排列
    ];

    const data = await this.storeDeliveryItemModel.aggregate(pipeline).exec();

    // 计算总计
    const totals = data.reduce(
      (acc, cur) => {
        acc.totalPurchaseCount += cur.purchaseCount || 0;
        acc.totalQuantity += cur.totalQuantity || 0;
        acc.totalWholesaleAmount += cur.totalWholesaleAmount || 0;
        acc.totalStoreAmount += cur.totalStoreAmount || 0;
        acc.totalFreightAmount += cur.totalFreightAmount || 0;
        acc.productCount += 1;
        return acc;
      },
      {
        totalPurchaseCount: 0,
        totalQuantity: 0,
        totalWholesaleAmount: 0,
        totalStoreAmount: 0,
        totalFreightAmount: 0,
        productCount: 0,
      },
    );

    // 计算总体平均单价
    const overallAvgPrice =
      totals.totalQuantity > 0
        ? Number(
            (totals.totalWholesaleAmount / totals.totalQuantity).toFixed(2),
          )
        : 0;

    return {
      data,
      summary: {
        // 商品种类数
        productCount: totals.productCount,
        // 总进货次数
        totalPurchaseCount: totals.totalPurchaseCount,
        // 总进货量
        totalQuantity: totals.totalQuantity,
        // 商品总额（总批发金额）
        totalWholesaleAmount: Number(totals.totalWholesaleAmount.toFixed(2)),
        // 总结算金额
        totalStoreAmount: Number(totals.totalStoreAmount.toFixed(2)),
        // 总运费
        totalFreightAmount: Number(totals.totalFreightAmount.toFixed(2)),
        // 总体平均单价
        overallAvgPrice,
      },
    };
  }

  /**
   * 根据日期汇总所有商品的进货情况
   * 包括商品的单价变化、进货总额、进货数量
   * @param params 查询参数
   * @returns 按日期和商品分组的进货统计
   */
  async getProductPurchaseByDate(params: {
    storeId?: string;
    startDate?: string;
    endDate?: string;
    category?: string;
    channel?: string;
    productCode?: string;
  }) {
    const match: Record<string, any> = {};

    if (params.storeId) {
      match.storeId = params.storeId;
    }

    if (params.startDate && params.endDate) {
      const normalizedStart = this.normalizeDate(params.startDate);
      const normalizedEnd = this.normalizeDate(params.endDate);
      const start = new Date(`${normalizedStart}T00:00:00.000Z`);
      const end = new Date(`${normalizedEnd}T00:00:00.000Z`);
      end.setDate(end.getDate() + 1);

      match.date = {
        $gte: start,
        $lt: end,
      };
    }

    if (params.category) {
      match.category = params.category;
    }

    if (params.channel) {
      match.channel = params.channel;
    }

    if (params.productCode) {
      match.productCode = params.productCode;
    }

    const pipeline = [
      { $match: match },
      {
        $group: {
          _id: {
            date: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$date',
                timezone: 'UTC',
              },
            },
            productCode: '$productCode',
            productName: '$productName',
            category: '$category',
            unit: '$unit',
          },
          // 进货次数
          purchaseCount: { $sum: 1 },
          // 总进货量
          totalQuantity: { $sum: '$quantity' },
          // 总批发金额
          totalWholesaleAmount: { $sum: '$wholesaleAmount' },
          // 总结算金额
          totalStoreAmount: { $sum: '$storeSettleAmount' },
          // 平均批发单价
          avgWholesalePrice: { $avg: '$wholesalePrice' },
          // 最高批发单价
          maxWholesalePrice: { $max: '$wholesalePrice' },
          // 最低批发单价
          minWholesalePrice: { $min: '$wholesalePrice' },
          // 单价变化范围
          priceRange: {
            $subtract: [
              { $max: '$wholesalePrice' },
              { $min: '$wholesalePrice' },
            ],
          },
        },
      },
      {
        $project: {
          _id: 0,
          date: '$_id.date',
          productCode: '$_id.productCode',
          productName: '$_id.productName',
          category: '$_id.category',
          unit: '$_id.unit',
          purchaseCount: 1,
          totalQuantity: 1,
          totalWholesaleAmount: {
            $round: ['$totalWholesaleAmount', 2],
          },
          totalStoreAmount: {
            $round: ['$totalStoreAmount', 2],
          },
          avgWholesalePrice: {
            $round: [{ $ifNull: ['$avgWholesalePrice', 0] }, 2],
          },
          maxWholesalePrice: {
            $round: [{ $ifNull: ['$maxWholesalePrice', 0] }, 2],
          },
          minWholesalePrice: {
            $round: [{ $ifNull: ['$minWholesalePrice', 0] }, 2],
          },
          priceRange: {
            $round: [{ $ifNull: ['$priceRange', 0] }, 2],
          },
          // 平均单价 = 总金额 / 总数量
          avgPrice: {
            $cond: {
              if: { $gt: ['$totalQuantity', 0] },
              then: {
                $round: [
                  { $divide: ['$totalWholesaleAmount', '$totalQuantity'] },
                  2,
                ],
              },
              else: 0,
            },
          },
        },
      },
      {
        $sort: {
          date: 1 as 1 | -1,
          productCode: 1 as 1 | -1,
        },
      },
    ];

    const data = await this.storeDeliveryItemModel.aggregate(pipeline).exec();

    // 按日期分组汇总
    const dateGroups: Record<
      string,
      {
        date: string;
        products: any[];
        summary: {
          productCount: number;
          totalPurchaseCount: number;
          totalQuantity: number;
          totalWholesaleAmount: number;
          totalStoreAmount: number;
        };
      }
    > = {};

    // 按商品分组，用于分析单价变化趋势
    const productGroups: Record<
      string,
      {
        productCode: string;
        productName: string;
        category?: string;
        unit?: string;
        purchases: Array<{
          date: string;
          quantity: number;
          totalAmount: number;
          avgPrice: number;
          minPrice: number;
          maxPrice: number;
          priceRange: number;
        }>;
        summary: {
          totalPurchaseCount: number;
          totalQuantity: number;
          totalWholesaleAmount: number;
          priceChange: {
            firstPrice: number;
            lastPrice: number;
            priceChange: number;
            priceChangePercent: number;
          };
        };
      }
    > = {};

    // 处理数据，按日期和商品分组
    for (const item of data) {
      const date = item.date;
      const productCode = item.productCode;

      // 按日期分组
      if (!dateGroups[date]) {
        dateGroups[date] = {
          date,
          products: [],
          summary: {
            productCount: 0,
            totalPurchaseCount: 0,
            totalQuantity: 0,
            totalWholesaleAmount: 0,
            totalStoreAmount: 0,
          },
        };
      }
      dateGroups[date].products.push(item);
      dateGroups[date].summary.productCount++;
      dateGroups[date].summary.totalPurchaseCount += item.purchaseCount || 0;
      dateGroups[date].summary.totalQuantity += item.totalQuantity || 0;
      dateGroups[date].summary.totalWholesaleAmount +=
        item.totalWholesaleAmount || 0;
      dateGroups[date].summary.totalStoreAmount += item.totalStoreAmount || 0;

      // 按商品分组（用于分析单价变化）
      if (!productGroups[productCode]) {
        productGroups[productCode] = {
          productCode,
          productName: item.productName,
          category: item.category,
          unit: item.unit,
          purchases: [],
          summary: {
            totalPurchaseCount: 0,
            totalQuantity: 0,
            totalWholesaleAmount: 0,
            priceChange: {
              firstPrice: 0,
              lastPrice: 0,
              priceChange: 0,
              priceChangePercent: 0,
            },
          },
        };
      }
      productGroups[productCode].purchases.push({
        date: item.date,
        quantity: item.totalQuantity,
        totalAmount: item.totalWholesaleAmount,
        avgPrice: item.avgPrice,
        minPrice: item.minWholesalePrice,
        maxPrice: item.maxWholesalePrice,
        priceRange: item.priceRange,
      });
      productGroups[productCode].summary.totalPurchaseCount +=
        item.purchaseCount || 0;
      productGroups[productCode].summary.totalQuantity +=
        item.totalQuantity || 0;
      productGroups[productCode].summary.totalWholesaleAmount +=
        item.totalWholesaleAmount || 0;
    }

    // 计算每个商品的单价变化
    for (const productCode in productGroups) {
      const product = productGroups[productCode];
      if (product.purchases.length > 0) {
        // 按日期排序
        product.purchases.sort((a, b) => a.date.localeCompare(b.date));

        const firstPurchase = product.purchases[0];
        const lastPurchase = product.purchases[product.purchases.length - 1];

        product.summary.priceChange.firstPrice = firstPurchase.avgPrice;
        product.summary.priceChange.lastPrice = lastPurchase.avgPrice;
        product.summary.priceChange.priceChange =
          lastPurchase.avgPrice - firstPurchase.avgPrice;
        product.summary.priceChange.priceChangePercent =
          firstPurchase.avgPrice > 0
            ? Number(
                (
                  ((lastPurchase.avgPrice - firstPurchase.avgPrice) /
                    firstPurchase.avgPrice) *
                  100
                ).toFixed(2),
              )
            : 0;
      }
    }

    // 转换为数组格式
    const dateGroupsArray = Object.values(dateGroups).sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    const productGroupsArray = Object.values(productGroups).sort((a, b) =>
      a.productCode.localeCompare(b.productCode),
    );

    // 计算总体汇总
    const overallSummary = {
      dateRange: {
        startDate: params.startDate || '',
        endDate: params.endDate || '',
      },
      totalDays: dateGroupsArray.length,
      totalProducts: productGroupsArray.length,
      totalPurchaseCount: dateGroupsArray.reduce(
        (sum, day) => sum + day.summary.totalPurchaseCount,
        0,
      ),
      totalQuantity: dateGroupsArray.reduce(
        (sum, day) => sum + day.summary.totalQuantity,
        0,
      ),
      totalWholesaleAmount: Number(
        dateGroupsArray
          .reduce((sum, day) => sum + day.summary.totalWholesaleAmount, 0)
          .toFixed(2),
      ),
      totalStoreAmount: Number(
        dateGroupsArray
          .reduce((sum, day) => sum + day.summary.totalStoreAmount, 0)
          .toFixed(2),
      ),
    };

    return {
      // 按日期分组的数据
      byDate: dateGroupsArray,
      // 按商品分组的数据（包含单价变化趋势）
      byProduct: productGroupsArray,
      // 总体汇总
      summary: overallSummary,
    };
  }

  /**
   * 调试方法：查看门店的所有数据
   */
  async debugStoreData(storeId: string) {
    const allData = await this.storeDailyMetricModel
      .find({ storeId })
      .sort({ date: 1 })
      .lean()
      .exec();

    // 使用聚合查询查看日期字符串格式
    const withDateStr = await this.storeDailyMetricModel
      .aggregate([
        {
          $match: { storeId },
        },
        {
          $addFields: {
            dateStr: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$date',
                timezone: 'UTC',
              },
            },
          },
        },
        {
          $project: {
            storeId: 1,
            storeName: 1,
            date: 1,
            dateStr: 1,
            platform: 1,
            revenue: 1,
            validOrders: 1,
          },
        },
        {
          $sort: { date: 1 },
        },
        {
          $limit: 10,
        },
      ])
      .exec();

    return {
      total: allData.length,
      sample: withDateStr,
      message: '使用 dateStr 字段查看实际的日期字符串格式',
    };
  }
}
