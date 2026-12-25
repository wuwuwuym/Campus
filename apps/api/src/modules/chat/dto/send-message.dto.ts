import { IsIn, IsOptional, IsString } from 'class-validator';
import { CHAT_MESSAGE_TYPES, type ChatMessageType } from '@meet/shared';

export class SendMessageDto {
  @IsIn(CHAT_MESSAGE_TYPES, { message: '消息类型不正确' })
  type!: ChatMessageType;

  @IsOptional()
  @IsString({ message: '消息内容格式不正确' })
  text?: string;

  @IsOptional()
  @IsString({ message: '图片地址格式不正确' })
  imageUrl?: string;
}
