import { HttpException } from '@nestjs/common';

export interface FieldError {
  field: string;
  message: string;
}

/** 业务错误：响应统一为 { error: { code, message, details? } }（由 AllExceptionsFilter 输出）。 */
export class ApiException extends HttpException {
  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super({ code, message, ...(details ? { details } : {}) }, status);
  }
}

export function validationError(message: string, fields?: FieldError[], details?: Record<string, unknown>): ApiException {
  const merged: Record<string, unknown> = { ...(details ?? {}) };
  if (fields && fields.length > 0) {
    merged.fields = fields;
  }
  return new ApiException(400, 'VALIDATION_ERROR', message, Object.keys(merged).length > 0 ? merged : undefined);
}

export function fieldError(field: string, message: string, summary?: string): ApiException {
  return validationError(summary ?? message, [{ field, message }]);
}

export const ErrorMessages = {
  unauthenticated: '请先登录',
  accountDisabled: '账号已被禁用，如有疑问请联系管理员',
  profileIncomplete: '请先完善资料，再使用这项功能',
  forbidden: '没有权限执行此操作',
  notFound: '请求的内容不存在或暂不可见',
  notMutual: '你们还没有互相关注，暂时不能进行这项操作',
  sensitive: '内容包含不适合发布的信息，请修改后再试',
  rateLimited: '操作太频繁了，请稍后再试',
  internal: '服务器开小差了，请稍后再试',
} as const;
