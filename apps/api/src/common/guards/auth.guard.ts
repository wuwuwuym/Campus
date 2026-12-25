import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import type { RequestUser } from '../auth-context';
import { ADMIN_ONLY_KEY, IS_PUBLIC_KEY } from '../decorators';
import { ApiException, ErrorMessages } from '../errors';
import { USER_COOKIE } from '../cookies';
import { PrismaService } from '../prisma/prisma.service';

interface UserJwtPayload {
  sub?: unknown;
  typ?: unknown;
}

/**
 * 用户会话守卫：每次请求从数据库加载用户并校验状态；JWT 仅作会话标识。
 * 公开接口与管理员接口跳过（管理员由 AdminAuthGuard 校验）。
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }
    if (this.reflector.getAllAndOverride<boolean>(ADMIN_ONLY_KEY, targets)) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request & { user?: RequestUser }>();
    const token: unknown = request.cookies ? request.cookies[USER_COOKIE] : undefined;
    if (typeof token !== 'string' || token.length === 0) {
      throw new ApiException(401, 'UNAUTHENTICATED', ErrorMessages.unauthenticated);
    }

    let payload: UserJwtPayload;
    try {
      payload = await this.jwt.verifyAsync<UserJwtPayload>(token, { secret: this.config.jwtSecret });
    } catch {
      throw new ApiException(401, 'UNAUTHENTICATED', '登录状态已失效，请重新登录');
    }
    if (!payload || payload.typ !== 'user' || typeof payload.sub !== 'number' || !Number.isInteger(payload.sub)) {
      throw new ApiException(401, 'UNAUTHENTICATED', '登录状态已失效，请重新登录');
    }

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, include: { school: true } });
    if (!user) {
      throw new ApiException(401, 'UNAUTHENTICATED', '登录状态已失效，请重新登录');
    }
    if (user.status !== 'ACTIVE') {
      throw new ApiException(403, 'ACCOUNT_DISABLED', ErrorMessages.accountDisabled);
    }

    request.user = user;
    return true;
  }
}
