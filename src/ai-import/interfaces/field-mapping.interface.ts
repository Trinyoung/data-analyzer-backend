/**
 * 字段映射接口
 */
export interface FieldMapping {
  /** 目标字段名（数据库字段） */
  targetField: string;
  /** 源字段名（Excel 列名） */
  sourceField: string;
  /** 映射置信度（0-1） */
  confidence?: number;
}
