import { IsOptional, IsString } from 'class-validator';

export class RepostDto {
  @IsOptional()
  @IsString({ message: '转发语格式不正确' })
  content?: string;

  /** 引用转发不可携带媒体；保留该字段以便明确返回 400 MEDIA_INVALID（而非未知字段错误）。 */
  @IsOptional()
  media?: unknown;
}
