import { IsString, IsEmail, IsOptional, IsBoolean, IsEnum } from 'class-validator';

export class UpdateUserDto {
  /** 邮箱 */
  @IsOptional()
  @IsEmail({}, { message: '邮箱格式不正确' })
  email?: string;

  /** 手机号 */
  @IsOptional()
  @IsString()
  phone?: string;

  /** 真实姓名 */
  @IsOptional()
  @IsString()
  realName?: string;

  /** 用户角色 */
  @IsOptional()
  @IsEnum(['admin', 'manager', 'user'], { message: '角色必须是 admin、manager 或 user' })
  role?: string;

  /** 用户状态 */
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  /** 备注 */
  @IsOptional()
  @IsString()
  remarks?: string;
}

