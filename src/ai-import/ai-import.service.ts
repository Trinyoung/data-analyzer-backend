import { Injectable, Logger } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { ExcelParser, ExcelData } from '../common/utils/excel-parser.util';
import { PlatformDetectionResult } from './interfaces/platform-detection.interface';
import { DataQualityIssue } from './interfaces/data-quality.interface';
import { FileAnalysisResult } from './interfaces/analysis-result.interface';

/**
 * 智能数据导入服务
 * 提供平台识别、字段映射、数据质量检查等功能
 */
@Injectable()
export class AiImportService {
  private readonly logger = new Logger(AiImportService.name);

  /**
   * 平台关键词库（用于平台识别）
   * 使用 Set 存储关键词以提高匹配性能
   */
  private readonly PLATFORM_KEYWORDS = {
    美团: [
      '美团',
      'meituan',
      '订单日期',
      '有效订单',
      '实付单均价',
      '高峰营业时长得分',
      '商家活动支出',
      '顾客配送费',
      '下单人数',
      '下单新客',
      '下单老客',
      '商责取消订单',
    ],
    饿了么: [
      '饿了么',
      'eleme',
      '曝光人数',
      '进店人数',
      '转化率',
      '城市名称',
      '区县名称',
      '商品销售额',
      '打包费',
      '商家应收配送费',
      '平台技术服务费',
      '活动补贴',
      '代金券补贴',
      '配送费补贴',
      '商家活动成本',
      '新客下单人数',
      '老客下单人数',
      '商责取消数',
    ],
    京东: [
      '京东',
      'jd',
      '收入',
      '营业额',
      '商家活动成本',
      '配送服务费',
      '实付单均价',
    ],
    线下: ['线下', 'offline', '业务日期', '营业', '实收', '客单量', '客单价'],
  };

  /**
   * 平台关键词 Set（用于快速查找）
   * 在构造函数中初始化
   */
  private readonly PLATFORM_KEYWORDS_SET: Record<string, Set<string>>;

  constructor() {
    // 初始化平台关键词 Set
    this.PLATFORM_KEYWORDS_SET = Object.keys(this.PLATFORM_KEYWORDS).reduce(
      (acc, platform) => {
        acc[platform] = new Set(
          this.PLATFORM_KEYWORDS[platform].map((k) => k.toLowerCase()),
        );
        return acc;
      },
      {} as Record<string, Set<string>>,
    );
  }

  /**
   * 字段映射模板（基于现有代码中的 columnMapping）
   */
  private readonly FIELD_MAPPING_TEMPLATES = {
    美团: {
      date: ['日期', '订单日期', 'date'],
      storeName: ['门店名称', '店铺名称'],
      province: ['省份'],
      city: ['门店所在城市', '城市'],
      district: ['区县市', '区县'],
      revenue: ['营业收入', '收入', '营业额'],
      customerDeliveryFee: ['顾客配送费（跑腿/自配送）', '顾客配送费'],
      merchantPromotionCost: ['商家活动支出'],
      customerPayment: ['顾客实付'],
      validOrders: ['有效订单', '订单数'],
      avgOrderPrice: ['实付单均价', '客单价'],
      commission: ['佣金'],
      orderCustomers: ['下单人数'],
      newCustomers: ['下单新客'],
      returningCustomers: ['下单老客'],
      cancelledOrders: ['取消订单'],
      merchantCancelledOrders: ['商责取消订单'],
      peakBusinessScore: ['高峰营业时长得分'],
    },
    饿了么: {
      date: ['日期'],
      storeName: ['门店名称', '店铺名称'],
      city: ['城市名称', '城市'],
      district: ['区县名称', '区县'],
      revenue: ['营业额', '收入'],
      income: ['收入'],
      productSales: ['商品销售额'],
      packingFee: ['打包费'],
      merchantDeliveryFee: ['商家应收配送费'],
      expense: ['支出'],
      commission: ['平台技术服务费', '佣金'],
      activitySubsidy: ['活动补贴'],
      voucherSubsidy: ['代金券补贴'],
      deliveryFeeSubsidy: ['配送费补贴'],
      merchantPromotionCost: ['商家活动成本（含满减活动）', '商家活动成本'],
      customerPayment: ['顾客实付总额', '顾客实付'],
      avgOrderPrice: ['单均实付', '实付单均价', '客单价'],
      validOrders: ['有效订单', '订单数'],
      orderCustomers: ['下单人数'],
      newCustomers: ['新客下单人数', '下单新客'],
      returningCustomers: ['老客下单人数', '下单老客'],
      cancelledOrders: ['取消订单'],
      merchantCancelledOrders: ['商责取消数', '商责取消订单'],
    },
    京东: {
      date: ['日期'],
      storeName: ['门店名称', '店铺名称'],
      city: ['城市'],
      revenue: ['收入', '营业收入', '营业额'],
      turnover: ['营业额'],
      expense: ['支出'],
      activitySubsidy: ['活动补贴'],
      customerPayment: ['顾客实付'],
      validOrders: ['有效订单', '订单数'],
      avgOrderPrice: ['实付单均价', '客单价'],
      merchantPromotionCost: ['商家活动成本'],
      commission: ['佣金'],
      customerDeliveryFee: ['配送服务费'],
    },
    线下: {
      date: ['业务日期', '日期'],
      storeName: ['门店名称'],
      revenue: ['实收', '营业收入', '收入'],
      validOrders: ['客单量', '有效订单', '订单数'],
      avgOrderPrice: ['客单价', '实付单均价'],
    },
  };

  /**
   * 分析文件，返回平台识别、字段映射、数据质量检查等结果
   */
  async analyzeFile(file: Express.Multer.File): Promise<FileAnalysisResult> {
    // 1. 解析文件
    let rawData: ExcelData[];
    let headers: string[];
    let sampleRows: ExcelData[];

    try {
      // 尝试使用标准解析方法
      rawData = await ExcelParser.parseFile(file);
      if (!rawData || rawData.length === 0) {
        throw new Error('文件中没有数据');
      }

      headers = Object.keys(rawData[0]);
      sampleRows = rawData.slice(0, 5); // 取前5行作为样本（限制性能）
    } catch (error) {
      // 如果标准解析失败，可能是线下数据格式（特殊格式）
      // 尝试使用 XLSX 直接解析
      this.logger.warn('标准解析失败，尝试特殊格式解析', error.message);
      const result = this.parseSpecialFormat(file);
      if (result) {
        rawData = result.data;
        headers = result.headers;
        sampleRows = rawData.slice(0, 5);
      } else {
        throw new Error(`文件解析失败: ${error.message}`);
      }
    }

    // 2. 平台识别
    const platformDetection = this.detectPlatform(headers, sampleRows);

    // 3. 字段映射
    const fieldMappings = this.generateFieldMappings(
      headers,
      platformDetection.platform,
    );

    // 4. 数据质量检查（限制检查行数以提高性能）
    const maxQualityCheckRows = Math.min(100, rawData.length);
    const qualityIssues = this.checkDataQuality(
      rawData.slice(0, maxQualityCheckRows),
      fieldMappings,
    );

    // 5. 生成预览数据（最多5行，限制性能）
    const previewRows = Math.min(5, rawData.length);
    const preview = this.generatePreview(
      rawData.slice(0, previewRows),
      fieldMappings,
    );

    // 6. 生成建议列表
    const suggestions = this.generateSuggestions(
      platformDetection,
      fieldMappings,
      qualityIssues,
    );

    // 7. 返回完整结果
    return {
      platformDetection,
      fieldMappings,
      qualityIssues,
      preview,
      suggestions,
      fileInfo: {
        rowCount: rawData.length,
        columnCount: headers.length,
        columns: headers,
      },
    };
  }

  /**
   * 检测平台类型
   */
  private detectPlatform(
    headers: string[],
    sampleRows: ExcelData[],
  ): PlatformDetectionResult {
    const scores: Record<string, number> = {
      美团: 0,
      饿了么: 0,
      京东: 0,
      线下: 0,
    };

    const reasons: Record<string, string[]> = {
      美团: [],
      饿了么: [],
      京东: [],
      线下: [],
    };

    // 表头关键词匹配（权重 2）- 使用 Set 优化性能
    const headerText = headers.join(' ').toLowerCase();
    // const headerWords = new Set(headerText.split(/\s+/));
    for (const [platform, keywordSet] of Object.entries(
      this.PLATFORM_KEYWORDS_SET,
    )) {
      for (const keyword of keywordSet) {
        if (headerText.includes(keyword)) {
          scores[platform] += 2;
          if (reasons[platform].length < 5) {
            reasons[platform].push(
              `表头包含关键词: ${this.PLATFORM_KEYWORDS[platform].find((k) => k.toLowerCase() === keyword)}`,
            );
          }
        }
      }
    }

    // 样本数据匹配（权重 1）- 限制样本行数以提高性能
    const limitedSampleRows = sampleRows.slice(0, 5); // 最多5行
    for (const row of limitedSampleRows) {
      const rowText = Object.values(row).join(' ').toLowerCase();
      for (const [platform, keywordSet] of Object.entries(
        this.PLATFORM_KEYWORDS_SET,
      )) {
        for (const keyword of keywordSet) {
          if (rowText.includes(keyword)) {
            scores[platform] += 1;
            if (reasons[platform].length < 5) {
              // 限制原因数量
              reasons[platform].push(
                `数据内容包含关键词: ${this.PLATFORM_KEYWORDS[platform].find((k) => k.toLowerCase() === keyword)}`,
              );
            }
          }
        }
      }
    }

    // 特殊处理：线下数据通常包含"业务日期"
    if (headers.some((h) => h && h.includes('业务日期'))) {
      scores['线下'] += 5; // 高权重
      reasons['线下'].push('检测到"业务日期"字段（线下数据特征）');
    }

    // 找出得分最高的平台
    let maxScore = 0;
    let detectedPlatform: '美团' | '饿了么' | '京东' | '线下' = '美团';

    for (const [platform, score] of Object.entries(scores)) {
      if (score > maxScore) {
        maxScore = score;
        detectedPlatform = platform as any;
      }
    }

    // 计算置信度
    // 总可能得分 = (表头关键词数 * 2) + (样本行数 * 关键词数)
    const totalPossibleScore =
      Object.values(this.PLATFORM_KEYWORDS[detectedPlatform]).length * 2 +
      sampleRows.length *
        Object.values(this.PLATFORM_KEYWORDS[detectedPlatform]).length;
    const confidence =
      totalPossibleScore > 0 ? maxScore / totalPossibleScore : 0;

    // 如果置信度太低，使用默认值
    if (confidence < 0.1 && maxScore === 0) {
      detectedPlatform = '美团'; // 默认平台
      reasons[detectedPlatform].push('未检测到明确平台特征，使用默认平台');
    }

    return {
      platform: detectedPlatform,
      confidence: Math.min(confidence, 1), // 确保不超过1
      reasons: reasons[detectedPlatform].slice(0, 5), // 最多返回5个原因
    };
  }

  /**
   * 生成字段映射
   */
  private generateFieldMappings(
    headers: string[],
    platform: '美团' | '饿了么' | '京东' | '线下',
  ): Record<string, string> {
    const mappings: Record<string, string> = {};
    const template = this.FIELD_MAPPING_TEMPLATES[platform];

    if (!template) {
      this.logger.warn(`未找到平台 ${platform} 的字段映射模板`);
      return mappings;
    }

    // 创建表头索引（不区分大小写）
    const headerMap = new Map<string, string>();
    for (const header of headers) {
      if (header) {
        headerMap.set(header.toLowerCase().trim(), header);
      }
    }

    // 遍历每个目标字段，查找匹配的源字段
    for (const [targetField, possibleNames] of Object.entries(template)) {
      for (const possibleName of possibleNames) {
        const lowerName = possibleName.toLowerCase().trim();
        if (headerMap.has(lowerName)) {
          const sourceField = headerMap.get(lowerName);
          mappings[targetField] = sourceField;
          break; // 找到第一个匹配就停止
        }
      }
    }

    return mappings;
  }

  /**
   * 检查数据质量
   */
  private checkDataQuality(
    data: ExcelData[],
    fieldMappings: Record<string, string>,
  ): DataQualityIssue[] {
    const issues: DataQualityIssue[] = [];

    // 必需字段检查
    if (!fieldMappings.date) {
      issues.push({
        type: 'missing_field',
        severity: 'error',
        message: '缺少必需字段：日期（date）',
        row: 0,
        field: 'date',
      });
    }

    if (!fieldMappings.storeName) {
      issues.push({
        type: 'missing_field',
        severity: 'error',
        message: '缺少必需字段：门店名称（storeName）',
        row: 0,
        field: 'storeName',
      });
    }

    if (data.length === 0) {
      return issues;
    }

    // 逐行检查数据质量
    for (let i = 0; i < data.length; i++) {
      const row = data[i];
      const rowNum = i + 1;

      // 日期格式验证
      if (fieldMappings.date) {
        const dateValue = row[fieldMappings.date];
        if (dateValue === null || dateValue === undefined || dateValue === '') {
          issues.push({
            type: 'empty_value',
            severity: 'error',
            message: `第 ${rowNum} 行：日期字段为空`,
            row: rowNum,
            field: 'date',
          });
        } else if (!this.isValidDate(dateValue)) {
          issues.push({
            type: 'invalid_date',
            severity: 'warning',
            message: `第 ${rowNum} 行：日期格式可能不正确 (${dateValue})`,
            row: rowNum,
            field: 'date',
          });
        }
      }

      // 门店名称空值检查
      if (fieldMappings.storeName) {
        const storeNameValue = row[fieldMappings.storeName];
        if (
          storeNameValue === null ||
          storeNameValue === undefined ||
          storeNameValue === ''
        ) {
          issues.push({
            type: 'empty_value',
            severity: 'warning',
            message: `第 ${rowNum} 行：门店名称为空`,
            row: rowNum,
            field: 'storeName',
          });
        }
      }

      // 数值字段验证
      const numericFields = [
        'revenue',
        'validOrders',
        'avgOrderPrice',
        'commission',
        'customerPayment',
      ];

      for (const field of numericFields) {
        if (fieldMappings[field]) {
          const value = row[fieldMappings[field]];
          if (value !== null && value !== undefined && value !== '') {
            const numValue = Number(value);
            if (isNaN(numValue)) {
              issues.push({
                type: 'invalid_number',
                severity: 'warning',
                message: `第 ${rowNum} 行：字段 ${fieldMappings[field]} 不是有效数字 (${value})`,
                row: rowNum,
                field: field,
              });
            } else if (numValue < 0 && field === 'revenue') {
              // 营业收入不应该为负数
              issues.push({
                type: 'outlier',
                severity: 'warning',
                message: `第 ${rowNum} 行：营业收入为负数 (${numValue})`,
                row: rowNum,
                field: field,
              });
            }
          }
        }
      }
    }

    return issues;
  }

  /**
   * 验证日期格式
   */
  private isValidDate(value: any): boolean {
    if (!value) {
      return false;
    }

    // 如果是 Date 对象
    if (value instanceof Date) {
      return !isNaN(value.getTime());
    }

    // 如果是数字（可能是 Excel 日期序列号）
    if (typeof value === 'number') {
      return value > 0 && value < 100000; // 合理的日期序列号范围
    }

    // 如果是字符串
    if (typeof value === 'string') {
      const trimmed = value.trim();
      // 检查常见日期格式
      const datePatterns = [
        /^\d{4}-\d{2}-\d{2}$/, // YYYY-MM-DD
        /^\d{4}\/\d{2}\/\d{2}$/, // YYYY/MM/DD
        /^\d{4}\.\d{2}\.\d{2}$/, // YYYY.MM.DD
        /^\d{2}\/\d{2}\/\d{4}$/, // MM/DD/YYYY
        /^\d{2}-\d{2}-\d{4}$/, // MM-DD-YYYY
      ];

      for (const pattern of datePatterns) {
        if (pattern.test(trimmed)) {
          return true;
        }
      }

      // 尝试解析为日期
      const parsed = new Date(trimmed);
      return !isNaN(parsed.getTime());
    }

    return false;
  }

  /**
   * 生成预览数据
   */
  private generatePreview(
    data: ExcelData[],
    fieldMappings: Record<string, string>,
  ): any[] {
    const preview: any[] = [];

    for (const row of data) {
      const previewRow: any = {};
      for (const [targetField, sourceField] of Object.entries(fieldMappings)) {
        previewRow[targetField] = row[sourceField];
      }
      preview.push(previewRow);
    }

    return preview;
  }

  /**
   * 生成建议列表
   */
  private generateSuggestions(
    platformDetection: PlatformDetectionResult,
    fieldMappings: Record<string, string>,
    qualityIssues: DataQualityIssue[],
  ): string[] {
    const suggestions: string[] = [];

    // 平台识别建议
    if (platformDetection.confidence < 0.5) {
      suggestions.push(
        `平台识别置信度较低 (${(platformDetection.confidence * 100).toFixed(1)}%)，请确认平台类型是否正确`,
      );
    }

    // 字段映射建议
    const requiredFields = ['date', 'storeName'];
    const missingFields = requiredFields.filter(
      (field) => !fieldMappings[field],
    );
    if (missingFields.length > 0) {
      suggestions.push(
        `缺少必需字段映射: ${missingFields.join(', ')}，请手动指定`,
      );
    }

    // 数据质量问题建议
    const errorCount = qualityIssues.filter(
      (i) => i.severity === 'error',
    ).length;
    const warningCount = qualityIssues.filter(
      (i) => i.severity === 'warning',
    ).length;

    if (errorCount > 0) {
      suggestions.push(`发现 ${errorCount} 个错误，请修复后再导入`);
    }

    if (warningCount > 0) {
      suggestions.push(`发现 ${warningCount} 个警告，建议检查数据质量`);
    }

    // 如果一切正常
    if (
      missingFields.length === 0 &&
      errorCount === 0 &&
      platformDetection.confidence >= 0.5
    ) {
      suggestions.push('数据质量良好，可以开始导入');
    }

    return suggestions;
  }

  /**
   * 解析特殊格式文件（如线下数据）
   */
  private parseSpecialFormat(file: Express.Multer.File): {
    data: ExcelData[];
    headers: string[];
  } | null {
    try {
      const workbook = XLSX.read(file.buffer, { type: 'buffer' });
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];

      // 转换为数组格式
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
      for (let i = 0; i < rawRows.length; i++) {
        const row = rawRows[i];
        const rowText = row.join(' ');
        if (rowText.includes('业务日期')) {
          headerRowIndex = i;
          break;
        }
      }

      if (headerRowIndex < 0) {
        return null;
      }

      // 提取表头
      const headerRow = rawRows[headerRowIndex];
      const headers = headerRow.map((h) => (h ? String(h).trim() : ''));

      // 转换为标准格式（这里简化处理，实际线下数据格式更复杂）
      // 返回空数据，让调用方知道这是特殊格式
      return {
        data: [],
        headers: headers.filter((h) => h),
      };
    } catch (error) {
      this.logger.error('特殊格式解析失败', error);
      return null;
    }
  }
}
