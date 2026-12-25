import { createRouter, createWebHistory } from 'vue-router';
import type { RouteRecordRaw } from 'vue-router';
import { useAdminStore } from '@/stores/admin';
import { useAuthStore } from '@/stores/auth';
import { accessFlagsFromMatched, resolveAccess } from './guard';

const routes: RouteRecordRaw[] = [
  /* ---------- 访客页 ---------- */
  {
    path: '/login',
    name: 'login',
    component: () => import('@/pages/LoginPage.vue'),
    meta: { guestOnly: true, title: '登录' },
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('@/pages/RegisterPage.vue'),
    meta: { guestOnly: true, title: '注册' },
  },
  {
    path: '/onboarding',
    name: 'onboarding',
    component: () => import('@/pages/OnboardingPage.vue'),
    meta: { requiresAuth: true, onboardingOnly: true, title: '资料引导' },
  },
  {
    path: '/settings/profile',
    name: 'settings-profile',
    component: () => import('@/pages/SettingsProfilePage.vue'),
    meta: { requiresAuth: true, onboardingRedirect: true, title: '编辑资料' },
  },

  /* ---------- 主应用（AppShell 布局） ---------- */
  {
    path: '/',
    component: () => import('@/components/shell/AppShell.vue'),
    meta: { requiresAuth: true, requiresProfile: true },
    children: [
      {
        path: '',
        name: 'root',
        component: () => import('@/pages/RootPage.vue'),
        meta: { title: '' },
      },
      {
        path: 'match',
        name: 'match',
        component: () => import('@/pages/MatchPage.vue'),
        meta: { title: '缘分扭蛋' },
      },
      {
        path: 'feed',
        name: 'feed',
        component: () => import('@/pages/FeedPage.vue'),
        meta: { title: '校园圈' },
      },
      {
        path: 'messages/:peerId(\\d+)?',
        name: 'messages',
        component: () => import('@/pages/MessagesPage.vue'),
        meta: { title: '消息' },
      },
      {
        path: 'friends',
        name: 'friends',
        component: () => import('@/pages/FriendsPage.vue'),
        meta: { title: '搭子与成就' },
      },
      {
        path: 'me',
        name: 'me',
        component: () => import('@/pages/MePage.vue'),
        meta: { title: '我的主页' },
      },
      {
        path: 'profile/:id(\\d+)',
        name: 'profile',
        component: () => import('@/pages/ProfilePage.vue'),
        meta: { title: '同学主页' },
      },
      {
        path: 'notifications',
        name: 'notifications',
        component: () => import('@/pages/NotificationsPage.vue'),
        meta: { title: '通知' },
      },
    ],
  },

  /* ---------- 管理后台（独立 AdminShell 与管理员会话） ---------- */
  {
    path: '/admin/login',
    name: 'admin-login',
    component: () => import('@/pages/admin/AdminLoginPage.vue'),
    meta: { adminGuestOnly: true, title: '管理后台登录' },
  },
  {
    path: '/admin',
    component: () => import('@/pages/admin/AdminLayout.vue'),
    meta: { requiresAdmin: true },
    children: [
      {
        path: '',
        name: 'admin-overview',
        component: () => import('@/pages/admin/AdminOverviewPage.vue'),
        meta: { title: '管理概览' },
      },
      {
        path: 'schools',
        name: 'admin-schools',
        component: () => import('@/pages/admin/AdminSchoolsPage.vue'),
        meta: { title: '学校与白名单' },
      },
      {
        path: 'users',
        name: 'admin-users',
        component: () => import('@/pages/admin/AdminUsersPage.vue'),
        meta: { title: '用户管理' },
      },
      {
        path: 'reports',
        name: 'admin-reports',
        component: () => import('@/pages/admin/AdminReportsPage.vue'),
        meta: { title: '举报处理' },
      },
    ],
  },

  /* ---------- 404 ---------- */
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/pages/NotFoundPage.vue'),
    meta: { title: '页面走丢了' },
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

router.beforeEach(async (to) => {
  const auth = useAuthStore();
  const admin = useAdminStore();
  const flags = accessFlagsFromMatched(to.matched);

  if ((flags.requiresAdmin || flags.adminGuestOnly) && !admin.checked) {
    await admin.ensureAdmin();
  }
  if (
    flags.requiresAuth ||
    flags.guestOnly ||
    flags.onboardingOnly ||
    flags.onboardingRedirect ||
    to.path === '/'
  ) {
    if (!auth.loaded) await auth.ensureLoaded();
  }

  const decision = resolveAccess(flags, {
    isLoggedIn: auth.isLoggedIn,
    onboardingCompleted: auth.onboardingCompleted,
    isAdmin: admin.isAuthenticated,
    currentPath: to.path,
    currentFullPath: to.fullPath,
  });
  if (decision === true) return true;
  return { path: decision.path, query: decision.query, replace: true };
});

router.afterEach((to, from) => {
  if (typeof document !== 'undefined') {
    document.title = to.meta.title ? to.meta.title + ' · 觅特meet' : '觅特meet · 校园同频，觅见搭子';
  }
  if (import.meta.env.MODE === 'test' || typeof window === 'undefined') return;
  if (to.path !== from.path) {
    window.scrollTo(0, 0);
    if (to.path !== '/') {
      // 路由切换后焦点回到主标题（页面标题带 data-page-heading 与 tabindex=-1）
      setTimeout(() => {
        const heading = document.querySelector<HTMLElement>('[data-page-heading]');
        if (heading) heading.focus({ preventScroll: true });
      }, 0);
    }
  }
});

export default router;
export { routes };
