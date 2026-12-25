import { IsString } from 'class-validator';

export class CreateCommentDto {
  @IsString({ message: '评论内容格式不正确' })
  content!: string;
}
