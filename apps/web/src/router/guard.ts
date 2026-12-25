import type { RouteLocationMatched } from 'vue-router';

declare module 'vue-router' {
  interface RouteMeta {
    /** 仅访客：已登录按资料状态重定向 */
    guestOnly?: boolean;
    /** 需登录 */
    requiresAuth?: boolean;
    /** 需登录且资料完善（未完善跳 /onboarding） */
    requiresProfile?: boolean;
    /** 仅未完善用户可访问（/onboarding：已完善跳 /match） */
    onboardingOnly?: boolean;
    /** 需登录；未完善时跳 /onboarding（/settings/profile） */
    onboardingRedirect?: boolean;
    /** 需管理员会话 */
    requiresAdmin?: boolean;
    /** 仅管理员访客（/admin/login：已登录管理员跳 /admin） */
    adminGuestOnly?: boolean;
    /** 浏览器标题 */
    title?: string;
  }
}

export interface AccessFlags {
  guestOnly: boolean;
  requiresAuth: boolean;
  requiresProfile: boolean;
  onboardingOnly: boolean;
  onboardingRedirect: boolean;
  requiresAdmin: boolean;
  adminGuestOnly: boolean;
}

export interface GuardSnapshot {
  isLoggedIn: boolean;
  onboardingCompleted: boolean;
  isAdmin: boolean;
  currentPath: string;
  currentFullPath: string;
}

export type GuardDecision = true | { path: string; query?: Record<string, string> };

/** 合并匹配路由（父 → 子）上的访问标记。 */
export function accessFlagsFromMatched(matched: readonly Pick<RouteLocationMatched, 'meta'>[]): AccessFlags {
  const flags: AccessFlags = {
    guestOnly: false,
    requiresAuth: false,
    requiresProfile: false,
    onboardingOnly: false,
    onboardingRedirect: false,
    requiresAdmin: false,
    adminGuestOnly: false,
  };
  for (const record of matched) {
    const meta = record.meta ?? {};
    for (const key of Object.keys(flags) as (keyof AccessFlags)[]) {
      if (meta[key] === true) flags[key] = true;
    }
  }
  return flags;
}

/**
 * 仅允许站内路径作为登录后的 redirect 目标：
 * 以单个 / 开头、非 //、非登录/注册/管理后台路径。
 */
export function safeRedirect(raw: unknown): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (/[\\\s]/.test(trimmed)) return null;
  if (
    trimmed === '/login' ||
    trimmed.startsWith('/login?') ||
    trimmed === '/register' ||
    trimmed.startsWith('/register?') ||
    trimmed === '/admin' ||
    trimmed.startsWith('/admin/') ||
    trimmed.startsWith('/admin?')
  ) {
    return null;
  }
  return trimmed;
}

function redirectQuery(currentFullPath: string): Record<string, string> | undefined {
  const safe = safeRedirect(currentFullPath);
  return safe ? { redirect: safe } : undefined;
}

/**
 * 纯函数路由访问决策（规格 8.1）：
 * - 管理路由：无管理员会话 → /admin/login；管理登录页已登录 → /admin
 * - 根路径：未登录 → /login；未完善 → /onboarding；已完善 → /match
 * - 访客页：已登录 → 按资料状态跳 /match 或 /onboarding
 * - 引导页：已完善 → /match；未登录 → /login（带 redirect）
 * - 需登录页：未登录 → /login?redirect=...；需完善而未完善 → /onboarding
 */
export function resolveAccess(flags: AccessFlags, snapshot: GuardSnapshot): GuardDecision {
  const { currentPath, currentFullPath } = snapshot;

  if (flags.requiresAdmin) {
    return snapshot.isAdmin ? true : { path: '/admin/login' };
  }
  if (flags.adminGuestOnly) {
    return snapshot.isAdmin ? { path: '/admin' } : true;
  }

  if (currentPath === '/') {
    if (!snapshot.isLoggedIn) return { path: '/login' };
    if (!snapshot.onboardingCompleted) return { path: '/onboarding' };
    return { path: '/match' };
  }

  if (flags.guestOnly) {
    if (!snapshot.isLoggedIn) return true;
    return { path: snapshot.onboardingCompleted ? '/match' : '/onboarding' };
  }

  if (flags.onboardingOnly) {
    if (!snapshot.isLoggedIn) return { path: '/login', query: redirectQuery(currentFullPath) };
    if (snapshot.onboardingCompleted) return { path: '/match' };
    return true;
  }

  if (flags.requiresAuth) {
    if (!snapshot.isLoggedIn) return { path: '/login', query: redirectQuery(currentFullPath) };
    if (flags.requiresProfile && !snapshot.onboardingCompleted) return { path: '/onboarding' };
    if (flags.onboardingRedirect && !snapshot.onboardingCompleted) return { path: '/onboarding' };
    return true;
  }

  return true;
}
