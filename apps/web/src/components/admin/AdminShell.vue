<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { Flag, LayoutDashboard, LogOut, School, ShieldCheck, Users } from 'lucide-vue-next';
import BrandWordmark from '@/components/brand/BrandWordmark.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import { useAdminStore } from '@/stores/admin';
import { useAdminFeedback } from './useAdminFeedback';

/**
 * 管理后台独立外壳：左侧管理导航（概览 / 学校与白名单 / 用户管理 / 举报处理）、
 * 顶部当前管理员与退出登录；不复用用户侧 AppShell / 用户会话。
 */
const route = useRoute();
const router = useRouter();
const admin = useAdminStore();
const feedback = useAdminFeedback();

const NAV_ITEMS = [
  { name: 'admin-overview', to: '/admin', label: '概览', icon: LayoutDashboard },
  { name: 'admin-schools', to: '/admin/schools', label: '学校与白名单', icon: School },
  { name: 'admin-users', to: '/admin/users', label: '用户管理', icon: Users },
  { name: 'admin-reports', to: '/admin/reports', label: '举报处理', icon: Flag },
] as const;

const adminName = computed(() => admin.adminName.trim() || '管理员');
const adminInitial = computed(() => {
  const points = Array.from(adminName.value);
  return (points[0] ?? '管').toUpperCase();
});
const sectionLabel = computed(() => {
  const matched = NAV_ITEMS.find((item) => item.name === route.name);
  if (matched) return matched.label;
  return typeof route.meta.title === 'string' ? route.meta.title : '工作台';
});

const loggingOut = ref(false);

function isActive(name: string): boolean {
  return route.name === name;
}

async function onLogout(): Promise<void> {
  if (loggingOut.value) return;
  loggingOut.value = true;
  try {
    await admin.logout();
    feedback.info('已退出管理后台');
    await router.replace('/admin/login');
  } finally {
    loggingOut.value = false;
  }
}
</script>

<template>
  <div class="admin-shell">
    <a class="admin-skip-link" href="#admin-main">跳到主要内容</a>
    <aside class="admin-shell__side" aria-label="管理后台侧栏">
      <div class="admin-shell__brand">
        <RouterLink to="/admin" class="admin-shell__brand-link" aria-label="管理后台 · 概览">
          <BrandWordmark size="sm" />
        </RouterLink>
        <span class="admin-shell__badge">管理后台</span>
        <p class="admin-shell__tagline">校园同频，认真守护每一份相遇。</p>
      </div>

      <nav class="admin-shell__nav" aria-label="管理后台导航">
        <p class="admin-shell__nav-title">工作台</p>
        <ul class="admin-nav">
          <li v-for="item in NAV_ITEMS" :key="item.name">
            <RouterLink
              :to="item.to"
              class="admin-nav__link"
              :class="{ 'is-active': isActive(item.name) }"
              :aria-current="isActive(item.name) ? 'page' : undefined"
            >
              <component :is="item.icon" :size="17" aria-hidden="true" />
              <span>{{ item.label }}</span>
            </RouterLink>
          </li>
        </ul>
      </nav>

      <div class="admin-shell__side-foot">
        <div class="admin-shell__note">
          <ShieldCheck :size="15" aria-hidden="true" />
          <span>管理员会话与用户端独立，不读取私聊内容。</span>
        </div>
        <p class="admin-shell__foot-brand">觅特meet · 轻量管理后台</p>
      </div>
    </aside>

    <div class="admin-shell__main">
      <header class="admin-shell__topbar">
        <div class="admin-shell__topbar-title">
          <span class="admin-shell__crumb">管理后台</span>
          <span class="admin-shell__crumb-sep" aria-hidden="true">/</span>
          <span class="admin-shell__section">{{ sectionLabel }}</span>
        </div>
        <div class="admin-shell__account">
          <span class="admin-shell__avatar" aria-hidden="true">{{ adminInitial }}</span>
          <span class="admin-shell__who">
            <span class="admin-shell__who-label">当前管理员</span>
            <span class="admin-shell__who-name">{{ adminName }}</span>
          </span>
          <MeetButton
            variant="ghost"
            size="sm"
            :loading="loggingOut"
            data-testid="admin-logout"
            @click="onLogout"
          >
            <LogOut :size="15" aria-hidden="true" />
            <span>退出登录</span>
          </MeetButton>
        </div>
      </header>
      <main id="admin-main" class="admin-shell__content" tabindex="-1">
        <slot />
      </main>
    </div>
  </div>
</template>
