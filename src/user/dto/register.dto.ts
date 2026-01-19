import { IsString, IsEmail, IsOptional, MinLength, Matches } from 'class-validator';

export class RegisterDto {
  /** 用户名 */
  @IsString()
  @MinLength(3, { message: '用户名至少3个字符' })
  username: string;

  /** 密码 */
  @IsString()
  @MinLength(6, { message: '密码至少6个字符' })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: '密码必须包含大小写字母和数字',
  })
  password: string;

  /** 邮箱（可选） */
  @IsOptional()
  @IsEmail({}, { message: '邮箱格式不正确' })
  email?: string;

  /** 手机号（可选） */
  @IsOptional()
  @Matches(/^1[3-9]\d{9}$/, { message: '手机号格式不正确' })
  phone?: string;

  /** 真实姓名（可选） */
  @IsOptional()
  @IsString()
  realName?: string;
}

