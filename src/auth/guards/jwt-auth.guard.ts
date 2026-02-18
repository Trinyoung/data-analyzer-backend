import { Injectable, ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    // 检查是否有 @Public() 装饰器
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // 添加日志以调试
    const request = context.switchToHttp().getRequest();
    console.log(`[JwtAuthGuard] ${request.method} ${request.url} - isPublic: ${isPublic}`);

    if (isPublic) {
      console.log(`[JwtAuthGuard] 跳过 JWT 验证（公开接口）`);
      return true;
    }

    console.log(`[JwtAuthGuard] 执行 JWT 验证`);
    return super.canActivate(context);
  }
}

