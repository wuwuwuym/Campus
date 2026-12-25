import { Inject, Injectable } from '@nestjs/common';
import type { Notification, Prisma } from '@prisma/client';
import type {
  NotificationActor,
  NotificationType,
  NotificationView,
  NotificationsResponse,
  UnreadCountResponse,
} from '@meet/shared';
import { LIMITS } from '@meet/shared';
import { CLOCK, type Clock } from '../../common/clock';
import { buildCursorWhere, decodeCursor, encodeCursor } from '../../common/cursor';
import { ApiException, ErrorMessages } from '../../common/errors';
import { isUserAvailable } from '../../common/availability';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeService } from '../../common/realtime/realtime.service';

export interface CreateNotificationInput {
  userId: number;
  type: NotificationType;
  actorId?: number | null;
  postId?: number | null;
  commentId?: number | null;
  message?: string | null;
}

export interface NotificationListOptions {
  unreadOnly: boolean;
  cursor?: string;
  limit?: number;
}

/**
 * 站内通知：创建并落库后推送 notification:new（含最新 unreadCount）；
 * 读取时解析 actor 当前资料与统一 link；未读清理按规格 6.7。
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async create(input: CreateNotificationInput): Promise<Notification> {
    const row = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        actorId: input.actorId ?? null,
        postId: input.postId ?? null,
        commentId: input.commentId ?? null,
        message: input.message ?? null,
        readAt: null,
        createdAt: this.clock(),
      },
    });
    await this.pushNotification(row);
    return row;
  }

  /** 推送已落库的通知（用于管理员事务提交后补推）。 */
  async pushNotification(row: Notification): Promise<void> {
    try {
      const [view] = await this.buildViews([row]);
      const unreadCount = await this.unreadCount(row.userId);
      this.realtime.emitToUser(row.userId, 'notification:new', { notification: view, unreadCount });
    } catch {
      // Socket 推送失败不影响 HTTP 结果
    }
  }

  async unreadCount(userId: number): Promise<number> {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }

  async list(userId: number, options: NotificationListOptions): Promise<NotificationsResponse> {
    const limit = options.limit ?? LIMITS.notificationsDefaultLimit;
    const cursor = options.cursor ? decodeCursor(options.cursor) : undefined;
    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(options.unreadOnly ? { readAt: null } : {}),
      ...(cursor ? buildCursorWhere(cursor) : {}),
    };
    const rows = await this.prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit);
    const last = pageRows[pageRows.length - 1];
    const items = await this.buildViews(pageRows);
    const unreadCount = await this.unreadCount(userId);
    return {
      items,
      unreadCount,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  /** 标记单条已读：仅本人通知；已读幂等。返回最新未读数。 */
  async markRead(userId: number, notificationId: number): Promise<UnreadCountResponse> {
    const row = await this.prisma.notification.findUnique({ where: { id: notificationId } });
    if (!row) {
      throw new ApiException(404, 'NOT_FOUND', '通知不存在');
    }
    if (row.userId !== userId) {
      throw new ApiException(403, 'FORBIDDEN', ErrorMessages.forbidden);
    }
    if (!row.readAt) {
      await this.prisma.notification.update({ where: { id: notificationId }, data: { readAt: this.clock() } });
    }
    return { unreadCount: await this.unreadCount(userId) };
  }

  async readAll(userId: number): Promise<UnreadCountResponse> {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: this.clock() },
    });
    return { unreadCount: await this.unreadCount(userId) };
  }

  /** 取关时清理目标未读的 FOLLOW / MUTUAL_FOLLOW 通知。 */
  async clearFollowUnread(targetUserId: number, actorId: number): Promise<void> {
    await this.prisma.notification.deleteMany({
      where: { userId: targetUserId, actorId, type: { in: ['FOLLOW', 'MUTUAL_FOLLOW'] }, readAt: null },
    });
  }

  /** 取消点赞时清理该用户对该动态的未读 LIKE 通知。 */
  async clearLikeUnread(postId: number, actorId: number): Promise<void> {
    await this.prisma.notification.deleteMany({
      where: { postId, actorId, type: 'LIKE', readAt: null },
    });
  }

  /** 删除 / 下架动态时清理该动态相关未读 LIKE / COMMENT / REPOST 通知。 */
  async clearPostUnread(postId: number): Promise<void> {
    await this.prisma.notification.deleteMany({
      where: { postId, type: { in: ['LIKE', 'COMMENT', 'REPOST'] }, readAt: null },
    });
  }

  /** 删除 / 下架评论时清理该评论相关未读 COMMENT 通知。 */
  async clearCommentUnread(commentId: number): Promise<void> {
    await this.prisma.notification.deleteMany({
      where: { commentId, type: 'COMMENT', readAt: null },
    });
  }

  /** 批量构建通知视图（解析 actor、link）。 */
  async buildViews(rows: Notification[]): Promise<NotificationView[]> {
    const actorIds = Array.from(new Set(rows.map((row) => row.actorId).filter((id): id is number => typeof id === 'number')));
    const actors = new Map<number, NotificationActor>();
    if (actorIds.length > 0) {
      const users = await this.prisma.user.findMany({
        where: { id: { in: actorIds } },
        include: { profile: true },
      });
      for (const user of users) {
        if (!isUserAvailable(user) || !user.profile) {
          continue;
        }
        actors.set(user.id, { id: user.id, nickname: user.profile.nickname, avatarUrl: user.profile.avatarUrl ?? null });
      }
    }
    return rows.map((row) => {
      const actor = row.actorId !== null ? actors.get(row.actorId) ?? null : null;
      return {
        id: row.id,
        type: row.type as NotificationType,
        actor,
        postId: row.postId ?? null,
        commentId: row.commentId ?? null,
        message: row.message ?? null,
        link: buildNotificationLink(row.type as NotificationType, row.actorId ?? null, row.postId ?? null, actor !== null),
        readAt: row.readAt ? row.readAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
      };
    });
  }
}

export function buildNotificationLink(
  type: NotificationType,
  actorId: number | null,
  postId: number | null,
  actorAvailable: boolean,
): string | null {
  switch (type) {
    case 'FOLLOW':
    case 'MUTUAL_FOLLOW':
      return actorAvailable && actorId !== null ? '/profile/' + actorId : null;
    case 'LIKE':
    case 'COMMENT':
    case 'REPOST':
      return postId !== null ? '/feed?post=' + postId : null;
    case 'ACHIEVEMENT':
      return '/friends?tab=achievements';
    case 'REPORT_RESULT':
      return null;
    default:
      return null;
  }
}
