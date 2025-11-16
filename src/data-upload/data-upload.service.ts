import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ExcelParser } from '../common/utils/excel-parser.util';
import { Sales, SalesDocument } from '../sales/schemas/sale.schema';
import {
  StoreDailyMetric,
  StoreDailyMetricDocument,
} from '../store/schemas/store-daily-metric.schema';

export type Platform = 'meituan' | 'eleme' | 'jd' | 'offline' | 'auto';

export interface UploadResult {
  total: number;
  success: number;
  failed: number;
  errors: string[];
}

@Injectable()
export class DataUploadService {
  constructor(
    @InjectModel(Sales.name) private salesModel: Model<SalesDocument>,
    @InjectModel(StoreDailyMetric.name)
    private storeDailyMetricModel: Model<StoreDailyMetricDocument>,
  ) {}

  /**
   * 处理 Excel 文件
   */
  async processExcelFile(
    file: Express.Multer.File,
    platform: Platform,
  ): Promise<UploadResult> {
    // 解析数据
    const rawData = await ExcelParser.parseFile(file);

    if (!rawData.length) {
      return {
        total: 0,
        success: 0,
        failed: 0,
        errors: ['文件中没有数据'],
      };
    }

    // 根据平台处理数据
    switch (platform) {
      case 'meituan':
        return this.processMeituanData(rawData);
      case 'eleme':
        return this.processElemeData(rawData);
      case 'jd':
        return this.processJdData(rawData);
      case 'offline':
        return this.processOfflineData(rawData);
      case 'auto':
        return this.processAutoDetectData(rawData);
      default:
        throw new Error(`不支持的平台: ${platform}`);
    }
  }

  /**
   * 处理美团数据
   */
  private async processMeituanData(rawData: any[]): Promise<UploadResult> {
    const result = this.createUploadResult(rawData.length);

    // 美团数据列映射（根据实际 Excel 列名调整）
    const columnMapping = {
      商品名称: 'name',
      商品ID: 'productId',
      '销售数量(件)': 'quantity',
      '销售金额(元)': 'amount',
      订单日期: 'orderDate',
      门店名称: 'storeName',
    };

    const data = ExcelParser.transformData(rawData, columnMapping);

    for (const item of data) {
      try {
        // 创建销售记录
        await this.salesModel.create({
          ...item,
          platform: 'meituan',
        });
        result.success++;
      } catch (error) {
        result.failed++;
        result.errors.push(`处理失败: ${error.message}`);
      }
    }

    return result;
  }

  /**
   * 处理饿了么数据
   */
  private async processElemeData(rawData: any[]): Promise<UploadResult> {
    const result = this.createUploadResult(rawData.length);

    // 饿了么数据列映射
    const columnMapping = {
      商品名称: 'name',
      商品编码: 'productId',
      销售件数: 'quantity',
      销售金额: 'amount',
      下单时间: 'orderDate',
      店铺名称: 'storeName',
    };

    const data = ExcelParser.transformData(rawData, columnMapping);

    for (const item of data) {
      try {
        await this.salesModel.create({
          ...item,
          platform: 'eleme',
        });
        result.success++;
      } catch (error) {
        result.failed++;
        result.errors.push(`处理失败: ${error.message}`);
      }
    }

    return result;
  }

  /**
   * 处理京东数据
   */
  private async processJdData(rawData: any[]): Promise<UploadResult> {
    const result = this.createUploadResult(rawData.length);

    // 京东数据列映射
    const columnMapping = {
      商品名称: 'name',
      商品SKU: 'productId',
      销售数量: 'quantity',
      订单金额: 'amount',
      下单日期: 'orderDate',
      店铺名称: 'storeName',
    };

    const data = ExcelParser.transformData(rawData, columnMapping);

    for (const item of data) {
      try {
        await this.salesModel.create({
          ...item,
          platform: 'jd',
        });
        result.success++;
      } catch (error) {
        result.failed++;
        result.errors.push(`处理失败: ${error.message}`);
      }
    }

    return result;
  }

  /**
   * 处理线下数据
   */
  private async processOfflineData(rawData: any[]): Promise<UploadResult> {
    const result = this.createUploadResult(rawData.length);

    // 线下数据列映射
    const columnMapping = {
      商品名称: 'name',
      商品编码: 'productId',
      销售数量: 'quantity',
      销售金额: 'amount',
      销售日期: 'orderDate',
      门店名称: 'storeName',
    };

    const data = ExcelParser.transformData(rawData, columnMapping);

    for (const item of data) {
      try {
        await this.salesModel.create({
          ...item,
          platform: 'offline',
        });
        result.success++;
      } catch (error) {
        result.failed++;
        result.errors.push(`处理失败: ${error.message}`);
      }
    }

    return result;
  }

  /**
   * 处理门店日度经营数据
   */
  async processStoreMetricsFile(
    file: Express.Multer.File,
    platform: string = '美团',
  ): Promise<UploadResult> {
    const rawData = await ExcelParser.parseFile(file);

    if (!rawData.length) {
      return {
        total: 0,
        success: 0,
        failed: 0,
        errors: ['文件中没有数据'],
      };
    }

    const columnMapping = {
      日期: 'date',
      门店名称: 'storeName',
      门店id: 'storeId',
      省份: 'province',
      门店所在城市: 'city',
      区县市: 'district',
      营业收入: 'revenue',
      '顾客配送费（跑腿/自配送）': 'customerDeliveryFee',
      商家活动支出: 'merchantPromotionCost',
      顾客实付: 'customerPayment',
      有效订单: 'validOrders',
      实付单均价: 'avgOrderPrice',
      佣金: 'commission',
      下单人数: 'orderCustomers',
      下单新客: 'newCustomers',
      下单老客: 'returningCustomers',
      取消订单: 'cancelledOrders',
      商责取消订单: 'merchantCancelledOrders',
      高峰营业时长得分: 'peakBusinessScore',
    };

    ExcelParser.validateColumns(rawData, Object.keys(columnMapping));

    const data = ExcelParser.transformData(rawData, columnMapping);
    const result = this.createUploadResult(data.length);

    for (let index = 0; index < data.length; index++) {
      const item = data[index];
      const originalRow = rawData[index];
      try {
        const metric = this.buildStoreDailyMetric(item, originalRow, platform);
        await this.storeDailyMetricModel.findOneAndUpdate(
          {
            storeId: metric.storeId,
            date: metric.date,
            platform: metric.platform,
          },
          { $set: metric },
          { upsert: true, new: true },
        );
        result.success++;
      } catch (error) {
        result.failed++;
        result.errors.push(`第 ${index + 1} 行数据处理失败: ${error.message}`);
      }
    }

    return result;
  }

  /**
   * 自动检测平台并处理数据
   */
  private async processAutoDetectData(rawData: any[]): Promise<UploadResult> {
    // 根据 Excel 列名自动识别平台
    const columns = Object.keys(rawData[0]);

    if (columns.some((col) => col.includes('美团'))) {
      return this.processMeituanData(rawData);
    } else if (columns.some((col) => col.includes('饿了么'))) {
      return this.processElemeData(rawData);
    } else if (columns.some((col) => col.includes('京东'))) {
      return this.processJdData(rawData);
    } else {
      return this.processOfflineData(rawData);
    }
  }

  private createUploadResult(total: number): UploadResult {
    return {
      total,
      success: 0,
      failed: 0,
      errors: [],
    };
  }

  private buildStoreDailyMetric(
    item: Record<string, any>,
    rawRow: Record<string, any>,
    platform: string = '美团',
  ): Partial<StoreDailyMetric> {
    const date = this.parseDate(item.date);
    if (!item.storeName) {
      throw new Error('缺少门店名称');
    }
    if (!item.storeId && item.storeId !== 0) {
      throw new Error('缺少门店 ID');
    }

    // 验证平台值
    const validPlatforms = ['美团', '饿了么', '京东', '线下'];
    const finalPlatform = validPlatforms.includes(platform) ? platform : '美团';

    return {
      storeId: String(item.storeId),
      storeName: String(item.storeName),
      date,
      platform: finalPlatform,
      province: this.toStringSafe(item.province),
      city: this.toStringSafe(item.city),
      district: this.toStringSafe(item.district),
      revenue: this.toNumberSafe(item.revenue),
      customerDeliveryFee: this.toNumberSafe(item.customerDeliveryFee),
      merchantPromotionCost: this.toNumberSafe(item.merchantPromotionCost),
      customerPayment: this.toNumberSafe(item.customerPayment),
      validOrders: this.toNumberSafe(item.validOrders),
      avgOrderPrice: this.toNumberSafe(item.avgOrderPrice),
      commission: this.toNumberSafe(item.commission),
      orderCustomers: this.toNumberSafe(item.orderCustomers),
      newCustomers: this.toNumberSafe(item.newCustomers),
      returningCustomers: this.toNumberSafe(item.returningCustomers),
      cancelledOrders: this.toNumberSafe(item.cancelledOrders),
      merchantCancelledOrders: this.toNumberSafe(item.merchantCancelledOrders),
      peakBusinessScore: this.toNumberSafe(item.peakBusinessScore),
      rawData: rawRow,
    };
  }

  private parseDate(value: any): Date {
    if (!value && value !== 0) {
      throw new Error('缺少日期');
    }

    if (value instanceof Date) {
      return value;
    }

    if (typeof value === 'number') {
      const str = value.toString();
      if (str.length === 5) {
        // Excel 日期序列号
        return new Date(ExcelParser.convertExcelDate(value));
      }
      return this.parseDateString(str);
    }

    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) {
        throw new Error('日期为空');
      }
      if (/^\d{8}$/.test(trimmed)) {
        return this.parseDateString(trimmed);
      }
      const parsed = new Date(trimmed);
      if (!isNaN(parsed.getTime())) {
        return parsed;
      }
    }

    throw new Error(`无法解析日期: ${value}`);
  }

  private parseDateString(value: string): Date {
    const str = value.trim();
    if (/^\d{8}$/.test(str)) {
      const year = str.slice(0, 4);
      const month = str.slice(4, 6);
      const day = str.slice(6, 8);
      // 使用 UTC 时区创建日期，确保与查询时一致
      const isoString = `${year}-${month}-${day}T00:00:00.000Z`;
      const parsed = new Date(isoString);
      if (!isNaN(parsed.getTime())) {
        return parsed;
      }
    }
    // 如果是带分隔符的格式，也转换为 UTC
    if (str.includes('-')) {
      const isoString = `${str}T00:00:00.000Z`;
      const parsed = new Date(isoString);
      if (!isNaN(parsed.getTime())) {
        return parsed;
      }
    }
    const parsed = new Date(str);
    if (isNaN(parsed.getTime())) {
      throw new Error(`无法解析日期: ${value}`);
    }
    return parsed;
  }

  private toNumberSafe(value: any): number {
    if (value === null || value === undefined || value === '') {
      return 0;
    }
    if (typeof value === 'number') {
      return value;
    }
    const parsed = Number(String(value).replace(/,/g, ''));
    if (isNaN(parsed)) {
      throw new Error(`数字格式不正确: ${value}`);
    }
    return parsed;
  }

  private toStringSafe(value: any): string | undefined {
    if (value === null || value === undefined) {
      return undefined;
    }
    return String(value).trim();
  }
}
