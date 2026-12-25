import { Type } from 'class-transformer';
import { IsArray, IsIn, IsOptional, IsString, ValidateNested } from 'class-validator';
import { POST_MEDIA_TYPES, type PostMediaType } from '@meet/shared';

export class PostMediaDto {
  @IsIn(POST_MEDIA_TYPES, { message: '媒体类型不正确' })
  type!: PostMediaType;

  @IsString({ message: '媒体地址不正确' })
  url!: string;
}

export class CreatePostDto {
  @IsOptional()
  @IsString({ message: '动态内容格式不正确' })
  content?: string;

  @IsOptional()
  @IsArray({ message: '媒体列表格式不正确' })
  @ValidateNested({ each: true })
  @Type(() => PostMediaDto)
  media?: PostMediaDto[];
}
