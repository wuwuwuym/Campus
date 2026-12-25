import { Transform } from 'class-transformer';
import { IsInt, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class LoginDto {
  @IsInt({ message: '请选择学校' })
  @Min(1, { message: '请选择学校' })
  schoolId!: number;

  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\s+/g, '').toUpperCase() : value))
  @IsString({ message: '请输入学号' })
  @MinLength(1, { message: '请输入学号' })
  @MaxLength(40, { message: '学号或密码不正确' })
  studentNo!: string;

  @IsString({ message: '请输入密码' })
  @MinLength(1, { message: '请输入密码' })
  @MaxLength(200, { message: '学号或密码不正确' })
  password!: string;
}
