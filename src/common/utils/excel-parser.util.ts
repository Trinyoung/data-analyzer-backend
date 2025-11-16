import * as XLSX from 'xlsx';
import { parse } from 'csv-parse/sync';
import * as iconv from 'iconv-lite';

export interface ExcelData {
  [key: string]: any;
}

export class ExcelParser {
  /**
   * 解析文件（Excel 或 CSV）
   */
  static async parseFile(file: Express.Multer.File): Promise<ExcelData[]> {
    if (this.isCsv(file)) {
      return this.parseCsvFile(file);
    }

    return this.parseExcelFile(file);
  }

  /**
   * 解析 Excel 文件
   * @param file Excel 文件
   * @returns 解析后的数据数组
   */
  static async parseExcelFile(
    file: Express.Multer.File,
  ): Promise<ExcelData[]> {
    // 读取文件
    const workbook = XLSX.read(file.buffer, { type: 'buffer' });

    // 获取第一个工作表
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];

    // 转换为 JSON 格式
    const jsonData = XLSX.utils.sheet_to_json(worksheet);

    return jsonData as ExcelData[];
  }

  /**
   * 解析 CSV 文件
   */
  private static parseCsvFile(file: Express.Multer.File): ExcelData[] {
    const decoded = this.decodeBuffer(file.buffer);
    const records = parse(decoded, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    }) as ExcelData[];

    return records.map((record) => {
      const normalized: ExcelData = {};
      Object.keys(record).forEach((key) => {
        const normalizedKey = key ? key.trim() : key;
        normalized[normalizedKey] = record[key];
      });
      return normalized;
    });
  }

  /**
   * 验证 Excel 列名
   * @param data Excel 数据
   * @param requiredColumns 必需的列名
   * @throws Error 如果缺少必需的列
   */
  static validateColumns(
    data: ExcelData[],
    requiredColumns: string[],
  ): void {
    if (data.length === 0) {
      throw new Error('Excel 文件为空');
    }

    const columns = Object.keys(data[0]);

    const missingColumns = requiredColumns.filter(
      (col) => !columns.includes(col),
    );

    if (missingColumns.length > 0) {
      throw new Error(
        `缺少必需的列: ${missingColumns.join(', ')}`,
      );
    }
  }

  /**
   * 清理和处理数据
   * @param data 原始数据
   * @param mappings 列映射关系
   */
  static transformData(
    data: ExcelData[],
    mappings: Record<string, string>,
  ): ExcelData[] {
    return data.map((row) => {
      const transformedRow = {};

      Object.keys(mappings).forEach((excelCol) => {
        const fieldName = mappings[excelCol];
        transformedRow[fieldName] = this.cleanValue(row[excelCol]);
      });

      return transformedRow;
    });
  }

  /**
   * 清理值
   */
  private static cleanValue(value: any): any {
    if (value === null || value === undefined) {
      return null;
    }

    // 如果是字符串，去除前后空格
    if (typeof value === 'string') {
      const trimmed = value.trim();
      
      // 尝试转换为数字
      const numValue = Number(trimmed);
      if (!isNaN(numValue) && trimmed !== '') {
        return numValue;
      }

      return trimmed;
    }

    return value;
  }

  /**
   * 解码文件内容，自动处理常见编码
   */
  private static decodeBuffer(buffer: Buffer): string {
    const utf8Text = iconv.decode(buffer, 'utf8');
    const replacementCount = (utf8Text.match(/\uFFFD/g) || []).length;

    if (replacementCount === 0) {
      return utf8Text;
    }

    const gbkText = iconv.decode(buffer, 'gbk');
    const gbkReplacementCount = (gbkText.match(/\uFFFD/g) || []).length;

    return gbkReplacementCount < replacementCount ? gbkText : utf8Text;
  }

  /**
   * 转换日期格式
   * @param dateValue Excel 日期值
   * @returns ISO 格式的日期字符串
   */
  static convertExcelDate(dateValue: number): string {
    // Excel 日期是从 1900-01-01 开始的天数
    const excelEpoch = new Date(1899, 11, 30);
    const date = new Date(excelEpoch.getTime() + dateValue * 24 * 60 * 60 * 1000);
    return date.toISOString();
  }

  /**
   * 判断是否为 CSV 文件
   */
  private static isCsv(file: Express.Multer.File): boolean {
    return (
      file.mimetype === 'text/csv' ||
      file.originalname.toLowerCase().endsWith('.csv')
    );
  }
}




