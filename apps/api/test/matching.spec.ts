import request from 'supertest';
import { computeCompatibility, type CompatibilityProfile, type MatchCriteria } from '@meet/shared';
import { createTestApp, type TestApp } from './helpers/test-app';
import { cookieHeader, createSchool, createUser, resetDatabase, userCookie } from './helpers/fixtures';

type ProfileSeed = {
  mbti: 'INFP' | 'ENTP' | 'ENFP' | 'INFJ';
  birthDate: string;
  personalityTags: string[];
  hobbies: string[];
  gender?: 'MALE' | 'FEMALE';
  preferredGender?: 'SAME' | 'OPPOSITE' | 'ANY';
};

const VIEWER: ProfileSeed = {
  mbti: 'INFP',
  birthDate: '2004-03-21',
  personalityTags: ['慢热', '安静'],
  hobbies: ['音乐', '电影'],
  gender: 'FEMALE',
  preferredGender: 'ANY',
};

// C1：与 VIEWER 四维极高（100/85/100/100，total 98）
const C1: ProfileSeed = { mbti: 'ENTP', birthDate: '2004-03-21', personalityTags: ['外向', '热情'], hobbies: ['音乐', '电影'], gender: 'MALE', preferredGender: 'ANY' };
// C2：仅性格匹配（50/40/100/0，total 46）；mbti / zodiac / hobby 均不过 REQUIRE
const C2: ProfileSeed = { mbti: 'INFP', birthDate: '2004-04-25', personalityTags: ['慢热', '安静'], hobbies: ['阅读', '咖啡'], gender: 'MALE', preferredGender: 'ANY' };
// C3：mbti 75、zodiac 100、pers 100、hobby 100（total 93）
const C3: ProfileSeed = { mbti: 'ENFP', birthDate: '2004-05-25', personalityTags: ['外向', '热情'], hobbies: ['音乐', '电影'], gender: 'MALE', preferredGender: 'ANY' };

const PERFECT: MatchCriteria = { mbti: 'REQUIRE', zodiac: 'REQUIRE', personality: 'REQUIRE', hobby: 'REQUIRE' };
const EASY: MatchCriteria = { mbti: 'PREFER', zodiac: 'PREFER', personality: 'PREFER', hobby: 'PREFER' };
const RANDOM: MatchCriteria = { mbti: 'IGNORE', zodiac: 'IGNORE', personality: 'IGNORE', hobby: 'IGNORE' };

function withCriteria(criteria: MatchCriteria) {
  return { criteria };
}

function compatOf(viewer: ProfileSeed, candidate: ProfileSeed) {
  const toCompat = (seed: ProfileSeed): CompatibilityProfile => ({
    mbti: seed.mbti,
    zodiac: 'ARIES',
    personalityTags: seed.personalityTags,
    hobbies: seed.hobbies,
  });
  // 注意：星座由生日计算，此处仅用于断言 total 的独立校验，实际测试不依赖其 zodiac 值
  void toCompat;
  return { viewer, candidate };
}

describe('匹配与扭蛋（API 集成，注入固定 RNG）', () => {
  let ctx: TestApp;
  let rngValue = 0;
  let schoolId: number;

  beforeAll(async () => {
    ctx = await createTestApp({ rng: () => rngValue });
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    rngValue = 0;
    await resetDatabase(ctx.prisma);
    const school = await createSchool(ctx.prisma, 'QH', '青禾大学');
    schoolId = school.id;
  });

  async function createViewer(overrides: Partial<ProfileSeed> = {}, studentNo = '20230101') {
    const merged = { ...VIEWER, ...overrides };
    const { user } = await createUser(ctx.prisma, {
      schoolId,
      studentNo,
      nickname: '查看者',
      mbti: merged.mbti,
      birthDate: merged.birthDate,
      personalityTags: merged.personalityTags as never,
      hobbies: merged.hobbies as never,
      gender: merged.gender,
      preferredGender: merged.preferredGender,
    });
    return user;
  }

  async function createCandidate(seed: ProfileSeed, studentNo: string, options: { status?: 'ACTIVE' | 'DISABLED'; withProfile?: boolean; nickname?: string; schoolId?: number } = {}) {
    const { user } = await createUser(ctx.prisma, {
      schoolId: options.schoolId ?? schoolId,
      studentNo,
      nickname: options.nickname ?? '候选' + studentNo.slice(-3),
      mbti: seed.mbti,
      birthDate: seed.birthDate,
      personalityTags: seed.personalityTags as never,
      hobbies: seed.hobbies as never,
      gender: seed.gender,
      preferredGender: seed.preferredGender,
      status: options.status,
      withProfile: options.withProfile,
    });
    return user;
  }

  const server = () => ctx.app.getHttpServer();

  /** 清空并重建学校（用于同一用例内的多个独立子场景，避免软排除/候选池互相影响）。 */
  async function freshWorld(): Promise<void> {
    await resetDatabase(ctx.prisma);
    const school = await createSchool(ctx.prisma, 'QH', '青禾大学');
    schoolId = school.id;
  }

  it('完全契合：硬条件过滤（四维必须）后按 RNG 抽取；返回完整明细与快照', async () => {
    const viewer = await createViewer();
    const c1 = await createCandidate(C1, '20230201');
    const c2 = await createCandidate(C2, '20230202');
    await createCandidate(C3, '20230203');
    const cookie = userCookie(viewer.id);

    // rng=0 -> 硬条件池 [C1, C3] 中选 C1（C2 被 mbti/zodiac/hobby 必须项淘汰）
    rngValue = 0;
    const res = await request(server()).post('/api/matching/draw').set(cookieHeader(cookie)).send(withCriteria(PERFECT)).expect(200);
    const draw = res.body.draw;
    expect(draw.target.id).toBe(c1.id);
    expect(draw.criteria).toEqual(PERFECT);
    expect(draw.target.relationship).toEqual({ isSelf: false, isFollowing: false, isFollowedBy: false, isMutual: false });
    expect(draw.compatibility.dimensions).toEqual({ mbti: 100, zodiac: 85, personality: 100, hobby: 100 });
    expect(draw.compatibility.total).toBe(98);
    expect(draw.compatibility.highlights.sharedHobbies).toEqual(['音乐', '电影']);
    expect(draw.compatibility.highlights.sharedPersonalityTags).toEqual([]);
    expect(draw.compatibility.highlights.complementaryPairs).toEqual([
      { mine: '慢热', theirs: '外向' },
      { mine: '安静', theirs: '热情' },
    ]);
    expect(typeof draw.id).toBe('number');
    expect(new Date(draw.createdAt).toISOString()).toBe(draw.createdAt);
    // 不泄露隐私字段
    expect(JSON.stringify(draw.target)).not.toContain('20230201');
    expect(draw.target.studentNo).toBeUndefined();
    // 写入一条 MatchDraw 快照
    const rows = await ctx.prisma.matchDraw.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].targetId).toBe(c1.id);
    expect(rows[0].compatibility).toBe(98);
    expect(JSON.parse(rows[0].criteriaJson)).toEqual(PERFECT);
    // 与 shared 独立计算一致
    const expected = computeCompatibility(
      { mbti: 'INFP', zodiac: 'ARIES', personalityTags: ['慢热', '安静'], hobbies: ['音乐', '电影'] },
      { mbti: 'ENTP', zodiac: 'ARIES', personalityTags: ['外向', '热情'], hobbies: ['音乐', '电影'] },
    );
    expect(draw.compatibility).toEqual(expected);
    void c2;
  });

  it('单维度必须：mbti / zodiac / personality / hobby 各自过滤正确', async () => {
    type Case = { criteria: MatchCriteria; expected: 'C1' | 'C2' };
    const cases: Case[] = [
      // C2 mbti=50 淘汰；池 [C1,C3] 等权，rng=0.4 -> 0.8 落在 C1
      { criteria: { mbti: 'REQUIRE', zodiac: 'IGNORE', personality: 'IGNORE', hobby: 'IGNORE' }, expected: 'C1' },
      // C2 zodiac=40 淘汰
      { criteria: { mbti: 'IGNORE', zodiac: 'REQUIRE', personality: 'IGNORE', hobby: 'IGNORE' }, expected: 'C1' },
      // C2 hobby=0 淘汰；若未淘汰则 0.4*3=1.2 会落到 C2
      { criteria: { mbti: 'IGNORE', zodiac: 'IGNORE', personality: 'IGNORE', hobby: 'REQUIRE' }, expected: 'C1' },
      // C2 personality=100 保留；池 [C1,C2,C3] 等权，rng=0.4 -> 1.2 -> C2
      { criteria: { mbti: 'IGNORE', zodiac: 'IGNORE', personality: 'REQUIRE', hobby: 'IGNORE' }, expected: 'C2' },
    ];
    for (const scene of cases) {
      await freshWorld();
      const viewer = await createViewer();
      const c1 = await createCandidate(C1, '20230201');
      const c2 = await createCandidate(C2, '20230202');
      await createCandidate(C3, '20230203');
      rngValue = 0.4;
      const res = await request(server()).post('/api/matching/draw').set(cookieHeader(userCookie(viewer.id))).send(withCriteria(scene.criteria)).expect(200);
      expect(res.body.draw.target.id).toBe(scene.expected === 'C1' ? c1.id : c2.id);
    }
  });

  it('优先权重：w = 1 + 2×Σ(PREFER 得分/100)，按注入 RNG 落在对应区间', async () => {
    type Case = { criteria: MatchCriteria; rng: number; expected: 'C1' | 'C2'; note: string };
    const cases: Case[] = [
      // C1: 1+2*(1+0.85+1+1)=8.7；C2: 1+2*(0.5+0.4+1+0)=4.8；总 13.5
      { criteria: EASY, rng: 0.64, expected: 'C1', note: '0.64*13.5=8.64 < 8.7 -> C1' },
      { criteria: EASY, rng: 0.645, expected: 'C2', note: '0.645*13.5=8.7075 -> 越过 C1 权重 -> C2' },
      // 全部 IGNORE：等权 1/1，rng=0.4 -> 0.8 -> C1
      { criteria: RANDOM, rng: 0.4, expected: 'C1', note: '全部 IGNORE 不计权重' },
      // 仅 personality PREFER：两者性格均 100 -> 权重各 3；rng=0.6 -> 3.6 -> 3.6-3=0.6 -> C1 不中，C2 中
      { criteria: { mbti: 'IGNORE', zodiac: 'IGNORE', personality: 'PREFER', hobby: 'IGNORE' }, rng: 0.6, expected: 'C2', note: '单维 PREFER 等权' },
    ];
    for (const scene of cases) {
      await freshWorld();
      const viewer = await createViewer();
      const c1 = await createCandidate(C1, '20230201');
      const c2 = await createCandidate(C2, '20230202');
      rngValue = scene.rng;
      const res = await request(server()).post('/api/matching/draw').set(cookieHeader(userCookie(viewer.id))).send(withCriteria(scene.criteria)).expect(200);
      expect(res.body.draw.target.id).toBe(scene.expected === 'C1' ? c1.id : c2.id);
      void scene.note;
    }
  });

  it('双向性别偏好：任一方不接受即淘汰', async () => {
    // 查看者女性、想找同性：接受 FEMALE；候选需接受 FEMALE
    const viewer = await createViewer({ gender: 'FEMALE', preferredGender: 'SAME' });
    const good = await createCandidate({ ...C1, gender: 'FEMALE', preferredGender: 'ANY' }, '20230201');
    await createCandidate({ ...C1, gender: 'FEMALE', preferredGender: 'OPPOSITE' }, '20230202'); // 候选想找男性 -> 不接受女性查看者
    await createCandidate({ ...C1, gender: 'MALE', preferredGender: 'ANY' }, '20230203'); // 查看者 SAME 不接受男性
    await createCandidate({ ...C1, gender: 'MALE', preferredGender: 'SAME' }, '20230204');
    const cookie = userCookie(viewer.id);
    rngValue = 0;
    const res = await request(server()).post('/api/matching/draw').set(cookieHeader(cookie)).send(withCriteria(RANDOM)).expect(200);
    expect(res.body.draw.target.id).toBe(good.id);

    // 另一查看者女性、想找异性：男 ANY 与男 OPPOSITE 可；男 SAME（想找男性）不接受女性；女 ANY 被查看者淘汰
    await resetDatabase(ctx.prisma);
    const s2 = await createSchool(ctx.prisma, 'QH', '青禾大学');
    schoolId = s2.id;
    const viewer2 = await createViewer({ gender: 'FEMALE', preferredGender: 'OPPOSITE' }, '20230301');
    await createCandidate({ ...C1, gender: 'MALE', preferredGender: 'SAME' }, '20230302'); // 不接受女性
    await createCandidate({ ...C1, gender: 'FEMALE', preferredGender: 'ANY' }, '20230303'); // 查看者不接受女性
    const maleAny = await createCandidate({ ...C1, gender: 'MALE', preferredGender: 'ANY' }, '20230304');
    rngValue = 0;
    const res2 = await request(server()).post('/api/matching/draw').set(cookieHeader(userCookie(viewer2.id))).send(withCriteria(RANDOM)).expect(200);
    expect(res2.body.draw.target.id).toBe(maleAny.id);
  });

  it('软排除：优先避开已关注与最近 5 次，候选不足时回退', async () => {
    const viewer = await createViewer();
    const candidates = [];
    for (let i = 1; i <= 6; i += 1) {
      candidates.push(await createCandidate(C1, '2023020' + i));
    }
    const cookie = userCookie(viewer.id);
    rngValue = 0;
    const targets: number[] = [];
    for (let i = 0; i < 8; i += 1) {
      const res = await request(server()).post('/api/matching/draw').set(cookieHeader(cookie)).send(withCriteria(PERFECT)).expect(200);
      targets.push(res.body.draw.target.id);
    }
    // 第 1~6 次依次避开已抽；第 7 次最近 5 次=[6,5,4,3,2] 只剩 1；第 8 次最近 5 次=[1,6,5,4,3] 只剩 2
    expect(targets).toEqual([candidates[0].id, candidates[1].id, candidates[2].id, candidates[3].id, candidates[4].id, candidates[5].id, candidates[0].id, candidates[1].id]);
    expect(await ctx.prisma.matchDraw.count()).toBe(8);
  });

  it('软排除：已关注候选优先避开；全部被排除时回退到完整硬条件池', async () => {
    const viewer = await createViewer();
    const c1 = await createCandidate(C1, '20230201');
    const c2 = await createCandidate(C1, '20230202');
    const cookie = userCookie(viewer.id);
    // 关注 C1 -> 第一次抽到 C2（仅剩）
    await ctx.prisma.follow.create({ data: { followerId: viewer.id, followingId: c1.id } });
    rngValue = 0;
    let res = await request(server()).post('/api/matching/draw').set(cookieHeader(cookie)).send(withCriteria(PERFECT)).expect(200);
    expect(res.body.draw.target.id).toBe(c2.id);
    // 再抽：已关注 C1 + 最近抽到 C2 -> 全部被排除 -> 回退完整池 [C1,C2] -> rng=0 选 C1
    res = await request(server()).post('/api/matching/draw').set(cookieHeader(cookie)).send(withCriteria(PERFECT)).expect(200);
    expect(res.body.draw.target.id).toBe(c1.id);
    // 结果卡关系实时：C1 已被关注
    expect(res.body.draw.target.relationship).toEqual({ isSelf: false, isFollowing: true, isFollowedBy: false, isMutual: false });

    // 单候选：第二次必回退到同一人
    await resetDatabase(ctx.prisma);
    const s2 = await createSchool(ctx.prisma, 'QH', '青禾大学');
    schoolId = s2.id;
    const viewer2 = await createViewer({}, '20230301');
    const only = await createCandidate(C1, '20230302');
    rngValue = 0;
    const first = await request(server()).post('/api/matching/draw').set(cookieHeader(userCookie(viewer2.id))).send(withCriteria(PERFECT)).expect(200);
    const second = await request(server()).post('/api/matching/draw').set(cookieHeader(userCookie(viewer2.id))).send(withCriteria(PERFECT)).expect(200);
    expect(first.body.draw.target.id).toBe(only.id);
    expect(second.body.draw.target.id).toBe(only.id);
  });

  it('无候选 422 NO_MATCH_CANDIDATES 且不写记录；绝不回退到不满足必须项的人', async () => {
    const viewer = await createViewer();
    await createCandidate(C2, '20230201'); // 仅性格匹配；完全契合不过
    const cookie = userCookie(viewer.id);
    const res = await request(server()).post('/api/matching/draw').set(cookieHeader(cookie)).send(withCriteria(PERFECT)).expect(422);
    expect(res.body.error.code).toBe('NO_MATCH_CANDIDATES');
    expect(res.body.error.details).toEqual({ field: 'criteria' });
    expect(res.body.error.message).toContain('放宽');
    expect(await ctx.prisma.matchDraw.count()).toBe(0);
    const history = await request(server()).get('/api/matching/history').set(cookieHeader(cookie)).expect(200);
    expect(history.body.items).toEqual([]);

    // 只有自己（无其他候选）-> 422
    await resetDatabase(ctx.prisma);
    const s2 = await createSchool(ctx.prisma, 'QH', '青禾大学');
    schoolId = s2.id;
    const lonely = await createViewer({}, '20230301');
    const res2 = await request(server()).post('/api/matching/draw').set(cookieHeader(userCookie(lonely.id))).send(withCriteria(RANDOM)).expect(422);
    expect(res2.body.error.code).toBe('NO_MATCH_CANDIDATES');
  });

  it('候选池排除：自己、禁用用户、未完善资料 / 无 Profile 用户；跨校可匹配', async () => {
    const viewer = await createViewer(); // 自己 id 最小；若未排除会被 rng=0 选中
    await createCandidate(C1, '20230201', { status: 'DISABLED' });
    await createCandidate(C1, '20230202', { withProfile: false });
    const pendingOnboarding = await createCandidate(C1, '20230203', { withProfile: true, nickname: '未完成同学' }); // 有 profile 但 onboarding=false
    await ctx.prisma.user.update({ where: { id: pendingOnboarding.id }, data: { onboardingCompleted: false } });
    const otherSchool = await createSchool(ctx.prisma, 'LJ', '临江大学');
    const crossSchool = await createCandidate(C1, '20230204', { schoolId: otherSchool.id });
    const cookie = userCookie(viewer.id);
    rngValue = 0;
    const res = await request(server()).post('/api/matching/draw').set(cookieHeader(cookie)).send(withCriteria(RANDOM)).expect(200);
    expect(res.body.draw.target.id).toBe(crossSchool.id);
    expect(res.body.draw.target.school.name).toBe('临江大学');
  });

  it('条件校验：缺项 / 非法模式 / 未知字段 / 未知条件键 -> 400 VALIDATION_ERROR', async () => {
    const viewer = await createViewer();
    const cookie = userCookie(viewer.id);
    const cases: Array<Record<string, unknown>> = [
      {},
      { criteria: { mbti: 'REQUIRE', zodiac: 'REQUIRE', personality: 'REQUIRE' } },
      { criteria: { mbti: 'REQUIRE', zodiac: 'REQUIRE', personality: 'REQUIRE', hobby: 'MAYBE' } },
      { criteria: { mbti: 'REQUIRE', zodiac: 'REQUIRE', personality: 'REQUIRE', hobby: 'REQUIRE', extra: 'IGNORE' } },
      { criteria: { mbti: 'REQUIRE', zodiac: 'REQUIRE', personality: 'REQUIRE', hobby: 'REQUIRE' }, userId: 1 },
      { criteria: 'perfect' },
    ];
    for (const body of cases) {
      const res = await request(server()).post('/api/matching/draw').set(cookieHeader(cookie)).send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect(await ctx.prisma.matchDraw.count()).toBe(0);
  });

  it('扭蛋历史：时间倒序、过滤不可用目标、目标资料与关系实时、limit 校验与 clamp', async () => {
    const viewer = await createViewer();
    const c1 = await createCandidate(C1, '20230201', { nickname: '候选甲' });
    const c2 = await createCandidate(C1, '20230202', { nickname: '候选乙' });
    const cookie = userCookie(viewer.id);
    const base = new Date('2026-12-20T10:00:00.000Z').getTime();
    const viewerCompat: CompatibilityProfile = { mbti: 'INFP', zodiac: 'ARIES', personalityTags: ['慢热', '安静'], hobbies: ['音乐', '电影'] };
    const breakdown1 = computeCompatibility(viewerCompat, { mbti: 'ENTP', zodiac: 'ARIES', personalityTags: ['外向', '热情'], hobbies: ['音乐', '电影'] });
    // 3 条记录：c1(旧)、c2(中)、c1(新)
    for (const [index, targetId] of [c1.id, c2.id, c1.id].entries()) {
      await ctx.prisma.matchDraw.create({
        data: {
          userId: viewer.id,
          targetId,
          criteriaJson: JSON.stringify(EASY),
          breakdownJson: JSON.stringify(breakdown1),
          compatibility: breakdown1.total,
          createdAt: new Date(base + index * 60000),
        },
      });
    }
    const full = await request(server()).get('/api/matching/history').set(cookieHeader(cookie)).expect(200);
    expect(full.body.items).toHaveLength(3);
    expect(full.body.items.map((item: { target: { id: number } }) => item.target.id)).toEqual([c1.id, c2.id, c1.id]);
    expect(full.body.items[0].criteria).toEqual(EASY);
    expect(full.body.items[0].compatibility).toEqual(breakdown1);
    // limit=2 -> 最近 2 条
    const two = await request(server()).get('/api/matching/history?limit=2').set(cookieHeader(cookie)).expect(200);
    expect(two.body.items.map((item: { target: { id: number } }) => item.target.id)).toEqual([c1.id, c2.id]);
    // limit 越界 clamp：0 -> 1；999 -> 20（不报错）
    const zero = await request(server()).get('/api/matching/history?limit=0').set(cookieHeader(cookie)).expect(200);
    expect(zero.body.items).toHaveLength(1);
    const big = await request(server()).get('/api/matching/history?limit=999').set(cookieHeader(cookie)).expect(200);
    expect(big.body.items).toHaveLength(3);
    const bad = await request(server()).get('/api/matching/history?limit=abc').set(cookieHeader(cookie)).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');

    // 关系与资料实时：关注 c1 后，历史中的 c1 relationship 更新
    await ctx.prisma.follow.create({ data: { followerId: viewer.id, followingId: c1.id } });
    await ctx.prisma.profile.update({ where: { userId: c1.id }, data: { nickname: '候选甲改名' } });
    const afterFollow = await request(server()).get('/api/matching/history').set(cookieHeader(cookie)).expect(200);
    expect(afterFollow.body.items[0].target.relationship.isFollowing).toBe(true);
    expect(afterFollow.body.items[0].target.nickname).toBe('候选甲改名');
    // 禁用 c2 -> 其记录不展示；禁用 c1 -> 全部过滤为空
    await ctx.prisma.user.update({ where: { id: c2.id }, data: { status: 'DISABLED' } });
    const afterDisable = await request(server()).get('/api/matching/history').set(cookieHeader(cookie)).expect(200);
    expect(afterDisable.body.items.map((item: { target: { id: number } }) => item.target.id)).toEqual([c1.id, c1.id]);
    await ctx.prisma.user.update({ where: { id: c1.id }, data: { status: 'DISABLED' } });
    const empty = await request(server()).get('/api/matching/history').set(cookieHeader(cookie)).expect(200);
    expect(empty.body.items).toEqual([]);
    // 启用恢复可见
    await ctx.prisma.user.update({ where: { id: c1.id }, data: { status: 'ACTIVE' } });
    const restored = await request(server()).get('/api/matching/history').set(cookieHeader(cookie)).expect(200);
    expect(restored.body.items).toHaveLength(2);
  });
});
