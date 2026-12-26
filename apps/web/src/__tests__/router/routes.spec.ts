import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import { routes } from '@/router';
import { accessFlagsFromMatched } from '@/router/guard';

const probe = createRouter({ history: createMemoryHistory(), routes });

function resolveInfo(url: string) {
  const r = probe.resolve(url);
  return { r, flags: accessFlagsFromMatched(r.matched) };
}

describe('路由表：公开落地页与主站 AppShell 包装（2026-12-26）', () => {
  it('/ 为公开落地页：guestOnly、无 title、不要求登录/资料', () => {
    const { r, flags } = resolveInfo('/');
    expect(r.name).toBe('landing');
    expect(flags.guestOnly).toBe(true);
    expect(flags.requiresAuth).toBe(false);
    expect(flags.requiresProfile).toBe(false);
    expect(r.meta.title).toBeUndefined();
    expect(r.matched).toHaveLength(1);
  });

  it('主站 URL 保持原 name/title/query，且为 AppShell 包装 + 需登录 + 需完善资料', () => {
    const cases: Array<[string, string, string]> = [
      ['/match', 'match', '缘分扭蛋'],
      ['/feed', 'feed', '校园圈'],
      ['/messages', 'messages', '消息'],
      ['/messages/2', 'messages', '消息'],
      ['/friends', 'friends', '搭子与成就'],
      ['/me', 'me', '我的主页'],
      ['/profile/5', 'profile', '同学主页'],
      ['/notifications', 'notifications', '通知'],
    ];
    for (const [url, name, title] of cases) {
      const { r, flags } = resolveInfo(url);
      expect(r.name, url).toBe(name);
      expect(r.meta.title, url).toBe(title);
      expect(flags.requiresAuth, url).toBe(true);
      expect(flags.requiresProfile, url).toBe(true);
      expect(flags.guestOnly, url).toBe(false);
      expect(r.matched, url).toHaveLength(2);
      expect(r.matched[0].components?.default, url).toBeTruthy();
      expect(r.matched[1].components?.default, url).toBeTruthy();
    }
    const feed = resolveInfo('/feed?scope=all');
    expect(feed.r.name).toBe('feed');
    expect(feed.r.query).toEqual({ scope: 'all' });
    expect(feed.r.fullPath).toBe('/feed?scope=all');
  });

  it('访客页、引导页、编辑资料、管理后台与 404 的访问标记保持不变', () => {
    const login = resolveInfo('/login');
    expect(login.r.name).toBe('login');
    expect(login.flags.guestOnly).toBe(true);
    expect(login.flags.requiresAuth).toBe(false);
    expect(login.r.meta.title).toBe('登录');

    const register = resolveInfo('/register');
    expect(register.r.name).toBe('register');
    expect(register.flags.guestOnly).toBe(true);
    expect(register.r.meta.title).toBe('注册');

    const onboarding = resolveInfo('/onboarding');
    expect(onboarding.r.name).toBe('onboarding');
    expect(onboarding.flags.requiresAuth).toBe(true);
    expect(onboarding.flags.onboardingOnly).toBe(true);
    expect(onboarding.r.meta.title).toBe('资料引导');

    const settings = resolveInfo('/settings/profile');
    expect(settings.r.name).toBe('settings-profile');
    expect(settings.flags.requiresAuth).toBe(true);
    expect(settings.flags.onboardingRedirect).toBe(true);
    expect(settings.r.meta.title).toBe('编辑资料');

    const admin = resolveInfo('/admin');
    expect(admin.r.name).toBe('admin-overview');
    expect(admin.flags.requiresAdmin).toBe(true);
    expect(admin.r.meta.title).toBe('管理概览');

    const adminSchools = resolveInfo('/admin/schools');
    expect(adminSchools.r.name).toBe('admin-schools');
    expect(adminSchools.flags.requiresAdmin).toBe(true);
    expect(adminSchools.r.meta.title).toBe('学校与白名单');

    const adminLogin = resolveInfo('/admin/login');
    expect(adminLogin.r.name).toBe('admin-login');
    expect(adminLogin.flags.adminGuestOnly).toBe(true);
    expect(adminLogin.r.meta.title).toBe('管理后台登录');

    const notFound = resolveInfo('/nope');
    expect(notFound.r.name).toBe('not-found');
    expect(notFound.flags.requiresAuth).toBe(false);
    expect(notFound.flags.guestOnly).toBe(false);
    expect(notFound.r.meta.title).toBe('页面走丢了');
  });
});
