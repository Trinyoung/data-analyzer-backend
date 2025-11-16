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

@Injectable()
export class StoreService {
  constructor(
    @InjectModel(StoreDailyMetric.name)
    private storeDailyMetricModel: Model<StoreDailyMetricDocument>,
    @InjectModel(Store.name)
    private storeModel: Model<StoreDocument>,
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

    const store = await this.storeModel
      .findByIdAndUpdate(id, updateStoreDto, { new: true })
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
    console.log(JSON.stringify(pipeline), 'pipeline');
    const items = await this.storeDailyMetricModel.aggregate(pipeline).exec();
    console.log('聚合查询返回的数据条数:', items.length);
    if (items.length > 0) {
      console.log('第一条数据示例:', JSON.stringify(items[0], null, 2));
    }
    // 调试：如果查询结果为空，先查看该门店的所有数据
    if (items.length === 0) {
      const allItems = await this.storeDailyMetricModel
        .find({ storeId })
        .limit(5)
        .lean()
        .exec();
      console.log(
        '查询结果为空，该门店的前5条数据：',
        JSON.stringify(allItems, null, 2),
      );
    }
    // 按日期和平台分组，取每个平台最新的数据
    const datePlatformMap = new Map<string, any>();

    for (const item of items) {
      // 使用聚合查询中添加的 dateStr 字段，或从 date 字段提取
      let dateStr = item.dateStr;
      if (!dateStr && item.date) {
        // 如果 dateStr 不存在，从 date 字段提取
        const dateObj =
          item.date instanceof Date ? item.date : new Date(item.date);
        if (!isNaN(dateObj.getTime())) {
          dateStr = dateObj.toISOString().split('T')[0];
        }
      }

      if (!dateStr) {
        console.log('跳过：dateStr 为空', {
          item: JSON.stringify(item, null, 2),
          hasDateStr: !!item.dateStr,
          hasDate: !!item.date,
          dateType: typeof item.date,
        });
        continue;
      }

      const platformKey = platforms.find((p) => p.label === item.platform)?.key;

      if (!platformKey) {
        console.log('跳过：未找到平台匹配', {
          itemPlatform: item.platform,
          availablePlatforms: platforms.map((p) => ({
            label: p.label,
            key: p.key,
          })),
        });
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

    console.log('datePlatformMap 大小:', datePlatformMap.size);
    if (datePlatformMap.size > 0) {
      console.log(
        'datePlatformMap 示例:',
        Array.from(datePlatformMap.entries()).slice(0, 3),
      );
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

    console.log('dateMap 大小:', dateMap.size);
    if (dateMap.size > 0) {
      console.log('dateMap 示例:', Array.from(dateMap.entries()).slice(0, 2));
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

    console.log('最终返回结果:', {
      resultCount: result.length,
      result: JSON.stringify(result, null, 2),
    });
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
    console.log(start, end, 'dddddd');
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
