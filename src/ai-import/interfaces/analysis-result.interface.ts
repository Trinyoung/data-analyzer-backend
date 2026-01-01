import { PlatformDetectionResult } from './platform-detection.interface';
import { FieldMapping } from './field-mapping.interface';
import { DataQualityIssue } from './data-quality.interface';

/**
 * 文件分析结果接口（整合所有分析结果）
 */
export interface FileAnalysisResult {
  /** 平台识别结果 */
  platformDetection: PlatformDetectionResult;
  /** 字段映射结果 */
  fieldMappings: Record<string, string>; // targetField -> sourceField
  /** 数据质量问题列表 */
  qualityIssues: DataQualityIssue[];
  /** 预览数据（前3行转换后的数据） */
  preview: any[];
  /** 建议列表 */
  suggestions: string[];
  /** 文件基本信息 */
  fileInfo: {
    rowCount: number;
    columnCount: number;
    columns: string[];
  };
}
