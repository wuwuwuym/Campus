import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { NotificationView } from '@meet/shared';
import * as notificationsApi from '@/api/notifications';
import { normalizeApiError } from '@/api/errors';
import type { ApiError } from '@/api/errors';

export type NotificationFilter = 'all' | 'unread';

export interface SocketNotificationPayload {
  notification: NotificationView;
  unreadCount?: number;
}

const PAGE_LIMIT = 20;

/**
 * 通知中心：未读数（铃铛）、全部 / 未读筛选、分页、单条 / 全部已读、Socket 实时插入。
 * 通知未读与聊天未读相互独立。
 */
export const useNotificationsStore = defineStore('notifications', () => {
  const items = ref<NotificationView[]>([]);
  const unreadCount = ref(0);
  const filter = ref<NotificationFilter>('all');
  const nextCursor = ref<string | null>(null);
  const loading = ref(false);
  const loadingMore = ref(false);
  const loaded = ref(false);
  const error = ref<ApiError | null>(null);
  const loadMoreError = ref<ApiError | null>(null);
  let seq = 0;

  const unreadOnly = computed(() => filter.value === 'unread');
  const hasMore = computed(() => nextCursor.value !== null);
  const isEmpty = computed(() => loaded.value && items.value.length === 0);

  /** 静默刷新未读数（铃铛 / 登录后 / 重连）。 */
  async function fetchUnreadCount(): Promise<void> {
    try {
      const res = await notificationsApi.fetchNotificationUnreadCount();
      unreadCount.value = Math.max(0, res?.unreadCount ?? 0);
    } catch {
      // 静默失败：铃铛保持旧值，不打断页面
    }
  }

  async function load(reset = true): Promise<void> {
    if (!reset && (loading.value || loadingMore.value || !nextCursor.value)) return;
    const run = reset ? ++seq : seq;
    if (reset) {
      error.value = null;
      loadMoreError.value = null;
      loading.value = true;
      if (!loaded.value) items.value = [];
    } else {
      loadingMore.value = true;
      loadMoreError.value = null;
    }
    try {
      const res = await notificationsApi.fetchNotifications({
        unreadOnly: unreadOnly.value,
        cursor: reset ? null : nextCursor.value,
        limit: PAGE_LIMIT,
      });
      if (run !== seq) return;
      if (reset) {
        items.value = res.items ?? [];
      } else {
        const seen = new Set(items.value.map((item) => item.id));
        items.value = [...items.value, ...(res.items ?? []).filter((item) => !seen.has(item.id))];
      }
      nextCursor.value = res.nextCursor ?? null;
      unreadCount.value = Math.max(0, res.unreadCount ?? 0);
      loaded.value = true;
      error.value = null;
      loadMoreError.value = null;
    } catch (e) {
      if (run !== seq) return;
      const apiError = normalizeApiError(e);
      if (reset) error.value = apiError;
      else loadMoreError.value = apiError;
    } finally {
      if (run === seq) {
        loading.value = false;
        loadingMore.value = false;
      }
    }
  }

  async function loadMore(): Promise<void> {
    await load(false);
  }

  /** 切换全部 / 未读；切回时重新拉取列表。 */
  async function changeFilter(next: NotificationFilter): Promise<void> {
    if (filter.value === next) return;
    filter.value = next;
    items.value = [];
    nextCursor.value = null;
    loaded.value = false;
    await load(true);
  }

  /** 重新拉取第一页（页面进入 / 重连 / 重试）。 */
  async function refresh(): Promise<void> {
    await load(true);
  }

  /**
   * 点击通知项：先标记已读（失败不阻塞跳转）；返回是否成功标记。
   * 未读筛选下已读项会从当前列表移除。
   */
  async function markRead(id: number): Promise<boolean> {
    const item = items.value.find((entry) => entry.id === id);
    if (!item || item.readAt) return false;
    try {
      const res = await notificationsApi.markNotificationRead(id);
      item.readAt = new Date().toISOString();
      unreadCount.value =
        typeof res?.unreadCount === 'number'
          ? Math.max(0, res.unreadCount)
          : Math.max(0, unreadCount.value - 1);
      if (filter.value === 'unread') {
        items.value = items.value.filter((entry) => entry.id !== id);
      }
      return true;
    } catch {
      // 已读失败不阻塞跳转
      return false;
    }
  }

  /** 全部已读；失败抛出 ApiError 由页面提示。 */
  async function markAllRead(): Promise<void> {
    if (unreadCount.value <= 0) return;
    const res = await notificationsApi.markAllNotificationsRead();
    const now = new Date().toISOString();
    items.value.forEach((item) => {
      if (!item.readAt) item.readAt = now;
    });
    unreadCount.value = typeof res?.unreadCount === 'number' ? Math.max(0, res.unreadCount) : 0;
    if (filter.value === 'unread') {
      items.value = [];
    }
  }

  /**
   * Socket notification:new：
   * - 更新未读数（以服务端值为准，缺失时自增）
   * - 若正在通知页且已加载：按当前筛选实时插入（去重）
   * - 返回 null 表示已实时插入或无需提示；返回 notification 表示应由全局轻提示告知
   */
  function receiveSocketNotification(
    payload: SocketNotificationPayload,
    options: { onNotificationsPage?: boolean } = {},
  ): NotificationView | null {
    const notification = payload?.notification;
    if (!notification || typeof notification.id !== 'number') return null;
    if (typeof payload.unreadCount === 'number') {
      unreadCount.value = Math.max(0, payload.unreadCount);
    } else if (!notification.readAt) {
      unreadCount.value += 1;
    }
    if (options.onNotificationsPage && loaded.value) {
      if (filter.value === 'unread' && notification.readAt) return null;
      if (items.value.some((item) => item.id === notification.id)) return null;
      items.value = [notification, ...items.value];
      return null;
    }
    return notification;
  }

  /** 重连后刷新未读与列表（已加载时）。 */
  async function refreshAfterReconnect(): Promise<void> {
    if (loaded.value) await load(true);
    else await fetchUnreadCount();
  }

  function resetLocal(): void {
    seq += 1;
    items.value = [];
    unreadCount.value = 0;
    filter.value = 'all';
    nextCursor.value = null;
    loading.value = false;
    loadingMore.value = false;
    loaded.value = false;
    error.value = null;
    loadMoreError.value = null;
  }

  return {
    items,
    unreadCount,
    filter,
    nextCursor,
    loading,
    loadingMore,
    loaded,
    error,
    loadMoreError,
    unreadOnly,
    hasMore,
    isEmpty,
    fetchUnreadCount,
    load,
    loadMore,
    changeFilter,
    refresh,
    markRead,
    markAllRead,
    receiveSocketNotification,
    refreshAfterReconnect,
    resetLocal,
  };
});
