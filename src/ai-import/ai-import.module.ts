import { Module } from '@nestjs/common';
import { AiImportController } from './ai-import.controller';
import { AiImportService } from './ai-import.service';

/**
 * 智能数据导入模块
 */
@Module({
  controllers: [AiImportController],
  providers: [AiImportService],
  exports: [AiImportService], // 导出服务供其他模块使用
})
export class AiImportModule {}
