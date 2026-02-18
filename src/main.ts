import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import * as express from 'express';

async function bootstrap() {
  try {
    console.log('🚀 Starting NestJS application...');
    // 关闭默认 body 解析，改用更大 limit，避免 /unified-order/upload 等大 body 触发 PayloadTooLargeError
    const app = await NestFactory.create(AppModule, { bodyParser: false });
    app.use(express.json({ limit: '50mb' }));
    app.use(express.urlencoded({ extended: true, limit: '50mb' }));

    // 启用CORS（如果需要）
    app.enableCors();
    
    const port = 3000;
    await app.listen(port);
    console.log(`✅ Application is running on: http://localhost:${port}`);
    console.log(`📝 Debug mode enabled on port: 9229`);
  } catch (error) {
    console.error('❌ Failed to start application:', error);
    process.exit(1);
  }
}
bootstrap();
