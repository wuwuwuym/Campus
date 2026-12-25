import { Inject, Injectable } from '@nestjs/common';
import type { Prisma, Profile, School, User } from '@prisma/client';
import {
  ACHIEVEMENT_CARDS,
  buildPairKey,
  getCardsUnlockedAt,
  getMilestoneProgress,
  type AchievementCardView,
  type AchievementPartner,
  type CheckinFriendView,
  type CheckinPairView,
  type CheckinPostResponse,
  type PublicProfile,
  type PublicRelationship,
} from '@meet/shared';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import { CLOCK, type Clock } from '../../common/clock';
import type { RequestUser } from '../../common/auth-context';
import { getDayRangeUtc, type DayRange } from '../../common/date';
import { ApiException, ErrorMessages, fieldError } from '../../common/errors';
import { isPrismaErrorCode } from '../../common/prisma-errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { toPublicProfile } from '../../common/serializers';
import { FollowsService, type MutualFriendEntry } from '../follows/follows.service';
import { NotificationsService } from '../notifications/notifications.service';

type PeerWithProfile = User & { profile: Profile; school: School };

export interface CheckinRegisterResult {
  status: number;
  body: CheckinPostResponse;
}

@Injectable()
export class CheckinsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly follows: FollowsService,
    private readonly notifications: NotificationsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private async getAvailablePeer(peerId: number): Promise<PeerWithProfile> {
    const peer = await this.prisma.user.findUnique({
      where: { id: peerId },
      include: { profile: true, school: true },
    });
    if (!peer || peer.status !== 'ACTIVE' || !peer.onboardingCompleted || !peer.profile) {
      throw new ApiException(404, 'NOT_FOUND', '对方不存在或暂不可见');
    }
    return peer as PeerWithProfile;
  }

  private async bothMessagedToday(pairKey: string, viewerId: number, peerId: number, range: DayRange): Promise<boolean> {
    const rows = await this.prisma.chatMessage.findMany({
      where: { pairKey, createdAt: { gte: range.start, lt: range.end } },
      select: { senderId: true },
    });
    let mine = false;
    let theirs = false;
    for (const row of rows) {
      if (row.senderId === viewerId) {
        mine = true;
      } else if (row.senderId === peerId) {
        theirs = true;
      }
    }
    return mine && theirs;
  }

  private pairIds(viewerId: number, peerId: number): { pairKey: string; userAId: number; userBId: number } {
    return {
      pairKey: buildPairKey(viewerId, peerId),
      userAId: Math.min(viewerId, peerId),
      userBId: Math.max(viewerId, peerId),
    };
  }

  /** GET /api/checkins/pair/:peerId：互关状态、双方今日发言、今日打卡、累计与下一里程碑；非互关也可读。 */
  async getPairStatus(viewerId: number, peerId: number): Promise<CheckinPairView> {
    await this.getAvailablePeer(peerId);
    if (viewerId === peerId) {
      throw fieldError('peerId', '不能与自己打卡');
    }
    const range = getDayRangeUtc(this.clock(), this.config.timezone);
    const { pairKey } = this.pairIds(viewerId, peerId);
    const [mutual, total, todayCheckin, achievements, both] = await Promise.all([
      this.follows.areMutual(viewerId, peerId),
      this.prisma.checkin.count({ where: { pairKey } }),
      this.prisma.checkin.findUnique({ where: { pairKey_date: { pairKey, date: range.dateKey } } }),
      this.prisma.friendshipAchievement.findMany({
        where: { pairKey },
        select: { milestone: true },
        orderBy: { milestone: 'asc' },
      }),
      this.bothMessagedToday(pairKey, viewerId, peerId, range),
    ]);
    return {
      mutual,
      bothMessagedToday: both,
      checkedInToday: todayCheckin !== null,
      checkedInBy: todayCheckin ? todayCheckin.registeredById : null,
      totalCheckins: total,
      nextMilestone: getMilestoneProgress(total),
      unlockedMilestones: achievements.map((row) => row.milestone).sort((a, b) => a - b),
    };
  }

  /**
   * POST /api/checkins/:peerId：
   * 互关校验 → 双方当日各至少 1 条消息 → 当天唯一（幂等）→ 事务写入 Checkin 与里程碑成就 → 给搭子发 ACHIEVEMENT 通知。
   * 新登记返回 201；当天已有记录（含并发冲突）幂等返回 200。
   */
  async register(viewer: RequestUser, peerId: number): Promise<CheckinRegisterResult> {
    const peer = await this.getAvailablePeer(peerId);
    if (viewer.id === peerId) {
      throw fieldError('peerId', '不能与自己打卡');
    }
    const mutual = await this.follows.areMutual(viewer.id, peerId);
    if (!mutual) {
      throw new ApiException(403, 'NOT_MUTUAL', '你们还没有互相关注，暂时不能登记打卡');
    }
    const now = this.clock();
    const range = getDayRangeUtc(now, this.config.timezone);
    const { pairKey, userAId, userBId } = this.pairIds(viewer.id, peerId);
    const both = await this.bothMessagedToday(pairKey, viewer.id, peerId, range);
    if (!both) {
      throw new ApiException(409, 'CHECKIN_NOT_ELIGIBLE', '今天你们还没有互相发过消息，先聊两句再来打卡吧');
    }

    const idempotentResult = async (): Promise<CheckinRegisterResult> => {
      const pair = await this.getPairStatus(viewer.id, peerId);
      return {
        status: 200,
        body: { alreadyCheckedIn: true, totalCheckins: pair.totalCheckins, newlyUnlocked: [], pair },
      };
    };

    const existing = await this.prisma.checkin.findUnique({
      where: { pairKey_date: { pairKey, date: range.dateKey } },
      select: { id: true },
    });
    if (existing) {
      return idempotentResult();
    }

    let newKeys: string[] = [];
    try {
      const outcome = await this.prisma.$transaction(async (tx) => {
        await tx.checkin.create({
          data: { pairKey, userAId, userBId, date: range.dateKey, registeredById: viewer.id, createdAt: now },
        });
        const total = await tx.checkin.count({ where: { pairKey } });
        const unlockedCards = getCardsUnlockedAt(total);
        const existingRows = await tx.friendshipAchievement.findMany({
          where: { pairKey, milestone: { in: unlockedCards.map((card) => card.threshold) } },
          select: { milestone: true },
        });
        const existingMilestones = new Set(existingRows.map((row) => row.milestone));
        const newCards = unlockedCards.filter((card) => !existingMilestones.has(card.threshold));
        for (const card of newCards) {
          await tx.friendshipAchievement.create({
            data: { pairKey, userAId, userBId, milestone: card.threshold, unlockedAt: now },
          });
        }
        return { newCards };
      });
      newKeys = outcome.newCards.map((card) => card.key);
      for (const card of outcome.newCards) {
        await this.notifications.create({
          userId: peer.id,
          type: 'ACHIEVEMENT',
          actorId: viewer.id,
          message: '你们解锁了成就卡片「' + card.title + '」',
        });
      }
    } catch (error) {
      if (isPrismaErrorCode(error, 'P2002')) {
        // 并发重复提交：若当天 Checkin 已存在则幂等返回；否则（成就唯一冲突等）重新抛出
        const checkinExists = await this.prisma.checkin.findUnique({
          where: { pairKey_date: { pairKey, date: range.dateKey } },
          select: { id: true },
        });
        if (checkinExists) {
          return idempotentResult();
        }
      }
      throw error;
    }

    const pair = await this.getPairStatus(viewer.id, peerId);
    const cards = await this.getAchievementCards(viewer.id);
    const newlyUnlocked = cards.filter((card) => newKeys.includes(card.key));
    return {
      status: 201,
      body: {
        alreadyCheckedIn: false,
        totalCheckins: pair.totalCheckins,
        newlyUnlocked,
        pair,
      },
    };
  }

  /** GET /api/checkins/friends：互关好友的今日打卡状态与进度（按互关时间倒序）。 */
  async getFriends(viewerId: number): Promise<CheckinFriendView[]> {
    const entries: MutualFriendEntry[] = await this.follows.getMutualFriendEntries(viewerId);
    const range = getDayRangeUtc(this.clock(), this.config.timezone);
    const items: CheckinFriendView[] = [];
    for (const entry of entries) {
      const peer = entry.target;
      const { pairKey } = this.pairIds(viewerId, peer.id);
      const [total, todayCheckin, achievements, both, stats, relationship] = await Promise.all([
        this.prisma.checkin.count({ where: { pairKey } }),
        this.prisma.checkin.findUnique({ where: { pairKey_date: { pairKey, date: range.dateKey } } }),
        this.prisma.friendshipAchievement.findMany({
          where: { pairKey },
          select: { milestone: true },
          orderBy: { milestone: 'asc' },
        }),
        this.bothMessagedToday(pairKey, viewerId, peer.id, range),
        this.follows.getStats(peer.id),
        this.follows.getPublicRelationship(viewerId, peer.id),
      ]);
      const rel: PublicRelationship = { ...relationship, isSelf: false };
      const user: PublicProfile = toPublicProfile(
        { user: peer, profile: peer.profile, school: peer.school },
        stats,
        rel,
      );
      items.push({
        user,
        mutualSince: entry.mutualSince,
        today: {
          bothMessagedToday: both,
          checkedInToday: todayCheckin !== null,
          checkedInBy: todayCheckin ? todayCheckin.registeredById : null,
        },
        totalCheckins: total,
        nextMilestone: getMilestoneProgress(total),
        unlockedMilestones: achievements.map((row) => row.milestone).sort((a, b) => a - b),
      });
    }
    return items;
  }

  /**
   * 成就墙：4 张卡按阈值升序；unlocked 由至少一条该用户参与的 pair 记录判定；
   * unlockedAt 取最早一次解锁；partners 为各搭子（对端），按解锁时间升序。
   */
  async getAchievementCards(viewerId: number): Promise<AchievementCardView[]> {
    const rows = await this.prisma.friendshipAchievement.findMany({
      where: { OR: [{ userAId: viewerId }, { userBId: viewerId }] },
      orderBy: [{ unlockedAt: 'asc' }, { id: 'asc' }],
    });
    const entriesByThreshold = new Map<number, Array<{ pairKey: string; unlockedAt: Date; partnerId: number }>>();
    for (const row of rows) {
      const partnerId = row.userAId === viewerId ? row.userBId : row.userAId;
      const list = entriesByThreshold.get(row.milestone) ?? [];
      list.push({ pairKey: row.pairKey, unlockedAt: row.unlockedAt, partnerId });
      entriesByThreshold.set(row.milestone, list);
    }
    const partnerIds = Array.from(new Set(rows.map((row) => (row.userAId === viewerId ? row.userBId : row.userAId))));
    const partnerMap = new Map<number, { nickname: string; avatarUrl: string | null }>();
    if (partnerIds.length > 0) {
      const partners = await this.prisma.user.findMany({
        where: { id: { in: partnerIds } },
        include: { profile: true },
      });
      for (const partner of partners) {
        partnerMap.set(partner.id, {
          nickname: partner.profile?.nickname ?? '',
          avatarUrl: partner.profile?.avatarUrl ?? null,
        });
      }
    }
    return ACHIEVEMENT_CARDS.map((card) => {
      const list = (entriesByThreshold.get(card.threshold) ?? [])
        .slice()
        .sort((a, b) => {
          const diff = a.unlockedAt.getTime() - b.unlockedAt.getTime();
          if (diff !== 0) {
            return diff;
          }
          return a.pairKey < b.pairKey ? -1 : a.pairKey > b.pairKey ? 1 : 0;
        });
      const unlocked = list.length > 0;
      const partners: AchievementPartner[] = list.map((item) => {
        const info = partnerMap.get(item.partnerId);
        return {
          id: item.partnerId,
          nickname: info?.nickname ?? '',
          avatarUrl: info?.avatarUrl ?? null,
          pairKey: item.pairKey,
          unlockedAt: item.unlockedAt.toISOString(),
        };
      });
      return {
        key: card.key,
        threshold: card.threshold,
        title: card.title,
        subtitle: card.subtitle,
        description: card.description,
        accent: card.accent,
        unlocked,
        unlockedAt: unlocked ? partners[0].unlockedAt : null,
        partners,
      };
    });
  }
}
