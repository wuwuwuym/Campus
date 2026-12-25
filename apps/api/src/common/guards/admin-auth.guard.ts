import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import type { RequestAdmin } from '../auth-context';
import { ADMIN_COOKIE } from '../cookies';
import { ADMIN_ONLY_KEY } from '../decorators';
import { ApiException, ErrorMessages } from '../errors';
import { PrismaService } from '../prisma/prisma.service';

interface AdminJwtPayload {
  sub?: unknown;
  typ?: unknown;
}

/** 管理员会话守卫：独立 Cookie 与密钥，仅作用于 @AdminOnly() 路由。 */
@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (!this.reflector.getAllAndOverride<boolean>(ADMIN_ONLY_KEY, targets)) {
      return true;
    }
    const request = context.switchToHttp().getRequest<Request & { admin?: RequestAdmin }>();
    const token: unknown = request.cookies ? request.cookies[ADMIN_COOKIE] : undefined;
    if (typeof token !== 'string' || token.length === 0) {
      throw new ApiException(401, 'UNAUTHENTICATED', '请先登录管理后台');
    }
    let payload: AdminJwtPayload;
    try {
      payload = await this.jwt.verifyAsync<AdminJwtPayload>(token, { secret: this.config.adminJwtSecret });
    } catch {
      throw new ApiException(401, 'UNAUTHENTICATED', '管理员登录状态已失效，请重新登录');
    }
    if (!payload || payload.typ !== 'admin' || typeof payload.sub !== 'number' || !Number.isInteger(payload.sub)) {
      throw new ApiException(401, 'UNAUTHENTICATED', '管理员登录状态已失效，请重新登录');
    }
    const admin = await this.prisma.admin.findUnique({ where: { id: payload.sub } });
    if (!admin) {
      throw new ApiException(401, 'UNAUTHENTICATED', '管理员登录状态已失效，请重新登录');
    }
    request.admin = admin;
    return true;
  }
}
