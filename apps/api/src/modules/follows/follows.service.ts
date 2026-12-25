import { Inject, Injectable } from '@nestjs/common';
import type { Follow, Profile, School, User } from '@prisma/client';
import type { FollowListItem, PublicProfile, PublicRelationship, Relationship, UserStats } from '@meet/shared';
import { CLOCK, type Clock } from '../../common/clock';
import { ApiException, ErrorMessages, fieldError } from '../../common/errors';
import { isPrismaErrorCode } from '../../common/prisma-errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { toPublicProfile } from '../../common/serializers';
import { NotificationsService } from '../notifications/notifications.service';

export type UserWithProfileAndSchool = User & { profile: Profile; school: School };

export interface MutualFriendEntry {
  target: UserWithProfileAndSchool;
  mutualSince: string;
}

/** 关系与统计的唯一实现：其他模块通过本服务判定关注 / 互关与计数，不重复实现。 */
@Injectable()
export class FollowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async getStats(userId: number): Promise<UserStats> {
    const [followingRows, followerRows] = await Promise.all([
      this.prisma.follow.findMany({
        where: { followerId: userId, following: { status: 'ACTIVE', onboardingCompleted: true, profile: { isNot: null } } },
        select: { followingId: true },
      }),
      this.prisma.follow.findMany({
        where: { followingId: userId, follower: { status: 'ACTIVE', onboardingCompleted: true, profile: { isNot: null } } },
        select: { followerId: true },
      }),
    ]);
    const following = new Set(followingRows.map((row) => row.followingId));
    const followers = new Set(followerRows.map((row) => row.followerId));
    let mutualCount = 0;
    for (const id of following) {
      if (followers.has(id)) {
        mutualCount += 1;
      }
    }
    return { followingCount: following.size, followerCount: followers.size, mutualCount };
  }

  async getPublicRelationship(viewerId: number, targetId: number): Promise<PublicRelationship> {
    if (viewerId === targetId) {
      return { isSelf: true, isFollowing: false, isFollowedBy: false, isMutual: false };
    }
    const [forward, reverse] = await Promise.all([
      this.prisma.follow.findUnique({
        where: { followerId_followingId: { followerId: viewerId, followingId: targetId } },
        select: { id: true },
      }),
      this.prisma.follow.findUnique({
        where: { followerId_followingId: { followerId: targetId, followingId: viewerId } },
        select: { id: true },
      }),
    ]);
    const isFollowing = forward !== null;
    const isFollowedBy = reverse !== null;
    return { isSelf: false, isFollowing, isFollowedBy, isMutual: isFollowing && isFollowedBy };
  }

  async getRelationship(viewerId: number, targetId: number): Promise<Relationship> {
    if (viewerId === targetId) {
      return { isFollowing: false, isFollowedBy: false, isMutual: false };
    }
    const [forward, reverse] = await Promise.all([
      this.prisma.follow.findUnique({
        where: { followerId_followingId: { followerId: viewerId, followingId: targetId } },
        select: { id: true },
      }),
      this.prisma.follow.findUnique({
        where: { followerId_followingId: { followerId: targetId, followingId: viewerId } },
        select: { id: true },
      }),
    ]);
    const isFollowing = forward !== null;
    const isFollowedBy = reverse !== null;
    return { isFollowing, isFollowedBy, isMutual: isFollowing && isFollowedBy };
  }

  async isFollowing(followerId: number, followingId: number): Promise<boolean> {
    const row = await this.prisma.follow.findUnique({
      where: { followerId_followingId: { followerId, followingId } },
      select: { id: true },
    });
    return row !== null;
  }

  async areMutual(userA: number, userB: number): Promise<boolean> {
    if (userA === userB) {
      return false;
    }
    const rows = await this.prisma.follow.findMany({
      where: {
        OR: [
          { followerId: userA, followingId: userB },
          { followerId: userB, followingId: userA },
        ],
      },
      select: { followerId: true },
    });
    const followers = new Set(rows.map((row) => row.followerId));
    return followers.has(userA) && followers.has(userB);
  }

  async getFollowingIdSet(userId: number): Promise<Set<number>> {
    const rows = await this.prisma.follow.findMany({ where: { followerId: userId }, select: { followingId: true } });
    return new Set(rows.map((row) => row.followingId));
  }

  async getMutualSince(userA: number, userB: number): Promise<string | null> {
    const rows = await this.prisma.follow.findMany({
      where: {
        OR: [
          { followerId: userA, followingId: userB },
          { followerId: userB, followingId: userA },
        ],
      },
      select: { followerId: true, createdAt: true },
    });
    if (rows.length < 2) {
      return null;
    }
    const latest = rows.reduce((max, row) => (row.createdAt.getTime() > max.getTime() ? row.createdAt : max), rows[0].createdAt);
    return latest.toISOString();
  }

  /** 互关且对方可用的好友条目（按互关时间倒序）。Chat / Checkins 复用。 */
  async getMutualFriendEntries(viewerId: number): Promise<MutualFriendEntry[]> {
    const myFollows = await this.prisma.follow.findMany({
      where: {
        followerId: viewerId,
        following: { status: 'ACTIVE', onboardingCompleted: true, profile: { isNot: null } },
      },
      include: { following: { include: { profile: true, school: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const candidates = myFollows.filter((follow) => follow.following.profile !== null);
    if (candidates.length === 0) {
      return [];
    }
    const reverseRows = await this.prisma.follow.findMany({
      where: { followerId: { in: candidates.map((follow) => follow.followingId) }, followingId: viewerId },
      select: { followerId: true, createdAt: true },
    });
    const reverseMap = new Map(reverseRows.map((row) => [row.followerId, row.createdAt]));
    const entries: MutualFriendEntry[] = [];
    for (const follow of candidates) {
      const reverseCreatedAt = reverseMap.get(follow.followingId);
      if (!reverseCreatedAt) {
        continue;
      }
      const target = follow.following;
      if (!target.profile) {
        continue;
      }
      const sinceDate = reverseCreatedAt.getTime() > follow.createdAt.getTime() ? reverseCreatedAt : follow.createdAt;
      entries.push({
        target: { ...target, profile: target.profile },
        mutualSince: sinceDate.toISOString(),
      });
    }
    entries.sort((a, b) => (a.mutualSince < b.mutualSince ? 1 : a.mutualSince > b.mutualSince ? -1 : 0));
    return entries;
  }

  async getMutualFriendIds(viewerId: number): Promise<number[]> {
    const entries = await this.getMutualFriendEntries(viewerId);
    return entries.map((entry) => entry.target.id);
  }

  async follow(viewer: { id: number }, targetId: number): Promise<Relationship> {
    if (viewer.id === targetId) {
      throw fieldError('userId', '不能关注自己哦');
    }
    const target = await this.prisma.user.findUnique({ where: { id: targetId }, include: { profile: true } });
    if (!target || target.status !== 'ACTIVE' || !target.onboardingCompleted || !target.profile) {
      throw new ApiException(404, 'NOT_FOUND', '该用户不存在或暂不可见');
    }
    const reverse = await this.prisma.follow.findUnique({
      where: { followerId_followingId: { followerId: targetId, followingId: viewer.id } },
      select: { id: true },
    });
    const isFollowedBy = reverse !== null;
    const existing = await this.prisma.follow.findUnique({
      where: { followerId_followingId: { followerId: viewer.id, followingId: targetId } },
      select: { id: true },
    });
    if (existing) {
      return { isFollowing: true, isFollowedBy, isMutual: isFollowedBy };
    }
    try {
      await this.prisma.follow.create({
        data: { followerId: viewer.id, followingId: targetId, createdAt: this.clock() },
      });
    } catch (error) {
      if (isPrismaErrorCode(error, 'P2002')) {
        return { isFollowing: true, isFollowedBy, isMutual: isFollowedBy };
      }
      throw error;
    }
    await this.notifications.create({
      userId: targetId,
      type: isFollowedBy ? 'MUTUAL_FOLLOW' : 'FOLLOW',
      actorId: viewer.id,
    });
    return { isFollowing: true, isFollowedBy, isMutual: isFollowedBy };
  }

  async unfollow(viewer: { id: number }, targetId: number): Promise<Relationship> {
    if (viewer.id === targetId) {
      throw fieldError('userId', '不能取消关注自己');
    }
    const target = await this.prisma.user.findUnique({ where: { id: targetId }, select: { id: true } });
    if (!target) {
      throw new ApiException(404, 'NOT_FOUND', '该用户不存在');
    }
    try {
      await this.prisma.follow.delete({
        where: { followerId_followingId: { followerId: viewer.id, followingId: targetId } },
      });
    } catch (error) {
      if (!isPrismaErrorCode(error, 'P2025')) {
        throw error;
      }
    }
    await this.notifications.clearFollowUnread(targetId, viewer.id);
    const reverse = await this.prisma.follow.findUnique({
      where: { followerId_followingId: { followerId: targetId, followingId: viewer.id } },
      select: { id: true },
    });
    return { isFollowing: false, isFollowedBy: reverse !== null, isMutual: false };
  }

  async listFriends(viewerId: number): Promise<FollowListItem[]> {
    const entries = await this.getMutualFriendEntries(viewerId);
    const items: FollowListItem[] = [];
    for (const entry of entries) {
      const target = entry.target;
      const stats = await this.getStats(target.id);
      const relationship: PublicRelationship = { isSelf: false, isFollowing: true, isFollowedBy: true, isMutual: true };
      const user = toPublicProfile({ user: target, profile: target.profile, school: target.school }, stats, relationship);
      items.push({ user, since: entry.mutualSince });
    }
    return items;
  }

  async listFollowing(viewerId: number): Promise<FollowListItem[]> {
    const rows = await this.prisma.follow.findMany({
      where: {
        followerId: viewerId,
        following: { status: 'ACTIVE', onboardingCompleted: true, profile: { isNot: null } },
      },
      include: { following: { include: { profile: true, school: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    if (rows.length === 0) {
      return [];
    }
    const reverseRows = await this.prisma.follow.findMany({
      where: { followerId: { in: rows.map((row) => row.followingId) }, followingId: viewerId },
      select: { followerId: true },
    });
    const reverseSet = new Set(reverseRows.map((row) => row.followerId));
    const items: FollowListItem[] = [];
    for (const row of rows) {
      const target = row.following;
      if (target.status !== 'ACTIVE' || !target.onboardingCompleted || !target.profile) {
        continue;
      }
      const stats = await this.getStats(target.id);
      const isFollowedBy = reverseSet.has(target.id);
      const relationship: PublicRelationship = { isSelf: false, isFollowing: true, isFollowedBy, isMutual: isFollowedBy };
      const user = toPublicProfile({ user: target, profile: target.profile, school: target.school }, stats, relationship);
      items.push({ user, since: row.createdAt.toISOString() });
    }
    return items;
  }

  async listFollowers(viewerId: number): Promise<FollowListItem[]> {
    const rows = await this.prisma.follow.findMany({
      where: {
        followingId: viewerId,
        follower: { status: 'ACTIVE', onboardingCompleted: true, profile: { isNot: null } },
      },
      include: { follower: { include: { profile: true, school: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    if (rows.length === 0) {
      return [];
    }
    const followerIds = rows.map((row) => row.followerId);
    const myForwardRows = await this.prisma.follow.findMany({
      where: { followerId: viewerId, followingId: { in: followerIds } },
      select: { followingId: true },
    });
    const followingSet = new Set(myForwardRows.map((row) => row.followingId));
    const items: FollowListItem[] = [];
    for (const row of rows) {
      const source = row.follower;
      if (source.status !== 'ACTIVE' || !source.onboardingCompleted || !source.profile) {
        continue;
      }
      const stats = await this.getStats(source.id);
      const isFollowing = followingSet.has(source.id);
      const relationship: PublicRelationship = { isSelf: false, isFollowing, isFollowedBy: true, isMutual: isFollowing };
      const user = toPublicProfile({ user: source, profile: source.profile, school: source.school }, stats, relationship);
      items.push({ user, since: row.createdAt.toISOString() });
    }
    return items;
  }
}
