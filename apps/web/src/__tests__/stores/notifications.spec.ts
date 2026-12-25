import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import type { NotificationView, NotificationsResponse } from '@meet/shared';
import { ApiError } from '@/api/errors';
import { useNotificationsStore } from '@/stores/notifications';
import { notificationLink, notificationSummary } from '@/utils/notifications';

vi.mock('@/api/notifications', () => ({
  fetchNotifications: vi.fn(),
  fetchNotificationUnreadCount: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}));

import * as notificationsApi from '@/api/notifications';

const api = {
  fetchNotifications: vi.mocked(notificationsApi.fetchNotifications),
  fetchUnreadCount: vi.mocked(notificationsApi.fetchNotificationUnreadCount),
  markRead: vi.mocked(notificationsApi.markNotificationRead),
  markAllRead: vi.mocked(notificationsApi.markAllNotificationsRead),
};

function notif(id: number, over: Partial<NotificationView> = {}): NotificationView {
  return {
    id,
    type: 'LIKE',
    actor: { id: 2, nickname: '陈一诺', avatarUrl: null },
    postId: 10,
    commentId: null,
    message: null,
    link: '/feed?post=10',
    readAt: null,
    createdAt: '2026-12-25T10:00:' + String(id % 60).padStart(2, '0') + '.000Z',
    ...over,
  };
}

function page(items: NotificationView[], over: Partial<NotificationsResponse> = {}): NotificationsResponse {
  return { items, unreadCount: items.filter((item) => !item.readAt).length, nextCursor: null, ...over };
}

let store: ReturnType<typeof useNotificationsStore>;

beforeEach(() => {
  setActivePinia(createPinia());
  store = useNotificationsStore();
  api.fetchNotifications.mockResolvedValue(page([]));
  api.fetchUnreadCount.mockResolvedValue({ unreadCount: 0 });
  api.markRead.mockResolvedValue({ unreadCount: 0 });
  api.markAllRead.mockResolvedValue({ unreadCount: 0 });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('通知文案与链接（纯函数）', () => {
  it('按类型生成摘要，带 message 的直接展示', () => {
    expect(notificationSummary(notif(1, { type: 'FOLLOW', link: '/profile/2' }))).toBe('陈一诺 关注了你');
    expect(notificationSummary(notif(1, { type: 'MUTUAL_FOLLOW' }))).toBe('陈一诺 和你互相关注了，去聊聊吧');
    expect(notificationSummary(notif(1, { type: 'LIKE' }))).toBe('陈一诺 赞了你的动态');
    expect(notificationSummary(notif(1, { type: 'COMMENT' }))).toBe('陈一诺 评论了你的动态');
    expect(notificationSummary(notif(1, { type: 'REPOST' }))).toBe('陈一诺 转发了你的动态');
    expect(
      notificationSummary(
        notif(1, { type: 'ACHIEVEMENT', message: '你们解锁了成就卡片「同频初遇」', actor: { id: 2, nickname: '陈一诺', avatarUrl: null } }),
      ),
    ).toBe('你们解锁了成就卡片「同频初遇」');
    expect(notificationSummary(notif(1, { type: 'REPORT_RESULT', message: '你的举报已处理', actor: null }))).toBe('你的举报已处理');
    // actor 被禁用 / 缺失时的兜底文案
    expect(notificationSummary(notif(1, { type: 'FOLLOW', actor: null }))).toBe('有位同学关注了你');
    expect(notificationSummary(notif(1, { type: 'LIKE', actor: null }))).toBe('有位同学 赞了你的动态');
    expect(notificationSummary(notif(1, { type: 'ACHIEVEMENT', message: null }))).toBe('你们解锁了一张新的成就卡片');
  });

  it('link 仅接受站内路径', () => {
    expect(notificationLink(notif(1, { link: '/feed?post=10' }))).toBe('/feed?post=10');
    expect(notificationLink(notif(1, { link: '/friends?tab=achievements' }))).toBe('/friends?tab=achievements');
    expect(notificationLink(notif(1, { link: null }))).toBeNull();
    expect(notificationLink(notif(1, { link: 'https://evil.example' }))).toBeNull();
    expect(notificationLink(notif(1, { link: 'javascript:alert(1)' }))).toBeNull();
  });
});

describe('useNotificationsStore：列表、筛选、已读与 Socket 实时（规格 8.9）', () => {
  it('load：写入列表、未读数、游标；加载更多追加去重', async () => {
    api.fetchNotifications.mockResolvedValueOnce(
      page([notif(3), notif(2, { readAt: '2026-12-25T10:00:00.000Z' })], { unreadCount: 1, nextCursor: 'c1' }),
    );
    await store.load(true);
    expect(api.fetchNotifications).toHaveBeenCalledWith({ unreadOnly: false, cursor: null, limit: 20 });
    expect(store.items.map((item) => item.id)).toEqual([3, 2]);
    expect(store.unreadCount).toBe(1);
    expect(store.nextCursor).toBe('c1');
    expect(store.loaded).toBe(true);
    expect(store.loading).toBe(false);

    api.fetchNotifications.mockResolvedValueOnce(page([notif(2, { readAt: '2026-12-25T10:00:00.000Z' }), notif(1)], { unreadCount: 1, nextCursor: null }));
    await store.loadMore();
    expect(api.fetchNotifications).toHaveBeenLastCalledWith({ unreadOnly: false, cursor: 'c1', limit: 20 });
    expect(store.items.map((item) => item.id)).toEqual([3, 2, 1]);
    expect(store.nextCursor).toBeNull();
    expect(store.hasMore).toBe(false);
    // 无游标时 loadMore 不发请求
    api.fetchNotifications.mockClear();
    await store.loadMore();
    expect(api.fetchNotifications).not.toHaveBeenCalled();
  });

  it('load 失败记录错误；加载更多失败保留已加载列表', async () => {
    api.fetchNotifications.mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了', 0));
    await store.load(true);
    expect(store.error?.code).toBe('NETWORK_ERROR');
    expect(store.loaded).toBe(false);
    expect(store.loading).toBe(false);

    api.fetchNotifications.mockResolvedValueOnce(page([notif(2)], { unreadCount: 1, nextCursor: 'c1' }));
    await store.load(true);
    expect(store.error).toBeNull();
    expect(store.items.map((item) => item.id)).toEqual([2]);

    api.fetchNotifications.mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了', 0));
    await store.loadMore();
    expect(store.loadMoreError?.code).toBe('NETWORK_ERROR');
    expect(store.items.map((item) => item.id)).toEqual([2]);
    expect(store.loadingMore).toBe(false);
  });

  it('全部 / 未读筛选：切换时请求 unreadOnly=true 并清空旧列表；已读项不进入未读筛选', async () => {
    api.fetchNotifications.mockResolvedValueOnce(page([notif(3), notif(2, { readAt: '2026-12-25T10:00:00.000Z' })], { unreadCount: 1 }));
    await store.load(true);
    api.fetchNotifications.mockResolvedValueOnce(page([notif(3)], { unreadCount: 1, nextCursor: 'u1' }));
    await store.changeFilter('unread');
    expect(store.filter).toBe('unread');
    expect(store.unreadOnly).toBe(true);
    expect(api.fetchNotifications).toHaveBeenLastCalledWith({ unreadOnly: true, cursor: null, limit: 20 });
    expect(store.items.map((item) => item.id)).toEqual([3]);

    api.fetchNotifications.mockResolvedValueOnce(page([notif(3), notif(1)], { unreadCount: 1 }));
    await store.changeFilter('all');
    expect(store.filter).toBe('all');
    expect(api.fetchNotifications).toHaveBeenLastCalledWith({ unreadOnly: false, cursor: null, limit: 20 });
    // 相同筛选不重复请求
    api.fetchNotifications.mockClear();
    await store.changeFilter('all');
    expect(api.fetchNotifications).not.toHaveBeenCalled();
  });

  it('点击单条已读：成功后写 readAt、未读以服务端为准、未读筛选下从列表移除', async () => {
    api.fetchNotifications.mockResolvedValueOnce(page([notif(4), notif(3)], { unreadCount: 2 }));
    api.fetchNotifications.mockResolvedValueOnce(page([notif(4)], { unreadCount: 1 }));
    await store.load(true);
    await store.changeFilter('unread');
    expect(store.items.map((item) => item.id)).toEqual([4]);

    api.markRead.mockResolvedValueOnce({ unreadCount: 1 });
    const ok = await store.markRead(4);
    expect(ok).toBe(true);
    expect(api.markRead).toHaveBeenCalledWith(4);
    expect(store.unreadCount).toBe(1);
    expect(store.items.map((item) => item.id)).toEqual([]);

    // 已读项再次标记不重复请求
    api.markRead.mockClear();
    const again = await store.markRead(4);
    expect(again).toBe(false);
    expect(api.markRead).not.toHaveBeenCalled();

    // 不存在的 id：不请求
    expect(await store.markRead(999)).toBe(false);
    expect(api.markRead).not.toHaveBeenCalled();
  });

  it('已读失败不阻塞跳转：返回 false，未读数保持（由全局 401 处理真实失效）', async () => {
    api.fetchNotifications.mockResolvedValueOnce(page([notif(4)], { unreadCount: 1 }));
    await store.load(true);
    api.markRead.mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了', 0));
    const ok = await store.markRead(4);
    expect(ok).toBe(false);
    expect(store.unreadCount).toBe(1);
    expect(store.items[0].readAt).toBeNull();
    // 失败后可重试
    api.markRead.mockResolvedValueOnce({ unreadCount: 0 });
    expect(await store.markRead(4)).toBe(true);
    expect(store.unreadCount).toBe(0);
    expect(store.items[0].readAt).toBeTruthy();
  });

  it('全部已读：所有项写 readAt、未读归零、未读筛选清空；失败抛错；无未读时不请求', async () => {
    api.fetchNotifications.mockResolvedValueOnce(page([notif(4), notif(3), notif(2, { readAt: '2026-12-24T10:00:00.000Z' })], { unreadCount: 2 }));
    await store.load(true);
    api.markAllRead.mockResolvedValueOnce({ unreadCount: 0 });
    await store.markAllRead();
    expect(api.markAllRead).toHaveBeenCalledTimes(1);
    expect(store.unreadCount).toBe(0);
    expect(store.items.every((item) => Boolean(item.readAt))).toBe(true);

    // 无未读时不请求
    api.markAllRead.mockClear();
    await store.markAllRead();
    expect(api.markAllRead).not.toHaveBeenCalled();

    // 失败抛 ApiError 且状态回滚（未读数仍在）
    api.fetchNotifications.mockResolvedValueOnce(page([notif(5)], { unreadCount: 1 }));
    await store.load(true);
    api.markAllRead.mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了', 0));
    await expect(store.markAllRead()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(store.unreadCount).toBe(1);
    expect(store.items[0].readAt).toBeNull();
  });

  it('markAllRead 在未读筛选中清空列表', async () => {
    api.fetchNotifications.mockResolvedValueOnce(page([notif(4)], { unreadCount: 1 }));
    api.fetchNotifications.mockResolvedValueOnce(page([notif(4)], { unreadCount: 1 }));
    await store.load(true);
    await store.changeFilter('unread');
    api.markAllRead.mockResolvedValueOnce({ unreadCount: 0 });
    await store.markAllRead();
    expect(store.items).toEqual([]);
    expect(store.unreadCount).toBe(0);
  });

  it('Socket notification:new：在通知页且已加载时按筛选实时插入并去重；不在页时返回通知供轻提示', async () => {
    api.fetchNotifications.mockResolvedValueOnce(page([notif(4)], { unreadCount: 1 }));
    await store.load(true);

    // 在通知页：新通知插入顶部，未读以 payload 为准
    const onPage = store.receiveSocketNotification(
      { notification: notif(6, { type: 'FOLLOW', link: '/profile/3' }), unreadCount: 2 },
      { onNotificationsPage: true },
    );
    expect(onPage).toBeNull();
    expect(store.items.map((item) => item.id)).toEqual([6, 4]);
    expect(store.unreadCount).toBe(2);
    // 重复 id 不重复插入
    const dup = store.receiveSocketNotification(
      { notification: notif(6, { type: 'FOLLOW', link: '/profile/3' }), unreadCount: 2 },
      { onNotificationsPage: true },
    );
    expect(dup).toBeNull();
    expect(store.items.filter((item) => item.id === 6)).toHaveLength(1);

    // 不在通知页：返回通知（由 bridge 弹轻提示），未读数按 payload 更新，不修改列表
    const before = store.items.length;
    const notify = store.receiveSocketNotification(
      { notification: notif(7, { type: 'COMMENT' }), unreadCount: 3 },
      { onNotificationsPage: false },
    );
    expect(notify?.id).toBe(7);
    expect(store.unreadCount).toBe(3);
    expect(store.items).toHaveLength(before);
  });

  it('Socket：未读筛选下只插入未读通知；无 unreadCount 时自增', async () => {
    api.fetchNotifications.mockResolvedValueOnce(page([], { unreadCount: 0 }));
    api.fetchNotifications.mockResolvedValueOnce(page([], { unreadCount: 0 }));
    await store.load(true);
    await store.changeFilter('unread');
    // 已读通知不进入未读筛选
    const readOne = notif(8, { readAt: '2026-12-25T10:00:00.000Z' });
    expect(store.receiveSocketNotification({ notification: readOne }, { onNotificationsPage: true })).toBeNull();
    expect(store.items).toEqual([]);
    // 未读通知进入
    store.receiveSocketNotification({ notification: notif(9, { type: 'LIKE' }) }, { onNotificationsPage: true });
    expect(store.items.map((item) => item.id)).toEqual([9]);
    expect(store.unreadCount).toBe(1);
    // 未读数在 payload 缺失时自增
    store.receiveSocketNotification({ notification: notif(10, { type: 'LIKE' }) }, { onNotificationsPage: false });
    expect(store.unreadCount).toBe(2);
  });

  it('fetchUnreadCount：静默更新未读；失败保持旧值', async () => {
    api.fetchUnreadCount.mockResolvedValueOnce({ unreadCount: 4 });
    await store.fetchUnreadCount();
    expect(store.unreadCount).toBe(4);
    api.fetchUnreadCount.mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了', 0));
    await store.fetchUnreadCount();
    expect(store.unreadCount).toBe(4);
  });

  it('重连后：已加载则刷新列表；未加载则仅刷新未读数', async () => {
    api.fetchUnreadCount.mockResolvedValueOnce({ unreadCount: 2 });
    await store.refreshAfterReconnect();
    expect(store.unreadCount).toBe(2);
    expect(api.fetchNotifications).not.toHaveBeenCalled();

    api.fetchNotifications.mockResolvedValueOnce(page([notif(3)], { unreadCount: 1 }));
    await store.refresh();
    expect(store.items.map((item) => item.id)).toEqual([3]);
    api.fetchNotifications.mockClear();
    api.fetchNotifications.mockResolvedValueOnce(page([notif(3), notif(2, { readAt: '2026-12-25T10:00:00.000Z' })], { unreadCount: 0 }));
    await store.refreshAfterReconnect();
    expect(api.fetchNotifications).toHaveBeenCalledTimes(1);
    expect(store.items.map((item) => item.id)).toEqual([3, 2]);
    expect(store.unreadCount).toBe(0);
  });

  it('resetLocal 清空全部状态', async () => {
    api.fetchNotifications.mockResolvedValueOnce(page([notif(4)], { unreadCount: 1 }));
    await store.load(true);
    store.resetLocal();
    expect(store.items).toEqual([]);
    expect(store.unreadCount).toBe(0);
    expect(store.filter).toBe('all');
    expect(store.nextCursor).toBeNull();
    expect(store.loaded).toBe(false);
    expect(store.loading).toBe(false);
    expect(store.error).toBeNull();
  });
});
