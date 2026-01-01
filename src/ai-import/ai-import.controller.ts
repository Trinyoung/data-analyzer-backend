import {
  Controller,
  Post,
  UseInterceptors,
  UploadedFile,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AiImportService } from './ai-import.service';

/**
 * 智能数据导入控制器
 */
@Controller('ai-import')
export class AiImportController {
  constructor(private readonly aiImportService: AiImportService) {}

  /**
   * 分析文件接口
   * POST /ai-import/analyze
   */
  @Post('analyze')
  @UseInterceptors(FileInterceptor('file'))
  async analyzeFile(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new HttpException('请上传文件', HttpStatus.BAD_REQUEST);
    }

    // 验证文件格式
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
      const result = await this.aiImportService.analyzeFile(file);
      return {
        success: true,
        data: result,
      };
    } catch (error) {
      throw new HttpException(
        `文件分析失败: ${error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}
