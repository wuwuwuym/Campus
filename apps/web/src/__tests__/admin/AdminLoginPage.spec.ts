import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { enableAutoUnmount } from '@vue/test-utils';
import { ApiError } from '@/api/errors';
import * as adminApi from '@/api/admin';
import AdminLoginPage from '@/pages/admin/AdminLoginPage.vue';
import { useAdminStore } from '@/stores/admin';
import { useToastStore } from '@/stores/toast';
import { mountAdminPage, settle, typeInto } from './helpers';

vi.mock('@/api/admin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/admin')>();
  return { ...actual, adminLogin: vi.fn() };
});

const adminLogin = vi.mocked(adminApi.adminLogin);
const ADMIN = { id: 1, username: 'admin' };

enableAutoUnmount(afterEach);

async function mountLogin(admin: { id: number; username: string } | null = null) {
  return mountAdminPage(AdminLoginPage, { path: '/admin/login', admin });
}

async function fillCredentials(username: string, password: string): Promise<void> {
  await typeInto(document.querySelector<HTMLInputElement>('#admin-login-username')!, username);
  await typeInto(document.querySelector<HTMLInputElement>('#admin-login-password')!, password);
}

async function submitLogin(): Promise<void> {
  const form = document.querySelector<HTMLFormElement>('.admin-login__form');
  expect(form).toBeTruthy();
  form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await settle();
}

describe('AdminLoginPage · 管理员登录（独立居中卡片）', () => {
  beforeEach(() => {
    adminLogin.mockReset();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    try {
      useToastStore().clearAll();
    } catch {
      // 无 active pinia 时忽略
    }
  });

  it('渲染用户名 / 密码表单与独立会话说明，进入后聚焦用户名', async () => {
    const { wrapper } = await mountLogin();
    await settle();
    expect(wrapper.find('#admin-login-title').text()).toBe('管理员登录');
    expect(wrapper.find('label[for="admin-login-username"]').text()).toContain('用户名');
    expect(wrapper.find('label[for="admin-login-password"]').text()).toContain('密码');
    expect(wrapper.find('#admin-login-username').attributes('autocomplete')).toBe('username');
    expect(wrapper.find('#admin-login-password').attributes('autocomplete')).toBe('current-password');
    expect(wrapper.find('#admin-login-password').attributes('type')).toBe('password');
    expect(wrapper.text()).toContain('管理员会话与用户端相互独立');
    expect(document.activeElement?.id).toBe('admin-login-username');
  });

  it('空表单提交：显示两项必填错误、不调用接口、焦点移到用户名校验处', async () => {
    await mountLogin();
    await settle();
    await submitLogin();
    const text = document.body.textContent ?? '';
    expect(text).toContain('请输入管理员用户名');
    expect(text).toContain('请输入密码');
    expect(adminLogin).not.toHaveBeenCalled();
    const username = document.querySelector<HTMLInputElement>('#admin-login-username')!;
    const password = document.querySelector<HTMLInputElement>('#admin-login-password')!;
    expect(username.getAttribute('aria-invalid')).toBe('true');
    expect(password.getAttribute('aria-invalid')).toBe('true');
    expect(username.getAttribute('aria-describedby')).toContain('admin-login-username-error');
    expect(document.activeElement).toBe(username);
  });

  it('只填用户名：仅提示密码必填并聚焦密码；补上密码后错误消失', async () => {
    await mountLogin();
    await settle();
    await typeInto(document.querySelector<HTMLInputElement>('#admin-login-username')!, '  admin  ');
    await submitLogin();
    expect(document.body.textContent).not.toContain('请输入管理员用户名');
    expect(document.body.textContent).toContain('请输入密码');
    expect(adminLogin).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(document.querySelector('#admin-login-password'));
    // 输入密码后字段错误清除
    await typeInto(document.querySelector<HTMLInputElement>('#admin-login-password')!, 'x');
    expect(document.querySelector('#admin-login-password-error')).toBeNull();
  });

  it('401 INVALID_CREDENTIALS：显示管理员专用错误、标记两输入无效并聚焦密码；输入后错误清除', async () => {
    adminLogin.mockRejectedValueOnce(new ApiError('INVALID_CREDENTIALS', '用户名或密码不正确', 401));
    const { router } = await mountLogin();
    await settle();
    await fillCredentials('  admin  ', 'wrong-pass');
    await submitLogin();

    expect(adminLogin).toHaveBeenCalledWith({ username: 'admin', password: 'wrong-pass' });
    const alert = document.querySelector('.admin-login__form .form-alert');
    expect(alert?.textContent).toContain('管理员账号或密码不正确，请再试一次');
    expect(alert?.getAttribute('role')).toBe('alert');
    const username = document.querySelector<HTMLInputElement>('#admin-login-username')!;
    const password = document.querySelector<HTMLInputElement>('#admin-login-password')!;
    expect(username.getAttribute('aria-invalid')).toBe('true');
    expect(password.getAttribute('aria-invalid')).toBe('true');
    expect(password.getAttribute('aria-describedby')).toContain('admin-login-error');
    expect(document.activeElement).toBe(password);
    expect(useAdminStore().admin).toBeNull();
    expect(router.currentRoute.value.path).toBe('/admin/login');

    // 重新输入后表单错误消失
    await typeInto(password, 'next-pass');
    expect(document.querySelector('.admin-login__form .form-alert')).toBeNull();
    expect(password.getAttribute('aria-invalid')).toBeNull();
  });

  it('429 RATE_LIMITED：提示稍后再试，不把字段标成凭据错误', async () => {
    adminLogin.mockRejectedValueOnce(new ApiError('RATE_LIMITED', '请求过于频繁，请稍后再试', 429));
    const { router } = await mountLogin();
    await settle();
    await fillCredentials('admin', 'MeetAdmin@123456');
    await submitLogin();
    expect(document.body.textContent).toContain('尝试次数过多，请稍等片刻再试');
    expect(document.querySelector('#admin-login-username')?.getAttribute('aria-invalid')).toBeNull();
    expect(document.querySelector('#admin-login-password')?.getAttribute('aria-invalid')).toBeNull();
    expect(router.currentRoute.value.path).toBe('/admin/login');
    expect(document.body.textContent).not.toContain('操作没有成功');
  });

  it('登录成功：trim 用户名、写入管理员身份、跳转 /admin 并提示', async () => {
    adminLogin.mockResolvedValueOnce({ admin: ADMIN });
    const { router } = await mountLogin();
    await settle();
    await fillCredentials('  admin  ', 'MeetAdmin@123456');
    await submitLogin();

    expect(adminLogin).toHaveBeenCalledWith({ username: 'admin', password: 'MeetAdmin@123456' });
    const store = useAdminStore();
    expect(store.admin).toEqual(ADMIN);
    expect(store.checked).toBe(true);
    expect(store.isAuthenticated).toBe(true);
    expect(router.currentRoute.value.path).toBe('/admin');
    const toast = useToastStore();
    expect(toast.items.some((item) => item.kind === 'success' && item.message.includes('登录成功'))).toBe(true);
  });

  it('已有管理员会话访问登录页：跳转 /admin 且不提交登录', async () => {
    const { router } = await mountLogin(ADMIN);
    await settle();
    expect(router.currentRoute.value.path).toBe('/admin');
    expect(adminLogin).not.toHaveBeenCalled();
  });

  it('密码可见性切换：aria-pressed / aria-label / input type 同步变化', async () => {
    const { wrapper } = await mountLogin();
    await settle();
    const peek = wrapper.find('.admin-login__peek');
    expect(peek.attributes('aria-pressed')).toBe('false');
    expect(peek.attributes('aria-label')).toBe('显示密码');
    expect(wrapper.find('#admin-login-password').attributes('type')).toBe('password');
    await peek.trigger('click');
    await nextTick();
    expect(peek.attributes('aria-pressed')).toBe('true');
    expect(peek.attributes('aria-label')).toBe('隐藏密码');
    expect(wrapper.find('#admin-login-password').attributes('type')).toBe('text');
    await peek.trigger('click');
    await nextTick();
    expect(wrapper.find('#admin-login-password').attributes('type')).toBe('password');
  });
});
