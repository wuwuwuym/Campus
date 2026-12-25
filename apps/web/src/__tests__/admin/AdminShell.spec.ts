import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount } from '@vue/test-utils';
import * as adminApi from '@/api/admin';
import AdminShell from '@/components/admin/AdminShell.vue';
import { useAdminStore } from '@/stores/admin';
import { useToastStore } from '@/stores/toast';
import { mountAdminPage, settle } from './helpers';

vi.mock('@/api/admin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/admin')>();
  return { ...actual, adminLogout: vi.fn() };
});

const adminLogout = vi.mocked(adminApi.adminLogout);
const ADMIN = { id: 1, username: 'admin' };

enableAutoUnmount(afterEach);

describe('AdminShell · 独立管理外壳（侧栏 / 管理员名 / 退出）', () => {
  beforeEach(() => {
    adminLogout.mockReset();
    adminLogout.mockResolvedValue(undefined);
  });

  afterEach(() => {
    document.body.innerHTML = '';
    try {
      useToastStore().clearAll();
    } catch {
      // 无 active pinia 时忽略
    }
  });

  it('渲染四个侧栏导航、当前区块高亮（aria-current）与顶部管理员名', async () => {
    const { wrapper } = await mountAdminPage(AdminShell, {
      path: '/admin/schools',
      admin: ADMIN,
    });
    await settle();
    const links = wrapper.findAll('.admin-nav__link');
    expect(links.map((link) => link.text())).toEqual(['概览', '学校与白名单', '用户管理', '举报处理']);
    expect(links.map((link) => link.attributes('href'))).toEqual([
      '/admin',
      '/admin/schools',
      '/admin/users',
      '/admin/reports',
    ]);
    expect(links[1].classes()).toContain('is-active');
    expect(links[1].attributes('aria-current')).toBe('page');
    expect(links[0].classes()).not.toContain('is-active');
    expect(links[0].attributes('aria-current')).toBeUndefined();
    expect(wrapper.find('.admin-shell__section').text()).toBe('学校与白名单');
    expect(wrapper.find('.admin-shell__who-name').text()).toBe('admin');
    expect(wrapper.find('.admin-shell__avatar').text()).toBe('A');
    expect(wrapper.find('.admin-shell').text()).toContain('管理员会话与用户端独立');
  });

  it('概览路由下高亮「概览」，其余链接不高亮', async () => {
    const { wrapper } = await mountAdminPage(AdminShell, { path: '/admin', admin: ADMIN });
    await settle();
    const links = wrapper.findAll('.admin-nav__link');
    expect(links[0].classes()).toContain('is-active');
    expect(links[0].attributes('aria-current')).toBe('page');
    expect(wrapper.find('.admin-shell__section').text()).toBe('概览');
  });

  it('点击侧栏「举报处理」：通过路由跳转 /admin/reports', async () => {
    const { wrapper, router } = await mountAdminPage(AdminShell, { path: '/admin', admin: ADMIN });
    await settle();
    await wrapper.findAll('.admin-nav__link')[3].trigger('click');
    await settle();
    expect(router.currentRoute.value.path).toBe('/admin/reports');
    expect(wrapper.findAll('.admin-nav__link')[3].classes()).toContain('is-active');
  });

  it('退出登录：调用 adminLogout、清空管理员身份、跳 /admin/login 并提示', async () => {
    const { wrapper, router } = await mountAdminPage(AdminShell, {
      path: '/admin/users',
      admin: ADMIN,
    });
    await settle();
    const store = useAdminStore();
    await wrapper.find('[data-testid="admin-logout"]').trigger('click');
    await settle();
    expect(adminLogout).toHaveBeenCalledTimes(1);
    expect(store.admin).toBeNull();
    expect(store.checked).toBe(true);
    expect(router.currentRoute.value.path).toBe('/admin/login');
    const toast = useToastStore();
    expect(toast.items.some((item) => item.message.includes('已退出管理后台'))).toBe(true);
  });

  it('退出接口失败也视为登出成功（仍清空本地并回登录页）', async () => {
    adminLogout.mockRejectedValueOnce(new Error('network down'));
    const { wrapper, router } = await mountAdminPage(AdminShell, { path: '/admin', admin: ADMIN });
    await settle();
    await wrapper.find('[data-testid="admin-logout"]').trigger('click');
    await settle();
    expect(useAdminStore().admin).toBeNull();
    expect(router.currentRoute.value.path).toBe('/admin/login');
  });
});
