import request from 'supertest';
import { ACHIEVEMENT_CARDS, buildPairKey, getDateKey } from '@meet/shared';
import { createTestApp, type TestApp } from './helpers/test-app';
import { cookieHeader, createSchool, createUser, makeFollow, makeMutual, resetDatabase, userCookie } from './helpers/fixtures';

const TZ = 'Asia/Shanghai';
const BASE_NOW = new Date('2026-12-25T04:00:00.000Z'); // 上海 2026-12-25 12:00

describe('每日打卡与共享成就（API 集成，可控时钟）', () => {
  let ctx: TestApp;
  let schoolId: number;
  let now = new Date(BASE_NOW.getTime());

  beforeAll(async () => {
    ctx = await createTestApp({ clock: () => new Date(now.getTime()) });
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    now = new Date(BASE_NOW.getTime());
    await resetDatabase(ctx.prisma);
    const school = await createSchool(ctx.prisma, 'QH', '青禾大学');
    schoolId = school.id;
  });

  const server = () => ctx.app.getHttpServer();

  async function freshWorld(): Promise<void> {
    await resetDatabase(ctx.prisma);
    const school = await createSchool(ctx.prisma, 'QH', '青禾大学');
    schoolId = school.id;
  }

  async function makeUser(studentNo: string, nickname: string) {
    const { user } = await createUser(ctx.prisma, { schoolId, studentNo, nickname });
    return user;
  }

  function send(cookie: string, peerId: number, text: string) {
    return request(server()).post('/api/chat/' + peerId + '/messages').set(cookieHeader(cookie)).send({ type: 'TEXT', text });
  }

  async function bothMessage(aCookie: string, bCookie: string, aId: number, bId: number, textA = '早呀', textB = '早呀～') {
    await send(aCookie, bId, textA).expect(201);
    await send(bCookie, aId, textB).expect(201);
  }

  async function seedCheckin(aId: number, bId: number, date: string, registeredById: number, createdAt: Date) {
    return ctx.prisma.checkin.create({
      data: {
        pairKey: buildPairKey(aId, bId),
        userAId: Math.min(aId, bId),
        userBId: Math.max(aId, bId),
        date,
        registeredById,
        createdAt,
      },
    });
  }

  async function seedAchievement(aId: number, bId: number, milestone: number, unlockedAt: Date) {
    return ctx.prisma.friendshipAchievement.create({
      data: {
        pairKey: buildPairKey(aId, bId),
        userAId: Math.min(aId, bId),
        userBId: Math.max(aId, bId),
        milestone,
        unlockedAt,
      },
    });
  }

  it('打卡资格与幂等：未互关 403、仅一方/无今日消息 409、双方今日发言后 201、重复登记 200 且不重复通知', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const c = await makeUser('20230301', '予安');
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    await makeMutual(ctx.prisma, a.id, b.id);

    // 非互关：POST 403 NOT_MUTUAL；GET pair 可读（mutual=false）
    const notMutual = await request(server()).post('/api/checkins/' + c.id).set(cookieHeader(aCookie)).expect(403);
    expect(notMutual.body.error.code).toBe('NOT_MUTUAL');
    const pairC = await request(server()).get('/api/checkins/pair/' + c.id).set(cookieHeader(aCookie)).expect(200);
    expect(pairC.body).toMatchObject({ mutual: false, bothMessagedToday: false, checkedInToday: false, checkedInBy: null, totalCheckins: 0, nextMilestone: { milestone: 3, title: '同频初遇', remaining: 3 }, unlockedMilestones: [] });

    // 双方均未发言 -> 409 CHECKIN_NOT_ELIGIBLE
    let res = await request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)).expect(409);
    expect(res.body.error.code).toBe('CHECKIN_NOT_ELIGIBLE');
    expect(await ctx.prisma.checkin.count()).toBe(0);
    // 仅 A 发言 -> 409
    await send(aCookie, b.id, '今天也要加油').expect(201);
    res = await request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)).expect(409);
    expect(res.body.error.code).toBe('CHECKIN_NOT_ELIGIBLE');
    const pairHalf = await request(server()).get('/api/checkins/pair/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect(pairHalf.body).toMatchObject({ mutual: true, bothMessagedToday: false, checkedInToday: false, totalCheckins: 0 });

    // B 也发言 -> 可登记
    await send(bCookie, a.id, '一起加油').expect(201);
    const pairReady = await request(server()).get('/api/checkins/pair/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect(pairReady.body).toMatchObject({ mutual: true, bothMessagedToday: true, checkedInToday: false, checkedInBy: null, totalCheckins: 0 });

    const first = await request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)).expect(201);
    expect(first.body).toMatchObject({
      alreadyCheckedIn: false,
      totalCheckins: 1,
      newlyUnlocked: [],
      pair: { mutual: true, bothMessagedToday: true, checkedInToday: true, checkedInBy: a.id, totalCheckins: 1, nextMilestone: { milestone: 3, title: '同频初遇', remaining: 2 }, unlockedMilestones: [] },
    });
    const rows = await ctx.prisma.checkin.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ pairKey: buildPairKey(a.id, b.id), userAId: Math.min(a.id, b.id), userBId: Math.max(a.id, b.id), date: '2026-12-25', registeredById: a.id });

    // 重复登记（B 再登记）：200 幂等，不重复写
    const second = await request(server()).post('/api/checkins/' + a.id).set(cookieHeader(bCookie)).expect(200);
    expect(second.body).toMatchObject({ alreadyCheckedIn: true, totalCheckins: 1, newlyUnlocked: [], pair: { checkedInToday: true, checkedInBy: a.id, totalCheckins: 1 } });
    expect(await ctx.prisma.checkin.count()).toBe(1);
    expect(await ctx.prisma.friendshipAchievement.count()).toBe(0);
    expect(await ctx.prisma.notification.count()).toBe(0);

    // 自己 / 不存在 / 禁用对端
    await request(server()).post('/api/checkins/' + a.id).set(cookieHeader(aCookie)).expect(400);
    await request(server()).get('/api/checkins/pair/' + a.id).set(cookieHeader(aCookie)).expect(400);
    await request(server()).post('/api/checkins/999999').set(cookieHeader(aCookie)).expect(404);
    await request(server()).get('/api/checkins/pair/999999').set(cookieHeader(aCookie)).expect(404);
    await ctx.prisma.user.update({ where: { id: b.id }, data: { status: 'DISABLED' } });
    await request(server()).get('/api/checkins/pair/' + b.id).set(cookieHeader(aCookie)).expect(404);
    await request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)).expect(404);
    await request(server()).get('/api/checkins/friends').expect(401);
  });

  it('里程碑 3：累计 2 次 + 今日打卡解锁「同频初遇」，共享成就、伙伴通知与下一门槛', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    await makeMutual(ctx.prisma, a.id, b.id);
    await seedCheckin(a.id, b.id, '2026-12-23', a.id, new Date('2026-12-23T04:00:00Z'));
    await seedCheckin(a.id, b.id, '2026-12-24', b.id, new Date('2026-12-24T04:00:00Z'));
    await bothMessage(aCookie, bCookie, a.id, b.id);

    const res = await request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)).expect(201);
    expect(res.body.alreadyCheckedIn).toBe(false);
    expect(res.body.totalCheckins).toBe(3);
    expect(res.body.newlyUnlocked).toHaveLength(1);
    const card = res.body.newlyUnlocked[0];
    const cardDef = ACHIEVEMENT_CARDS[0];
    expect(card).toMatchObject({
      key: 'first-meet',
      threshold: 3,
      title: '同频初遇',
      subtitle: '故事刚刚冒泡',
      description: cardDef.description,
      accent: 'coral',
      unlocked: true,
      unlockedAt: now.toISOString(),
    });
    expect(card.partners).toEqual([{ id: b.id, nickname: '一诺', avatarUrl: null, pairKey: buildPairKey(a.id, b.id), unlockedAt: now.toISOString() }]);
    expect(res.body.pair).toMatchObject({
      mutual: true,
      bothMessagedToday: true,
      checkedInToday: true,
      checkedInBy: a.id,
      totalCheckins: 3,
      nextMilestone: { milestone: 7, title: '默契冒泡', remaining: 4 },
      unlockedMilestones: [3],
    });

    // 共享成就：双方成就墙均显示已解锁与对方
    const aCards = await request(server()).get('/api/achievements').set(cookieHeader(aCookie)).expect(200);
    expect(aCards.body.cards.map((item: { threshold: number }) => item.threshold)).toEqual([3, 7, 15, 30]);
    expect(aCards.body.cards[0].unlocked).toBe(true);
    expect(aCards.body.cards[0].partners).toEqual([{ id: b.id, nickname: '一诺', avatarUrl: null, pairKey: buildPairKey(a.id, b.id), unlockedAt: now.toISOString() }]);
    expect(aCards.body.cards[1]).toMatchObject({ unlocked: false, unlockedAt: null, partners: [] });
    const bCards = await request(server()).get('/api/achievements').set(cookieHeader(bCookie)).expect(200);
    expect(bCards.body.cards[0].unlocked).toBe(true);
    expect(bCards.body.cards[0].partners).toEqual([{ id: a.id, nickname: '小满', avatarUrl: null, pairKey: buildPairKey(a.id, b.id), unlockedAt: now.toISOString() }]);

    // 伙伴 B 收到 ACHIEVEMENT 通知（actor=登记人 A），登记人 A 不收到
    const bNotes = await request(server()).get('/api/notifications').set(cookieHeader(bCookie)).expect(200);
    expect(bNotes.body.unreadCount).toBe(1);
    expect(bNotes.body.items).toHaveLength(1);
    expect(bNotes.body.items[0]).toMatchObject({
      type: 'ACHIEVEMENT',
      actor: { id: a.id, nickname: '小满' },
      postId: null,
      commentId: null,
      message: '你们解锁了成就卡片「同频初遇」',
      link: '/friends?tab=achievements',
    });
    const aNotes = await request(server()).get('/api/notifications').set(cookieHeader(aCookie)).expect(200);
    expect(aNotes.body.items).toHaveLength(0);

    // 再次登记幂等，不重复解锁 / 通知
    const again = await request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect(again.body).toMatchObject({ alreadyCheckedIn: true, totalCheckins: 3, newlyUnlocked: [] });
    expect(await ctx.prisma.friendshipAchievement.count()).toBe(1);
    expect(await ctx.prisma.notification.count()).toBe(1);
    void b;
  });

  it('里程碑 7：一次解锁多张（3 与 7）时各写一条通知；已解锁的 3 不重复通知', async () => {
    // 场景一：无任何成就记录、累计 6 次 -> 今日第 7 次一次解锁 3 与 7
    let a = await makeUser('20230101', '小满');
    let b = await makeUser('20230201', '一诺');
    let aCookie = userCookie(a.id);
    let bCookie = userCookie(b.id);
    await makeMutual(ctx.prisma, a.id, b.id);
    for (const date of ['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']) {
      await seedCheckin(a.id, b.id, date, a.id, new Date(date + 'T04:00:00Z'));
    }
    await bothMessage(aCookie, bCookie, a.id, b.id);
    let res = await request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)).expect(201);
    expect(res.body.totalCheckins).toBe(7);
    expect(res.body.newlyUnlocked.map((card: { key: string }) => card.key)).toEqual(['first-meet', 'tacit-bubble']);
    expect(res.body.pair.unlockedMilestones).toEqual([3, 7]);
    expect(res.body.pair.nextMilestone).toEqual({ milestone: 15, title: '心动气泡', remaining: 8 });
    let notes = await request(server()).get('/api/notifications').set(cookieHeader(bCookie)).expect(200);
    expect(notes.body.unreadCount).toBe(2);
    expect(notes.body.items.map((item: { message: string }) => item.message).sort()).toEqual(['你们解锁了成就卡片「同频初遇」', '你们解锁了成就卡片「默契冒泡」'].sort());
    expect(await ctx.prisma.friendshipAchievement.count()).toBe(2);

    // 场景二：已存在 3 的成就，累计 6 次 -> 今日第 7 次只解锁 7（上一里程碑不重复、不重复通知）
    await freshWorld();
    a = await makeUser('20230101', '小满');
    b = await makeUser('20230201', '一诺');
    aCookie = userCookie(a.id);
    bCookie = userCookie(b.id);
    await makeMutual(ctx.prisma, a.id, b.id);
    for (const date of ['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']) {
      await seedCheckin(a.id, b.id, date, a.id, new Date(date + 'T04:00:00Z'));
    }
    await seedAchievement(a.id, b.id, 3, new Date('2026-12-21T04:00:00Z'));
    await bothMessage(aCookie, bCookie, a.id, b.id);
    res = await request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)).expect(201);
    expect(res.body.newlyUnlocked.map((card: { key: string }) => card.key)).toEqual(['tacit-bubble']);
    expect(res.body.pair.unlockedMilestones).toEqual([3, 7]);
    notes = await request(server()).get('/api/notifications').set(cookieHeader(bCookie)).expect(200);
    expect(notes.body.items).toHaveLength(1);
    expect(notes.body.items[0].message).toBe('你们解锁了成就卡片「默契冒泡」');
    expect(await ctx.prisma.friendshipAchievement.count()).toBe(2);
  });

  it('里程碑 15 与 30：解锁对应卡片，30 后 nextMilestone 为 null', async () => {
    // 15：预置 14 次 + 成就 3、7
    let a = await makeUser('20230101', '小满');
    let b = await makeUser('20230201', '一诺');
    let aCookie = userCookie(a.id);
    let bCookie = userCookie(b.id);
    await makeMutual(ctx.prisma, a.id, b.id);
    for (let i = 0; i < 14; i += 1) {
      await seedCheckin(a.id, b.id, '2026-12-' + String(i + 1).padStart(2, '0'), a.id, new Date('2026-12-01T04:00:00Z'));
    }
    await seedAchievement(a.id, b.id, 3, new Date('2026-12-03T04:00:00Z'));
    await seedAchievement(a.id, b.id, 7, new Date('2026-12-07T04:00:00Z'));
    await bothMessage(aCookie, bCookie, a.id, b.id);
    let res = await request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)).expect(201);
    expect(res.body.totalCheckins).toBe(15);
    expect(res.body.newlyUnlocked.map((card: { key: string }) => card.key)).toEqual(['heartbeat-bubble']);
    expect(res.body.pair.nextMilestone).toEqual({ milestone: 30, title: '长伴星球', remaining: 15 });
    expect(res.body.pair.unlockedMilestones).toEqual([3, 7, 15]);
    expect(await ctx.prisma.notification.count({ where: { userId: b.id } })).toBe(1);

    // 30：预置 29 次 + 成就 3、7、15
    await freshWorld();
    a = await makeUser('20230101', '小满');
    b = await makeUser('20230201', '一诺');
    aCookie = userCookie(a.id);
    bCookie = userCookie(b.id);
    await makeMutual(ctx.prisma, a.id, b.id);
    for (let i = 0; i < 29; i += 1) {
      await seedCheckin(a.id, b.id, '2026-11-' + String(i + 1).padStart(2, '0'), a.id, new Date('2026-11-01T04:00:00Z'));
    }
    await seedAchievement(a.id, b.id, 3, new Date('2026-11-03T04:00:00Z'));
    await seedAchievement(a.id, b.id, 7, new Date('2026-11-07T04:00:00Z'));
    await seedAchievement(a.id, b.id, 15, new Date('2026-11-15T04:00:00Z'));
    await bothMessage(aCookie, bCookie, a.id, b.id);
    res = await request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)).expect(201);
    expect(res.body.totalCheckins).toBe(30);
    expect(res.body.newlyUnlocked.map((card: { key: string }) => card.key)).toEqual(['together-planet']);
    expect(res.body.newlyUnlocked[0]).toMatchObject({ threshold: 30, title: '长伴星球', accent: 'lilac', unlocked: true });
    expect(res.body.pair.nextMilestone).toBeNull();
    expect(res.body.pair.unlockedMilestones).toEqual([3, 7, 15, 30]);
  });

  it('成就墙聚合：多搭子合并、unlockedAt 取最早、partners 按解锁时间升序；不涉及自己的 pair 不计入', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const c = await makeUser('20230301', '予安');
    // A-B：3 (12-10)、7 (12-15)；A-C：3 (12-12)、15 (12-20)；B-C：3 (12-18)（不含 A）
    await seedAchievement(a.id, b.id, 3, new Date('2026-12-10T10:00:00Z'));
    await seedAchievement(a.id, b.id, 7, new Date('2026-12-15T10:00:00Z'));
    await seedAchievement(a.id, c.id, 3, new Date('2026-12-12T10:00:00Z'));
    await seedAchievement(a.id, c.id, 15, new Date('2026-12-20T10:00:00Z'));
    await seedAchievement(b.id, c.id, 3, new Date('2026-12-18T10:00:00Z'));

    const aCards = await request(server()).get('/api/achievements').set(cookieHeader(userCookie(a.id))).expect(200);
    const cards = aCards.body.cards;
    expect(cards.map((card: { threshold: number }) => card.threshold)).toEqual([3, 7, 15, 30]);
    expect(cards.map((card: { key: string }) => card.key)).toEqual(['first-meet', 'tacit-bubble', 'heartbeat-bubble', 'together-planet']);
    // first-meet：最早 12-10（B），partners [B, C]
    expect(cards[0]).toMatchObject({ unlocked: true, unlockedAt: '2026-12-10T10:00:00.000Z' });
    expect(cards[0].partners.map((p: { id: number; unlockedAt: string }) => [p.id, p.unlockedAt])).toEqual([
      [b.id, '2026-12-10T10:00:00.000Z'],
      [c.id, '2026-12-12T10:00:00.000Z'],
    ]);
    expect(cards[0].partners.map((p: { pairKey: string }) => p.pairKey)).toEqual([buildPairKey(a.id, b.id), buildPairKey(a.id, c.id)]);
    expect(cards[0].partners[0]).toMatchObject({ nickname: '一诺', avatarUrl: null });
    // tacit-bubble：仅 A-B 的 7
    expect(cards[1]).toMatchObject({ unlocked: true, unlockedAt: '2026-12-15T10:00:00.000Z' });
    expect(cards[1].partners.map((p: { id: number }) => p.id)).toEqual([b.id]);
    // heartbeat-bubble：仅 A-C 的 15
    expect(cards[2]).toMatchObject({ unlocked: true, unlockedAt: '2026-12-20T10:00:00.000Z' });
    expect(cards[2].partners.map((p: { id: number }) => p.id)).toEqual([c.id]);
    // together-planet：未解锁
    expect(cards[3]).toMatchObject({ unlocked: false, unlockedAt: null, partners: [] });
    expect(cards[3]).toMatchObject({ key: 'together-planet', threshold: 30, title: '长伴星球', accent: 'lilac' });

    // B 的成就墙：first-meet 最早 12-10（A），partners [A(12-10), C(12-18)]；没有 15
    const bCards = await request(server()).get('/api/achievements').set(cookieHeader(userCookie(b.id))).expect(200);
    expect(bCards.body.cards[0]).toMatchObject({ unlocked: true, unlockedAt: '2026-12-10T10:00:00.000Z' });
    expect(bCards.body.cards[0].partners.map((p: { id: number }) => p.id)).toEqual([a.id, c.id]);
    expect(bCards.body.cards[1].partners.map((p: { id: number }) => p.id)).toEqual([a.id]);
    expect(bCards.body.cards[2]).toMatchObject({ unlocked: false, unlockedAt: null, partners: [] });

    // C 的成就墙：first-meet 最早 12-12（A），partners [A, B]；heartbeat-bubble 解锁（A）
    const cCards = await request(server()).get('/api/achievements').set(cookieHeader(userCookie(c.id))).expect(200);
    expect(cCards.body.cards[0]).toMatchObject({ unlocked: true, unlockedAt: '2026-12-12T10:00:00.000Z' });
    expect(cCards.body.cards[0].partners.map((p: { id: number }) => p.id)).toEqual([a.id, b.id]);
    expect(cCards.body.cards[2]).toMatchObject({ unlocked: true, unlockedAt: '2026-12-20T10:00:00.000Z' });
    expect(cCards.body.cards[2].partners.map((p: { id: number }) => p.id)).toEqual([a.id]);
  });

  it('跨日边界：23:59 消息归前一日、00:01 归次日；当日资格与日期键按 APP_TIMEZONE', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    await makeMutual(ctx.prisma, a.id, b.id);

    // 上海 12-24 23:59
    now = new Date('2026-12-24T15:59:00.000Z');
    await bothMessage(aCookie, bCookie, a.id, b.id);
    let pair = await request(server()).get('/api/checkins/pair/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect(pair.body).toMatchObject({ bothMessagedToday: true, checkedInToday: false, totalCheckins: 0 });
    const first = await request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)).expect(201);
    expect(first.body.totalCheckins).toBe(1);
    let rows = await ctx.prisma.checkin.findMany({ orderBy: { id: 'asc' } });
    expect(rows.map((row) => row.date)).toEqual(['2026-12-24']);

    // 跨过 00:00 -> 上海 12-25 00:00:30；昨日消息不算今日
    now = new Date('2026-12-24T16:00:30.000Z');
    expect(getDateKey(now, TZ)).toBe('2026-12-25');
    pair = await request(server()).get('/api/checkins/pair/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect(pair.body).toMatchObject({ mutual: true, bothMessagedToday: false, checkedInToday: false, checkedInBy: null, totalCheckins: 1 });
    const notEligible = await request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)).expect(409);
    expect(notEligible.body.error.code).toBe('CHECKIN_NOT_ELIGIBLE');

    // 00:01 以后双方重新发言 -> 可登记新一天
    now = new Date('2026-12-24T16:01:00.000Z');
    await bothMessage(aCookie, bCookie, a.id, b.id, '新的一天', '早上好');
    const second = await request(server()).post('/api/checkins/' + a.id).set(cookieHeader(bCookie)).expect(201);
    expect(second.body.totalCheckins).toBe(2);
    expect(second.body.pair).toMatchObject({ bothMessagedToday: true, checkedInToday: true, checkedInBy: b.id, totalCheckins: 2 });
    rows = await ctx.prisma.checkin.findMany({ orderBy: { id: 'asc' } });
    expect(rows.map((row) => row.date)).toEqual(['2026-12-24', '2026-12-25']);

    // 回到 23:59:59（12-24）时，12-24 仍是已打卡、双方发言；12-25 的记录不影响
    now = new Date('2026-12-24T15:59:59.000Z');
    const back = await request(server()).get('/api/checkins/pair/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect(back.body).toMatchObject({ bothMessagedToday: true, checkedInToday: true, checkedInBy: a.id, totalCheckins: 2 });
  });

  it('好友打卡列表：互关好友今日状态与进度、按互关时间倒序、排除禁用与非互关；取关后不可登记但历史保留', async () => {
    now = new Date('2026-12-25T04:00:00.000Z');
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const c = await makeUser('20230301', '予安');
    const d = await makeUser('20230401', '已禁用');
    const e = await makeUser('20230501', '单向关注');
    const f = await makeUser('20230601', '新搭子');
    const aCookie = userCookie(a.id);
    // 互关时间：B 12-20、C 12-21、D 12-22（后禁用）、F 12-23；A->E 单向
    await makeMutual(ctx.prisma, a.id, b.id, new Date('2026-12-20T10:00:00.000Z'));
    await makeMutual(ctx.prisma, a.id, c.id, new Date('2026-12-21T10:00:00.000Z'));
    await makeMutual(ctx.prisma, a.id, d.id, new Date('2026-12-22T10:00:00.000Z'));
    await makeMutual(ctx.prisma, a.id, f.id, new Date('2026-12-23T10:00:00.000Z'));
    await makeFollow(ctx.prisma, a.id, e.id, new Date('2026-12-24T10:00:00.000Z'));
    await ctx.prisma.user.update({ where: { id: d.id }, data: { status: 'DISABLED' } });
    // 历史：B 2 次（旧），C 0 次；B 今天双方互聊并登记；C 仅 A 发言
    await seedCheckin(a.id, b.id, '2026-12-23', a.id, new Date('2026-12-23T04:00:00Z'));
    await seedCheckin(a.id, b.id, '2026-12-24', b.id, new Date('2026-12-24T04:00:00Z'));
    await bothMessage(aCookie, userCookie(b.id), a.id, b.id);
    await request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)).expect(201);
    await send(aCookie, c.id, '在吗').expect(201);
    await send(userCookie(f.id), a.id, '嗨').expect(201);

    const friends = await request(server()).get('/api/checkins/friends').set(cookieHeader(aCookie)).expect(200);
    // 顺序：F(12-23) > C(12-21) > B(12-20)；D 禁用排除；E 非互关排除
    expect(friends.body.items.map((item: { user: { id: number } }) => item.user.id)).toEqual([f.id, c.id, b.id]);
    const [itemF, itemC, itemB] = friends.body.items;
    // makeMutual 的第二条关注晚 1 秒 -> mutualSince 取较晚者
    expect(itemB).toMatchObject({
      mutualSince: new Date('2026-12-20T10:00:01.000Z').toISOString(),
      totalCheckins: 3,
      today: { bothMessagedToday: true, checkedInToday: true, checkedInBy: a.id },
      nextMilestone: { milestone: 7, title: '默契冒泡', remaining: 4 },
      unlockedMilestones: [3],
    });
    expect(itemB.user).toMatchObject({ id: b.id, nickname: '一诺' });
    expect(itemB.user.relationship).toEqual({ isSelf: false, isFollowing: true, isFollowedBy: true, isMutual: true });
    expect(itemC).toMatchObject({ totalCheckins: 0, today: { bothMessagedToday: false, checkedInToday: false, checkedInBy: null }, nextMilestone: { milestone: 3, title: '同频初遇', remaining: 3 }, unlockedMilestones: [] });
    expect(itemF).toMatchObject({ totalCheckins: 0, today: { bothMessagedToday: false, checkedInToday: false, checkedInBy: null } });

    // 取关 C：好友列表移除 C；仍可读历史进度（mutual=false），不能登记
    await request(server()).delete('/api/follows/' + c.id).set(cookieHeader(aCookie)).expect(200);
    const friendsAfter = await request(server()).get('/api/checkins/friends').set(cookieHeader(aCookie)).expect(200);
    expect(friendsAfter.body.items.map((item: { user: { id: number } }) => item.user.id)).toEqual([f.id, b.id]);
    const cPair = await request(server()).get('/api/checkins/pair/' + c.id).set(cookieHeader(aCookie)).expect(200);
    expect(cPair.body).toMatchObject({ mutual: false, bothMessagedToday: false, checkedInToday: false, checkedInBy: null, totalCheckins: 0 });
    const cPost = await request(server()).post('/api/checkins/' + c.id).set(cookieHeader(aCookie)).expect(403);
    expect(cPost.body.error.code).toBe('NOT_MUTUAL');

    // 取关 B 后：历史打卡与成就保留，不能登记；重新互关后可继续累计
    await request(server()).delete('/api/follows/' + b.id).set(cookieHeader(aCookie)).expect(200);
    const bPair = await request(server()).get('/api/checkins/pair/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect(bPair.body).toMatchObject({ mutual: false, totalCheckins: 3, unlockedMilestones: [3], checkedInToday: true, checkedInBy: a.id, nextMilestone: { milestone: 7, title: '默契冒泡', remaining: 4 } });
    await request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)).expect(403);
    const bCards = await request(server()).get('/api/achievements').set(cookieHeader(userCookie(b.id))).expect(200);
    expect(bCards.body.cards[0].unlocked).toBe(true);
    // A 重新关注 B -> 互关恢复；今天双方已发言（既有消息），可登记当日（幂等已登记）或次日继续
    await request(server()).post('/api/follows/' + b.id).set(cookieHeader(aCookie)).expect(200);
    const restored = await request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect(restored.body).toMatchObject({ alreadyCheckedIn: true, totalCheckins: 3 });
  });

  it('并发重复登记：唯一约束兜底，只写 1 条打卡、只解锁 1 次、只通知 1 次', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    await makeMutual(ctx.prisma, a.id, b.id);
    // 历史 2 次 + 今日双方发言 -> 并发两次登记应恰好解锁 3 一次
    await seedCheckin(a.id, b.id, '2026-12-23', a.id, new Date('2026-12-23T04:00:00Z'));
    await seedCheckin(a.id, b.id, '2026-12-24', a.id, new Date('2026-12-24T04:00:00Z'));
    await bothMessage(aCookie, bCookie, a.id, b.id);
    const [r1, r2] = await Promise.all([
      request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)),
      request(server()).post('/api/checkins/' + b.id).set(cookieHeader(aCookie)),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 201]);
    const created = [r1, r2].find((res) => res.status === 201);
    const idempotent = [r1, r2].find((res) => res.status === 200);
    expect(created?.body.newlyUnlocked.map((card: { key: string }) => card.key)).toEqual(['first-meet']);
    expect(created?.body.alreadyCheckedIn).toBe(false);
    expect(created?.body.totalCheckins).toBe(3);
    expect(idempotent?.body.alreadyCheckedIn).toBe(true);
    expect(idempotent?.body.newlyUnlocked).toEqual([]);
    expect(idempotent?.body.totalCheckins).toBe(3);
    expect(await ctx.prisma.checkin.count()).toBe(3);
    expect(await ctx.prisma.friendshipAchievement.count()).toBe(1);
    expect(await ctx.prisma.notification.count({ where: { userId: b.id, type: 'ACHIEVEMENT' } })).toBe(1);
  });
});
