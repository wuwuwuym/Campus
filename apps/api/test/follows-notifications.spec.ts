import request from 'supertest';
import { buildPairKey, type MatchCriteria } from '@meet/shared';
import { createTestApp, type TestApp } from './helpers/test-app';
import { cookieHeader, createSchool, createUser, makeFollow, resetDatabase, userCookie } from './helpers/fixtures';

describe('关注、互关、列表与通知（API 集成）', () => {
  let ctx: TestApp;
  let schoolId: number;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    const school = await createSchool(ctx.prisma, 'QH', '青禾大学');
    schoolId = school.id;
  });

  const server = () => ctx.app.getHttpServer();

  async function makeUser(studentNo: string, nickname: string, options: Parameters<typeof createUser>[1] extends infer T ? Partial<T> : never = {}) {
    const { user } = await createUser(ctx.prisma, { schoolId, studentNo, nickname, ...options });
    return user;
  }

  it('关注：新关注写入 + FOLLOW 通知与 link；重复关注幂等且不重复通知；不通知自己', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const c = await makeUser('20230301', '予安');
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);

    const res = await request(server()).post('/api/follows/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect(res.body).toEqual({ isFollowing: true, isFollowedBy: false, isMutual: false });
    expect(await ctx.prisma.follow.count()).toBe(1);

    // B 收到 FOLLOW 通知（actor=A，link=/profile/{A}，未读）；A 无通知
    const bNotes = await request(server()).get('/api/notifications').set(cookieHeader(bCookie)).expect(200);
    expect(bNotes.body.unreadCount).toBe(1);
    expect(bNotes.body.items).toHaveLength(1);
    expect(bNotes.body.items[0]).toMatchObject({
      type: 'FOLLOW',
      actor: { id: a.id, nickname: '小满', avatarUrl: null },
      postId: null,
      commentId: null,
      message: null,
      link: '/profile/' + a.id,
      readAt: null,
    });
    const aNotes = await request(server()).get('/api/notifications').set(cookieHeader(aCookie)).expect(200);
    expect(aNotes.body.items).toHaveLength(0);
    expect(aNotes.body.unreadCount).toBe(0);

    // 幂等重复关注：不新增 follow / 通知
    const again = await request(server()).post('/api/follows/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect(again.body).toEqual({ isFollowing: true, isFollowedBy: false, isMutual: false });
    expect(await ctx.prisma.follow.count()).toBe(1);
    expect(await ctx.prisma.notification.count({ where: { userId: b.id } })).toBe(1);
    expect((await request(server()).get('/api/notifications/unread-count').set(cookieHeader(bCookie)).expect(200)).body).toEqual({ unreadCount: 1 });

    // 自己关注自己 -> 400；不产生记录与通知
    const self = await request(server()).post('/api/follows/' + a.id).set(cookieHeader(aCookie)).expect(400);
    expect(self.body.error.code).toBe('VALIDATION_ERROR');
    // 目标不存在 / 被禁用 / 未完善 -> 404
    const disabled = await makeUser('20230401', '禁用同学', { status: 'DISABLED' });
    const incomplete = await createUser(ctx.prisma, { schoolId, studentNo: '20230501', withProfile: false, onboardingCompleted: false });
    for (const id of [999999, disabled.id, incomplete.user.id]) {
      const nf = await request(server()).post('/api/follows/' + id).set(cookieHeader(aCookie)).expect(404);
      expect(nf.body.error.code).toBe('NOT_FOUND');
    }
    void c;
  });

  it('互关：形成时通知类型为 MUTUAL_FOLLOW 且 link 指向回关者；双方关系一致', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    await request(server()).post('/api/follows/' + b.id).set(cookieHeader(aCookie)).expect(200);
    const back = await request(server()).post('/api/follows/' + a.id).set(cookieHeader(bCookie)).expect(200);
    expect(back.body).toEqual({ isFollowing: true, isFollowedBy: true, isMutual: true });

    // A 收到来自 B 的 MUTUAL_FOLLOW
    const aNotes = await request(server()).get('/api/notifications').set(cookieHeader(aCookie)).expect(200);
    expect(aNotes.body.items.map((item: { type: string }) => item.type)).toEqual(['MUTUAL_FOLLOW']);
    expect(aNotes.body.items[0].link).toBe('/profile/' + b.id);
    expect(aNotes.body.items[0].actor.id).toBe(b.id);
    // B 只保留之前的 FOLLOW
    const bNotes = await request(server()).get('/api/notifications').set(cookieHeader(bCookie)).expect(200);
    expect(bNotes.body.items.map((item: { type: string }) => item.type)).toEqual(['FOLLOW']);
    expect(bNotes.body.items[0].link).toBe('/profile/' + a.id);
    // 互相再关注幂等：不新增通知
    await request(server()).post('/api/follows/' + a.id).set(cookieHeader(bCookie)).expect(200);
    expect(await ctx.prisma.notification.count()).toBe(2);
    // 公开资料关系实时
    const profile = await request(server()).get('/api/users/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect(profile.body.relationship).toEqual({ isSelf: false, isFollowing: true, isFollowedBy: true, isMutual: true });
  });

  it('列表：搭子 / 关注 / 粉丝按关系时间倒序，过滤禁用与未完善用户，统计实时', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const c = await makeUser('20230301', '予安');
    const d = await makeUser('20230401', '已禁用', { status: 'DISABLED' });
    const e = await createUser(ctx.prisma, { schoolId, studentNo: '20230501', withProfile: false, onboardingCompleted: false });
    const f = await makeUser('20230601', '路人');
    const base = new Date('2026-12-20T10:00:00.000Z').getTime();
    // A -> B (10:00), A -> C (10:10), A -> D (10:20, 禁用), A -> E (10:30, 未完善), A -> F (10:40)
    await makeFollow(ctx.prisma, a.id, b.id, new Date(base));
    await makeFollow(ctx.prisma, a.id, c.id, new Date(base + 10 * 60000));
    await makeFollow(ctx.prisma, a.id, d.id, new Date(base + 20 * 60000));
    await makeFollow(ctx.prisma, a.id, e.user.id, new Date(base + 30 * 60000));
    await makeFollow(ctx.prisma, a.id, f.id, new Date(base + 40 * 60000));
    // C -> A (10:15) 互关；F -> A (10:50) 互关；D -> A 禁用；B 不回关
    await makeFollow(ctx.prisma, c.id, a.id, new Date(base + 15 * 60000));
    await makeFollow(ctx.prisma, f.id, a.id, new Date(base + 50 * 60000));
    await makeFollow(ctx.prisma, d.id, a.id, new Date(base + 25 * 60000));
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);

    // 关注列表：F(10:40), C(10:10), B(10:00)；排除 D/E
    const following = await request(server()).get('/api/follows/following').set(cookieHeader(aCookie)).expect(200);
    expect(following.body.items.map((item: { user: { id: number } }) => item.user.id)).toEqual([f.id, c.id, b.id]);
    const fItem = following.body.items[0];
    expect(fItem.since).toBe(new Date(base + 40 * 60000).toISOString());
    expect(fItem.user.relationship).toEqual({ isSelf: false, isFollowing: true, isFollowedBy: true, isMutual: true });
    expect(fItem.user.nickname).toBe('路人');
    // F 关注 A 且被 A 关注 -> 关注 1、粉丝 1、搭子 1
    expect(fItem.user.stats).toEqual({ followingCount: 1, followerCount: 1, mutualCount: 1 });
    const bItem = following.body.items[2];
    expect(bItem.user.relationship).toEqual({ isSelf: false, isFollowing: true, isFollowedBy: false, isMutual: false });

    // 粉丝列表：F(10:50), C(10:15)；排除 D
    const followers = await request(server()).get('/api/follows/followers').set(cookieHeader(aCookie)).expect(200);
    expect(followers.body.items.map((item: { user: { id: number } }) => item.user.id)).toEqual([f.id, c.id]);
    expect(followers.body.items[0].since).toBe(new Date(base + 50 * 60000).toISOString());
    expect(followers.body.items[0].user.relationship).toEqual({ isSelf: false, isFollowing: true, isFollowedBy: true, isMutual: true });
    // B 的粉丝列表：只有 A；B 未回关 A -> relationship.isFollowing=false、isFollowedBy=true
    const bFollowers = await request(server()).get('/api/follows/followers').set(cookieHeader(bCookie)).expect(200);
    expect(bFollowers.body.items.map((item: { user: { id: number } }) => item.user.id)).toEqual([a.id]);
    expect(bFollowers.body.items[0].since).toBe(new Date(base).toISOString());
    expect(bFollowers.body.items[0].user.relationship).toEqual({ isSelf: false, isFollowing: false, isFollowedBy: true, isMutual: false });
    // C 的粉丝列表：只有 A；A 与 C 互关 -> isFollowing=true、isFollowedBy=true、isMutual=true
    const cFollowers = await request(server()).get('/api/follows/followers').set(cookieHeader(userCookie(c.id))).expect(200);
    expect(cFollowers.body.items.map((item: { user: { id: number } }) => item.user.id)).toEqual([a.id]);
    expect(cFollowers.body.items[0].user.relationship).toEqual({ isSelf: false, isFollowing: true, isFollowedBy: true, isMutual: true });

    // 搭子（互关）：F、C，按互关时间（较晚的 Follow.createdAt）倒序：F 10:50 > C 10:15
    const friends = await request(server()).get('/api/follows/friends').set(cookieHeader(aCookie)).expect(200);
    expect(friends.body.items.map((item: { user: { id: number } }) => item.user.id)).toEqual([f.id, c.id]);
    const fFriend = friends.body.items[0];
    expect(fFriend.since).toBe(new Date(base + 50 * 60000).toISOString());
    expect(fFriend.user.relationship).toEqual({ isSelf: false, isFollowing: true, isFollowedBy: true, isMutual: true });
    const cFriend = friends.body.items[1];
    expect(cFriend.since).toBe(new Date(base + 15 * 60000).toISOString());

    // A 的统计：关注 3（B,C,F），粉丝 2（C,F），搭子 2
    const me = await request(server()).get('/api/users/me').set(cookieHeader(aCookie)).expect(200);
    expect(me.body.stats).toEqual({ followingCount: 3, followerCount: 2, mutualCount: 2 });
    const profileB = await request(server()).get('/api/users/' + b.id).set(cookieHeader(bCookie)).expect(200);
    // B 的粉丝：A；关注：无；搭子：无
    expect(profileB.body.stats).toEqual({ followingCount: 0, followerCount: 1, mutualCount: 0 });
  });

  it('取关：幂等、清理目标未读 FOLLOW/MUTUAL_FOLLOW（已读保留）、互关解除', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);

    // 取关未关注的人：幂等成功
    const noop = await request(server()).delete('/api/follows/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect(noop.body).toEqual({ isFollowing: false, isFollowedBy: false, isMutual: false });
    // 取关自己 -> 400；不存在目标 -> 404
    await request(server()).delete('/api/follows/' + a.id).set(cookieHeader(aCookie)).expect(400);
    await request(server()).delete('/api/follows/999999').set(cookieHeader(aCookie)).expect(404);

    // A 关注 B -> B 未读 1；再互关 -> A 未读 MUTUAL_FOLLOW
    await request(server()).post('/api/follows/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect((await request(server()).get('/api/notifications/unread-count').set(cookieHeader(bCookie))).body.unreadCount).toBe(1);
    await request(server()).post('/api/follows/' + a.id).set(cookieHeader(bCookie)).expect(200);
    expect((await request(server()).get('/api/notifications/unread-count').set(cookieHeader(aCookie))).body.unreadCount).toBe(1);

    // B 取关 A：删除 B->A；清理 A 未读的来自 B 的 MUTUAL_FOLLOW；返回 { isFollowing:false, isFollowedBy:true, isMutual:false }
    const unfollow = await request(server()).delete('/api/follows/' + a.id).set(cookieHeader(bCookie)).expect(200);
    expect(unfollow.body).toEqual({ isFollowing: false, isFollowedBy: true, isMutual: false });
    const aNotes = await request(server()).get('/api/notifications').set(cookieHeader(aCookie)).expect(200);
    expect(aNotes.body.unreadCount).toBe(0);
    expect(aNotes.body.items).toHaveLength(0);
    // B 的 FOLLOW 通知（来自 A）未受影响（取关只清理目标 A 的未读）
    expect((await request(server()).get('/api/notifications/unread-count').set(cookieHeader(bCookie))).body.unreadCount).toBe(1);
    // 关系状态：A 仍关注 B，但非互关
    const rel = await request(server()).get('/api/users/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect(rel.body.relationship).toEqual({ isSelf: false, isFollowing: true, isFollowedBy: false, isMutual: false });
    // 再取关 A? A 取关 B：清理 B 未读的来自 A 的 FOLLOW
    const unfollow2 = await request(server()).delete('/api/follows/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect(unfollow2.body).toEqual({ isFollowing: false, isFollowedBy: false, isMutual: false });
    expect((await request(server()).get('/api/notifications/unread-count').set(cookieHeader(bCookie))).body.unreadCount).toBe(0);
    expect(await ctx.prisma.notification.count()).toBe(0);

    // 已读通知在取关后保留为历史记录
    await request(server()).post('/api/follows/' + b.id).set(cookieHeader(aCookie)).expect(200);
    const bList = await request(server()).get('/api/notifications').set(cookieHeader(bCookie)).expect(200);
    const noteId = bList.body.items[0].id;
    await request(server()).post('/api/notifications/' + noteId + '/read').set(cookieHeader(bCookie)).expect(200);
    await request(server()).delete('/api/follows/' + b.id).set(cookieHeader(aCookie)).expect(200);
    expect(await ctx.prisma.notification.count()).toBe(1);
    const after = await request(server()).get('/api/notifications?unreadOnly=true').set(cookieHeader(bCookie)).expect(200);
    expect(after.body.items).toHaveLength(0);
    expect(after.body.unreadCount).toBe(0);
  });

  it('通知列表：link 规则、actor 置空（禁用）、分页游标、unreadOnly 与 unreadCount', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const aCookie = userCookie(a.id);
    const base = new Date('2026-12-20T10:00:00.000Z').getTime();
    // 造 6 条通知（A 接收）：FOLLOW, ACHIEVEMENT, LIKE, COMMENT, REPOST, REPORT_RESULT
    const rows = await Promise.all([
      ctx.prisma.notification.create({ data: { userId: a.id, type: 'FOLLOW', actorId: b.id, createdAt: new Date(base + 1 * 60000) } }),
      ctx.prisma.notification.create({ data: { userId: a.id, type: 'ACHIEVEMENT', actorId: b.id, message: '你们解锁了成就卡片「同频初遇」', createdAt: new Date(base + 2 * 60000) } }),
      ctx.prisma.notification.create({ data: { userId: a.id, type: 'LIKE', actorId: b.id, postId: 501, createdAt: new Date(base + 3 * 60000) } }),
      ctx.prisma.notification.create({ data: { userId: a.id, type: 'COMMENT', actorId: b.id, postId: 501, commentId: 77, createdAt: new Date(base + 4 * 60000) } }),
      ctx.prisma.notification.create({ data: { userId: a.id, type: 'REPOST', actorId: b.id, postId: 502, createdAt: new Date(base + 5 * 60000) } }),
      ctx.prisma.notification.create({ data: { userId: a.id, type: 'REPORT_RESULT', actorId: null, message: '你的举报已审核，暂未发现违规', createdAt: new Date(base + 6 * 60000) } }),
    ]);
    // 全部列表：6 条，最新在前
    const all = await request(server()).get('/api/notifications').set(cookieHeader(aCookie)).expect(200);
    expect(all.body.items).toHaveLength(6);
    expect(all.body.unreadCount).toBe(6);
    expect(all.body.nextCursor).toBeNull();
    const byType = new Map(all.body.items.map((item: { type: string }) => [item.type, item]));
    expect((byType.get('FOLLOW') as { link: string }).link).toBe('/profile/' + b.id);
    expect((byType.get('FOLLOW') as { actor: { id: number } }).actor.id).toBe(b.id);
    expect((byType.get('ACHIEVEMENT') as { link: string; message: string }).link).toBe('/friends?tab=achievements');
    expect((byType.get('ACHIEVEMENT') as { message: string }).message).toContain('同频初遇');
    expect((byType.get('LIKE') as { link: string }).link).toBe('/feed?post=501');
    expect((byType.get('COMMENT') as { link: string; commentId: number }).link).toBe('/feed?post=501');
    expect((byType.get('COMMENT') as { commentId: number }).commentId).toBe(77);
    expect((byType.get('REPOST') as { link: string }).link).toBe('/feed?post=502');
    const reportResult = byType.get('REPORT_RESULT') as { link: string | null; actor: unknown; message: string };
    expect(reportResult.link).toBeNull();
    expect(reportResult.actor).toBeNull();
    expect(reportResult.message).toBe('你的举报已审核，暂未发现违规');
    // 时间倒序（按 createdAt 倒序）
    expect(all.body.items.map((item: { id: number }) => item.id)).toEqual([rows[5].id, rows[4].id, rows[3].id, rows[2].id, rows[1].id, rows[0].id]);

    // 分页：limit=2 -> 2 条 + nextCursor；第二页不重叠
    const page1 = await request(server()).get('/api/notifications?limit=2').set(cookieHeader(aCookie)).expect(200);
    expect(page1.body.items.map((item: { id: number }) => item.id)).toEqual([rows[5].id, rows[4].id]);
    expect(page1.body.nextCursor).toEqual(expect.any(String));
    expect(page1.body.unreadCount).toBe(6);
    const page2 = await request(server()).get('/api/notifications?limit=2&cursor=' + encodeURIComponent(page1.body.nextCursor)).set(cookieHeader(aCookie)).expect(200);
    expect(page2.body.items.map((item: { id: number }) => item.id)).toEqual([rows[3].id, rows[2].id]);
    const page3 = await request(server()).get('/api/notifications?limit=2&cursor=' + encodeURIComponent(page2.body.nextCursor)).set(cookieHeader(aCookie)).expect(200);
    expect(page3.body.items.map((item: { id: number }) => item.id)).toEqual([rows[1].id, rows[0].id]);
    expect(page3.body.nextCursor).toBeNull();
    // 非法游标
    const badCursor = await request(server()).get('/api/notifications?cursor=bad').set(cookieHeader(aCookie)).expect(400);
    expect(badCursor.body.error.code).toBe('VALIDATION_ERROR');

    // 已读 2 条 -> unreadOnly 只返回 4 条；unreadCount 为 4
    await request(server()).post('/api/notifications/' + rows[5].id + '/read').set(cookieHeader(aCookie)).expect(200);
    await request(server()).post('/api/notifications/' + rows[4].id + '/read').set(cookieHeader(aCookie)).expect(200);
    const unread = await request(server()).get('/api/notifications?unreadOnly=true').set(cookieHeader(aCookie)).expect(200);
    expect(unread.body.items).toHaveLength(4);
    expect(unread.body.unreadCount).toBe(4);
    expect(unread.body.items.every((item: { readAt: string | null }) => item.readAt === null)).toBe(true);

    // 禁用 actor：actor=null，FOLLOW link=null，但 postId 类 link 保留
    await ctx.prisma.user.update({ where: { id: b.id }, data: { status: 'DISABLED' } });
    const afterDisable = await request(server()).get('/api/notifications').set(cookieHeader(aCookie)).expect(200);
    const followAfter = afterDisable.body.items.find((item: { type: string }) => item.type === 'FOLLOW');
    expect(followAfter.actor).toBeNull();
    expect(followAfter.link).toBeNull();
    const likeAfter = afterDisable.body.items.find((item: { type: string }) => item.type === 'LIKE');
    expect(likeAfter.actor).toBeNull();
    expect(likeAfter.link).toBe('/feed?post=501');
    // ACHIEVEMENT link 保留
    const achAfter = afterDisable.body.items.find((item: { type: string }) => item.type === 'ACHIEVEMENT');
    expect(achAfter.actor).toBeNull();
    expect(achAfter.link).toBe('/friends?tab=achievements');
  });

  it('通知已读：单条仅本人、幂等、全部已读、404 与 403', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const c = await makeUser('20230301', '予安');
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    const noteForA = await ctx.prisma.notification.create({ data: { userId: a.id, type: 'FOLLOW', actorId: b.id } });
    const noteForB = await ctx.prisma.notification.create({ data: { userId: b.id, type: 'FOLLOW', actorId: c.id } });

    // B 标记 A 的通知 -> 403
    const forbidden = await request(server()).post('/api/notifications/' + noteForA.id + '/read').set(cookieHeader(bCookie)).expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
    // 不存在 -> 404
    const missing = await request(server()).post('/api/notifications/999999/read').set(cookieHeader(aCookie)).expect(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
    // A 标记自己的通知 -> unreadCount 0；重复幂等
    const first = await request(server()).post('/api/notifications/' + noteForA.id + '/read').set(cookieHeader(aCookie)).expect(200);
    expect(first.body).toEqual({ unreadCount: 0 });
    const second = await request(server()).post('/api/notifications/' + noteForA.id + '/read').set(cookieHeader(aCookie)).expect(200);
    expect(second.body).toEqual({ unreadCount: 0 });
    const row = await ctx.prisma.notification.findUnique({ where: { id: noteForA.id } });
    expect(row?.readAt).toBeInstanceOf(Date);
    // B 的未读不受影响
    expect((await request(server()).get('/api/notifications/unread-count').set(cookieHeader(bCookie))).body).toEqual({ unreadCount: 1 });

    // 全部已读：A 再无未读；B 的未读保留
    await ctx.prisma.notification.create({ data: { userId: a.id, type: 'LIKE', actorId: b.id, postId: 9 } });
    await ctx.prisma.notification.create({ data: { userId: a.id, type: 'COMMENT', actorId: b.id, postId: 9, commentId: 3 } });
    expect((await request(server()).get('/api/notifications/unread-count').set(cookieHeader(aCookie))).body).toEqual({ unreadCount: 2 });
    const allRead = await request(server()).post('/api/notifications/read-all').set(cookieHeader(aCookie)).expect(200);
    expect(allRead.body).toEqual({ unreadCount: 0 });
    expect((await request(server()).get('/api/notifications/unread-count').set(cookieHeader(aCookie))).body).toEqual({ unreadCount: 0 });
    expect(await ctx.prisma.notification.count({ where: { userId: a.id, readAt: null } })).toBe(0);
    expect(await ctx.prisma.notification.count({ where: { userId: b.id, readAt: null } })).toBe(1);
    // 已读幂等：再次 read-all 仍 200 0
    expect((await request(server()).post('/api/notifications/read-all').set(cookieHeader(aCookie)).expect(200)).body).toEqual({ unreadCount: 0 });

    // 未登录 -> 401
    await request(server()).get('/api/notifications').expect(401);
    await request(server()).post('/api/notifications/' + noteForA.id + '/read').expect(401);
    void buildPairKey;
    void (undefined as unknown as MatchCriteria);
  });
});
