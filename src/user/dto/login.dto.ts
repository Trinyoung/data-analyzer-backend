import { IsString, MinLength } from 'class-validator';

export class LoginDto {
  /** 用户名或邮箱或手机号 */
  @IsString()
  @MinLength(1, { message: '用户名不能为空' })
  username: string;

  /** 密码 */
  @IsString()
  @MinLength(1, { message: '密码不能为空' })
  password: string;
}

