import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as XLSX from 'xlsx';
import { ExcelParser } from '../common/utils/excel-parser.util';
import { Sales, SalesDocument } from '../sales/schemas/sale.schema';
import {
  StoreDailyMetric,
  StoreDailyMetricDocument,
} from '../store/schemas/store-daily-metric.schema';
import { Store, StoreDocument } from '../store/schemas/store.schema';
import {
  StoreDeliveryItem,
  StoreDeliveryItemDocument,
} from '../store/schemas/store-delivery-item.schema';
import { ProductService } from '../product/product.service';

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
    @InjectModel(Store.name) private storeModel: Model<StoreDocument>,
    @InjectModel(StoreDeliveryItem.name)
    private storeDeliveryItemModel: Model<StoreDeliveryItemDocument>,
    private productService: ProductService,
  ) {}

  private readonly deliveryHeaderNames = [
    '业务日期',
    '订单编号',
    '查账日期',
    '配送时间',
    '配送计划',
    '配送方编码',
    '配送方名称',
    '门店编码',
    '门店名称',
    '门店地区',
    '门店性质',
    '门店品牌',
    '商品编码',
    '商品名称',
    '计量单位',
    '商品大类',
    '商品小类',
    '配送数量',
    '包装皮重',
    '批发价',
    '批发价金额',
    '运费价',
    '运费价金额',
    '门店对账价',
    '门店对账价金额',
    '配送来源',
    '分拣方式',
    '要货数量',
    '发货备注',
  ];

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
   * 处理门店日度经营数据（统一入口）
   * 根据平台类型分发到不同的处理方法
   */
  async processStoreMetricsFile(
    file: Express.Multer.File,
    platform: string = '美团',
    storeId: string,
  ): Promise<UploadResult> {
    const validPlatforms = ['美团', '饿了么', '京东', '线下'];
    if (!validPlatforms.includes(platform)) {
      throw new Error(
        `不支持的平台：${platform}，支持的平台：${validPlatforms.join('、')}`,
      );
    }

    if (!storeId) {
      throw new Error('门店ID（storeId）不能为空');
    }

    // 根据平台分发到不同的处理方法
    switch (platform) {
      case '美团':
        return this.processMeituanStoreMetrics(file, storeId);
      case '饿了么':
        return this.processElemeStoreMetrics(file, storeId);
      case '京东':
        return this.processJdStoreMetrics(file, storeId);
      case '线下':
        return this.processOfflineStoreMetrics(file, storeId);
      default:
        throw new Error(`未实现的平台处理：${platform}`);
    }
  }

  /**
   * 处理单店配送商品明细（3.23 单店每日配送商品明细）
   */
  async processStoreDeliveryItemsFile(
    file: Express.Multer.File,
    storeId: string,
    options?: {
      storeName?: string;
      channel?: string;
    },
  ): Promise<UploadResult> {
    if (!storeId) {
      throw new Error('门店ID（storeId）不能为空');
    }

    const workbook = XLSX.read(file.buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];

    if (!worksheet) {
      throw new Error('Excel 文件中没有工作表');
    }

    const rows = XLSX.utils.sheet_to_json<any[]>(worksheet, {
      header: 1,
      raw: true,
      blankrows: false,
      defval: '',
    });

    // 检测数据源类型：快驴（送达日期）或紫燕（业务日期）
    let headerRowIndex = rows.findIndex(
      (row) =>
        Array.isArray(row) &&
        row.some(
          (cell) =>
            typeof cell === 'string' &&
            cell.replace(/\s/g, '').includes('送达日期'),
        ),
    );

    let dataSourceType: 'kuaile' | 'ziyan' = 'kuaile'; // 快驴数据

    // 如果没有找到"送达日期"，尝试查找"业务日期"（紫燕数据）
    if (headerRowIndex < 0) {
      headerRowIndex = rows.findIndex(
        (row) =>
          Array.isArray(row) &&
          row.some(
            (cell) =>
              typeof cell === 'string' &&
              cell.replace(/\s/g, '').includes('业务日期'),
          ),
      );
      dataSourceType = 'ziyan'; // 紫燕数据
    }

    if (headerRowIndex < 0) {
      throw new Error(
        '无法识别表头，请确认文件格式是否正确（需要包含"业务日期"或"送达日期"）',
      );
    }

    const result = this.createUploadResult(0);
    const operations: any[] = [];

    for (let i = headerRowIndex + 1; i < rows.length; i++) {
      const row = rows[i];
      if (!Array.isArray(row)) {
        continue;
      }

      const hasValue = row.some(
        (cell) => cell !== null && cell !== undefined && cell !== '',
      );
      if (!hasValue) {
        continue;
      }

      const firstCell = row[0] ?? row[1];
      if (
        typeof firstCell === 'string' &&
        firstCell.replace(/\s/g, '').startsWith('合计')
      ) {
        break;
      }

      const rowNumber = i + 1;
      result.total++;

      try {
        // 根据数据源类型选择不同的构建方法
        const doc =
          dataSourceType === 'kuaile'
            ? this.buildKuaileDeliveryItemRecord(row, storeId, rowNumber, {
                storeName: options?.storeName,
                channel: options?.channel,
              })
            : this.buildStoreDeliveryItemRecord(row, storeId, rowNumber, {
                storeName: options?.storeName,
                channel: options?.channel,
              });

        // 确保 channel 字段被正确设置
        const updateDoc = { ...doc };
        // 如果 channel 是字符串，转换为 ObjectId
        let channelValue: Types.ObjectId | null = null;
        if (updateDoc.channel && typeof updateDoc.channel === 'string') {
          // 验证是否为有效的 ObjectId 格式
          if (Types.ObjectId.isValid(updateDoc.channel)) {
            channelValue = new Types.ObjectId(updateDoc.channel);
          } else {
            // 如果不是有效的 ObjectId，设置为 null
            channelValue = null;
          }
        } else if (updateDoc.channel instanceof Types.ObjectId) {
          // 如果已经是 ObjectId，直接使用
          channelValue = updateDoc.channel;
        }

        updateDoc.channel = channelValue;

        // 构建查询条件，channel 也需要转换为 ObjectId（如果是字符串）
        let filterChannel: Types.ObjectId | null = null;
        if (doc.channel && typeof doc.channel === 'string') {
          if (Types.ObjectId.isValid(doc.channel)) {
            filterChannel = new Types.ObjectId(doc.channel);
          }
        } else if (doc.channel instanceof Types.ObjectId) {
          filterChannel = doc.channel;
        }

        operations.push({
          updateOne: {
            filter: {
              storeId: doc.storeId,
              date: doc.date,
              orderId: doc.orderId,
              productCode: doc.productCode,
              channel: filterChannel ?? null,
            },
            update: { $set: updateDoc },
            upsert: true,
          },
        });

        // 自动检测并导入新商品到商品库
        if (doc.productCode && doc.productName) {
          try {
            await this.productService.createOrUpdateFromDeliveryItem({
              productCode: doc.productCode,
              name: doc.productName,
              category: doc.category,
              subCategory: doc.subCategory,
              unit: doc.unit,
              wholesalePrice: doc.wholesalePrice || 0,
              purchaseDate: doc.date,
            });
          } catch (error) {
            // 商品导入失败不影响进货记录导入，只记录警告
            console.warn(
              `商品自动导入失败 (${doc.productCode}): ${error.message}`,
            );
          }
        }

        result.success++;
      } catch (error) {
        result.failed++;
        const message =
          error instanceof Error ? error.message : JSON.stringify(error);
        result.errors.push(`第 ${rowNumber} 行数据处理失败: ${message}`);
      }
    }

    if (operations.length > 0) {
      try {
        await this.storeDeliveryItemModel.bulkWrite(operations, {
          ordered: false,
        });
      } catch (error) {
        result.errors.push(
          error.code === 11000
            ? '存在重复的配送明细记录，已按最新数据覆盖'
            : `批量写入失败: ${error.message}`,
        );
      }
    }

    return result;
  }

  /**
   * 处理美团门店日度经营数据
   */
  private async processMeituanStoreMetrics(
    file: Express.Multer.File,
    storeId: string,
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

    // 美团 Excel 字段映射（不再包含门店ID，从 body 参数获取）
    const columnMapping = {
      日期: 'date',
      门店名称: 'storeName',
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
        const metric = this.buildStoreDailyMetric(
          item,
          originalRow,
          '美团',
          storeId,
        );
        // 使用 findOneAndUpdate 配合 upsert: true 实现新数据覆盖老数据
        // 查询条件：date + storeId + platform（与唯一索引一致）
        await this.storeDailyMetricModel.findOneAndUpdate(
          {
            date: metric.date,
            storeId: metric.storeId,
            platform: metric.platform,
          },
          { $set: metric },
          { upsert: true, new: true },
        );
        result.success++;
      } catch (error) {
        result.failed++;
        const errorMsg =
          error.code === 11000
            ? `第 ${index + 1} 行数据违反唯一索引约束（可能已存在相同的 date + storeId + platform 组合）: ${error.message}`
            : `第 ${index + 1} 行数据处理失败: ${error.message}`;
        result.errors.push(errorMsg);
      }
    }

    return result;
  }

  /**
   * 处理饿了么门店日度经营数据
   */
  private async processElemeStoreMetrics(
    file: Express.Multer.File,
    storeId: string,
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

    // 饿了么 Excel 字段映射（不再包含门店编号，从 body 参数获取）
    const columnMapping = {
      日期: 'date',
      门店名称: 'storeName',
      城市名称: 'city',
      区县名称: 'district',
      有效订单: 'validOrders',
      收入: 'income', // 饿了么的"收入"字段（营业收入）
      营业额: 'revenue',
      商品销售额: 'productSales',
      打包费: 'packingFee',
      商家应收配送费: 'merchantDeliveryFee',
      支出: 'expense',
      平台技术服务费: 'commission',
      活动补贴: 'activitySubsidy',
      代金券补贴: 'voucherSubsidy',
      配送费补贴: 'deliveryFeeSubsidy',
      '商家活动成本（含满减活动）': 'merchantPromotionCost',
      顾客实付总额: 'customerPayment',
      单均实付: 'avgOrderPrice',
      下单人数: 'orderCustomers',
      新客下单人数: 'newCustomers',
      老客下单人数: 'returningCustomers',
      取消订单: 'cancelledOrders',
      商责取消数: 'merchantCancelledOrders',
    };

    // 检查必需的列（至少要有日期、门店名称）
    const requiredColumns = ['日期', '门店名称'];
    ExcelParser.validateColumns(rawData, requiredColumns);

    const data = ExcelParser.transformData(rawData, columnMapping);
    const result = this.createUploadResult(data.length);

    for (let index = 0; index < data.length; index++) {
      const item = data[index]; // 转换后的数据（只包含映射的字段）
      const originalRow = rawData[index]; // 原始 Excel 数据（包含所有字段）
      try {
        // 将原始数据完整保存到 rawData 字段中，以便后续查询详细字段
        const metric = await this.buildElemeStoreDailyMetric(
          item,
          originalRow,
          storeId,
        );
        // 使用 findOneAndUpdate 配合 upsert: true 实现新数据覆盖老数据
        // 查询条件：date + storeId + platform（与唯一索引一致）
        await this.storeDailyMetricModel.findOneAndUpdate(
          {
            date: metric.date,
            storeId: metric.storeId,
            platform: metric.platform,
          },
          { $set: metric },
          { upsert: true, new: true },
        );
        result.success++;
      } catch (error) {
        result.failed++;
        const errorMsg =
          error.code === 11000
            ? `第 ${index + 1} 行数据违反唯一索引约束（可能已存在相同的 date + storeId + platform 组合）: ${error.message}`
            : `第 ${index + 1} 行数据处理失败: ${error.message}`;
        result.errors.push(errorMsg);
      }
    }

    return result;
  }

  /**
   * 处理京东门店日度经营数据
   */
  private async processJdStoreMetrics(
    file: Express.Multer.File,
    storeId: string,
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

    // 京东 Excel 字段映射
    const columnMapping = {
      日期: 'date',
      门店名称: 'storeName',
      城市: 'city',
      收入: 'revenue', // 营业收入
      营业额: 'turnover', // 营业额（保存到 rawData）
      支出: 'expense', // 支出（保存到 rawData）
      活动补贴: 'activitySubsidy', // 活动补贴（保存到 rawData）
      顾客实付: 'customerPayment',
      有效订单: 'validOrders',
      实付单均价: 'avgOrderPrice',
      商家活动成本: 'merchantPromotionCost',
      佣金: 'commission',
      配送服务费: 'customerDeliveryFee',
    };

    // 检查必需的列（至少要有日期、门店名称）
    const requiredColumns = ['日期', '门店名称'];
    ExcelParser.validateColumns(rawData, requiredColumns);

    const data = ExcelParser.transformData(rawData, columnMapping);
    const result = this.createUploadResult(data.length);

    for (let index = 0; index < data.length; index++) {
      const item = data[index]; // 转换后的数据（只包含映射的字段）
      const originalRow = rawData[index]; // 原始 Excel 数据（包含所有字段）
      try {
        const metric = this.buildJdStoreDailyMetric(item, originalRow, storeId);
        // 使用 findOneAndUpdate 配合 upsert: true 实现新数据覆盖老数据
        // 查询条件：date + storeId + platform（与唯一索引一致）
        await this.storeDailyMetricModel.findOneAndUpdate(
          {
            date: metric.date,
            storeId: metric.storeId,
            platform: metric.platform,
          },
          { $set: metric },
          { upsert: true, new: true },
        );
        result.success++;
      } catch (error) {
        result.failed++;
        const errorMsg =
          error.code === 11000
            ? `第 ${index + 1} 行数据违反唯一索引约束（可能已存在相同的 date + storeId + platform 组合）: ${error.message}`
            : `第 ${index + 1} 行数据处理失败: ${error.message}`;
        result.errors.push(errorMsg);
      }
    }

    return result;
  }

  /**
   * 处理线下门店日度经营数据
   * 线下Excel文件格式特殊：表头在第6行，数据从第7行开始，每两行一组
   * 第一行：日期、营业(元)、实收(元)、客单量、外卖(元)
   * 第二行：星期X、折扣、客单价、空、空
   */
  private async processOfflineStoreMetrics(
    file: Express.Multer.File,
    storeId: string,
  ): Promise<UploadResult> {
    // 读取Excel文件
    const workbook = XLSX.read(file.buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];

    // 转换为数组格式，保留所有数据
    const range = XLSX.utils.decode_range(worksheet['!ref']);
    const rawRows: any[][] = [];

    for (let R = range.s.r; R <= range.e.r; ++R) {
      const row: any[] = [];
      for (let C = range.s.c; C <= range.e.c; ++C) {
        const cellAddress = XLSX.utils.encode_cell({ c: C, r: R });
        const cell = worksheet[cellAddress];
        row.push(cell ? cell.v : '');
      }
      rawRows.push(row);
    }

    // 查找表头行（包含"业务日期"的行）
    let headerRowIndex = -1;
    let storeName = '';

    for (let i = 0; i < rawRows.length; i++) {
      const row = rawRows[i];
      const rowText = row.join(' ');

      // 查找门店名称（通常在文件开头）
      if (rowText.includes('门店名称') && !storeName) {
        const nameMatch = row.find(
          (cell) =>
            cell &&
            typeof cell === 'string' &&
            cell.includes('店') &&
            !cell.includes('门店名称'),
        );
        if (nameMatch) {
          // 提取门店名称，可能格式为：80089224-昆山湖滨花园店(渝拌川,营业中)
          const match = nameMatch.match(/-([^()]+)/);
          if (match) {
            storeName = match[1].trim();
          } else {
            storeName = nameMatch.replace(/门店名称[：:]\s*/, '').trim();
          }
        }
      }

      // 查找表头行
      if (rowText.includes('业务日期')) {
        headerRowIndex = i;
        break;
      }
    }

    if (headerRowIndex < 0) {
      return {
        total: 0,
        success: 0,
        failed: 0,
        errors: ['未找到表头行（业务日期）'],
      };
    }

    if (!storeName) {
      // 如果没找到门店名称，尝试从storeId查询
      try {
        const store = await this.storeModel.findById(storeId).exec();
        if (store) {
          storeName = store.storeName;
        }
      } catch (error) {
        // 忽略错误，使用默认值
      }
    }

    if (!storeName) {
      storeName = '未知门店';
    }

    // 从表头下一行开始解析数据
    const dataStartRow = headerRowIndex + 1;
    const result = this.createUploadResult(0);

    // 逐行扫描，找到日期行后，下一行就是信息行
    for (let i = dataStartRow; i < rawRows.length; i++) {
      const currentRow = rawRows[i];

      // 跳过空行
      if (!currentRow || currentRow.every((cell) => !cell || cell === '')) {
        continue;
      }

      // 检查是否是日期行（列1应该是日期格式）
      const dateCell = currentRow[1];
      if (
        !dateCell ||
        typeof dateCell !== 'string' ||
        !dateCell.match(/^\d{4}-\d{2}-\d{2}/)
      ) {
        continue;
      }

      // 找到日期行，下一行就是信息行
      const dateRow = currentRow;
      const infoRow = i + 1 < rawRows.length ? rawRows[i + 1] : [];

      try {
        // 解析数据
        // 根据实际Excel结构：
        // 表头：列1=业务日期, 列3=营业(元), 列4=实收(元), 列5=客单量/价, 列6=外卖(元)
        // 日期行：列1=日期, 列3=营业(元), 列4=实收(元), 列5=客单量, 列6=外卖(元)
        // 信息行：列1=星期, 列4=折扣, 列5=客单价, 列6=0
        const dateStr = String(dateCell).trim();
        // 营业(元) - 忽略，不导入（列3）
        const revenue = this.toNumberSafe(dateRow[4]); // 实收(元) -> 营业收入（列4）
        const validOrders = this.toNumberSafe(dateRow[5]); // 客单量（列5）
        const avgOrderPrice = this.toNumberSafe(infoRow[5]); // 客单价 - infoRow列5

        // 构建数据对象
        const item = {
          date: dateStr,
          storeName,
          revenue, // 实收(元)映射为营业收入
          validOrders,
          avgOrderPrice,
        };

        const rawRow = {
          dateRow: dateRow.filter((cell) => cell !== ''),
          infoRow: infoRow.filter((cell) => cell !== ''),
        };

        const metric = this.buildOfflineStoreDailyMetric(item, rawRow, storeId);

        // 使用 findOneAndUpdate 配合 upsert: true 实现新数据覆盖老数据
        await this.storeDailyMetricModel.findOneAndUpdate(
          {
            date: metric.date,
            storeId: metric.storeId,
            platform: metric.platform,
          },
          { $set: metric },
          { upsert: true, new: true },
        );

        result.total++;
        result.success++;

        // 跳过下一行（信息行），因为已经处理过了
        i++;
      } catch (error) {
        result.total++;
        result.failed++;
        const dataGroupNum = result.total;
        const errorMsg =
          error.code === 11000
            ? `第 ${dataGroupNum} 组数据违反唯一索引约束: ${error.message}`
            : `第 ${dataGroupNum} 组数据处理失败: ${error.message}`;
        result.errors.push(errorMsg);
      }
    }

    return result;
  }

  /**
   * 构建饿了么门店日度经营数据
   */
  private async buildElemeStoreDailyMetric(
    item: Record<string, any>,
    rawRow: Record<string, any>,
    storeId: string,
  ): Promise<Partial<StoreDailyMetric>> {
    const date = this.parseDate(item.date);
    if (!item.storeName) {
      throw new Error('缺少门店名称');
    }
    if (!storeId) {
      throw new Error('缺少门店 ID');
    }

    // 使用传入的 storeId，不再从文件中读取门店编号
    return {
      storeId: String(storeId),
      storeName: String(item.storeName),
      date,
      platform: '饿了么',
      city: this.toStringSafe(item.city),
      district: this.toStringSafe(item.district),
      // 饿了么中"收入"才是营业收入，"营业额"不是营业收入
      revenue: this.toNumberSafe(item.income || 0),
      customerDeliveryFee: this.toNumberSafe(item.merchantDeliveryFee || 0),
      merchantPromotionCost: this.toNumberSafe(item.merchantPromotionCost || 0),
      customerPayment: this.toNumberSafe(item.customerPayment || 0),
      validOrders: this.toNumberSafe(item.validOrders || 0),
      avgOrderPrice: this.toNumberSafe(item.avgOrderPrice || 0),
      commission: this.toNumberSafe(item.commission || 0),
      orderCustomers: this.toNumberSafe(item.orderCustomers || 0),
      newCustomers: this.toNumberSafe(item.newCustomers || 0),
      returningCustomers: this.toNumberSafe(item.returningCustomers || 0),
      cancelledOrders: this.toNumberSafe(item.cancelledOrders || 0),
      merchantCancelledOrders: this.toNumberSafe(
        item.merchantCancelledOrders || 0,
      ),
      rawData: rawRow,
    };
  }

  /**
   * 构建京东门店日度经营数据
   */
  private buildJdStoreDailyMetric(
    item: Record<string, any>,
    rawRow: Record<string, any>,
    storeId: string,
  ): Partial<StoreDailyMetric> {
    const date = this.parseDate(item.date);
    if (!item.storeName) {
      throw new Error('缺少门店名称');
    }
    if (!storeId) {
      throw new Error('缺少门店 ID');
    }

    return {
      storeId: String(storeId),
      storeName: String(item.storeName),
      date,
      platform: '京东',
      city: this.toStringSafe(item.city),
      // 京东中"收入"是营业收入
      revenue: this.toNumberSafe(item.revenue || 0),
      customerDeliveryFee: this.toNumberSafe(item.customerDeliveryFee || 0),
      merchantPromotionCost: this.toNumberSafe(item.merchantPromotionCost || 0),
      customerPayment: this.toNumberSafe(item.customerPayment || 0),
      validOrders: this.toNumberSafe(item.validOrders || 0),
      avgOrderPrice: this.toNumberSafe(item.avgOrderPrice || 0),
      commission: this.toNumberSafe(item.commission || 0),
      // 京东数据中没有的字段使用默认值0
      orderCustomers: 0,
      newCustomers: 0,
      returningCustomers: 0,
      cancelledOrders: 0,
      merchantCancelledOrders: 0,
      peakBusinessScore: 0,
      // 保存完整的原始数据，包括曝光人数、入店人数、转化率等详细字段
      rawData: rawRow,
    };
  }

  /**
   * 构建线下门店日度经营数据
   */
  private buildOfflineStoreDailyMetric(
    item: Record<string, any>,
    rawRow: Record<string, any>,
    storeId: string,
  ): Partial<StoreDailyMetric> {
    const date = this.parseDate(item.date);
    if (!item.storeName) {
      throw new Error('缺少门店名称');
    }
    if (!storeId) {
      throw new Error('缺少门店 ID');
    }

    return {
      storeId: String(storeId),
      storeName: String(item.storeName),
      date,
      platform: '线下',
      // 线下数据字段映射
      revenue: this.toNumberSafe(item.revenue || 0), // 实收(元) -> 营业收入
      customerPayment: 0, // 线下数据没有顾客实付概念，设为0
      validOrders: this.toNumberSafe(item.validOrders || 0), // 客单量 -> 有效订单
      avgOrderPrice: this.toNumberSafe(item.avgOrderPrice || 0), // 客单价 -> 实付单均价
      // 线下数据没有的字段使用默认值0
      customerDeliveryFee: 0,
      merchantPromotionCost: 0,
      commission: 0,
      orderCustomers: 0,
      newCustomers: 0,
      returningCustomers: 0,
      cancelledOrders: 0,
      merchantCancelledOrders: 0,
      peakBusinessScore: 0,
      rawData: rawRow,
    };
  }

  private buildStoreDeliveryItemRecord(
    row: any[],
    storeId: string,
    rowNumber: number,
    options?: {
      storeName?: string;
      channel?: string;
    },
  ): Partial<StoreDeliveryItem> {
    if (!storeId) {
      throw new Error('缺少门店 ID');
    }

    const orderId = this.toStringSafe(row[1]);
    if (!orderId) {
      throw new Error(`第 ${rowNumber} 行缺少订单编号`);
    }

    const productName = this.toStringSafe(row[13]);
    if (!productName) {
      throw new Error(`第 ${rowNumber} 行缺少商品名称`);
    }

    const productCode = this.toStringSafe(row[12]) || productName;
    const storeName =
      this.toStringSafe(options?.storeName) ||
      this.toStringSafe(row[8]) ||
      '未知门店';

    return {
      storeId: String(storeId),
      storeName,
      storeCode: this.toStringSafe(row[7]),
      storeRegion: this.toStringSafe(row[9]),
      storeType: this.toStringSafe(row[10]),
      storeBrand: this.toStringSafe(row[11]),
      date: this.parseDate(row[0]),
      settlementDate: this.parseExcelDateValue(row[2]),
      deliveryTime: this.parseExcelDateValue(row[3]),
      planCode: this.toStringSafe(row[4]),
      deliveryCompanyCode: this.toStringSafe(row[5]),
      deliveryCompanyName: this.toStringSafe(row[6]),
      orderId,
      productCode,
      productName,
      unit: this.toStringSafe(row[14]),
      category: this.toStringSafe(row[15]),
      subCategory: this.toStringSafe(row[16]),
      quantity: this.toNumberSafe(row[17]),
      packageWeight: this.toNumberSafe(row[18]),
      wholesalePrice: this.toNumberSafe(row[19]),
      wholesaleAmount: this.toNumberSafe(row[20]),
      freightPrice: this.toNumberSafe(row[21]),
      freightAmount: this.toNumberSafe(row[22]),
      storeSettlePrice: this.toNumberSafe(row[23]),
      storeSettleAmount: this.toNumberSafe(row[24]),
      source: this.toStringSafe(row[25]),
      sortingType: this.toStringSafe(row[26]),
      requestQuantity: this.toStringSafe(row[27]),
      remark: this.toStringSafe(row[28]),
      // channel 字段：如果有值则使用，否则保持 undefined（后续会处理为 null）
      channel: options?.channel ? String(options.channel).trim() : undefined,
      rawData: this.buildDeliveryRawData(row),
    };
  }

  /**
   * 构建快驴进货数据记录
   * 快驴数据格式：
   * 索引0: 门店名称
   * 索引1: 下单门店名称
   * 索引2: 下单日期
   * 索引3: 送达日期（业务日期）
   * 索引4: 商城订单编号
   * 索引5: 系统订单编号（orderId）
   * 索引6: 单据类型
   * 索引7: 订单类型
   * 索引8: 档口
   * 索引9: 商品分类（category）
   * 索引10: 品牌
   * 索引11: 商品名称（productName）
   * 索引12: 规格型号
   * 索引13: 售价（wholesalePrice）
   * 索引14: 数量（quantity）
   * 索引15: 优惠金额
   * 索引16: 下单金额
   * 索引17: 多退少补金额
   * 索引18: 应结算金额（storeSettlePrice）
   */
  private buildKuaileDeliveryItemRecord(
    row: any[],
    storeId: string,
    rowNumber: number,
    options?: {
      storeName?: string;
      channel?: string;
    },
  ): Partial<StoreDeliveryItem> {
    if (!storeId) {
      throw new Error('缺少门店 ID');
    }

    const orderId = this.toStringSafe(row[5]); // 系统订单编号
    if (!orderId) {
      throw new Error(`第 ${rowNumber} 行缺少订单编号`);
    }

    const productName = this.toStringSafe(row[11]);
    if (!productName) {
      throw new Error(`第 ${rowNumber} 行缺少商品名称`);
    }

    // 使用商品名称作为商品编码（如果没有单独的编码字段）
    const productCode = this.toStringSafe(row[12]) || productName;
    const storeName =
      this.toStringSafe(options?.storeName) ||
      this.toStringSafe(row[0]) ||
      '未知门店';

    // 计算批发金额 = 售价 * 数量
    const wholesalePrice = this.toNumberSafe(row[13]); // 售价
    const quantity = this.toNumberSafe(row[14]); // 数量
    const wholesaleAmount = wholesalePrice * quantity;

    return {
      storeId: String(storeId),
      storeName,
      date: this.parseDate(row[3]), // 送达日期作为业务日期
      orderId,
      productCode,
      productName,
      category: this.toStringSafe(row[9]), // 商品分类
      quantity,
      wholesalePrice,
      wholesaleAmount,
      // 应结算金额就是实际支付金额
      storeSettlePrice: this.toNumberSafe(row[18]), // 应结算金额
      storeSettleAmount: this.toNumberSafe(row[18]), // 应结算金额
      // 保存原始数据
      rawData: {
        门店名称: row[0],
        下单门店名称: row[1],
        下单日期: row[2],
        送达日期: row[3],
        商城订单编号: row[4],
        系统订单编号: row[5],
        单据类型: row[6],
        订单类型: row[7],
        档口: row[8],
        商品分类: row[9],
        品牌: row[10],
        商品名称: row[11],
        规格型号: row[12],
        售价: row[13],
        数量: row[14],
        优惠金额: row[15],
        下单金额: row[16],
        多退少补金额: row[17],
        应结算金额: row[18],
      },
      // channel 字段：如果有值则使用，否则保持 undefined（后续会处理为 null）
      channel: options?.channel ? String(options.channel).trim() : undefined,
    };
  }

  private buildDeliveryRawData(row: any[]): Record<string, any> {
    const raw: Record<string, any> = {};
    this.deliveryHeaderNames.forEach((header, index) => {
      raw[header] = row[index];
    });
    return raw;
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
    storeId: string,
  ): Partial<StoreDailyMetric> {
    const date = this.parseDate(item.date);
    if (!item.storeName) {
      throw new Error('缺少门店名称');
    }
    if (!storeId) {
      throw new Error('缺少门店 ID');
    }

    // 验证平台值
    const validPlatforms = ['美团', '饿了么', '京东', '线下'];
    const finalPlatform = validPlatforms.includes(platform) ? platform : '美团';

    return {
      storeId: String(storeId), // 使用传入的 storeId，不从文件中读取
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

  private parseExcelDateValue(value: any): Date | undefined {
    if (value === null || value === undefined || value === '') {
      return undefined;
    }

    if (value instanceof Date) {
      return value;
    }

    if (typeof value === 'number') {
      return new Date(ExcelParser.convertExcelDate(value));
    }

    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) {
        return undefined;
      }
      const parsed = new Date(trimmed);
      if (!isNaN(parsed.getTime())) {
        return parsed;
      }
    }

    return undefined;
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
