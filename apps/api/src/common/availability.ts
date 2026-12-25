import type { Prisma } from '@prisma/client';

/** 可用用户：ACTIVE、资料完善且存在 Profile。公开主页 / 匹配 / 关注 / 聊天 / 动态均按此过滤。 */
export const availableUserWhere: Prisma.UserWhereInput = {
  status: 'ACTIVE',
  onboardingCompleted: true,
  profile: { isNot: null },
};

export function isUserAvailable(user: { status?: string | null; onboardingCompleted?: boolean | null; profile?: unknown } | null | undefined): boolean {
  if (!user) {
    return false;
  }
  return user.status === 'ACTIVE' && user.onboardingCompleted === true && user.profile !== null && user.profile !== undefined;
}
