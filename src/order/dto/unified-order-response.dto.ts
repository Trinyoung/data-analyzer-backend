/**
 * 统一订单响应DTO
 * 根据各平台的核心字段文档定义，统一不同平台的订单字段
 */
export class UnifiedOrderResponseDto {
  /** 平台标识：meituan | eleme | jd */
  platform: string;

  /** 平台中文名称 */
  platformName: string;

  // ========== 订单标识（2个） ==========
  /** 订单ID，唯一标识 */
  orderId: string;

  /** 订单序号，如"8号单" */
  orderNo?: string;

  // ========== 时间信息（3个） ==========
  /** 下单时间 */
  orderDate: Date | string;

  /** 取餐时间（可选） */
  pickupTime?: Date | string;

  /** 送达时间（可选） */
  deliveryTime?: Date | string;

  // ========== 金额信息（5个）⭐ 核心 ==========
  /** 预计收入，商家实际到手 */
  expectedIncome: number;

  /** 顾客实付金额 */
  actualAmount: number;

  /** 商品优惠后金额 */
  amount?: number;

  /** 佣金（可选） */
  commission?: number;

  /** 配送费（可选） */
  deliveryFee?: number;

  // ========== 门店信息（2个） ==========
  /** 门店ID */
  storeId?: string;

  /** 门店名称 */
  storeName?: string;

  // ========== 订单状态（1个） ==========
  /** 订单状态 */
  status?: string;

  // ========== 商品信息（1个） ==========
  /** 商品统计，如"3种商品，共5件" */
  productStatistics?: string;

  // ========== 配送信息（2个） ==========
  /** 配送距离，如"距离2.86km" */
  distance?: string;

  /** 配送标签，如"达达专送" */
  deliveryTag?: string;

  // ========== 其他信息 ==========
  /** 同步时间 */
  syncedAt?: Date | string;
}
