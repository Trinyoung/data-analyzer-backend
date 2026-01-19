import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserService } from '../user/user.service';
import { RegisterDto } from '../user/dto/register.dto';
import { LoginDto } from '../user/dto/login.dto';
import { UserDocument } from '../user/schemas/user.schema';

export interface JwtPayload {
  sub: string; // 用户ID
  username: string;
  role: string;
}

export interface AuthResponse {
  access_token: string;
  user: {
    id: string;
    username: string;
    email?: string;
    phone?: string;
    realName?: string;
    role: string;
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private userService: UserService,
    private jwtService: JwtService,
  ) {}

  /**
   * 用户注册
   */
  async register(registerDto: RegisterDto): Promise<AuthResponse> {
    // 创建用户
    const user = await this.userService.register(registerDto);

    // 生成JWT token
    const payload: JwtPayload = {
      sub: user._id.toString(),
      username: user.username,
      role: user.role,
    };

    const access_token = this.jwtService.sign(payload);

    this.logger.log(`用户注册并登录成功: ${user.username}`);

    return {
      access_token,
      user: {
        id: user._id.toString(),
        username: user.username,
        email: user.email,
        phone: user.phone,
        realName: user.realName,
        role: user.role,
      },
    };
  }

  /**
   * 用户登录
   */
  async login(loginDto: LoginDto, ip?: string): Promise<AuthResponse> {
    const { username, password } = loginDto;

    // 查找用户（包含密码）
    const user = await this.userService.findByUsernameOrEmailOrPhone(username);
    if (!user) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    // 检查用户是否激活
    if (!user.isActive) {
      throw new UnauthorizedException('用户已被禁用');
    }

    // 验证密码
    const isPasswordValid = await this.userService.validatePassword(
      password,
      user.password,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    // 更新最后登录信息
    await this.userService.updateLastLogin(user._id.toString(), ip);

    // 生成JWT token
    const payload: JwtPayload = {
      sub: user._id.toString(),
      username: user.username,
      role: user.role,
    };

    const access_token = this.jwtService.sign(payload);

    this.logger.log(`用户登录成功: ${user.username}`);

    return {
      access_token,
      user: {
        id: user._id.toString(),
        username: user.username,
        email: user.email,
        phone: user.phone,
        realName: user.realName,
        role: user.role,
      },
    };
  }

  /**
   * 验证JWT token并返回用户信息
   */
  async validateUser(payload: JwtPayload): Promise<UserDocument | null> {
    const user = await this.userService.findById(payload.sub);
    if (!user || !user.isActive) {
      return null;
    }
    return user;
  }

  /**
   * 用户退出登录
   * 注意：JWT是无状态的，这里主要是记录退出日志
   * 客户端收到响应后应该删除本地存储的token
   */
  async logout(userId: string): Promise<void> {
    const user = await this.userService.findById(userId);
    if (user) {
      this.logger.log(`用户退出登录: ${user.username} (${userId})`);
    }
    // 如果需要实现token黑名单，可以在这里将token加入黑名单
    // 目前JWT是无状态的，客户端删除token即可
  }
}

