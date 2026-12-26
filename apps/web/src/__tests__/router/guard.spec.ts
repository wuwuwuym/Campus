import { describe, expect, it } from 'vitest';
import { accessFlagsFromMatched, resolveAccess, safeRedirect } from '@/router/guard';
import type { AccessFlags, GuardSnapshot } from '@/router/guard';

const noFlags = (over: Partial<AccessFlags> = {}): AccessFlags => ({
  guestOnly: false,
  requiresAuth: false,
  requiresProfile: false,
  onboardingOnly: false,
  onboardingRedirect: false,
  requiresAdmin: false,
  adminGuestOnly: false,
  ...over,
});

const snapshot = (over: Partial<GuardSnapshot> = {}): GuardSnapshot => ({
  isLoggedIn: false,
  onboardingCompleted: false,
  isAdmin: false,
  currentPath: '/match',
  currentFullPath: '/match',
  ...over,
});

const loggedIn = (over: Partial<GuardSnapshot> = {}): GuardSnapshot =>
  snapshot({ isLoggedIn: true, onboardingCompleted: true, ...over });

const profileRoute = noFlags({ requiresAuth: true, requiresProfile: true });

describe('路由访问决策（规格 8.1）', () => {
  it('访客页：未登录放行；已登录按资料状态跳 /match 或 /onboarding', () => {
    expect(resolveAccess(noFlags({ guestOnly: true }), snapshot({ currentPath: '/login' }))).toBe(true);
    expect(resolveAccess(noFlags({ guestOnly: true }), loggedIn({ currentPath: '/login' }))).toEqual({ path: '/match' });
    expect(
      resolveAccess(noFlags({ guestOnly: true }), snapshot({ isLoggedIn: true, onboardingCompleted: false, currentPath: '/register' })),
    ).toEqual({ path: '/onboarding' });
  });

  it('公开落地页（guestOnly）：未登录放行；已登录按资料状态跳 /match 或 /onboarding', () => {
    const landing = noFlags({ guestOnly: true });
    expect(resolveAccess(landing, snapshot({ currentPath: '/', currentFullPath: '/' }))).toBe(true);
    expect(resolveAccess(landing, loggedIn({ currentPath: '/', currentFullPath: '/' }))).toEqual({ path: '/match' });
    expect(
      resolveAccess(landing, snapshot({ isLoggedIn: true, onboardingCompleted: false, currentPath: '/', currentFullPath: '/' })),
    ).toEqual({ path: '/onboarding' });
  });

  it('需资料完善页：未登录带 redirect；已登录未完善 → /onboarding；已完善放行', () => {
    expect(resolveAccess(profileRoute, snapshot({ currentPath: '/feed', currentFullPath: '/feed?scope=all' }))).toEqual({
      path: '/login',
      query: { redirect: '/feed?scope=all' },
    });
    expect(
      resolveAccess(profileRoute, snapshot({ isLoggedIn: true, onboardingCompleted: false, currentPath: '/feed', currentFullPath: '/feed' })),
    ).toEqual({ path: '/onboarding' });
    expect(resolveAccess(profileRoute, loggedIn({ currentPath: '/feed', currentFullPath: '/feed' }))).toBe(true);
  });

  it('未登录访问需登录页时带 redirect；/ 作为公开落地页不再由守卫强制去登录', () => {
    expect(resolveAccess(profileRoute, snapshot({ currentPath: '/match', currentFullPath: '/match' }))).toEqual({
      path: '/login',
      query: { redirect: '/match' },
    });
    expect(resolveAccess(profileRoute, snapshot({ currentPath: '/feed?scope=all', currentFullPath: '/feed?scope=all' }))).toEqual({
      path: '/login',
      query: { redirect: '/feed?scope=all' },
    });
  });

  it('/onboarding：已登录未完善放行；已完善 → /match；未登录 → /login 带 redirect', () => {
    const onboarding = noFlags({ requiresAuth: true, onboardingOnly: true });
    expect(resolveAccess(onboarding, snapshot({ isLoggedIn: true, onboardingCompleted: false, currentPath: '/onboarding', currentFullPath: '/onboarding' }))).toBe(true);
    expect(resolveAccess(onboarding, loggedIn({ currentPath: '/onboarding', currentFullPath: '/onboarding' }))).toEqual({ path: '/match' });
    expect(resolveAccess(onboarding, snapshot({ currentPath: '/onboarding', currentFullPath: '/onboarding' }))).toEqual({
      path: '/login',
      query: { redirect: '/onboarding' },
    });
  });

  it('/settings/profile：未登录 → /login；未完善 → /onboarding；已完善放行', () => {
    const settings = noFlags({ requiresAuth: true, onboardingRedirect: true });
    expect(resolveAccess(settings, snapshot({ currentPath: '/settings/profile', currentFullPath: '/settings/profile' }))).toEqual({
      path: '/login',
      query: { redirect: '/settings/profile' },
    });
    expect(
      resolveAccess(settings, snapshot({ isLoggedIn: true, onboardingCompleted: false, currentPath: '/settings/profile', currentFullPath: '/settings/profile' })),
    ).toEqual({ path: '/onboarding' });
    expect(resolveAccess(settings, loggedIn({ currentPath: '/settings/profile', currentFullPath: '/settings/profile' }))).toBe(true);
  });

  it('管理路由：无管理员会话 → /admin/login；有会话放行；管理登录页已登录 → /admin', () => {
    const admin = noFlags({ requiresAdmin: true });
    expect(resolveAccess(admin, snapshot({ currentPath: '/admin', currentFullPath: '/admin' }))).toEqual({ path: '/admin/login' });
    // 普通用户会话不算管理员
    expect(resolveAccess(admin, loggedIn({ currentPath: '/admin', currentFullPath: '/admin' }))).toEqual({ path: '/admin/login' });
    expect(resolveAccess(admin, snapshot({ isAdmin: true, currentPath: '/admin', currentFullPath: '/admin' }))).toBe(true);
    const adminLogin = noFlags({ adminGuestOnly: true });
    expect(resolveAccess(adminLogin, snapshot({ currentPath: '/admin/login', currentFullPath: '/admin/login' }))).toBe(true);
    expect(resolveAccess(adminLogin, snapshot({ isAdmin: true, currentPath: '/admin/login', currentFullPath: '/admin/login' }))).toEqual({
      path: '/admin',
    });
  });

  it('公开页（404 等）任何状态放行', () => {
    expect(resolveAccess(noFlags(), snapshot({ currentPath: '/not-found', currentFullPath: '/whatever' }))).toBe(true);
    expect(resolveAccess(noFlags(), loggedIn({ currentPath: '/whatever', currentFullPath: '/whatever' }))).toBe(true);
  });

  it('合并匹配路由（父 → 子）的访问标记', () => {
    const flags = accessFlagsFromMatched([
      { meta: { requiresAuth: true, requiresProfile: true } },
      { meta: { title: '校园圈' } },
    ]);
    expect(flags.requiresAuth).toBe(true);
    expect(flags.requiresProfile).toBe(true);
    expect(flags.guestOnly).toBe(false);
    const adminFlags = accessFlagsFromMatched([{ meta: { requiresAdmin: true } }, { meta: { title: '用户管理' } }]);
    expect(adminFlags.requiresAdmin).toBe(true);
    expect(accessFlagsFromMatched([])).toEqual(noFlags());
  });

  it('safeRedirect：仅接受站内普通路径', () => {
    expect(safeRedirect('/feed?post=3')).toBe('/feed?post=3');
    expect(safeRedirect('/friends?tab=achievements')).toBe('/friends?tab=achievements');
    expect(safeRedirect(['/match', '/feed'])).toBe('/match');
    expect(safeRedirect('https://evil.example/x')).toBeNull();
    expect(safeRedirect('//evil.example')).toBeNull();
    expect(safeRedirect('/login')).toBeNull();
    expect(safeRedirect('/login?redirect=/x')).toBeNull();
    expect(safeRedirect('/register')).toBeNull();
    expect(safeRedirect('/admin')).toBeNull();
    expect(safeRedirect('/admin/users')).toBeNull();
    expect(safeRedirect('/feed /x')).toBeNull();
    expect(safeRedirect('javascript:alert(1)')).toBeNull();
    expect(safeRedirect('')).toBeNull();
    expect(safeRedirect(null)).toBeNull();
    expect(safeRedirect(undefined)).toBeNull();
    expect(safeRedirect(123)).toBeNull();
    expect(safeRedirect('  /feed  ')).toBe('/feed');
  });
});
