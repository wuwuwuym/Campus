import request from 'supertest';
import { createTestApp, type TestApp } from './helpers/test-app';
import { cookieHeader, createSchool, createUser, jpegBuffer, resetDatabase, userCookie, writeUpload } from './helpers/fixtures';

describe('互动与举报：点赞、评论、举报、他人主页动态（API 集成）', () => {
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
    writeUpload(ctx.uploadDir, 'post-image', 'seed-post-01.jpg', jpegBuffer());
  });

  const server = () => ctx.app.getHttpServer();

  async function makeUser(studentNo: string, nickname: string, options: { status?: 'ACTIVE' | 'DISABLED'; withProfile?: boolean } = {}) {
    const { user } = await createUser(ctx.prisma, { schoolId, studentNo, nickname, status: options.status, withProfile: options.withProfile });
    return user;
  }

  function createPost(cookie: string, body: Record<string, unknown>) {
    return request(server()).post('/api/posts').set(cookieHeader(cookie)).send(body);
  }

  it('点赞：幂等、通知与取消点赞清理未读（已读保留）、自赞不通知、禁用点赞者不计入', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const c = await makeUser('20230301', '予安');
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    const cCookie = userCookie(c.id);
    const post = (await createPost(bCookie, { content: 'B 的动态' }).expect(201)).body;

    // A 点赞 -> 1；B 收到 LIKE 通知（actor A，postId，link）
    let res = await request(server()).post('/api/posts/' + post.id + '/like').set(cookieHeader(aCookie)).expect(200);
    expect(res.body).toEqual({ liked: true, likeCount: 1 });
    let bNotes = await request(server()).get('/api/notifications').set(cookieHeader(bCookie)).expect(200);
    expect(bNotes.body.unreadCount).toBe(1);
    expect(bNotes.body.items[0]).toMatchObject({ type: 'LIKE', actor: { id: a.id, nickname: '小满' }, postId: post.id, commentId: null, link: '/feed?post=' + post.id, message: null });
    // 重复点赞：幂等，不重复通知
    res = await request(server()).post('/api/posts/' + post.id + '/like').set(cookieHeader(aCookie)).expect(200);
    expect(res.body).toEqual({ liked: true, likeCount: 1 });
    expect(await ctx.prisma.notification.count({ where: { userId: b.id, type: 'LIKE' } })).toBe(1);
    expect(await ctx.prisma.postLike.count()).toBe(1);

    // 自赞：允许，不产生通知
    res = await request(server()).post('/api/posts/' + post.id + '/like').set(cookieHeader(bCookie)).expect(200);
    expect(res.body).toEqual({ liked: true, likeCount: 2 });
    expect(await ctx.prisma.notification.count({ where: { userId: b.id, type: 'LIKE' } })).toBe(1);

    // A 取消点赞：liked=false，likeCount=1；清理 B 未读的来自 A 的 LIKE 通知
    res = await request(server()).delete('/api/posts/' + post.id + '/like').set(cookieHeader(aCookie)).expect(200);
    expect(res.body).toEqual({ liked: false, likeCount: 1 });
    bNotes = await request(server()).get('/api/notifications').set(cookieHeader(bCookie)).expect(200);
    expect(bNotes.body.unreadCount).toBe(0);
    expect(bNotes.body.items).toHaveLength(0);
    // 取消未点赞的赞：幂等
    res = await request(server()).delete('/api/posts/' + post.id + '/like').set(cookieHeader(cCookie)).expect(200);
    expect(res.body).toEqual({ liked: false, likeCount: 1 });

    // A 再点赞 -> 新通知；B 已读后 A 取消 -> 已读通知保留
    await request(server()).post('/api/posts/' + post.id + '/like').set(cookieHeader(aCookie)).expect(200);
    bNotes = await request(server()).get('/api/notifications?unreadOnly=true').set(cookieHeader(bCookie)).expect(200);
    expect(bNotes.body.items).toHaveLength(1);
    await request(server()).post('/api/notifications/' + bNotes.body.items[0].id + '/read').set(cookieHeader(bCookie)).expect(200);
    res = await request(server()).delete('/api/posts/' + post.id + '/like').set(cookieHeader(aCookie)).expect(200);
    expect(res.body).toEqual({ liked: false, likeCount: 1 });
    expect(await ctx.prisma.notification.count({ where: { userId: b.id, type: 'LIKE' } })).toBe(1);
    expect((await request(server()).get('/api/notifications/unread-count').set(cookieHeader(bCookie)).expect(200)).body).toEqual({ unreadCount: 0 });

    // 禁用点赞者不计入：C 点赞 -> likeCount 2；禁用 C -> 1；启用恢复
    await request(server()).post('/api/posts/' + post.id + '/like').set(cookieHeader(cCookie)).expect(200);
    let detail = await request(server()).get('/api/posts/' + post.id).set(cookieHeader(bCookie)).expect(200);
    expect(detail.body).toMatchObject({ likeCount: 2, likedByMe: true, isOwn: true });
    await ctx.prisma.user.update({ where: { id: c.id }, data: { status: 'DISABLED' } });
    detail = await request(server()).get('/api/posts/' + post.id).set(cookieHeader(bCookie)).expect(200);
    expect(detail.body.likeCount).toBe(1);
    await ctx.prisma.user.update({ where: { id: c.id }, data: { status: 'ACTIVE' } });
    detail = await request(server()).get('/api/posts/' + post.id).set(cookieHeader(bCookie)).expect(200);
    expect(detail.body.likeCount).toBe(2);
    // likedByMe 仅表示自己：C 已点赞 -> true；A 已取消点赞 -> false（likeCount 仍为 B、C 的 2）
    detail = await request(server()).get('/api/posts/' + post.id).set(cookieHeader(cCookie)).expect(200);
    expect(detail.body).toMatchObject({ likeCount: 2, likedByMe: true });
    detail = await request(server()).get('/api/posts/' + post.id).set(cookieHeader(aCookie)).expect(200);
    expect(detail.body).toMatchObject({ likeCount: 2, likedByMe: false });

    // 不存在 / 已删除动态 -> 404；未登录 401
    await request(server()).post('/api/posts/999999/like').set(cookieHeader(aCookie)).expect(404);
    await request(server()).delete('/api/posts/999999/like').set(cookieHeader(aCookie)).expect(404);
    await request(server()).post('/api/posts/' + post.id + '/like').expect(401);
    await ctx.prisma.post.update({ where: { id: post.id }, data: { status: 'REMOVED', removedAt: new Date() } });
    await request(server()).post('/api/posts/' + post.id + '/like').set(cookieHeader(aCookie)).expect(404);
    await request(server()).delete('/api/posts/' + post.id + '/like').set(cookieHeader(aCookie)).expect(404);
  });

  it('评论：发布 / 校验 / 通知 / 列表分页与权限（评论作者或动态作者可删）/ 删除清理未读', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const c = await makeUser('20230301', '予安');
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    const cCookie = userCookie(c.id);
    const post = (await createPost(bCookie, { content: 'B 的动态' }).expect(201)).body;

    // A 评论（去首尾空白）-> 201；B 收到 COMMENT 通知
    let res = await request(server()).post('/api/posts/' + post.id + '/comments').set(cookieHeader(aCookie)).send({ content: '  好棒的一条动态  ' }).expect(201);
    const c1 = res.body;
    expect(c1).toMatchObject({ author: { id: a.id, nickname: '小满', school: { id: schoolId, name: '青禾大学' }, mbti: 'INFP' }, content: '好棒的一条动态', isOwn: true, canDelete: true });
    expect(new Date(c1.createdAt).toISOString()).toBe(c1.createdAt);
    let bNotes = await request(server()).get('/api/notifications').set(cookieHeader(bCookie)).expect(200);
    expect(bNotes.body.unreadCount).toBe(1);
    expect(bNotes.body.items[0]).toMatchObject({ type: 'COMMENT', actor: { id: a.id, nickname: '小满' }, postId: post.id, commentId: c1.id, link: '/feed?post=' + post.id, message: null });

    // B 评论自己的动态：不产生通知
    const c2 = (await request(server()).post('/api/posts/' + post.id + '/comments').set(cookieHeader(bCookie)).send({ content: '自己补充一句' }).expect(201)).body;
    expect(await ctx.prisma.notification.count({ where: { type: 'COMMENT' } })).toBe(1);
    // C 评论 -> B 再收一条（未读 2）
    const c3 = (await request(server()).post('/api/posts/' + post.id + '/comments').set(cookieHeader(cCookie)).send({ content: '路过点赞' }).expect(201)).body;
    // 评论作者可删自己的评论（isOwn=true, canDelete=true）；非评论作者且非动态作者才不可删
    expect(c3).toMatchObject({ isOwn: true, canDelete: true });
    expect((await request(server()).get('/api/notifications/unread-count').set(cookieHeader(bCookie)).expect(200)).body).toEqual({ unreadCount: 2 });

    // 列表：最新优先；total=3；不同视角的 isOwn/canDelete
    let list = await request(server()).get('/api/posts/' + post.id + '/comments').set(cookieHeader(bCookie)).expect(200);
    expect(list.body.total).toBe(3);
    expect(list.body.nextCursor).toBeNull();
    expect(list.body.items.map((item: { id: number }) => item.id)).toEqual([c3.id, c2.id, c1.id]);
    // B（动态作者）看：全部 canDelete=true
    for (const item of list.body.items) {
      expect(item.canDelete).toBe(true);
      expect(item.isOwn).toBe(item.id === c2.id);
    }
    // A（非动态作者）看：自己的 c1 可删；B 的 c2 与 C 的 c3 均不可删
    list = await request(server()).get('/api/posts/' + post.id + '/comments').set(cookieHeader(aCookie)).expect(200);
    const byId = new Map(list.body.items.map((item: { id: number }) => [item.id, item]));
    expect((byId.get(c1.id) as { isOwn: boolean; canDelete: boolean })).toMatchObject({ isOwn: true, canDelete: true });
    expect((byId.get(c2.id) as { isOwn: boolean; canDelete: boolean })).toMatchObject({ isOwn: false, canDelete: false });
    expect((byId.get(c3.id) as { isOwn: boolean; canDelete: boolean })).toMatchObject({ isOwn: false, canDelete: false });
    // 动态 commentCount 实时
    expect((await request(server()).get('/api/posts/' + post.id).set(cookieHeader(aCookie)).expect(200)).body.commentCount).toBe(3);

    // 分页：limit=2 -> [c3,c2]；下一页 [c1]
    const page1 = await request(server()).get('/api/posts/' + post.id + '/comments?limit=2').set(cookieHeader(bCookie)).expect(200);
    expect(page1.body.items.map((item: { id: number }) => item.id)).toEqual([c3.id, c2.id]);
    expect(page1.body.total).toBe(3);
    expect(page1.body.nextCursor).toEqual(expect.any(String));
    const page2 = await request(server()).get('/api/posts/' + post.id + '/comments?limit=2&cursor=' + encodeURIComponent(page1.body.nextCursor)).set(cookieHeader(bCookie)).expect(200);
    expect(page2.body.items.map((item: { id: number }) => item.id)).toEqual([c1.id]);
    expect(page2.body.nextCursor).toBeNull();
    await request(server()).get('/api/posts/' + post.id + '/comments?cursor=bad').set(cookieHeader(bCookie)).expect(400);
    await request(server()).get('/api/posts/' + post.id + '/comments?limit=abc').set(cookieHeader(bCookie)).expect(400);

    // 校验：空 / 纯空白 / 超长 / 敏感词 / 未知字段 / 缺字段
    for (const body of [{ content: '' }, { content: '   ' }]) {
      const bad = await request(server()).post('/api/posts/' + post.id + '/comments').set(cookieHeader(aCookie)).send(body).expect(400);
      expect(bad.body.error.code).toBe('VALIDATION_ERROR');
      expect(bad.body.error.details.fields[0].field).toBe('content');
    }
    const tooLong = await request(server()).post('/api/posts/' + post.id + '/comments').set(cookieHeader(aCookie)).send({ content: '好'.repeat(301) }).expect(400);
    expect(tooLong.body.error.code).toBe('VALIDATION_ERROR');
    const sensitive = await request(server()).post('/api/posts/' + post.id + '/comments').set(cookieHeader(aCookie)).send({ content: '评论里写代考' }).expect(400);
    expect(sensitive.body.error.code).toBe('SENSITIVE_CONTENT');
    expect(sensitive.body.error.details.field).toBe('content');
    const unknownField = await request(server()).post('/api/posts/' + post.id + '/comments').set(cookieHeader(aCookie)).send({ content: '正常', postId: 1 }).expect(400);
    expect(unknownField.body.error.code).toBe('VALIDATION_ERROR');
    const missing = await request(server()).post('/api/posts/' + post.id + '/comments').set(cookieHeader(aCookie)).send({}).expect(400);
    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
    await request(server()).post('/api/posts/999999/comments').set(cookieHeader(aCookie)).send({ content: '正常' }).expect(404);

    // 删除权限：A 尝试删 C 的评论（非评论作者也非动态作者）-> 403；不存在 -> 404
    await request(server()).delete('/api/comments/' + c3.id).set(cookieHeader(aCookie)).expect(403);
    await request(server()).delete('/api/comments/999999').set(cookieHeader(aCookie)).expect(404);
    // 评论作者 C 删除自己的评论 -> 200；再删 -> 404；列表与计数更新
    expect((await request(server()).delete('/api/comments/' + c3.id).set(cookieHeader(cCookie)).expect(200)).body).toEqual({ removed: true });
    await request(server()).delete('/api/comments/' + c3.id).set(cookieHeader(cCookie)).expect(404);
    list = await request(server()).get('/api/posts/' + post.id + '/comments').set(cookieHeader(bCookie)).expect(200);
    expect(list.body.total).toBe(2);
    expect(list.body.items.map((item: { id: number }) => item.id)).toEqual([c2.id, c1.id]);
    expect((await request(server()).get('/api/posts/' + post.id).set(cookieHeader(aCookie)).expect(200)).body.commentCount).toBe(2);

    // 删除评论清理该评论未读 COMMENT 通知：B 对 c1 的未读通知在 A 删除 c1 后清除
    await request(server()).delete('/api/comments/' + c1.id).set(cookieHeader(aCookie)).expect(200);
    bNotes = await request(server()).get('/api/notifications').set(cookieHeader(bCookie)).expect(200);
    // 剩余未读：C 的评论通知（c3）仍保留（C 的评论先被 C 删除，但其通知不因 c3 删除而被清理？）
    // 说明：C 的评论 c3 删除时执行 clearCommentUnread(c3)，因此 c3 的未读也已清理；bNotes 应为空
    expect(bNotes.body.items.filter((item: { commentId: number | null }) => item.commentId === c1.id)).toHaveLength(0);
    expect(bNotes.body.unreadCount).toBe(0);

    // 动态作者 B 删除 A 的评论（另造一条）-> 允许
    const c4 = (await request(server()).post('/api/posts/' + post.id + '/comments').set(cookieHeader(aCookie)).send({ content: '再评一条' }).expect(201)).body;
    expect((await request(server()).delete('/api/comments/' + c4.id).set(cookieHeader(bCookie)).expect(200)).body).toEqual({ removed: true });

    // 评论作者被禁用：其评论不再展示且不计入 total
    // 当前 ACTIVE 评论：c2（B，自身动态）；再加 C 的 c5 -> 共 2 条
    const c5 = (await request(server()).post('/api/posts/' + post.id + '/comments').set(cookieHeader(cCookie)).send({ content: '禁用前的评论' }).expect(201)).body;
    list = await request(server()).get('/api/posts/' + post.id + '/comments').set(cookieHeader(bCookie)).expect(200);
    expect(list.body.total).toBe(2);
    expect(list.body.items.map((item: { id: number }) => item.id)).toEqual([c5.id, c2.id]);
    await ctx.prisma.user.update({ where: { id: c.id }, data: { status: 'DISABLED' } });
    list = await request(server()).get('/api/posts/' + post.id + '/comments').set(cookieHeader(bCookie)).expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items.map((item: { id: number }) => item.id)).toEqual([c2.id]);
    expect((await request(server()).get('/api/posts/' + post.id).set(cookieHeader(bCookie)).expect(200)).body.commentCount).toBe(1);
    await ctx.prisma.user.update({ where: { id: c.id }, data: { status: 'ACTIVE' } });
    list = await request(server()).get('/api/posts/' + post.id + '/comments').set(cookieHeader(bCookie)).expect(200);
    expect(list.body.total).toBe(2);
    expect(list.body.items.map((item: { id: number }) => item.id)).toEqual([c5.id, c2.id]);
  });

  it('举报：创建与重复 409、原因/说明校验、目标不可见 404、允许自举报、不隐藏内容不通知被举报人', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const c = await makeUser('20230301', '予安');
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    const cCookie = userCookie(c.id);
    const post = (await createPost(bCookie, { content: '被举报的动态' }).expect(201)).body;
    const comment = (await request(server()).post('/api/posts/' + post.id + '/comments').set(cookieHeader(bCookie)).send({ content: '被举报的评论' }).expect(201)).body;

    // 举报动态
    const report = await request(server()).post('/api/reports').set(cookieHeader(aCookie)).send({ targetType: 'POST', targetId: post.id, reason: 'SPAM', detail: '  像广告  ' }).expect(201);
    expect(report.body).toEqual({ id: expect.any(Number) });
    const row = await ctx.prisma.report.findUnique({ where: { id: report.body.id } });
    expect(row).toMatchObject({ reporterId: a.id, targetType: 'POST', targetId: post.id, reason: 'SPAM', detail: '像广告', status: 'PENDING', action: null, resolutionNote: null, handledByAdminId: null, handledAt: null });
    // 重复举报（同一用户同一目标，不论状态）-> 409 REPORT_DUPLICATE
    let dup = await request(server()).post('/api/reports').set(cookieHeader(aCookie)).send({ targetType: 'POST', targetId: post.id, reason: 'HARASSMENT' }).expect(409);
    expect(dup.body.error.code).toBe('REPORT_DUPLICATE');
    // 其他用户可举报同一目标
    const other = await request(server()).post('/api/reports').set(cookieHeader(cCookie)).send({ targetType: 'POST', targetId: post.id, reason: 'FAKE' }).expect(201);
    expect(other.body.id).not.toBe(report.body.id);
    // 允许举报自己的内容
    const selfReport = await request(server()).post('/api/reports').set(cookieHeader(bCookie)).send({ targetType: 'POST', targetId: post.id, reason: 'OTHER' }).expect(201);
    expect(selfReport.body.id).toBeGreaterThan(0);
    // 举报评论；重复 -> 409
    const commentReport = await request(server()).post('/api/reports').set(cookieHeader(aCookie)).send({ targetType: 'COMMENT', targetId: comment.id, reason: 'SEXUAL' }).expect(201);
    dup = await request(server()).post('/api/reports').set(cookieHeader(aCookie)).send({ targetType: 'COMMENT', targetId: comment.id, reason: 'SPAM' }).expect(409);
    expect(dup.body.error.code).toBe('REPORT_DUPLICATE');
    // 同一评论、不同用户可举报
    await request(server()).post('/api/reports').set(cookieHeader(cCookie)).send({ targetType: 'COMMENT', targetId: comment.id, reason: 'ILLEGAL', detail: '详细说明' }).expect(201);
    const commentRow = await ctx.prisma.report.findUnique({ where: { id: commentReport.body.id } });
    expect(commentRow).toMatchObject({ targetType: 'COMMENT', targetId: comment.id, detail: null });

    // 校验：非法 reason / targetType / detail 超长 / targetId 非整数 / 未知字段
    let bad = await request(server()).post('/api/reports').set(cookieHeader(aCookie)).send({ targetType: 'POST', targetId: post.id, reason: 'BAD' }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    bad = await request(server()).post('/api/reports').set(cookieHeader(aCookie)).send({ targetType: 'USER', targetId: 1, reason: 'SPAM' }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    bad = await request(server()).post('/api/reports').set(cookieHeader(aCookie)).send({ targetType: 'POST', targetId: 'abc', reason: 'SPAM' }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    bad = await request(server()).post('/api/reports').set(cookieHeader(aCookie)).send({ targetType: 'POST', targetId: post.id, reason: 'SPAM', detail: '长'.repeat(201) }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    expect(bad.body.error.details.fields[0].field).toBe('detail');
    bad = await request(server()).post('/api/reports').set(cookieHeader(aCookie)).send({ targetType: 'POST', targetId: post.id, reason: 'SPAM', extra: 1 }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');

    // 举报不会隐藏内容，也不通知被举报人
    const feed = await request(server()).get('/api/posts').set(cookieHeader(aCookie)).expect(200);
    expect(feed.body.items.some((item: { id: number }) => item.id === post.id)).toBe(true);
    const bNotes = await request(server()).get('/api/notifications').set(cookieHeader(bCookie)).expect(200);
    expect(bNotes.body.items).toHaveLength(0);

    // 目标不可见 -> 404：不存在、已删除动态、作者禁用、评论所属动态删除
    await request(server()).post('/api/reports').set(cookieHeader(cCookie)).send({ targetType: 'POST', targetId: 999999, reason: 'SPAM' }).expect(404);
    await request(server()).post('/api/reports').set(cookieHeader(cCookie)).send({ targetType: 'COMMENT', targetId: 999999, reason: 'SPAM' }).expect(404);
    // 新造动态 + 评论用于不可见场景
    const post2 = (await createPost(bCookie, { content: '第二条' }).expect(201)).body;
    const comment2 = (await request(server()).post('/api/posts/' + post2.id + '/comments').set(cookieHeader(bCookie)).send({ content: '第二条评论' }).expect(201)).body;
    await request(server()).delete('/api/posts/' + post2.id).set(cookieHeader(bCookie)).expect(200);
    await request(server()).post('/api/reports').set(cookieHeader(cCookie)).send({ targetType: 'POST', targetId: post2.id, reason: 'SPAM' }).expect(404);
    await request(server()).post('/api/reports').set(cookieHeader(cCookie)).send({ targetType: 'COMMENT', targetId: comment2.id, reason: 'SPAM' }).expect(404);
    // 作者被禁用 -> 目标不可举报
    const post3 = (await createPost(cCookie, { content: 'C 的动态' }).expect(201)).body;
    await ctx.prisma.user.update({ where: { id: c.id }, data: { status: 'DISABLED' } });
    await request(server()).post('/api/reports').set(cookieHeader(aCookie)).send({ targetType: 'POST', targetId: post3.id, reason: 'SPAM' }).expect(404);
    await ctx.prisma.user.update({ where: { id: c.id }, data: { status: 'ACTIVE' } });
    // 未登录 401
    await request(server()).post('/api/reports').send({ targetType: 'POST', targetId: post.id, reason: 'SPAM' }).expect(401);
  });

  it('他人主页动态：ACTIVE 原创与引用转发、最新优先、分页、关系与计数实时、不可用用户 404', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    // B 发 3 条（含一条带图），A 发 1 条并引用转发 B 的第 1 条
    const bp1 = (await createPost(bCookie, { content: 'B 第一条', media: [{ type: 'IMAGE', url: '/uploads/post-image/seed-post-01.jpg' }] }).expect(201)).body;
    const bp2 = (await createPost(bCookie, { content: 'B 第二条' }).expect(201)).body;
    const bp3 = (await createPost(bCookie, { content: 'B 第三条' }).expect(201)).body;
    const ap1 = (await createPost(aCookie, { content: 'A 自己的动态' }).expect(201)).body;
    const aRepost = (await request(server()).post('/api/posts/' + bp1.id + '/repost').set(cookieHeader(aCookie)).send({ content: 'A 的转发' }).expect(201)).body;
    // A 关注 B
    await request(server()).post('/api/follows/' + b.id).set(cookieHeader(aCookie)).expect(200);

    const res = await request(server()).get('/api/users/' + b.id + '/posts').set(cookieHeader(aCookie)).expect(200);
    // B 的 3 条，最新优先
    expect(res.body.items.map((item: { id: number }) => item.id)).toEqual([bp3.id, bp2.id, bp1.id]);
    expect(res.body.nextCursor).toBeNull();
    for (const item of res.body.items) {
      expect(item).toMatchObject({ isOwn: false, followedByMe: true, author: { id: b.id, nickname: '一诺' } });
    }
    // 计数实时：bp1 被 A 引用转发 -> repostCount 1；A 点赞 bp2 -> likeCount 1、likedByMe true
    await request(server()).post('/api/posts/' + bp2.id + '/like').set(cookieHeader(aCookie)).expect(200);
    await request(server()).post('/api/posts/' + bp1.id + '/comments').set(cookieHeader(aCookie)).send({ content: '评论 B 第一条' }).expect(201);
    const res2 = await request(server()).get('/api/users/' + b.id + '/posts').set(cookieHeader(aCookie)).expect(200);
    const first = res2.body.items.find((item: { id: number }) => item.id === bp1.id);
    expect(first).toMatchObject({ repostCount: 1, commentCount: 1, likeCount: 0, media: [{ type: 'IMAGE', url: '/uploads/post-image/seed-post-01.jpg' }] });
    const second = res2.body.items.find((item: { id: number }) => item.id === bp2.id);
    expect(second).toMatchObject({ likeCount: 1, likedByMe: true });

    // 分页 limit=2 -> [bp3, bp2]；next -> [bp1]
    const page1 = await request(server()).get('/api/users/' + b.id + '/posts?limit=2').set(cookieHeader(aCookie)).expect(200);
    expect(page1.body.items.map((item: { id: number }) => item.id)).toEqual([bp3.id, bp2.id]);
    expect(page1.body.nextCursor).toEqual(expect.any(String));
    const page2 = await request(server()).get('/api/users/' + b.id + '/posts?limit=2&cursor=' + encodeURIComponent(page1.body.nextCursor)).set(cookieHeader(aCookie)).expect(200);
    expect(page2.body.items.map((item: { id: number }) => item.id)).toEqual([bp1.id]);
    expect(page2.body.nextCursor).toBeNull();
    await request(server()).get('/api/users/' + b.id + '/posts?cursor=bad').set(cookieHeader(aCookie)).expect(400);

    // A 的主页动态：自己的 ap1 与转发 aRepost（含原创快照，quoted 指向 bp1）
    const aPosts = await request(server()).get('/api/users/' + a.id + '/posts').set(cookieHeader(aCookie)).expect(200);
    expect(aPosts.body.items.map((item: { id: number }) => item.id)).toEqual([aRepost.id, ap1.id]);
    expect(aPosts.body.items[0]).toMatchObject({ repostOfId: bp1.id, isOwn: true, followedByMe: false, quotedUnavailable: false });
    expect(aPosts.body.items[0].quoted).toMatchObject({ id: bp1.id, author: { id: b.id, nickname: '一诺' } });

    // 删除 B 的第 2 条 -> 主页动态不含；禁用 B -> 404；未完善用户 -> 404；不存在 -> 404；未登录 -> 401
    await request(server()).delete('/api/posts/' + bp2.id).set(cookieHeader(bCookie)).expect(200);
    const afterDelete = await request(server()).get('/api/users/' + b.id + '/posts').set(cookieHeader(aCookie)).expect(200);
    expect(afterDelete.body.items.map((item: { id: number }) => item.id)).toEqual([bp3.id, bp1.id]);
    const incomplete = await createUser(ctx.prisma, { schoolId, studentNo: '20230401', withProfile: false, onboardingCompleted: false });
    await request(server()).get('/api/users/' + incomplete.user.id + '/posts').set(cookieHeader(aCookie)).expect(404);
    await request(server()).get('/api/users/999999/posts').set(cookieHeader(aCookie)).expect(404);
    await request(server()).get('/api/users/' + b.id + '/posts').expect(401);
    await ctx.prisma.user.update({ where: { id: b.id }, data: { status: 'DISABLED' } });
    await request(server()).get('/api/users/' + b.id + '/posts').set(cookieHeader(aCookie)).expect(404);
  });
});
