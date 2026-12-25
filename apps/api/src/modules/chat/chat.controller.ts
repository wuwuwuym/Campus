import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import type {
  ConversationsResponse,
  MessageHistoryResponse,
  SendMessageResponse,
  UnreadCountResponse,
} from '@meet/shared';
import { CurrentUser } from '../../common/decorators';
import type { RequestUser } from '../../common/auth-context';
import { ChatService } from './chat.service';
import { SendMessageDto } from './dto/send-message.dto';

@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get('conversations')
  async conversations(@CurrentUser() user: RequestUser): Promise<ConversationsResponse> {
    return this.chat.getConversations(user.id);
  }

  @Get('unread-count')
  async unreadCount(@CurrentUser() user: RequestUser): Promise<UnreadCountResponse> {
    return this.chat.getUnreadCount(user.id);
  }

  @Get(':peerId/messages')
  async messages(
    @CurrentUser() user: RequestUser,
    @Param('peerId', ParseIntPipe) peerId: number,
    @Query('before') before?: unknown,
    @Query('limit') limit?: unknown,
  ): Promise<MessageHistoryResponse> {
    return this.chat.getMessages(user.id, peerId, before, limit);
  }

  @Post(':peerId/messages')
  async send(
    @CurrentUser() user: RequestUser,
    @Param('peerId', ParseIntPipe) peerId: number,
    @Body() dto: SendMessageDto,
  ): Promise<SendMessageResponse> {
    return this.chat.sendMessage(user, peerId, dto);
  }

  @Post(':peerId/read')
  @HttpCode(200)
  async read(
    @CurrentUser() user: RequestUser,
    @Param('peerId', ParseIntPipe) peerId: number,
  ): Promise<UnreadCountResponse> {
    return this.chat.markRead(user.id, peerId);
  }
}
