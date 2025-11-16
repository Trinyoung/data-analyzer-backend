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

@Controller('data-upload')
export class DataUploadController {
  constructor(private readonly dataUploadService: DataUploadService) {}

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
   */
  @Post('store-metrics')
  @UseInterceptors(FileInterceptor('file'))
  async uploadStoreMetrics(
    @UploadedFile() file: Express.Multer.File,
    @Body('platform') platform?: string,
  ) {
    if (!file) {
      throw new HttpException('请上传文件', HttpStatus.BAD_REQUEST);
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

    try {
      const result = await this.dataUploadService.processStoreMetricsFile(
        file,
        platform || '美团',
      );
      return {
        success: true,
        message: '门店日度经营数据导入成功',
        data: result,
      };
    } catch (error) {
      throw new HttpException(
        `文件处理失败: ${error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}
