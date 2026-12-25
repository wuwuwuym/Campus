import { Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import type { NotificationsResponse, UnreadCountResponse } from '@meet/shared';
import { LIMITS } from '@meet/shared';
import { CurrentUser } from '../../common/decorators';
import type { RequestUser } from '../../common/auth-context';
import { parseBooleanQuery, parseLimit } from '../../common/pagination';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  async list(
    @CurrentUser() user: RequestUser,
    @Query('unreadOnly') unreadOnlyRaw?: unknown,
    @Query('cursor') cursorRaw?: unknown,
    @Query('limit') limitRaw?: unknown,
  ): Promise<NotificationsResponse> {
    const unreadOnly = parseBooleanQuery(unreadOnlyRaw, 'unreadOnly');
    const limit = parseLimit(limitRaw, LIMITS.notificationsDefaultLimit, LIMITS.notificationsMaxLimit);
    const cursor = typeof cursorRaw === 'string' && cursorRaw.length > 0 ? cursorRaw : undefined;
    if (cursorRaw !== undefined && cursorRaw !== '' && typeof cursorRaw !== 'string') {
      // 交由 decodeCursor 抛出统一 400
      return this.notifications.list(user.id, { unreadOnly, limit, cursor: '__invalid__' });
    }
    return this.notifications.list(user.id, { unreadOnly, limit, cursor });
  }

  @Get('unread-count')
  async unreadCount(@CurrentUser() user: RequestUser): Promise<UnreadCountResponse> {
    return { unreadCount: await this.notifications.unreadCount(user.id) };
  }

  @Post('read-all')
  @HttpCode(200)
  async readAll(@CurrentUser() user: RequestUser): Promise<UnreadCountResponse> {
    return this.notifications.readAll(user.id);
  }

  @Post(':id/read')
  @HttpCode(200)
  async markRead(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<UnreadCountResponse> {
    return this.notifications.markRead(user.id, id);
  }
}
