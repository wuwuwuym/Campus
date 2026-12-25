import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Min } from 'class-validator';

export class CreateWhitelistDto {
  @IsInt({ message: '请选择学校' })
  @Min(1, { message: '请选择学校' })
  schoolId!: number;

  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\s+/g, '').toUpperCase() : value))
  @IsString({ message: '请输入学号' })
  @Matches(/^[A-Z0-9]{4,20}$/, { message: '学号需为 4–20 位字母或数字' })
  studentNo!: string;

  @IsOptional()
  @IsString({ message: '备注格式不正确' })
  note?: string | null;
}
