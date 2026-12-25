import { Inject, Injectable } from '@nestjs/common';
import {
  bothAcceptGenders,
  computeCompatibility,
  computeWeight,
  LIMITS,
  MATCH_MODES,
  meetsRequirements,
  pickWeighted,
  type CompatibilityBreakdown,
  type CompatibilityProfile,
  type Gender,
  type GenderPreference,
  type MatchCriteria,
  type MatchDimension,
  type MatchDrawResponse,
  type MatchDrawView,
  type MatchHistoryResponse,
  type MatchMode,
  type MbtiType,
  type ZodiacSign,
} from '@meet/shared';
import type { Profile } from '@prisma/client';
import { CLOCK, type Clock } from '../../common/clock';
import type { RequestUser } from '../../common/auth-context';
import { ApiException, ErrorMessages } from '../../common/errors';
import { parseLimit } from '../../common/pagination';
import { PrismaService } from '../../common/prisma/prisma.service';
import { parseJsonStringArray, toPublicProfile } from '../../common/serializers';
import { FollowsService } from '../follows/follows.service';
import type { DrawDto } from './dto/draw.dto';
import { applySoftExclusion } from './matching.logic';
import { MATCH_RNG, type Rng } from './matching.rng';
import { LIMITS as SHARED_LIMITS } from '@meet/shared';

function parseCriteriaJson(json: string): MatchCriteria {
  let raw: Partial<Record<MatchDimension, unknown>> = {};
  try {
    raw = JSON.parse(json) as Partial<Record<MatchDimension, unknown>>;
  } catch {
    raw = {};
  }
  const pick = (dimension: MatchDimension): MatchMode => {
    const value = raw[dimension];
    return typeof value === 'string' && (MATCH_MODES as readonly string[]).includes(value) ? (value as MatchMode) : 'PREFER';
  };
  return { mbti: pick('mbti'), zodiac: pick('zodiac'), personality: pick('personality'), hobby: pick('hobby') };
}

function parseBreakdownJson(json: string): CompatibilityBreakdown {
  try {
    const raw = JSON.parse(json) as CompatibilityBreakdown;
    if (raw && typeof raw.total === 'number' && raw.dimensions && raw.highlights) {
      return raw;
    }
  } catch {
    // 忽略损坏快照，返回零值（正常情况下不会出现）
  }
  return {
    total: 0,
    dimensions: { mbti: 0, zodiac: 0, personality: 0, hobby: 0 },
    highlights: { sharedHobbies: [], sharedPersonalityTags: [], complementaryPairs: [] },
  };
}

function toCompatibilityProfile(profile: Profile): CompatibilityProfile {
  return {
    mbti: profile.mbti as MbtiType,
    zodiac: profile.zodiac as ZodiacSign,
    personalityTags: parseJsonStringArray(profile.personalityTagsJson),
    hobbies: parseJsonStringArray(profile.hobbiesJson),
  };
}

interface ScoredCandidate {
  user: {
    id: number;
    schoolId: number;
    studentNo: string;
    passwordHash: string;
    status: string;
    onboardingCompleted: boolean;
    createdAt: Date;
    updatedAt: Date;
  };
  profile: Profile;
  school: { id: number; code: string; name: string; createdAt: Date };
  compatibility: CompatibilityBreakdown;
  weight: number;
}

@Injectable()
export class MatchingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly follows: FollowsService,
    @Inject(MATCH_RNG) private readonly rng: Rng,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * 扭蛋抽取：硬过滤（候选基础池 → 双向性别 → REQUIRE 门槛）→ 软排除（已关注 + 最近 5 次，空则回退）
   * → 加权随机（1 + 2 × Σ PREFER 维度得分/100）→ 写入 MatchDraw。无候选 422 且不写记录。
   */
  async draw(viewer: RequestUser, criteriaInput: MatchCriteria): Promise<MatchDrawResponse> {
    const viewerProfile = await this.prisma.profile.findUnique({ where: { userId: viewer.id } });
    if (!viewerProfile) {
      throw new ApiException(403, 'PROFILE_INCOMPLETE', ErrorMessages.profileIncomplete);
    }
    const criteria: MatchCriteria = {
      mbti: criteriaInput.mbti,
      zodiac: criteriaInput.zodiac,
      personality: criteriaInput.personality,
      hobby: criteriaInput.hobby,
    };
    const viewerCompat = toCompatibilityProfile(viewerProfile);
    const viewerGender = {
      gender: viewerProfile.gender as Gender,
      preferredGender: viewerProfile.preferredGender as GenderPreference,
    };

    const candidates = await this.prisma.user.findMany({
      where: { id: { not: viewer.id }, status: 'ACTIVE', onboardingCompleted: true, profile: { isNot: null } },
      include: { profile: true, school: true },
      orderBy: { id: 'asc' },
    });

    const hardPool: ScoredCandidate[] = [];
    for (const candidate of candidates) {
      if (!candidate.profile) {
        continue;
      }
      if (
        !bothAcceptGenders(viewerGender, {
          gender: candidate.profile.gender as Gender,
          preferredGender: candidate.profile.preferredGender as GenderPreference,
        })
      ) {
        continue;
      }
      const compatibility = computeCompatibility(viewerCompat, toCompatibilityProfile(candidate.profile));
      if (!meetsRequirements(criteria, compatibility)) {
        continue;
      }
      hardPool.push({
        user: candidate,
        profile: candidate.profile,
        school: candidate.school,
        compatibility,
        weight: computeWeight(criteria, compatibility),
      });
    }

    if (hardPool.length === 0) {
      throw new ApiException(422, 'NO_MATCH_CANDIDATES', '当前条件下暂时没有合适的同学，试试放宽一个条件。', {
        field: 'criteria',
      });
    }

    const [followingIds, recentDraws] = await Promise.all([
      this.follows.getFollowingIdSet(viewer.id),
      this.prisma.matchDraw.findMany({
        where: { userId: viewer.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: SHARED_LIMITS.matchExcludeRecentCount,
        select: { targetId: true },
      }),
    ]);
    const excludeIds = new Set<number>(followingIds);
    for (const draw of recentDraws) {
      excludeIds.add(draw.targetId);
    }
    const { pool } = applySoftExclusion(hardPool, excludeIds, (entry) => entry.user.id);
    const selected = pickWeighted(
      pool.map((entry) => ({ item: entry, weight: entry.weight })),
      this.rng,
    );

    const createdAt = this.clock();
    const created = await this.prisma.matchDraw.create({
      data: {
        userId: viewer.id,
        targetId: selected.user.id,
        criteriaJson: JSON.stringify(criteria),
        breakdownJson: JSON.stringify(selected.compatibility),
        compatibility: selected.compatibility.total,
        createdAt,
      },
    });

    const [stats, relationship] = await Promise.all([
      this.follows.getStats(selected.user.id),
      this.follows.getPublicRelationship(viewer.id, selected.user.id),
    ]);
    const target = toPublicProfile(
      { user: selected.user, profile: selected.profile, school: selected.school },
      stats,
      relationship,
    );
    return {
      draw: {
        id: created.id,
        createdAt: created.createdAt.toISOString(),
        criteria: parseCriteriaJson(created.criteriaJson),
        compatibility: parseBreakdownJson(created.breakdownJson),
        target,
      },
    };
  }

  /** 最近扭蛋记录：按时间倒序；仅返回目标当前仍可用（ACTIVE / 已完善 / 有 Profile）的记录；target 与关系实时。 */
  async history(viewerId: number, limitRaw: unknown): Promise<MatchHistoryResponse> {
    const limit = parseLimit(limitRaw, LIMITS.matchHistoryDefault, LIMITS.matchHistoryMax);
    const rows = await this.prisma.matchDraw.findMany({
      where: { userId: viewerId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      include: { target: { include: { profile: true, school: true } } },
    });
    const items: MatchDrawView[] = [];
    for (const row of rows) {
      const target = row.target;
      if (!target || target.status !== 'ACTIVE' || !target.onboardingCompleted || !target.profile) {
        continue;
      }
      const [stats, relationship] = await Promise.all([
        this.follows.getStats(target.id),
        this.follows.getPublicRelationship(viewerId, target.id),
      ]);
      items.push({
        id: row.id,
        createdAt: row.createdAt.toISOString(),
        criteria: parseCriteriaJson(row.criteriaJson),
        compatibility: parseBreakdownJson(row.breakdownJson),
        target: toPublicProfile({ user: target, profile: target.profile, school: target.school }, stats, relationship),
      });
    }
    return { items };
  }
}
