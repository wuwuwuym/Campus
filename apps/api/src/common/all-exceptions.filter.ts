import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ApiErrorBody } from '@meet/shared';
import { ApiException, ErrorMessages, type FieldError } from './errors';

type ErrorPayload = ApiErrorBody['error'];

interface BodyParserError {
  type?: string;
  status?: number;
  statusCode?: number;
  message?: string;
  stack?: string;
}

function isBodyParserError(exception: unknown): exception is BodyParserError {
  if (!exception || typeof exception !== 'object') {
    return false;
  }
  const candidate = exception as BodyParserError;
  if (typeof candidate.type === 'string' && candidate.type.length > 0) {
    return candidate.type === 'entity.too.large' || candidate.type === 'entity.parse.failed' || candidate.type.startsWith('encoding.') || candidate.type === 'request.aborted' || candidate.type === 'request.size.invalid' || candidate.type === 'parameters.too.many';
  }
  return false;
}

function isPrismaKnownError(exception: unknown): exception is { code: string; name?: string } {
  if (!exception || typeof exception !== 'object') {
    return false;
  }
  const candidate = exception as { code?: unknown; name?: unknown };
  return typeof candidate.code === 'string' && /^P\d{4}$/.test(candidate.code) && typeof candidate.name === 'string' && candidate.name.startsWith('Prisma');
}

function mapHttpException(exception: HttpException, request: Request): { status: number; payload: ErrorPayload } {
  const status = exception.getStatus();
  const path = request.path ?? request.url ?? '';
  const isUploadPath = path.startsWith('/uploads') || path.includes('/uploads');
  if (status === HttpStatus.TOO_MANY_REQUESTS) {
    return { status, payload: { code: 'RATE_LIMITED', message: ErrorMessages.rateLimited } };
  }
  if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
    if (isUploadPath) {
      return { status, payload: { code: 'UPLOAD_TOO_LARGE', message: '上传文件超过大小限制' } };
    }
    return { status, payload: { code: 'PAYLOAD_TOO_LARGE', message: '请求内容过大' } };
  }
  if (status === HttpStatus.BAD_REQUEST) {
    return { status, payload: { code: 'VALIDATION_ERROR', message: '提交的信息有误，请检查后重试' } };
  }
  if (status === HttpStatus.UNAUTHORIZED) {
    return { status, payload: { code: 'UNAUTHENTICATED', message: ErrorMessages.unauthenticated } };
  }
  if (status === HttpStatus.FORBIDDEN) {
    return { status, payload: { code: 'FORBIDDEN', message: ErrorMessages.forbidden } };
  }
  if (status === HttpStatus.NOT_FOUND) {
    return { status, payload: { code: 'NOT_FOUND', message: ErrorMessages.notFound } };
  }
  if (status === HttpStatus.METHOD_NOT_ALLOWED) {
    return { status, payload: { code: 'METHOD_NOT_ALLOWED', message: '请求方法不被支持' } };
  }
  if (status === HttpStatus.CONFLICT) {
    return { status, payload: { code: 'CONFLICT', message: '操作冲突，请稍后重试' } };
  }
  if (status === HttpStatus.UNSUPPORTED_MEDIA_TYPE) {
    return { status, payload: { code: 'VALIDATION_ERROR', message: '请求内容格式不被支持' } };
  }
  if (status >= 500) {
    return { status: 500, payload: { code: 'INTERNAL_ERROR', message: ErrorMessages.internal } };
  }
  return { status, payload: { code: 'ERROR', message: '请求处理失败' } };
}

/**
 * 统一错误输出：{ error: { code, message, details? } }。
 * 不返回堆栈、SQL、敏感词表或内部路径；服务端日志仅记录方法、路径与异常摘要。
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('AllExceptionsFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = 500;
    let payload: ErrorPayload = { code: 'INTERNAL_ERROR', message: ErrorMessages.internal };

    if (exception instanceof ApiException) {
      status = exception.getStatus();
      const body = exception.getResponse() as Partial<ErrorPayload>;
      payload = {
        code: typeof body.code === 'string' ? body.code : 'ERROR',
        message: typeof body.message === 'string' ? body.message : '请求处理失败',
      };
      if (body.details && typeof body.details === 'object') {
        payload.details = body.details as Record<string, unknown>;
      }
    } else if (exception instanceof HttpException) {
      const mapped = mapHttpException(exception, request);
      status = mapped.status;
      payload = mapped.payload;
      if (status >= 500) {
        this.logger.error('HTTP ' + status + ' ' + request.method + ' ' + (request.originalUrl ?? request.url) + ': ' + exception.message);
      }
    } else if (isBodyParserError(exception)) {
      const rawStatus = exception.status ?? exception.statusCode ?? 400;
      if (rawStatus === 413) {
        status = 413;
        payload = { code: 'PAYLOAD_TOO_LARGE', message: '请求内容过大' };
      } else {
        status = rawStatus >= 400 && rawStatus < 500 ? rawStatus : 400;
        payload = { code: 'VALIDATION_ERROR', message: '请求内容格式不正确' };
      }
    } else if (isPrismaKnownError(exception)) {
      if (exception.code === 'P2002') {
        status = 409;
        payload = { code: 'CONFLICT', message: '操作冲突，请稍后重试' };
      } else if (exception.code === 'P2025') {
        status = 404;
        payload = { code: 'NOT_FOUND', message: ErrorMessages.notFound };
      } else {
        this.logger.error('Prisma ' + exception.code + ' ' + request.method + ' ' + (request.originalUrl ?? request.url) + ': ' + (exception as { message?: string }).message);
      }
    } else {
      const detail = exception instanceof Error ? exception.stack ?? exception.message : String(exception);
      this.logger.error('Unhandled ' + request.method + ' ' + (request.originalUrl ?? request.url) + ': ' + detail);
    }

    if (response.headersSent) {
      return;
    }
    response.status(status).json({ error: payload });
  }
}

export type { FieldError };
