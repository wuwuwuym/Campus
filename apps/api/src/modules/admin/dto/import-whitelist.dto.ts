import { IsString } from 'class-validator';

export class ImportWhitelistDto {
  @IsString({ message: '请提供 CSV 文本' })
  csv!: string;
}
