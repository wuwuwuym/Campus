/** 统一 API 错误模型与归一化（不依赖 axios 实例，便于单测）。 */

export type ApiErrorDetails = Record<string, unknown>;

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: ApiErrorDetails;

  constructor(code: string, message: string, status = 0, details: ApiErrorDetails = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }

  get isNetworkError(): boolean {
    return this.code === 'NETWORK_ERROR' || this.code === 'TIMEOUT';
  }
}

const CODE_MESSAGES: Record<string, string> = {
  VALIDATION_ERROR: '填写的内容有误，请检查后再试',
  STUDENT_ID_NOT_WHITELISTED: '该学号暂未在认证名单中，请联系管理员',
  STUDENT_ID_ALREADY_REGISTERED: '该学号已注册，可直接登录',
  SENSITIVE_CONTENT: '内容包含不适合发布的信息，请修改后再试',
  MEDIA_INVALID: '媒体内容不符合要求，请调整后重试',
  UPLOAD_INVALID_TYPE: '文件类型不支持，请换一个文件',
  UPLOAD_TOO_LARGE: '文件太大了，请压缩或换一个文件',
  UNAUTHENTICATED: '登录状态已失效，请重新登录',
  INVALID_CREDENTIALS: '学号或密码不正确，请再试一次',
  ACCOUNT_DISABLED: '该账号已被禁用，如有疑问请联系管理员',
  PROFILE_INCOMPLETE: '请先完成资料引导，再使用这项功能',
  NOT_MUTUAL: '你们还没有互相关注，暂时不能进行这项操作',
  FORBIDDEN: '没有权限进行这项操作',
  NOT_FOUND: '内容不存在或已不可用',
  WHITELIST_DUPLICATE: '这个学号已经在白名单里啦',
  WHITELIST_IN_USE: '该学号已被使用，不能删除',
  REPORT_DUPLICATE: '你已经举报过这条内容啦',
  REPORT_ALREADY_HANDLED: '这条举报已经处理过了',
  CHECKIN_NOT_ELIGIBLE: '今天你们还没有互相发过消息，先聊两句再打卡吧',
  NO_MATCH_CANDIDATES: '当前条件下暂时没有合适的同学，试试放宽一个条件。',
  RATE_LIMITED: '操作太频繁啦，请稍等片刻再试',
  INTERNAL_ERROR: '服务开小差了，请稍后再试',
  NETWORK_ERROR: '网络开小差了，请检查网络连接后重试',
  TIMEOUT: '请求超时了，请稍后重试',
  REQUEST_CANCELLED: '请求已取消',
  UNKNOWN_ERROR: '操作没有成功，请稍后再试',
};

/** 已知业务错误码 → 默认友好文案 */
export function defaultMessageForCode(code: string): string {
  return CODE_MESSAGES[code] ?? '操作没有成功，请稍后再试';
}

function defaultCodeForStatus(status: number): string {
  switch (status) {
    case 400:
      return 'VALIDATION_ERROR';
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 413:
      return 'UPLOAD_TOO_LARGE';
    case 422:
      return 'VALIDATION_ERROR';
    case 429:
      return 'RATE_LIMITED';
    default:
      return status >= 500 ? 'INTERNAL_ERROR' : 'UNKNOWN_ERROR';
  }
}

interface AxiosLikeError {
  response?: { status?: unknown; data?: unknown };
  status?: unknown;
  code?: unknown;
  name?: unknown;
  message?: unknown;
  isAxiosError?: unknown;
}

function readErrorBody(
  body: unknown,
): { code?: string; message?: string; details?: ApiErrorDetails } {
  if (!body || typeof body !== 'object') return {};
  const record = body as Record<string, unknown>;
  const nested = record.error;
  const source =
    nested && typeof nested === 'object' ? (nested as Record<string, unknown>) : record;
  const code = typeof source.code === 'string' && source.code.trim() ? source.code.trim() : undefined;
  const message =
    typeof source.message === 'string' && source.message.trim() ? source.message.trim() : undefined;
  const details =
    source.details && typeof source.details === 'object' && !Array.isArray(source.details)
      ? (source.details as ApiErrorDetails)
      : undefined;
  return { code, message, details };
}

/**
 * 将任意异常（axios 错误、ApiError、普通 Error、未知值）归一化为 ApiError。
 * - 服务端 { error: { code, message, details } } 优先
 * - 网络错误 / 超时 / 取消分别归类
 * - 仅有 HTTP 状态码时给出兜底 code 与中文文案
 */
export function normalizeApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error === null || error === undefined) {
    return new ApiError('UNKNOWN_ERROR', defaultMessageForCode('UNKNOWN_ERROR'), 0);
  }
  const anyError = error as AxiosLikeError;
  const response = anyError.response;
  const status = typeof response?.status === 'number' ? response.status : 0;
  const body = readErrorBody(response?.data);

  if (!response) {
    const rawCode = typeof anyError.code === 'string' ? anyError.code : '';
    const name = typeof anyError.name === 'string' ? anyError.name : '';
    if (rawCode === 'ECONNABORTED' || rawCode === 'ETIMEDOUT' || name === 'TimeoutError') {
      return new ApiError('TIMEOUT', defaultMessageForCode('TIMEOUT'), 0);
    }
    if (rawCode === 'ERR_CANCELED' || name === 'CanceledError' || name === 'AbortError') {
      return new ApiError('REQUEST_CANCELLED', defaultMessageForCode('REQUEST_CANCELLED'), 0);
    }
    // 其它 axios 网络错误：如果返回体里带了业务错误则沿用
    if (body.code) {
      return new ApiError(body.code, body.message ?? defaultMessageForCode(body.code), 0, body.details ?? {});
    }
    // 仅 axios 网络错误归为 NETWORK_ERROR；普通 JS Error / 未知值归为 UNKNOWN_ERROR
    if (anyError.isAxiosError === true || rawCode === 'ERR_NETWORK' || name === 'AxiosError') {
      return new ApiError('NETWORK_ERROR', defaultMessageForCode('NETWORK_ERROR'), 0);
    }
    return new ApiError('UNKNOWN_ERROR', defaultMessageForCode('UNKNOWN_ERROR'), 0);
  }

  const code = body.code ?? defaultCodeForStatus(status);
  const message =
    body.message ?? (status >= 500 && code === 'INTERNAL_ERROR' ? CODE_MESSAGES.INTERNAL_ERROR : defaultMessageForCode(code));
  return new ApiError(code, message, status, body.details ?? {});
}

/** 取错误的可读文案（不抛错）。 */
export function errorMessage(error: unknown): string {
  try {
    return normalizeApiError(error).message;
  } catch {
    return defaultMessageForCode('UNKNOWN_ERROR');
  }
}

export function errorCode(error: unknown): string {
  try {
    return normalizeApiError(error).code;
  } catch {
    return 'UNKNOWN_ERROR';
  }
}

export function isApiError(error: unknown, code?: string): error is ApiError {
  return error instanceof ApiError && (code === undefined || error.code === code);
}

/** 尽量从 details 中提取字段级错误，供表单定位（后端可能返回 details.fields 或 details.field）。 */
export function fieldErrorsOf(error: unknown): Record<string, string> {
  const apiError = normalizeApiError(error);
  const details = apiError.details ?? {};
  const result: Record<string, string> = {};
  const fields = (details as Record<string, unknown>).fields;
  if (fields && typeof fields === 'object') {
    if (Array.isArray(fields)) {
      for (const item of fields) {
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          const field = typeof rec.field === 'string' ? rec.field : undefined;
          const message = typeof rec.message === 'string' ? rec.message : undefined;
          if (field && message) result[field] = message;
        }
      }
    } else {
      for (const [key, value] of Object.entries(fields as Record<string, unknown>)) {
        if (typeof value === 'string') result[key] = value;
        else if (Array.isArray(value) && typeof value[0] === 'string') result[key] = value[0];
      }
    }
  }
  const singleField = (details as Record<string, unknown>).field;
  if (typeof singleField === 'string' && Object.keys(result).length === 0) {
    result[singleField] = apiError.message;
  }
  return result;
}
