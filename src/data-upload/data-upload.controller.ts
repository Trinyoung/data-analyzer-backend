import {
  Body,
  Controller,
  HttpException,
  HttpStatus,
  Post,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { DataUploadService } from './data-upload.service';
import { UploadExcelDto } from './dto/upload-excel.dto';
import { UploadDeliveryItemsDto } from './dto/upload-delivery-items.dto';
import { AiImportService } from '../ai-import/ai-import.service';
import { SmartImportDto } from '../ai-import/dto/smart-import.dto';

@Controller('data-upload')
export class DataUploadController {
  constructor(
    private readonly dataUploadService: DataUploadService,
    private readonly aiImportService: AiImportService,
  ) {}

  /**
   * 上传 Excel 文件
   * 支持多种平台：美团、饿了么、京东、线下
   */
  @Post('excel')
  @UseInterceptors(FileInterceptor('file'))
  async uploadExcel(
    @UploadedFile() file: Express.Multer.File,
    @Body() uploadDto: UploadExcelDto,
  ) {
    if (!file) {
      throw new HttpException('请上传文件', HttpStatus.BAD_REQUEST);
    }

    // 验证文件类型
    const allowedMimes = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv',
    ];

    if (!allowedMimes.includes(file.mimetype)) {
      throw new HttpException(
        '文件格式不正确，请上传 Excel 文件',
        HttpStatus.BAD_REQUEST,
      );
    }

    try {
      const result = await this.dataUploadService.processExcelFile(
        file,
        uploadDto.platform,
      );

      return {
        success: true,
        message: '文件上传成功',
        data: result,
      };
    } catch (error) {
      throw new HttpException(
        `文件处理失败: ${error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /**
   * 批量上传 Excel 文件
   */
  @Post('excel/batch')
  @UseInterceptors(FilesInterceptor('files'))
  async uploadBatchExcel(@UploadedFiles() files: Express.Multer.File[]) {
    if (!files || files.length === 0) {
      throw new HttpException('请上传文件', HttpStatus.BAD_REQUEST);
    }

    const results = [];

    for (const file of files) {
      try {
        const result = await this.dataUploadService.processExcelFile(
          file,
          'auto', // 自动识别平台
        );
        results.push({ filename: file.originalname, ...result });
      } catch (error) {
        results.push({
          filename: file.originalname,
          success: false,
          error: error.message,
        });
      }
    }

    return {
      success: true,
      message: '批量上传完成',
      results,
    };
  }

  /**
   * 上传门店日度经营数据（CSV / Excel）
   * 支持多种平台：美团、饿了么、京东、线下
   * 根据 platform 参数自动选择对应的处理方式
   */
  @Post('store-metrics')
  @UseInterceptors(FileInterceptor('file'))
  async uploadStoreMetrics(
    @UploadedFile() file: Express.Multer.File,
    @Body('platform') platform?: string,
    @Body('storeId') storeId?: string,
  ) {
    if (!file) {
      throw new HttpException('请上传文件', HttpStatus.BAD_REQUEST);
    }

    if (!storeId) {
      throw new HttpException(
        '请提供门店ID（storeId）',
        HttpStatus.BAD_REQUEST,
      );
    }

    const allowedMimes = [
      'text/csv',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ];

    if (!allowedMimes.includes(file.mimetype)) {
      throw new HttpException(
        '文件格式不正确，请上传 CSV 或 Excel 文件',
        HttpStatus.BAD_REQUEST,
      );
    }

    // 验证平台参数
    const validPlatforms = ['美团', '饿了么', '京东', '线下'];
    const platformParam = platform || '美团';
    if (!validPlatforms.includes(platformParam)) {
      throw new HttpException(
        `平台参数不正确，支持的平台：${validPlatforms.join('、')}`,
        HttpStatus.BAD_REQUEST,
      );
    }

    try {
      const result = await this.dataUploadService.processStoreMetricsFile(
        file,
        platformParam,
        storeId,
      );
      return {
        success: true,
        message: `${platformParam}门店日度经营数据导入成功`,
        data: result,
      };
    } catch (error) {
      throw new HttpException(
        `文件处理失败: ${error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /**
   * 上传单店配送商品明细
   */
  @Post('store-delivery-items')
  @UseInterceptors(FileInterceptor('file'))
  async uploadStoreDeliveryItems(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: UploadDeliveryItemsDto,
  ) {
    if (!file) {
      throw new HttpException('请上传文件', HttpStatus.BAD_REQUEST);
    }

    if (!body?.storeId) {
      throw new HttpException(
        '请提供门店ID（storeId）',
        HttpStatus.BAD_REQUEST,
      );
    }

    const allowedMimes = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
    ];

    if (!allowedMimes.includes(file.mimetype)) {
      throw new HttpException(
        '文件格式不正确，请上传 Excel 文件',
        HttpStatus.BAD_REQUEST,
      );
    }

    try {
      console.log(body, 'body==========>');
      const result = await this.dataUploadService.processStoreDeliveryItemsFile(
        file,
        body.storeId,
        {
          storeName: body.storeName,
          channel: body.channel,
        },
      );

      return {
        success: true,
        message: '配送商品明细导入成功',
        data: result,
      };
    } catch (error) {
      throw new HttpException(
        `文件处理失败: ${error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /**
   * 智能导入门店日度经营数据
   * 先进行 AI 分析，然后执行导入
   */
  @Post('store-metrics/smart')
  @UseInterceptors(FileInterceptor('file'))
  async smartImportStoreMetrics(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: SmartImportDto,
  ) {
    if (!file) {
      throw new HttpException('请上传文件', HttpStatus.BAD_REQUEST);
    }

    if (!body?.storeId) {
      throw new HttpException(
        '请提供门店ID（storeId）',
        HttpStatus.BAD_REQUEST,
      );
    }

    const allowedMimes = [
      'text/csv',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ];

    if (!allowedMimes.includes(file.mimetype)) {
      throw new HttpException(
        '文件格式不正确，请上传 CSV 或 Excel 文件',
        HttpStatus.BAD_REQUEST,
      );
    }

    // 验证文件大小（10MB）
    const maxSize = 10 * 1024 * 1024; // 10MB
    if (file.size > maxSize) {
      throw new HttpException(
        '文件大小超过限制，最大支持 10MB',
        HttpStatus.BAD_REQUEST,
      );
    }

    try {
      // 1. 先进行 AI 分析
      const analysisResult = await this.aiImportService.analyzeFile(file);

      // 2. 如果用户提供了 platform，覆盖 AI 识别结果
      let platform: '美团' | '饿了么' | '京东' | '线下' =
        analysisResult.platformDetection.platform;
      if (body.platform) {
        const validPlatforms: ('美团' | '饿了么' | '京东' | '线下')[] = [
          '美团',
          '饿了么',
          '京东',
          '线下',
        ];
        if (validPlatforms.includes(body.platform as any)) {
          platform = body.platform as '美团' | '饿了么' | '京东' | '线下';
        } else {
          throw new HttpException(
            `平台参数不正确，支持的平台：${validPlatforms.join('、')}`,
            HttpStatus.BAD_REQUEST,
          );
        }
      }

      // 3. 如果用户提供了 fieldMappings，合并到 AI 映射结果
      const fieldMappings = { ...analysisResult.fieldMappings };
      if (body.fieldMappings) {
        Object.assign(fieldMappings, body.fieldMappings);
      }

      // 4. 检查是否有严重错误
      const errors = analysisResult.qualityIssues.filter(
        (issue) => issue.severity === 'error',
      );
      if (errors.length > 0) {
        return {
          success: false,
          message: '数据质量检查发现错误，请修复后再导入',
          analysis: analysisResult,
          errors: errors.map((e) => e.message),
        };
      }

      // 5. 执行导入（使用现有的导入方法）
      // 注意：现有的 processStoreMetricsFile 方法需要 platform 参数
      // 这里我们使用分析得到的 platform
      const importResult = await this.dataUploadService.processStoreMetricsFile(
        file,
        platform,
        body.storeId,
      );

      return {
        success: true,
        message: `${platform}门店日度经营数据智能导入成功`,
        analysis: analysisResult,
        import: importResult,
      };
    } catch (error) {
      throw new HttpException(
        `智能导入失败: ${error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}
