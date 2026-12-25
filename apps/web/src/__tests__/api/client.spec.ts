import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios, { AxiosError } from 'axios';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import {
  ApiError,
  http,
  registerApiErrorHandlers,
  request,
  resetApiErrorHandlers,
} from '@/api/client';

const originalAdapter = http.defaults.adapter;

function makeAxiosError(
  config: InternalAxiosRequestConfig,
  status: number,
  data: unknown,
): AxiosError {
  const response: AxiosResponse = {
    data,
    status,
    statusText: 'Error',
    headers: {},
    config,
  };
  return new AxiosError('Request failed with status code ' + status, 'ERR_BAD_RESPONSE', config, null, response);
}

/** 让下一次（及后续）请求以指定的 HTTP 状态与错误体失败，模拟真实拦截器链路。 */
function failWith(status: number, body: unknown): void {
  http.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    throw makeAxiosError(config, status, body);
  };
}

describe('api client：错误归一化与全局处理', () => {
  const handlers = {
    onUnauthorized: vi.fn(),
    onAccountDisabled: vi.fn(),
    onProfileIncomplete: vi.fn(),
  };

  beforeEach(() => {
    handlers.onUnauthorized.mockReset();
    handlers.onAccountDisabled.mockReset();
    handlers.onProfileIncomplete.mockReset();
    registerApiErrorHandlers(handlers);
  });

  afterEach(() => {
    resetApiErrorHandlers();
    http.defaults.adapter = originalAdapter;
  });

  it('skipAuthHandling: true 的 401 归一化为 ApiError，且只触发 0 次 onUnauthorized', async () => {
    failWith(401, { error: { code: 'UNAUTHENTICATED', message: '请先登录' } });
    await expect(
      request({ method: 'GET', url: '/auth/me', skipAuthHandling: true }),
    ).rejects.toMatchObject({ name: 'ApiError', code: 'UNAUTHENTICATED', status: 401 });
    expect(handlers.onUnauthorized).not.toHaveBeenCalled();
  });

  it('普通 401 只触发一次 onUnauthorized（不因二次处理重复触发）', async () => {
    failWith(401, { error: { code: 'UNAUTHENTICATED', message: '登录状态已失效' } });
    await expect(request({ method: 'GET', url: '/posts' })).rejects.toBeInstanceOf(ApiError);
    expect(handlers.onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('403 ACCOUNT_DISABLED 触发 onAccountDisabled 一次', async () => {
    failWith(403, { error: { code: 'ACCOUNT_DISABLED', message: '账号已禁用' } });
    await expect(request({ method: 'GET', url: '/posts' })).rejects.toMatchObject({
      code: 'ACCOUNT_DISABLED',
      status: 403,
    });
    expect(handlers.onAccountDisabled).toHaveBeenCalledTimes(1);
    expect(handlers.onUnauthorized).not.toHaveBeenCalled();
  });

  it('403 PROFILE_INCOMPLETE 触发 onProfileIncomplete 一次', async () => {
    failWith(403, { error: { code: 'PROFILE_INCOMPLETE', message: '请先完善资料' } });
    await expect(request({ method: 'GET', url: '/posts' })).rejects.toMatchObject({
      code: 'PROFILE_INCOMPLETE',
    });
    expect(handlers.onProfileIncomplete).toHaveBeenCalledTimes(1);
  });

  it('业务错误（如 422 NO_MATCH_CANDIDATES）保留服务端 code / message，不触发全局登出', async () => {
    failWith(422, {
      error: { code: 'NO_MATCH_CANDIDATES', message: '当前条件下暂时没有合适的同学。', details: { field: 'criteria' } },
    });
    await expect(request({ method: 'POST', url: '/matching/draw', data: {} })).rejects.toMatchObject({
      code: 'NO_MATCH_CANDIDATES',
      status: 422,
      message: '当前条件下暂时没有合适的同学。',
    });
    expect(handlers.onUnauthorized).not.toHaveBeenCalled();
  });

  it('网络错误（无 response）归一化为 NETWORK_ERROR，不触发会话清理', async () => {
    http.defaults.adapter = async () => {
      throw new AxiosError('Network Error', 'ERR_NETWORK');
    };
    await expect(request({ method: 'GET', url: '/posts' })).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: 0,
    });
    expect(handlers.onUnauthorized).not.toHaveBeenCalled();
  });

  it('成功响应直接返回响应体数据', async () => {
    http.defaults.adapter = async (config: InternalAxiosRequestConfig) => ({
      data: { status: 'ok' },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    });
    await expect(request<{ status: string }>({ method: 'GET', url: '/health' })).resolves.toEqual({
      status: 'ok',
    });
  });
});
