/**
 * 平台识别结果接口
 */
export interface PlatformDetectionResult {
  /** 识别的平台类型 */
  platform: '美团' | '饿了么' | '京东' | '线下';
  /** 识别置信度（0-1） */
  confidence: number;
  /** 识别原因列表 */
  reasons: string[];
}
