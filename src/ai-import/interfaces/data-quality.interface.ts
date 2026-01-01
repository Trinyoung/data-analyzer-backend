/**
 * 数据质量问题接口
 */
export interface DataQualityIssue {
  /** 问题类型 */
  type:
    | 'missing_field'
    | 'invalid_date'
    | 'invalid_number'
    | 'empty_value'
    | 'outlier';
  /** 严重程度 */
  severity: 'error' | 'warning';
  /** 问题描述 */
  message: string;
  /** 受影响的行号（从1开始，0表示全局问题） */
  row?: number;
  /** 相关字段名 */
  field?: string;
}
