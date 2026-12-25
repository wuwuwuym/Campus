import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class AdminLoginDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: '请输入管理员用户名' })
  @MinLength(1, { message: '请输入管理员用户名' })
  @MaxLength(50, { message: '用户名或密码不正确' })
  username!: string;

  @IsString({ message: '请输入密码' })
  @MinLength(1, { message: '请输入密码' })
  @MaxLength(200, { message: '用户名或密码不正确' })
  password!: string;
}
