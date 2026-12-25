import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { RequestAdmin, RequestUser } from './auth-context';

export const IS_PUBLIC_KEY = 'meet:isPublic';
export const ALLOW_INCOMPLETE_KEY = 'meet:allowIncomplete';
export const ADMIN_ONLY_KEY = 'meet:adminOnly';

/** 公开接口：跳过用户会话与资料完善校验（学校列表、注册、登录、登出、健康检查、管理员登录）。 */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);

/** 允许未完善资料访问（auth/me、users/me、资料提交、头像上传、登出）。 */
export const AllowIncompleteProfile = (): MethodDecorator & ClassDecorator => SetMetadata(ALLOW_INCOMPLETE_KEY, true);

/** 管理员接口：跳过用户会话校验，改由 AdminAuthGuard 校验管理员 Cookie。 */
export const AdminOnly = (): MethodDecorator & ClassDecorator => SetMetadata(ADMIN_ONLY_KEY, true);

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): RequestUser => {
  return ctx.switchToHttp().getRequest().user as RequestUser;
});

export const CurrentAdmin = createParamDecorator((_data: unknown, ctx: ExecutionContext): RequestAdmin => {
  return ctx.switchToHttp().getRequest().admin as RequestAdmin;
});
