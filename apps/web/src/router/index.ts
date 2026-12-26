import { createRouter, createWebHistory } from 'vue-router';
import type { RouteRecordRaw } from 'vue-router';
import { useAdminStore } from '@/stores/admin';
import { useAuthStore } from '@/stores/auth';
import { accessFlagsFromMatched, resolveAccess } from './guard';

const AppShell = () => import('@/components/shell/AppShell.vue');

const routes: RouteRecordRaw[] = [
  /* ---------- 公开落地页（游客先看到；已登录由 guestOnly 引导进主站） ---------- */
  {
    path: '/',
    name: 'landing',
    component: () => import('@/pages/LandingPage.vue'),
    meta: { guestOnly: true },
  },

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

  /* ---------- 主站：顶层 AppShell 包装，保持既有 URL / name / meta.title ---------- */
  {
    path: '/match',
    component: AppShell,
    meta: { requiresAuth: true, requiresProfile: true },
    children: [
      {
        path: '',
        name: 'match',
        component: () => import('@/pages/MatchPage.vue'),
        meta: { title: '缘分扭蛋' },
      },
    ],
  },
  {
    path: '/feed',
    component: AppShell,
    meta: { requiresAuth: true, requiresProfile: true },
    children: [
      {
        path: '',
        name: 'feed',
        component: () => import('@/pages/FeedPage.vue'),
        meta: { title: '校园圈' },
      },
    ],
  },
  {
    path: '/messages/:peerId(\\d+)?',
    component: AppShell,
    meta: { requiresAuth: true, requiresProfile: true },
    children: [
      {
        path: '',
        name: 'messages',
        component: () => import('@/pages/MessagesPage.vue'),
        meta: { title: '消息' },
      },
    ],
  },
  {
    path: '/friends',
    component: AppShell,
    meta: { requiresAuth: true, requiresProfile: true },
    children: [
      {
        path: '',
        name: 'friends',
        component: () => import('@/pages/FriendsPage.vue'),
        meta: { title: '搭子与成就' },
      },
    ],
  },
  {
    path: '/me',
    component: AppShell,
    meta: { requiresAuth: true, requiresProfile: true },
    children: [
      {
        path: '',
        name: 'me',
        component: () => import('@/pages/MePage.vue'),
        meta: { title: '我的主页' },
      },
    ],
  },
  {
    path: '/profile/:id(\\d+)',
    component: AppShell,
    meta: { requiresAuth: true, requiresProfile: true },
    children: [
      {
        path: '',
        name: 'profile',
        component: () => import('@/pages/ProfilePage.vue'),
        meta: { title: '同学主页' },
      },
    ],
  },
  {
    path: '/notifications',
    component: AppShell,
    meta: { requiresAuth: true, requiresProfile: true },
    children: [
      {
        path: '',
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
  if (flags.requiresAuth || flags.guestOnly || flags.onboardingOnly || flags.onboardingRedirect) {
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
    // 路由切换后焦点回到主标题（页面标题带 data-page-heading 与 tabindex=-1；落地页 H1 同样标记）
    setTimeout(() => {
      const heading = document.querySelector<HTMLElement>('[data-page-heading]');
      if (heading) heading.focus({ preventScroll: true });
    }, 0);
  }
});

export default router;
export { routes };
