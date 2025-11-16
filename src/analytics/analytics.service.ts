import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Sales, SalesDocument, Platform } from '../sales/schemas/sale.schema';

export interface SalesStats {
  totalSales: number;
  totalAmount: number;
  avgOrderValue: number;
  totalOrders: number;
  productStats: Array<{
    productId: string;
    name: string;
    quantity: number;
    amount: number;
    avgPrice: number;
  }>;
  storeStats: Array<{
    storeName: string;
    quantity: number;
    amount: number;
  }>;
  dateStats: Array<{
    date: string;
    quantity: number;
    amount: number;
  }>;
}

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectModel(Sales.name) private salesModel: Model<SalesDocument>,
  ) {}

  /**
   * 获取跨平台销售统计
   */
  async getCrossPlatformStats(
    startDate: Date,
    endDate: Date,
  ): Promise<Record<Platform, SalesStats>> {
    const platforms: Platform[] = ['meituan', 'eleme', 'jd', 'offline'];
    const results: Record<Platform, SalesStats> = {} as any;

    for (const platform of platforms) {
      results[platform] = await this.getPlatformStats(
        platform,
        startDate,
        endDate,
      );
    }

    return results;
  }

  /**
   * 获取特定平台的销售统计
   */
  async getPlatformStats(
    platform: Platform,
    startDate: Date,
    endDate: Date,
  ): Promise<SalesStats> {
    const pipeline = [
      {
        $match: {
          platform,
          orderDate: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: null,
          totalSales: { $sum: '$quantity' },
          totalAmount: { $sum: '$amount' },
          totalOrders: { $sum: 1 },
        },
      },
    ];

    const totalStats = await this.salesModel.aggregate(pipeline).exec();
    const stats = totalStats[0] || {
      totalSales: 0,
      totalAmount: 0,
      totalOrders: 0,
    };

    const productStats = await this.getProductStats(
      platform,
      startDate,
      endDate,
    );
    const storeStats = await this.getStoreStats(platform, startDate, endDate);
    const dateStats = await this.getDateStats(platform, startDate, endDate);

    return {
      totalSales: stats.totalSales,
      totalAmount: stats.totalAmount,
      totalOrders: stats.totalOrders,
      avgOrderValue:
        stats.totalOrders > 0 ? stats.totalAmount / stats.totalOrders : 0,
      productStats,
      storeStats,
      dateStats,
    };
  }

  /**
   * 获取商品统计
   */
  private async getProductStats(
    platform: Platform,
    startDate: Date,
    endDate: Date,
  ) {
    const pipeline = [
      {
        $match: {
          platform,
          orderDate: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: { productId: '$productId', name: '$name' },
          quantity: { $sum: '$quantity' },
          amount: { $sum: '$amount' },
        },
      },
      {
        $project: {
          _id: 0,
          productId: '$_id.productId',
          name: '$_id.name',
          quantity: 1,
          amount: 1,
          avgPrice: { $divide: ['$amount', '$quantity'] },
        },
      },
      {
        $sort: { amount: -1 as -1 },
      },
    ];

    return this.salesModel.aggregate(pipeline).exec();
  }

  /**
   * 获取门店统计
   */
  private async getStoreStats(
    platform: Platform,
    startDate: Date,
    endDate: Date,
  ) {
    const pipeline = [
      {
        $match: {
          platform,
          orderDate: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: '$storeName',
          quantity: { $sum: '$quantity' },
          amount: { $sum: '$amount' },
        },
      },
      {
        $project: {
          _id: 0,
          storeName: '$_id',
          quantity: 1,
          amount: 1,
        },
      },
      {
        $sort: { amount: -1 as -1 },
      },
    ];

    return this.salesModel.aggregate(pipeline).exec();
  }

  /**
   * 获取日期统计
   */
  private async getDateStats(
    platform: Platform,
    startDate: Date,
    endDate: Date,
  ) {
    const pipeline = [
      {
        $match: {
          platform,
          orderDate: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$orderDate' },
          },
          quantity: { $sum: '$quantity' },
          amount: { $sum: '$amount' },
        },
      },
      {
        $project: {
          _id: 0,
          date: '$_id',
          quantity: 1,
          amount: 1,
        },
      },
      {
        $sort: { date: 1 as const },
      },
    ];

    return this.salesModel.aggregate(pipeline).exec();
  }

  /**
   * 获取综合统计（所有平台）
   */
  async getOverallStats(startDate: Date, endDate: Date) {
    const pipeline = [
      {
        $match: {
          orderDate: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: null,
          totalSales: { $sum: '$quantity' },
          totalAmount: { $sum: '$amount' },
          totalOrders: { $sum: 1 },
          platformStats: {
            $push: {
              platform: '$platform',
              quantity: '$quantity',
              amount: '$amount',
            },
          },
        },
      },
      {
        $project: {
          _id: 0,
          totalSales: 1,
          totalAmount: 1,
          totalOrders: 1,
          avgOrderValue: { $divide: ['$totalAmount', '$totalOrders'] },
        },
      },
    ];

    const result = await this.salesModel.aggregate(pipeline).exec();
    return result[0] || null;
  }

  /**
   * 获取平台对比数据
   */
  async getPlatformComparison(startDate: Date, endDate: Date) {
    const pipeline = [
      {
        $match: {
          orderDate: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: '$platform',
          totalSales: { $sum: '$quantity' },
          totalAmount: { $sum: '$amount' },
          avgOrderValue: { $avg: '$amount' },
          totalOrders: { $sum: 1 },
        },
      },
      {
        $project: {
          _id: 0,
          platform: '$_id',
          totalSales: 1,
          totalAmount: 1,
          avgOrderValue: 1,
          totalOrders: 1,
        },
      },
      {
        $sort: { totalAmount: -1 as -1 },
      },
    ];

    return this.salesModel.aggregate(pipeline).exec();
  }
}
