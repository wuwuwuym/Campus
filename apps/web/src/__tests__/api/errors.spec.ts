import { describe, expect, it } from 'vitest';
import {
  ApiError,
  defaultMessageForCode,
  errorCode,
  errorMessage,
  fieldErrorsOf,
  isApiError,
  normalizeApiError,
} from '@/api/errors';

function axiosLike(status: number, data: unknown): unknown {
  return { response: { status, data }, config: { url: '/x' } };
}

describe('API 错误归一化与文案', () => {
  it('服务端 { error: { code, message, details } } 直接保留', () => {
    const err = normalizeApiError(
      axiosLike(422, {
        error: { code: 'NO_MATCH_CANDIDATES', message: '当前条件下暂时没有合适的同学。', details: { field: 'criteria' } },
      }),
    );
    expect(err).toBeInstanceOf(ApiError);
    expect(err.name).toBe('ApiError');
    expect(err.code).toBe('NO_MATCH_CANDIDATES');
    expect(err.message).toBe('当前条件下暂时没有合适的同学。');
    expect(err.status).toBe(422);
    expect(err.details).toEqual({ field: 'criteria' });
  });

  it('已是 ApiError 时原样返回；不再重复包装', () => {
    const original = new ApiError('FORBIDDEN', '没有权限', 403);
    expect(normalizeApiError(original)).toBe(original);
  });

  it('只有状态码时按状态给出兜底 code 与中文文案', () => {
    const unauthorized = normalizeApiError(axiosLike(401, {}));
    expect(unauthorized.code).toBe('UNAUTHENTICATED');
    expect(unauthorized.message).toBe('登录状态已失效，请重新登录');
    expect(normalizeApiError(axiosLike(403, null)).code).toBe('FORBIDDEN');
    expect(normalizeApiError(axiosLike(404, '')).code).toBe('NOT_FOUND');
    expect(normalizeApiError(axiosLike(413, {})).code).toBe('UPLOAD_TOO_LARGE');
    expect(normalizeApiError(axiosLike(429, {})).code).toBe('RATE_LIMITED');
    expect(normalizeApiError(axiosLike(500, {})).code).toBe('INTERNAL_ERROR');
    expect(normalizeApiError(axiosLike(500, {})).message).toBe('服务开小差了，请稍后再试');
    expect(normalizeApiError(axiosLike(418, {})).code).toBe('UNKNOWN_ERROR');
  });

  it('网络错误 / 超时 / 取消分别归类', () => {
    const network = normalizeApiError({ code: 'ERR_NETWORK', message: 'Network Error' });
    expect(network.code).toBe('NETWORK_ERROR');
    expect(network.status).toBe(0);
    expect(network.isNetworkError).toBe(true);
    expect(network.message).toContain('网络');
    expect(normalizeApiError({ code: 'ECONNABORTED' }).code).toBe('TIMEOUT');
    expect(normalizeApiError({ name: 'TimeoutError' }).code).toBe('TIMEOUT');
    expect(normalizeApiError({ code: 'ERR_CANCELED' }).code).toBe('REQUEST_CANCELLED');
    expect(normalizeApiError({ name: 'AbortError' }).code).toBe('REQUEST_CANCELLED');
  });

  it('未知值 / 普通 Error 兜底为 UNKNOWN_ERROR，不抛异常', () => {
    const unknown = normalizeApiError(null);
    expect(unknown.code).toBe('UNKNOWN_ERROR');
    expect(unknown.message).toBe('操作没有成功，请稍后再试');
    expect(normalizeApiError(new Error('boom')).code).toBe('UNKNOWN_ERROR');
    expect(normalizeApiError('weird').code).toBe('UNKNOWN_ERROR');
    expect(normalizeApiError(undefined).status).toBe(0);
  });

  it('errorMessage / errorCode / isApiError 安全便捷函数', () => {
    expect(errorMessage(axiosLike(409, { error: { code: 'WHITELIST_DUPLICATE', message: '重复' } }))).toBe('重复');
    expect(errorCode(axiosLike(409, { error: { code: 'WHITELIST_DUPLICATE', message: '重复' } }))).toBe('WHITELIST_DUPLICATE');
    expect(errorMessage({ code: 'ERR_NETWORK' })).toContain('网络');
    expect(isApiError(new ApiError('NOT_FOUND', 'x', 404))).toBe(true);
    expect(isApiError(new ApiError('NOT_FOUND', 'x', 404), 'NOT_FOUND')).toBe(true);
    expect(isApiError(new ApiError('FORBIDDEN', 'x', 403), 'NOT_FOUND')).toBe(false);
    expect(isApiError(new Error('x'))).toBe(false);
    expect(defaultMessageForCode('RATE_LIMITED')).toBe('操作太频繁啦，请稍等片刻再试');
    expect(defaultMessageForCode('SOMETHING_NEW')).toBe('操作没有成功，请稍后再试');
  });

  it('fieldErrorsOf：解析 details.fields 数组 / 对象与 details.field', () => {
    const arrayError = new ApiError('VALIDATION_ERROR', '校验失败', 400, {
      fields: [
        { field: 'nickname', message: '昵称需为 2–12 个字符' },
        { field: 'bio', message: '简介不能超过 160 个字符' },
        { field: 'bad' },
      ],
    });
    expect(fieldErrorsOf(arrayError)).toEqual({
      nickname: '昵称需为 2–12 个字符',
      bio: '简介不能超过 160 个字符',
    });
    const objectError = new ApiError('VALIDATION_ERROR', '校验失败', 400, {
      fields: { studentNo: '学号格式不正确', password: ['密码太弱'] },
    });
    expect(fieldErrorsOf(objectError)).toEqual({ studentNo: '学号格式不正确', password: '密码太弱' });
    const single = new ApiError('SENSITIVE_CONTENT', '内容包含不适合发布的信息', 400, { field: 'bio' });
    expect(fieldErrorsOf(single)).toEqual({ bio: '内容包含不适合发布的信息' });
    expect(fieldErrorsOf(new ApiError('FORBIDDEN', '无权限', 403))).toEqual({});
    expect(fieldErrorsOf(null)).toEqual({});
  });

  it('AxiosError 形状（带 config）也能解析', () => {
    const err = normalizeApiError({
      isAxiosError: true,
      config: { skipAuthHandling: true },
      response: { status: 401, data: { error: { code: 'UNAUTHENTICATED', message: '请先登录' } } },
    });
    expect(err.code).toBe('UNAUTHENTICATED');
    expect(err.status).toBe(401);
    expect(err.message).toBe('请先登录');
  });
});
