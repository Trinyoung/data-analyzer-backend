import { IsString, MinLength, Matches } from 'class-validator';

export class ChangePasswordDto {
  /** 旧密码 */
  @IsString()
  @MinLength(1, { message: '旧密码不能为空' })
  oldPassword: string;

  /** 新密码 */
  @IsString()
  @MinLength(6, { message: '新密码至少6个字符' })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: '新密码必须包含大小写字母和数字',
  })
  newPassword: string;
}

