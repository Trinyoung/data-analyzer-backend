import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { Product, ProductDocument } from './schemas/product.schema';

@Injectable()
export class ProductService {
  constructor(
    @InjectModel(Product.name)
    private productModel: Model<ProductDocument>,
  ) {}

  /**
   * 创建商品
   */
  async create(createProductDto: CreateProductDto) {
    // 检查商品编码是否已存在
    if (createProductDto.productCode) {
      const existing = await this.productModel.findOne({
        productCode: createProductDto.productCode,
      });
      if (existing) {
        throw new NotFoundException(
          `商品编码 ${createProductDto.productCode} 已存在`,
        );
      }
    }

    const product = new this.productModel(createProductDto);
    return product.save();
  }

  /**
   * 查询所有商品
   */
  async findAll(query?: {
    name?: string;
    category?: string;
    productCode?: string;
  }) {
    const filter: any = {};
    if (query?.name) {
      filter.name = { $regex: query.name, $options: 'i' };
    }
    if (query?.category) {
      filter.category = query.category;
    }
    if (query?.productCode) {
      filter.productCode = { $regex: query.productCode, $options: 'i' };
    }

    return this.productModel.find(filter).sort({ createdAt: -1 }).exec();
  }

  /**
   * 根据商品编码查询商品
   */
  async findByProductCode(productCode: string) {
    return this.productModel.findOne({ productCode }).exec();
  }

  /**
   * 根据ID查询商品
   */
  async findOne(id: string) {
    const product = await this.productModel.findById(id).exec();
    if (!product) {
      throw new NotFoundException(`商品 ID ${id} 不存在`);
    }
    return product;
  }

  /**
   * 更新商品
   */
  async update(id: string, updateProductDto: UpdateProductDto) {
    const product = await this.productModel
      .findByIdAndUpdate(id, updateProductDto, { new: true })
      .exec();
    if (!product) {
      throw new NotFoundException(`商品 ID ${id} 不存在`);
    }
    return product;
  }

  /**
   * 删除商品
   */
  async remove(id: string) {
    const product = await this.productModel.findByIdAndDelete(id).exec();
    if (!product) {
      throw new NotFoundException(`商品 ID ${id} 不存在`);
    }
    return product;
  }

  /**
   * 根据商品编码创建或更新商品（用于从进货记录自动导入）
   * @param productData 商品数据
   * @returns 商品文档
   */
  async createOrUpdateFromDeliveryItem(productData: {
    productCode: string;
    name: string;
    category?: string;
    subCategory?: string;
    unit?: string;
    wholesalePrice?: number;
    purchaseDate?: Date;
  }) {
    if (!productData.productCode || !productData.name) {
      return null;
    }

    // 查找是否已存在
    const existing = await this.productModel.findOne({
      productCode: productData.productCode,
    });

    if (existing) {
      // 更新现有商品：更新最近进货价和进货日期
      existing.lastWholesalePrice = productData.wholesalePrice || 0;
      if (productData.purchaseDate) {
        existing.lastPurchaseDate = productData.purchaseDate;
      }
      // 如果成本价为0或未设置，使用批发价作为成本价
      if (!existing.costPrice && productData.wholesalePrice) {
        existing.costPrice = productData.wholesalePrice;
      }
      // 更新分类信息（如果为空）
      if (!existing.category && productData.category) {
        existing.category = productData.category;
      }
      if (!existing.subCategory && productData.subCategory) {
        existing.subCategory = productData.subCategory;
      }
      if (!existing.unit && productData.unit) {
        existing.unit = productData.unit;
      }
      return existing.save();
    } else {
      // 创建新商品
      const newProduct = new this.productModel({
        productCode: productData.productCode,
        name: productData.name,
        id: productData.productCode, // 兼容旧字段
        category: productData.category,
        subCategory: productData.subCategory,
        unit: productData.unit,
        costPrice: productData.wholesalePrice || 0,
        lastWholesalePrice: productData.wholesalePrice || 0,
        lastPurchaseDate: productData.purchaseDate,
      });
      return newProduct.save();
    }
  }
}
