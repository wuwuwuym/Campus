import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { ApiError } from '@/api/errors';
import * as adminApi from '@/api/admin';
import { useAdminStore } from '@/stores/admin';

vi.mock('@/api/admin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/admin')>();
  return { ...actual, fetchAdminMe: vi.fn(), adminLogin: vi.fn(), adminLogout: vi.fn() };
});

const fetchAdminMe = vi.mocked(adminApi.fetchAdminMe);
const adminLogin = vi.mocked(adminApi.adminLogin);
const adminLogout = vi.mocked(adminApi.adminLogout);

const ADMIN = { id: 1, username: 'admin' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('admin store · 管理员会话（独立于用户会话）', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    fetchAdminMe.mockReset();
    adminLogin.mockReset();
    adminLogout.mockReset();
  });

  it('ensureAdmin：fetchAdminMe 成功 → 记录管理员并缓存（同会话只查一次）', async () => {
    fetchAdminMe.mockResolvedValue({ admin: ADMIN });
    const store = useAdminStore();
    expect(store.checked).toBe(false);

    await expect(store.ensureAdmin()).resolves.toBe(true);
    expect(store.admin).toEqual(ADMIN);
    expect(store.isAuthenticated).toBe(true);
    expect(store.adminName).toBe('admin');
    expect(store.checked).toBe(true);
    expect(store.loading).toBe(false);

    await expect(store.ensureAdmin()).resolves.toBe(true);
    expect(fetchAdminMe).toHaveBeenCalledTimes(1);

    // force 重新校验
    fetchAdminMe.mockResolvedValueOnce({ admin: { id: 2, username: 'root' } });
    await expect(store.ensureAdmin(true)).resolves.toBe(true);
    expect(fetchAdminMe).toHaveBeenCalledTimes(2);
    expect(store.adminName).toBe('root');
  });

  it('ensureAdmin：401 UNAUTHENTICATED → 视为未登录（admin 清空、checked=true，不抛错）', async () => {
    fetchAdminMe.mockRejectedValue(new ApiError('UNAUTHENTICATED', '未登录', 401));
    const store = useAdminStore();
    await expect(store.ensureAdmin()).resolves.toBe(false);
    expect(store.admin).toBeNull();
    expect(store.isAuthenticated).toBe(false);
    expect(store.checked).toBe(true);
    expect(store.loading).toBe(false);
  });

  it('ensureAdmin：网络错误同样视为未登录；已有身份会被清空', async () => {
    const store = useAdminStore();
    store.admin = ADMIN;
    store.checked = true;
    fetchAdminMe.mockRejectedValue(new ApiError('NETWORK_ERROR', '网络开小差了', 0));
    await expect(store.ensureAdmin(true)).resolves.toBe(false);
    expect(store.admin).toBeNull();
    expect(store.checked).toBe(true);
  });

  it('ensureAdmin：并发调用共享同一个在途请求', async () => {
    const d = deferred<{ admin: typeof ADMIN }>();
    fetchAdminMe.mockReturnValue(d.promise);
    const store = useAdminStore();
    const a = store.ensureAdmin();
    const b = store.ensureAdmin();
    expect(fetchAdminMe).toHaveBeenCalledTimes(1);
    d.resolve({ admin: ADMIN });
    await expect(a).resolves.toBe(true);
    await expect(b).resolves.toBe(true);
    expect(store.admin).toEqual(ADMIN);
  });

  it('login：成功写入身份并置 checked；失败抛 ApiError 且不写入身份、loading 复位', async () => {
    const store = useAdminStore();
    adminLogin.mockResolvedValueOnce({ admin: ADMIN });
    await expect(store.login({ username: 'admin', password: 'MeetAdmin@123456' })).resolves.toEqual(ADMIN);
    expect(adminLogin).toHaveBeenCalledWith({ username: 'admin', password: 'MeetAdmin@123456' });
    expect(store.admin).toEqual(ADMIN);
    expect(store.checked).toBe(true);
    expect(store.loading).toBe(false);

    setActivePinia(createPinia());
    const fresh = useAdminStore();
    adminLogin.mockRejectedValueOnce(new ApiError('INVALID_CREDENTIALS', '用户名或密码不正确', 401));
    await expect(fresh.login({ username: 'admin', password: 'wrong' })).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
      status: 401,
    });
    expect(fresh.admin).toBeNull();
    expect(fresh.isAuthenticated).toBe(false);
    expect(fresh.loading).toBe(false);
  });

  it('logout：调用接口并清空本地身份（接口失败也视为登出成功）', async () => {
    const store = useAdminStore();
    store.admin = ADMIN;
    store.checked = true;
    adminLogout.mockResolvedValueOnce(undefined);
    await store.logout();
    expect(adminLogout).toHaveBeenCalledTimes(1);
    expect(store.admin).toBeNull();
    expect(store.checked).toBe(true);
    expect(store.loading).toBe(false);

    // 会话已失效时接口报错，也清空本地身份
    store.admin = ADMIN;
    adminLogout.mockRejectedValueOnce(new ApiError('UNAUTHENTICATED', '未登录', 401));
    await expect(store.logout()).resolves.toBeUndefined();
    expect(store.admin).toBeNull();
    expect(store.checked).toBe(true);
  });

  it('resetLocal：让在途 ensureAdmin 的旧响应失效，不写回身份', async () => {
    const d = deferred<{ admin: typeof ADMIN }>();
    fetchAdminMe.mockReturnValue(d.promise);
    const store = useAdminStore();
    const pending = store.ensureAdmin();
    store.resetLocal(); // 401 / 登出 / 守卫跳转
    d.resolve({ admin: ADMIN });
    await expect(pending).resolves.toBe(false);
    expect(store.admin).toBeNull();
    expect(store.checked).toBe(true);
    expect(store.loading).toBe(false);
  });

  it('markDataChanged：dataRevision 自增，供概览页刷新；login 不重复累计', async () => {
    const store = useAdminStore();
    expect(store.dataRevision).toBe(0);
    store.markDataChanged();
    store.markDataChanged();
    expect(store.dataRevision).toBe(2);
    adminLogin.mockResolvedValueOnce({ admin: ADMIN });
    await store.login({ username: 'admin', password: 'x' });
    expect(store.dataRevision).toBe(2);
  });
});
