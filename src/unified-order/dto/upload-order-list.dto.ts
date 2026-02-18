import { IsArray } from 'class-validator';

/**
 * 上传订单列表请求体
 * 仅接收前端已格式好的统一订单（UnifiedOrder 格式），不再在后端做平台转换，避免大 payload 导致 PayloadTooLargeError
 */
export class UploadOrderListDto {
  /** 已格式好的统一订单数组（前端按 UnifiedOrder 结构转换后上传） */
  @IsArray()
  orders: any[];
}
