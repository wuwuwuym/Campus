import { Transform } from 'class-transformer';
import { IsString, Length, Matches } from 'class-validator';

export class CreateSchoolDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\s+/g, '').toUpperCase() : value))
  @IsString({ message: '请输入学校编码' })
  @Matches(/^[A-Z0-9]{2,6}$/, { message: '学校编码需为 2–6 位大写字母或数字' })
  code!: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: '请输入学校名称' })
  @Length(2, 20, { message: '学校名称需为 2–20 个字符' })
  name!: string;
}
