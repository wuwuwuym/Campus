import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, registerApiErrorHandlers, resetApiErrorHandlers } from '@/api/client';
import { ApiError, defaultMessageForCode } from '@/api/errors';
import {
  adminErrorText,
  adminLogin,
  adminLogout,
  fetchAdminMe,
  fetchAdminReports,
  fetchAdminStats,
  fetchAdminUsers,
  fetchAdminWhitelist,
} from '@/api/admin';

/**
 * 管理 API 客户端：
 * - 管理员 auth 三接口绕过全局 handler（普通用户访问 /admin 不会因管理员 401 被登出）；
 * - 业务接口 params 映射与默认值（reports 默认 PENDING、ALL 显式传）；
 * - 错误文案映射（管理员专用 vs 服务端业务文案）。
 */
describe('admin api · 管理员认证绕过与参数映射', () => {
  let requestSpy: ReturnType<typeof vi.spyOn>;
  let onUnauthorized: ReturnType<typeof vi.fn<(error: ApiError) => void>>;

  beforeEach(() => {
    requestSpy = vi.spyOn(http, 'request');
    onUnauthorized = vi.fn<(error: ApiError) => void>();
    registerApiErrorHandlers({ onUnauthorized });
  });

  afterEach(() => {
    resetApiErrorHandlers();
    requestSpy.mockRestore();
  });

  it('adminLogin 走 http.request + skipAuthHandling，401 INVALID_CREDENTIALS 不触发全局 401 处理', async () => {
    requestSpy.mockRejectedValueOnce(new ApiError('INVALID_CREDENTIALS', '用户名或密码不正确', 401));
    await expect(adminLogin({ username: 'admin', password: 'wrong' })).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
      status: 401,
    });
    expect(requestSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        url: '/admin/auth/login',
        data: { username: 'admin', password: 'wrong' },
        skipAuthHandling: true,
      }),
    );
    expect(onUnauthorized).not.toHaveBeenCalled();

    requestSpy.mockResolvedValueOnce({ data: { admin: { id: 1, username: 'admin' } } });
    await expect(adminLogin({ username: 'admin', password: 'MeetAdmin@123456' })).resolves.toEqual({
      admin: { id: 1, username: 'admin' },
    });
  });

  it('fetchAdminMe：401 UNAUTHENTICATED 不触发全局 handler（普通用户访问 /admin 不会被登出）', async () => {
    requestSpy.mockRejectedValueOnce(new ApiError('UNAUTHENTICATED', '未登录', 401));
    await expect(fetchAdminMe()).rejects.toMatchObject({ code: 'UNAUTHENTICATED', status: 401 });
    expect(requestSpy).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'GET', url: '/admin/auth/me', skipAuthHandling: true }),
    );
    expect(onUnauthorized).not.toHaveBeenCalled();

    requestSpy.mockResolvedValueOnce({ data: { admin: { id: 1, username: 'admin' } } });
    await expect(fetchAdminMe()).resolves.toEqual({ admin: { id: 1, username: 'admin' } });
  });

  it('adminLogout：POST /admin/auth/logout（skipAuthHandling，204 无响应体）', async () => {
    requestSpy.mockResolvedValueOnce({ data: undefined });
    await expect(adminLogout()).resolves.toBeUndefined();
    expect(requestSpy).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'POST', url: '/admin/auth/logout', skipAuthHandling: true }),
    );

    requestSpy.mockRejectedValueOnce(new ApiError('UNAUTHENTICATED', '未登录', 401));
    await expect(adminLogout()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('fetchAdminStats 走共享 request（业务接口 401 由全局处理）', async () => {
    requestSpy.mockResolvedValueOnce({ data: { schools: 4 } });
    await expect(fetchAdminStats()).resolves.toEqual({ schools: 4 });
    expect(requestSpy).toHaveBeenCalledWith(expect.objectContaining({ method: 'GET', url: '/admin/stats' }));
  });

  it('fetchAdminReports：默认显式 PENDING，ALL / RESOLVED 与分页参数正确', async () => {
    const empty = { items: [], total: 0, page: 1, pageSize: 10 };
    requestSpy.mockResolvedValue({ data: empty });

    await fetchAdminReports();
    expect(requestSpy.mock.calls[0][0]).toMatchObject({
      method: 'GET',
      url: '/admin/reports',
      params: { status: 'PENDING' },
    });

    await fetchAdminReports({ status: 'ALL', page: 2, pageSize: 10 });
    expect(requestSpy.mock.calls[1][0]).toMatchObject({
      params: { status: 'ALL', page: 2, pageSize: 10 },
    });

    await fetchAdminReports({ status: 'RESOLVED' });
    expect(requestSpy.mock.calls[2][0]).toMatchObject({ params: { status: 'RESOLVED' } });
  });

  it('fetchAdminUsers：关键词 trim、ALL / 空状态省略、学校与分页透传', async () => {
    const empty = { items: [], total: 0, page: 1, pageSize: 20 };
    requestSpy.mockResolvedValue({ data: empty });

    await fetchAdminUsers({ query: '  林小满  ', status: 'ALL', schoolId: null });
    expect(requestSpy.mock.calls[0][0]).toMatchObject({ url: '/admin/users', params: { query: '林小满' } });
    expect((requestSpy.mock.calls[0][0] as { params?: Record<string, unknown> }).params).not.toHaveProperty('status');
    expect((requestSpy.mock.calls[0][0] as { params?: Record<string, unknown> }).params).not.toHaveProperty('schoolId');

    await fetchAdminUsers({ query: '  ', status: 'DISABLED', schoolId: 2, page: 2, pageSize: 20 });
    expect(requestSpy.mock.calls[1][0]).toMatchObject({
      params: { status: 'DISABLED', schoolId: 2, page: 2, pageSize: 20 },
    });
    expect((requestSpy.mock.calls[1][0] as { params?: Record<string, unknown> }).params).not.toHaveProperty('query');
  });

  it('fetchAdminWhitelist：usage=all 省略、query trim、学校与分页透传', async () => {
    const empty = { items: [], total: 0, page: 1, pageSize: 20 };
    requestSpy.mockResolvedValue({ data: empty });

    await fetchAdminWhitelist({ usage: 'all', query: '  ' });
    expect((requestSpy.mock.calls[0][0] as { params?: Record<string, unknown> }).params).toEqual({});

    await fetchAdminWhitelist({
      schoolId: 1,
      query: ' 20239901 ',
      usage: 'used',
      page: 2,
      pageSize: 20,
    });
    expect(requestSpy.mock.calls[1][0]).toMatchObject({
      url: '/admin/whitelist',
      params: { schoolId: 1, query: '20239901', usage: 'used', page: 2, pageSize: 20 },
    });
  });

  it('adminErrorText：管理员专用文案 / 服务端业务文案 / 默认回退', () => {
    expect(adminErrorText(new ApiError('INVALID_CREDENTIALS', '用户名或密码不正确', 401))).toBe(
      '管理员账号或密码不正确，请再试一次',
    );
    expect(adminErrorText(new ApiError('RATE_LIMITED', '请求过于频繁', 429))).toBe(
      '尝试次数过多，请稍等片刻再试',
    );
    expect(adminErrorText(new ApiError('UNAUTHENTICATED', '未登录', 401))).toBe(
      '管理员登录已失效，请重新登录',
    );
    expect(adminErrorText(new ApiError('REPORT_ALREADY_HANDLED', '该举报已处理，请刷新列表', 409))).toBe(
      '这条举报已经被处理过了，请刷新列表查看最新状态',
    );
    expect(adminErrorText(new ApiError('WHITELIST_DUPLICATE', '该学号已在该校白名单中', 409))).toBe(
      '该学号已在该校白名单中，无需重复添加',
    );
    expect(adminErrorText(new ApiError('WHITELIST_IN_USE', '该学号已绑定用户，不能删除', 409))).toBe(
      '该学号已绑定用户，不能删除',
    );
    // 服务端业务文案优先（如 SCHOOL_DUPLICATE 区分编码 / 名称）
    expect(adminErrorText(new ApiError('SCHOOL_DUPLICATE', '学校名称已存在，请更换', 409))).toBe(
      '学校名称已存在，请更换',
    );
    expect(adminErrorText(new ApiError('SCHOOL_DUPLICATE', '学校编码已存在，请更换', 409))).toBe(
      '学校编码已存在，请更换',
    );
    // 无有效业务文案时的回退
    expect(adminErrorText(new ApiError('SCHOOL_DUPLICATE', defaultMessageForCode('UNKNOWN_ERROR'), 409))).toBe(
      defaultMessageForCode('SCHOOL_DUPLICATE'),
    );
    expect(adminErrorText(new ApiError('VALIDATION_ERROR', '备注最多 50 个字符', 400))).toBe('备注最多 50 个字符');
    expect(adminErrorText(new ApiError('NETWORK_ERROR', '网络开小差了', 0))).toBe(
      '网络开小差了，请检查网络连接后重试',
    );
    // 普通 JS Error 归一化为 UNKNOWN_ERROR；只有 axios 网络错误才映射为 NETWORK_ERROR
    expect(adminErrorText(new Error('boom'))).toBe(defaultMessageForCode('UNKNOWN_ERROR'));
    expect(adminErrorText({ isAxiosError: true })).toBe('网络开小差了，请检查网络连接后重试');
  });
});
