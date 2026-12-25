import type { NotificationType, NotificationView } from '@meet/shared';

export type NotificationTone = 'coral' | 'mint' | 'butter' | 'lilac' | 'bubble';

export const NOTIFICATION_TONE: Record<NotificationType, NotificationTone> = {
  FOLLOW: 'coral',
  MUTUAL_FOLLOW: 'coral',
  LIKE: 'mint',
  COMMENT: 'bubble',
  REPOST: 'lilac',
  ACHIEVEMENT: 'butter',
  REPORT_RESULT: 'bubble',
};

/** 通知文案：带 message 的类型直接展示 message；其余按类型 + actor 动态生成。 */
export function notificationSummary(notification: NotificationView): string {
  const type = notification.type;
  const actorName = notification.actor?.nickname?.trim() || '';
  if (type === 'ACHIEVEMENT') {
    return notification.message || '你们解锁了一张新的成就卡片';
  }
  if (type === 'REPORT_RESULT') {
    return notification.message || '你的举报已处理';
  }
  const who = actorName || '有位同学';
  switch (type) {
    case 'FOLLOW':
      return actorName ? actorName + ' 关注了你' : '有位同学关注了你';
    case 'MUTUAL_FOLLOW':
      return actorName ? actorName + ' 和你互相关注了，去聊聊吧' : '你们互相关注了，去聊聊吧';
    case 'LIKE':
      return who + ' 赞了你的动态';
    case 'COMMENT':
      return who + ' 评论了你的动态';
    case 'REPOST':
      return who + ' 转发了你的动态';
    default:
      return notification.message || '你有一条新通知';
  }
}

/** 通知点击后的跳转地址（link 为站内路径；无 link 返回 null）。 */
export function notificationLink(notification: NotificationView): string | null {
  const link = notification.link;
  if (typeof link !== 'string' || !link.startsWith('/')) return null;
  return link;
}
