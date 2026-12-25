import type {
  NotificationsResponse,
  UnreadCountResponse,
} from '@meet/shared';
import { compactParams } from './params';
import { request } from './client';

export interface NotificationQuery {
  unreadOnly?: boolean;
  cursor?: string | null;
  limit?: number;
}

/** GET /api/notifications?unreadOnly=&cursor=&limit= —— 通知列表、未读数与下一页游标。 */
export function fetchNotifications(query: NotificationQuery = {}): Promise<NotificationsResponse> {
  return request<NotificationsResponse>({
    method: 'GET',
    url: '/notifications',
    params: compactParams({
      unreadOnly: query.unreadOnly ? 'true' : undefined,
      cursor: query.cursor ?? undefined,
      limit: query.limit,
    }),
  });
}

/** GET /api/notifications/unread-count —— 通知未读数。 */
export function fetchNotificationUnreadCount(): Promise<UnreadCountResponse> {
  return request<UnreadCountResponse>({ method: 'GET', url: '/notifications/unread-count' });
}

/** POST /api/notifications/:id/read —— 标记单条已读；返回 { unreadCount }。 */
export function markNotificationRead(id: number): Promise<UnreadCountResponse> {
  return request<UnreadCountResponse>({
    method: 'POST',
    url: '/notifications/' + id + '/read',
  });
}

/** POST /api/notifications/read-all —— 全部已读；返回 { unreadCount: 0 }。 */
export function markAllNotificationsRead(): Promise<UnreadCountResponse> {
  return request<UnreadCountResponse>({
    method: 'POST',
    url: '/notifications/read-all',
  });
}
