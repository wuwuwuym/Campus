import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { RequestUser } from '../auth-context';
import { ADMIN_ONLY_KEY, ALLOW_INCOMPLETE_KEY, IS_PUBLIC_KEY } from '../decorators';
import { ApiException, ErrorMessages } from '../errors';

/** 资料完善守卫：除公开、管理员与显式允许未完善的接口外，要求 onboardingCompleted=true。 */
@Injectable()
export class ProfileCompleteGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }
    if (this.reflector.getAllAndOverride<boolean>(ADMIN_ONLY_KEY, targets)) {
      return true;
    }
    if (this.reflector.getAllAndOverride<boolean>(ALLOW_INCOMPLETE_KEY, targets)) {
      return true;
    }
    const request = context.switchToHttp().getRequest<Request & { user?: RequestUser }>();
    const user = request.user;
    if (!user) {
      throw new ApiException(401, 'UNAUTHENTICATED', ErrorMessages.unauthenticated);
    }
    if (!user.onboardingCompleted) {
      throw new ApiException(403, 'PROFILE_INCOMPLETE', ErrorMessages.profileIncomplete);
    }
    return true;
  }
}
