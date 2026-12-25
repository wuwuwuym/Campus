import { Transform } from 'class-transformer';
import { IsInt, IsString, Length, Matches, Min } from 'class-validator';

export class RegisterDto {
  @IsInt({ message: '请选择学校' })
  @Min(1, { message: '请选择学校' })
  schoolId!: number;

  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\s+/g, '').toUpperCase() : value))
  @IsString({ message: '请输入学号' })
  @Matches(/^[A-Z0-9]{4,20}$/, { message: '学号应为 4–20 位字母或数字' })
  studentNo!: string;

  @IsString({ message: '请输入密码' })
  @Length(8, 72, { message: '密码长度需为 8–72 个字符' })
  @Matches(/^(?=.*[A-Za-z])(?=.*\d)[\s\S]*$/, { message: '密码需同时包含字母和数字' })
  password!: string;
}
