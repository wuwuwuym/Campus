import { watch } from 'vue';
import type { Router } from 'vue-router';
import { registerApiErrorHandlers } from '@/api/client';
import type { ApiError } from '@/api/errors';
import { connectSocket, disconnectSocket, setSocketHandlers } from '@/services/socket';
import { useAdminStore } from '@/stores/admin';
import { useAuthStore } from '@/stores/auth';
import { useChatStore } from '@/stores/chat';
import { useFeedStore } from '@/stores/feed';
import { useMatchStore } from '@/stores/match';
import { useNotificationsStore } from '@/stores/notifications';
import { useSocialStore } from '@/stores/social';
import { useToastStore } from '@/stores/toast';
import { notificationSummary } from '@/utils/notifications';

/**
 * 应用级桥接（仅在 main.ts 调用一次）：
 * - API 全局错误处理：401 清理并跳登录；403 ACCOUNT_DISABLED 提示并登出；403 PROFILE_INCOMPLETE 回引导
 * - Socket 事件 → chat / notifications store（去重与未读由 store 负责）
 * - 登录态变化：连接 / 断开 Socket、拉取聊天与通知未读数、登出清理各 store
 */
export function installAppBridge(router: Router): void {
  const auth = useAuthStore();
  const admin = useAdminStore();
  const chat = useChatStore();
  const notifications = useNotificationsStore();
  const social = useSocialStore();
  const feed = useFeedStore();
  const match = useMatchStore();
  const toast = useToastStore();

  function resetUserStores(): void {
    chat.resetLocal();
    notifications.resetLocal();
    social.resetLocal();
    feed.resetLocal();
    match.resetLocal();
  }

  function handleUnauthorized(): void {
    const current = router.currentRoute.value;
    if (current.path === '/admin' || current.path.startsWith('/admin/')) {
      admin.resetLocal();
      if (current.path !== '/admin/login') void router.replace({ path: '/admin/login' });
      return;
    }
    const wasLoggedIn = auth.isLoggedIn;
    auth.resetLocal();
    resetUserStores();
    if (wasLoggedIn) toast.info('登录状态已失效，请重新登录');
    if (current.path !== '/login' && current.path !== '/register') {
      const redirect =
        current.fullPath && current.fullPath !== '/' && current.path !== '/login' ? current.fullPath : undefined;
      void router.replace({ path: '/login', query: redirect ? { redirect } : {} });
    }
  }

  function handleAccountDisabled(error: ApiError): void {
    auth.resetLocal();
    resetUserStores();
    toast.error(error.message || '该账号已被禁用，如有疑问请联系管理员');
    void router.replace({ path: '/login' });
  }

  function handleProfileIncomplete(): void {
    if (auth.user) auth.user.onboardingCompleted = false;
    if (router.currentRoute.value.path !== '/onboarding') {
      void router.replace({ path: '/onboarding' });
    }
  }

  registerApiErrorHandlers({
    onUnauthorized: () => handleUnauthorized(),
    onAccountDisabled: (error) => handleAccountDisabled(error),
    onProfileIncomplete: () => handleProfileIncomplete(),
  });

  setSocketHandlers({
    onChatMessage(message) {
      chat.receiveMessage(message);
    },
    onNotification(payload) {
      const onNotificationsPage = router.currentRoute.value.name === 'notifications';
      const notify = notifications.receiveSocketNotification(payload, { onNotificationsPage });
      if (notify) {
        toast.info('新通知：' + notificationSummary(notify));
      }
    },
    onReconnect() {
      // 重连后刷新：聊天会话 / 当前会话 / 未读、通知、已加载的搭子与成就
      void chat.handleReconnect();
      void notifications.refreshAfterReconnect();
      void social.refreshLoaded();
    },
  });

  watch(
    () => auth.isLoggedIn && auth.onboardingCompleted,
    (active, wasActive) => {
      if (active) {
        connectSocket();
        void chat.fetchUnreadTotal();
        void notifications.fetchUnreadCount();
      } else {
        disconnectSocket();
        if (wasActive) resetUserStores();
      }
    },
    { immediate: true },
  );
}
