<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import {
  Bell,
  BookOpen,
  Egg,
  Ellipsis,
  HeartHandshake,
  LogOut,
  MessageCircle,
  Pencil,
  UserRound,
  WifiOff,
} from 'lucide-vue-next';
import BrandWordmark from '@/components/brand/BrandWordmark.vue';
import BubbleField from '@/components/motion/BubbleField.vue';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import ActionMenu from '@/components/common/ActionMenu.vue';
import type { ActionMenuItem } from '@/components/common/ActionMenu.vue';
import { useAuthStore } from '@/stores/auth';
import { useChatStore } from '@/stores/chat';
import { useNotificationsStore } from '@/stores/notifications';
import { useToastStore } from '@/stores/toast';
import { socketStatus } from '@/services/socket';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const chat = useChatStore();
const notifications = useNotificationsStore();
const toast = useToastStore();

const NAV = [
  { to: '/match', label: '缘分扭蛋', icon: Egg },
  { to: '/feed', label: '校园圈', icon: BookOpen },
  { to: '/messages', label: '消息', icon: MessageCircle },
  { to: '/friends', label: '搭子与成就', icon: HeartHandshake },
  { to: '/me', label: '我的主页', icon: UserRound },
] as const;

const USER_MENU: ActionMenuItem[] = [
  { key: 'me', label: '我的主页', icon: UserRound },
  { key: 'edit', label: '编辑资料', icon: Pencil },
  { key: 'notifications', label: '通知中心', icon: Bell },
  { key: 'logout', label: '退出登录', icon: LogOut, danger: true },
];

function isNavActive(target: string): boolean {
  if (target === '/messages') {
    return route.path === '/messages' || route.path.startsWith('/messages/');
  }
  if (target === '/me') {
    return route.path === '/me' || route.path === '/settings/profile';
  }
  return route.path === target || route.path.startsWith(target + '/');
}

function badgeText(count: number): string {
  return count > 99 ? '99+' : String(count);
}

const nickname = computed(() => auth.profile?.nickname?.trim() || '新同学');
const schoolName = computed(() => auth.user?.school?.name ?? '觅特校园');
const showConnBanner = computed(
  () => auth.isLoggedIn && auth.onboardingCompleted && socketStatus.value === 'reconnecting',
);

async function onUserMenu(key: string): Promise<void> {
  if (key === 'logout') {
    await handleLogout();
    return;
  }
  if (key === 'me') await router.push('/me');
  else if (key === 'edit') await router.push('/settings/profile');
  else if (key === 'notifications') await router.push('/notifications');
}

async function handleLogout(): Promise<void> {
  await auth.logout();
  toast.success('已退出登录，期待下次再见');
  await router.replace('/login');
}
</script>

<template>
  <div class="app-shell">
    <a class="skip-link" href="#main-content">跳到主要内容</a>

    <aside class="app-sidebar" aria-label="侧边导航">
      <BubbleField :count="7" class="app-sidebar__bubbles" />
      <RouterLink to="/match" class="app-sidebar__brand" aria-label="觅特meet · 回到缘分扭蛋">
        <BrandWordmark size="md" tone="light" tagline />
      </RouterLink>

      <nav class="side-nav" aria-label="主功能">
        <RouterLink
          v-for="item in NAV"
          :key="item.to"
          :to="item.to"
          class="side-nav__link"
          :class="{ 'is-active': isNavActive(item.to) }"
          :aria-current="isNavActive(item.to) ? 'page' : undefined"
        >
          <component :is="item.icon" :size="18" aria-hidden="true" />
          <span class="side-nav__label">{{ item.label }}</span>
          <span
            v-if="item.to === '/messages' && chat.totalUnread > 0"
            class="badge side-nav__badge"
            :aria-label="chat.totalUnread + ' 条未读消息'"
          >
            {{ badgeText(chat.totalUnread) }}
          </span>
        </RouterLink>
      </nav>

      <div class="side-nav__extra">
        <RouterLink
          to="/notifications"
          class="side-nav__link side-nav__link--bell"
          :class="{ 'is-active': route.path === '/notifications' }"
          :aria-current="route.path === '/notifications' ? 'page' : undefined"
        >
          <Bell :size="18" aria-hidden="true" />
          <span class="side-nav__label">通知</span>
          <span
            v-if="notifications.unreadCount > 0"
            class="badge badge--butter side-nav__badge"
            :aria-label="notifications.unreadCount + ' 条未读通知'"
          >
            {{ badgeText(notifications.unreadCount) }}
          </span>
        </RouterLink>
      </div>

      <div class="side-user">
        <RouterLink to="/me" class="side-user__main" aria-label="查看我的主页">
          <AvatarBubble
            :user="{ id: auth.user?.id, nickname: auth.profile?.nickname, avatarUrl: auth.profile?.avatarUrl }"
            size="md"
            decorative
          />
          <span class="side-user__text">
            <span class="side-user__name ellipsis">{{ nickname }}</span>
            <span class="side-user__school ellipsis">{{ schoolName }}</span>
          </span>
        </RouterLink>
        <ActionMenu
          :items="USER_MENU"
          label="账号菜单"
          menu-label="账号菜单"
          align="left"
          trigger-class="side-user__menu-btn"
          @select="onUserMenu"
        >
          <Ellipsis :size="17" aria-hidden="true" />
        </ActionMenu>
      </div>

      <p class="side-foot hand" aria-hidden="true">扭一颗缘分蛋 · 遇见同频的 TA</p>
    </aside>

    <div class="app-main">
      <div v-if="showConnBanner" class="conn-banner" role="status">
        <WifiOff :size="14" aria-hidden="true" />
        <span>连接中断，正在重连…</span>
      </div>
      <main id="main-content" class="app-main__inner" tabindex="-1">
        <RouterView v-slot="{ Component, route: childRoute }">
          <Transition name="page" mode="out-in">
            <component :is="Component" :key="childRoute.name ?? childRoute.path" />
          </Transition>
        </RouterView>
      </main>
    </div>
  </div>
</template>
