import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  Min,
} from 'class-validator';

export class CreateProductDto {
  /** 商品编码（唯一标识） */
  @IsString()
  @IsNotEmpty()
  productCode: string;

  /** 商品名称 */
  @IsString()
  @IsNotEmpty()
  name: string;

  /** 商品分类 */
  @IsString()
  @IsOptional()
  category?: string;

  /** 商品子分类 */
  @IsString()
  @IsOptional()
  subCategory?: string;

  /** 单位 */
  @IsString()
  @IsOptional()
  unit?: string;

  /** 成本价 */
  @IsNumber()
  @Min(0)
  @IsOptional()
  costPrice?: number;

  /** 销售价格 */
  @IsNumber()
  @Min(0)
  @IsOptional()
  sellingPrice?: number;

  /** 保质期（天） */
  @IsNumber()
  @Min(0)
  @IsOptional()
  shelfLife?: number;

  /** 备注 */
  @IsString()
  @IsOptional()
  remark?: string;
}
