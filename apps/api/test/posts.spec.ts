import request from 'supertest';
import { createTestApp, type TestApp } from './helpers/test-app';
import {
  cookieHeader,
  createSchool,
  createUser,
  gifBuffer,
  jpegBuffer,
  mp4Buffer,
  pngBuffer,
  resetDatabase,
  userCookie,
  webmBuffer,
  writeUpload,
} from './helpers/fixtures';

describe('校园圈：发布、媒体校验、信息流、引用转发与删除（API 集成）', () => {
  let ctx: TestApp;
  let schoolId: number;
  let otherSchoolId: number;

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
    const other = await createSchool(ctx.prisma, 'LJ', '临江大学');
    otherSchoolId = other.id;
    // 媒体夹具文件（文件名符合 [a-z0-9-]+；服务端只校验存在性与前缀/扩展名）
    writeUpload(ctx.uploadDir, 'post-image', 'seed-post-01.jpg', jpegBuffer());
    writeUpload(ctx.uploadDir, 'post-image', 'anim-1.gif', gifBuffer());
    writeUpload(ctx.uploadDir, 'post-image', 'video-cover.png', pngBuffer());
    for (let i = 1; i <= 9; i += 1) {
      writeUpload(ctx.uploadDir, 'post-image', 'img-' + i + '.png', pngBuffer());
    }
    writeUpload(ctx.uploadDir, 'post-video', 'seed-campus.mp4', mp4Buffer());
    writeUpload(ctx.uploadDir, 'post-video', 'clip-1.webm', webmBuffer());
  });

  const server = () => ctx.app.getHttpServer();

  async function makeUser(studentNo: string, nickname: string, options: { schoolId?: number; status?: 'ACTIVE' | 'DISABLED'; withProfile?: boolean } = {}) {
    const { user } = await createUser(ctx.prisma, {
      schoolId: options.schoolId ?? schoolId,
      studentNo,
      nickname,
      status: options.status,
      withProfile: options.withProfile,
    });
    return user;
  }

  function createPost(cookie: string, body: Record<string, unknown>) {
    return request(server()).post('/api/posts').set(cookieHeader(cookie)).send(body);
  }

  const img = (name: string) => ({ type: 'IMAGE', url: '/uploads/post-image/' + name });
  const vid = (name: string) => ({ type: 'VIDEO', url: '/uploads/post-video/' + name });

  it('发布原创：纯文字、1 张图、3 图、9 图（含 GIF）、纯视频、文字+视频；返回 PostView 与计数', async () => {
    const a = await makeUser('20230101', '小满');
    const aCookie = userCookie(a.id);
    // 纯文字
    let res = await createPost(aCookie, { content: '  今天在图书馆看到了很美的晚霞。  ' }).expect(201);
    const textPost = res.body;
    expect(textPost).toMatchObject({
      author: { id: a.id, nickname: '小满', avatarUrl: null, school: { id: schoolId, name: '青禾大学' }, mbti: 'INFP' },
      content: '今天在图书馆看到了很美的晚霞。',
      media: [],
      quoted: null,
      quotedUnavailable: false,
      repostOfId: null,
      likeCount: 0,
      commentCount: 0,
      repostCount: 0,
      likedByMe: false,
      followedByMe: false,
      isOwn: true,
    });
    expect(new Date(textPost.createdAt).toISOString()).toBe(textPost.createdAt);
    // 1 张图（无文字）
    res = await createPost(aCookie, { media: [img('seed-post-01.jpg')] }).expect(201);
    expect(res.body.content).toBe('');
    expect(res.body.media).toEqual([{ type: 'IMAGE', url: '/uploads/post-image/seed-post-01.jpg' }]);
    // 3 图
    res = await createPost(aCookie, { content: '三张图', media: [img('img-1.png'), img('img-2.png'), img('img-3.png')] }).expect(201);
    expect(res.body.media).toHaveLength(3);
    expect(res.body.media.map((m: { url: string }) => m.url)).toEqual(['/uploads/post-image/img-1.png', '/uploads/post-image/img-2.png', '/uploads/post-image/img-3.png']);
    // 9 图（含 GIF；顺序保留）
    res = await createPost(aCookie, { content: '九宫格', media: [img('img-1.png'), img('img-2.png'), img('img-3.png'), img('img-4.png'), img('img-5.png'), img('img-6.png'), img('img-7.png'), img('img-8.png'), img('img-9.png')] }).expect(201);
    expect(res.body.media).toHaveLength(9);
    res = await createPost(aCookie, { content: '动图', media: [img('anim-1.gif')] }).expect(201);
    expect(res.body.media[0]).toEqual({ type: 'IMAGE', url: '/uploads/post-image/anim-1.gif' });
    // 纯视频
    res = await createPost(aCookie, { content: '校园短片', media: [vid('seed-campus.mp4')] }).expect(201);
    expect(res.body.media).toEqual([{ type: 'VIDEO', url: '/uploads/post-video/seed-campus.mp4' }]);
    res = await createPost(aCookie, { media: [vid('clip-1.webm')] }).expect(201);
    expect(res.body.media[0].type).toBe('VIDEO');
    // 文字 + 视频
    res = await createPost(aCookie, { content: '配个视频', media: [vid('seed-campus.mp4')] }).expect(201);
    expect(res.body.content).toBe('配个视频');
    // 落库检查
    expect(await ctx.prisma.post.count({ where: { authorId: a.id, status: 'ACTIVE' } })).toBe(8);
    expect(await ctx.prisma.postMedia.count()).toBe(1 + 3 + 9 + 1 + 1 + 1 + 1);
  });

  it('发布校验：空内容、超长、敏感词、未知字段、媒体数量/组合/URL/文件校验 -> 400', async () => {
    const a = await makeUser('20230101', '小满');
    const aCookie = userCookie(a.id);
    // 空内容 / 纯空白
    for (const body of [{}, { content: '   ' }, { content: '', media: [] }]) {
      const res = await createPost(aCookie, body).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.fields.some((item: { field: string }) => item.field === 'content')).toBe(true);
    }
    // 超长（1001 码点；emoji 按码点计：1000 个 emoji 允许）
    let res = await createPost(aCookie, { content: '好'.repeat(1001) }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.fields[0].field).toBe('content');
    await createPost(aCookie, { content: '😀'.repeat(1000) }).expect(201);
    // 敏感词
    res = await createPost(aCookie, { content: '这里可以代考，价格私聊' }).expect(400);
    expect(res.body.error.code).toBe('SENSITIVE_CONTENT');
    expect(res.body.error.details.field).toBe('content');
    // 未知字段
    res = await createPost(aCookie, { content: '正常内容', authorId: 1 }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    // 媒体数量 / 组合 -> MEDIA_INVALID
    const mediaInvalidCases: Array<Record<string, unknown>> = [
      { content: '10 图', media: Array.from({ length: 10 }, (_, i) => img('img-' + (i + 1) + '.png')) },
      { content: '2 视频', media: [vid('seed-campus.mp4'), vid('clip-1.webm')] },
      { content: '混用', media: [img('img-1.png'), vid('seed-campus.mp4')] },
      { content: '混用2', media: [vid('seed-campus.mp4'), img('img-1.png')] },
      { content: '错误前缀', media: [{ type: 'IMAGE', url: '/uploads/post-video/seed-campus.mp4' }] },
      { content: '错误前缀2', media: [{ type: 'VIDEO', url: '/uploads/post-image/seed-post-01.jpg' }] },
      { content: '文件不存在', media: [{ type: 'IMAGE', url: '/uploads/post-image/not-exist.png' }] },
      { content: '非法路径', media: [{ type: 'IMAGE', url: '/uploads/post-image/../avatar/x.png' }] },
      { content: '外链', media: [{ type: 'IMAGE', url: 'https://evil.example/a.png' }] },
      { content: '大写名', media: [{ type: 'IMAGE', url: '/uploads/post-image/BAD.png' }] },
      { content: '聊天图冒充', media: [{ type: 'IMAGE', url: '/uploads/chat-image/x.png' }] },
      { content: '空 URL', media: [{ type: 'IMAGE', url: '' }] },
    ];
    for (const body of mediaInvalidCases) {
      const result = await createPost(aCookie, body).expect(400);
      expect(result.body.error.code).toBe('MEDIA_INVALID');
      expect(result.body.error.details).toEqual({ field: 'media' });
    }
    // 非法媒体类型 / 非数组 -> VALIDATION_ERROR
    res = await createPost(aCookie, { content: 'x', media: [{ type: 'AUDIO', url: '/uploads/post-image/img-1.png' }] }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    res = await createPost(aCookie, { content: 'x', media: 'not-array' }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    // 以上失败均未落库（仅 1000 emoji 那一条成功）
    expect(await ctx.prisma.post.count()).toBe(1);
  });

  it('信息流：school 默认 / all；作者禁用与未完善过滤；游标分页；计数随点赞/评论/转发与禁用实时变化', async () => {
    const a = await makeUser('20230101', '小满'); // 青禾
    const b = await makeUser('20230201', '一诺'); // 青禾
    const c = await makeUser('20230301', '予安', { schoolId: otherSchoolId }); // 临江
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    const cCookie = userCookie(c.id);

    const p1 = (await createPost(bCookie, { content: 'B 的第一条' }).expect(201)).body;
    const p2 = (await createPost(aCookie, { content: 'A 的动态', media: [img('seed-post-01.jpg')] }).expect(201)).body;
    const p3 = (await createPost(cCookie, { content: 'C 的跨校动态' }).expect(201)).body;

    // school（默认）只含同校作者：A、B；最新优先
    let feed = await request(server()).get('/api/posts').set(cookieHeader(aCookie)).expect(200);
    expect(feed.body.items.map((p: { id: number }) => p.id)).toEqual([p2.id, p1.id]);
    expect(feed.body.nextCursor).toBeNull();
    // all 含跨校
    feed = await request(server()).get('/api/posts?scope=all').set(cookieHeader(aCookie)).expect(200);
    expect(feed.body.items.map((p: { id: number }) => p.id)).toEqual([p3.id, p2.id, p1.id]);
    // 非法 scope
    const badScope = await request(server()).get('/api/posts?scope=following').set(cookieHeader(aCookie)).expect(400);
    expect(badScope.body.error.code).toBe('VALIDATION_ERROR');

    // 分页：all limit=2 -> [p3,p2]；next -> [p1]
    const page1 = await request(server()).get('/api/posts?scope=all&limit=2').set(cookieHeader(aCookie)).expect(200);
    expect(page1.body.items.map((p: { id: number }) => p.id)).toEqual([p3.id, p2.id]);
    expect(page1.body.nextCursor).toEqual(expect.any(String));
    const page2 = await request(server()).get('/api/posts?scope=all&limit=2&cursor=' + encodeURIComponent(page1.body.nextCursor)).set(cookieHeader(aCookie)).expect(200);
    expect(page2.body.items.map((p: { id: number }) => p.id)).toEqual([p1.id]);
    expect(page2.body.nextCursor).toBeNull();
    // 非法游标 / 非法 limit
    await request(server()).get('/api/posts?cursor=bad').set(cookieHeader(aCookie)).expect(400);
    await request(server()).get('/api/posts?limit=abc').set(cookieHeader(aCookie)).expect(400);
    // limit 越界 clamp：0 -> 1；999 -> 20
    const zero = await request(server()).get('/api/posts?scope=all&limit=0').set(cookieHeader(aCookie)).expect(200);
    expect(zero.body.items).toHaveLength(1);

    // 作者被禁用：B 的 p1 从 school/all 消失；详情 404；重新启用恢复
    await ctx.prisma.user.update({ where: { id: b.id }, data: { status: 'DISABLED' } });
    let afterDisable = await request(server()).get('/api/posts').set(cookieHeader(aCookie)).expect(200);
    expect(afterDisable.body.items.map((p: { id: number }) => p.id)).toEqual([p2.id]);
    afterDisable = await request(server()).get('/api/posts?scope=all').set(cookieHeader(aCookie)).expect(200);
    expect(afterDisable.body.items.map((p: { id: number }) => p.id)).toEqual([p3.id, p2.id]);
    expect((await request(server()).get('/api/posts/' + p1.id).set(cookieHeader(aCookie)).expect(404)).body.error.code).toBe('NOT_FOUND');
    expect((await request(server()).get('/api/users/' + b.id + '/posts').set(cookieHeader(aCookie)).expect(404)).body.error.code).toBe('NOT_FOUND');
    await ctx.prisma.user.update({ where: { id: b.id }, data: { status: 'ACTIVE' } });
    afterDisable = await request(server()).get('/api/posts').set(cookieHeader(aCookie)).expect(200);
    expect(afterDisable.body.items.map((p: { id: number }) => p.id)).toEqual([p2.id, p1.id]);

    // 未完善作者（Prisma 直插）不出现在 feed / 详情 / 主页动态
    const incomplete = await makeUser('20230401', '未完善', { withProfile: false });
    const ghost = await ctx.prisma.post.create({ data: { authorId: incomplete.id, content: '幽灵动态', status: 'ACTIVE', createdAt: new Date() } });
    feed = await request(server()).get('/api/posts?scope=all').set(cookieHeader(aCookie)).expect(200);
    expect(feed.body.items.some((p: { id: number }) => p.id === ghost.id)).toBe(false);
    await request(server()).get('/api/posts/' + ghost.id).set(cookieHeader(aCookie)).expect(404);

    // 计数：A 点赞 p1、评论 p1、引用转发 p1；被禁用用户的点赞/评论/转发不计入
    const liker = await makeUser('20230501', '点赞者');
    const disabledLiker = await makeUser('20230601', '禁用点赞者', { status: 'DISABLED' });
    await ctx.prisma.postLike.create({ data: { postId: p1.id, userId: a.id, createdAt: new Date() } });
    await ctx.prisma.postLike.create({ data: { postId: p1.id, userId: disabledLiker.id, createdAt: new Date() } });
    await request(server()).post('/api/posts/' + p1.id + '/comments').set(cookieHeader(aCookie)).send({ content: '好棒' }).expect(201);
    const disabledComment = await ctx.prisma.comment.create({ data: { postId: p1.id, authorId: disabledLiker.id, content: '被禁用的评论', status: 'ACTIVE', createdAt: new Date() } });
    await ctx.prisma.post.create({ data: { authorId: disabledLiker.id, content: '禁用者的转发', repostOfId: p1.id, status: 'ACTIVE', createdAt: new Date() } });
    const detail = await request(server()).get('/api/posts/' + p1.id).set(cookieHeader(aCookie)).expect(200);
    expect(detail.body).toMatchObject({ likeCount: 1, commentCount: 1, repostCount: 0, likedByMe: true, isOwn: false, followedByMe: false });
    // A 关注 B 后 followedByMe 实时 true
    await ctx.prisma.follow.create({ data: { followerId: a.id, followingId: b.id } });
    const afterFollow = await request(server()).get('/api/posts/' + p1.id).set(cookieHeader(aCookie)).expect(200);
    expect(afterFollow.body.followedByMe).toBe(true);
    // 未关注者查看：likedByMe=false；禁用点赞者启用后计数恢复
    await ctx.prisma.user.update({ where: { id: disabledLiker.id }, data: { status: 'ACTIVE' } });
    const enabled = await request(server()).get('/api/posts/' + p1.id).set(cookieHeader(cCookie)).expect(200);
    expect(enabled.body).toMatchObject({ likeCount: 2, commentCount: 2, repostCount: 1, likedByMe: false, followedByMe: false, isOwn: false });
    // 评论列表同样排除禁用作者
    await ctx.prisma.user.update({ where: { id: disabledLiker.id }, data: { status: 'DISABLED' } });
    const comments = await request(server()).get('/api/posts/' + p1.id + '/comments').set(cookieHeader(aCookie)).expect(200);
    expect(comments.body.total).toBe(1);
    expect(comments.body.items.map((item: { id: number }) => item.id)).not.toContain(disabledComment.id);
    void liker;
  });

  it('引用转发：仅可转发 ACTIVE 原创且无媒体；通知原动态作者；被引用原动态删除/作者禁用 -> quotedUnavailable', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    const original = (await createPost(bCookie, { content: '原创内容', media: [img('seed-post-01.jpg')] }).expect(201)).body;

    // A 引用转发 B 的原创
    const reposted = await request(server()).post('/api/posts/' + original.id + '/repost').set(cookieHeader(aCookie)).send({ content: '  转发语  ' }).expect(201);
    const repost = reposted.body;
    expect(repost).toMatchObject({
      author: { id: a.id, nickname: '小满' },
      content: '转发语',
      media: [],
      repostOfId: original.id,
      quotedUnavailable: false,
      likeCount: 0,
      commentCount: 0,
      repostCount: 0,
      isOwn: true,
    });
    expect(repost.quoted).toMatchObject({
      id: original.id,
      author: { id: b.id, nickname: '一诺', avatarUrl: null, school: { id: schoolId, name: '青禾大学' } },
      content: '原创内容',
      media: [{ type: 'IMAGE', url: '/uploads/post-image/seed-post-01.jpg' }],
      createdAt: original.createdAt,
    });
    // 原动态 repostCount = 1；转发动态的 repostCount 恒为 0
    const originalNow = await request(server()).get('/api/posts/' + original.id).set(cookieHeader(aCookie)).expect(200);
    expect(originalNow.body.repostCount).toBe(1);
    // B 收到 REPOST 通知：postId 指向新转发动态，link /feed?post=新转发 id
    const bNotes = await request(server()).get('/api/notifications').set(cookieHeader(bCookie)).expect(200);
    expect(bNotes.body.items).toHaveLength(1);
    expect(bNotes.body.items[0]).toMatchObject({
      type: 'REPOST',
      actor: { id: a.id, nickname: '小满' },
      postId: repost.id,
      commentId: null,
      message: null,
      link: '/feed?post=' + repost.id,
    });

    // 空转发语允许；自己的原创引用转发不产生通知
    const selfRepost = (await request(server()).post('/api/posts/' + original.id + '/repost').set(cookieHeader(bCookie)).send({}).expect(201)).body;
    expect(selfRepost.content).toBe('');
    expect(selfRepost.quoted).not.toBeNull();
    expect(await ctx.prisma.notification.count({ where: { userId: b.id, type: 'REPOST' } })).toBe(1);
    // 转发动态可被点赞/评论/删除（不能再次转发）
    await request(server()).post('/api/posts/' + repost.id + '/like').set(cookieHeader(bCookie)).expect(200);
    const reRepost = await request(server()).post('/api/posts/' + repost.id + '/repost').set(cookieHeader(bCookie)).send({ content: '转发的转发' }).expect(404);
    expect(reRepost.body.error.code).toBe('NOT_FOUND');
    // 引用转发校验：携带媒体 -> MEDIA_INVALID；超长 / 敏感词 -> 400；目标不存在 / 已删除 -> 404
    const withMedia = await request(server()).post('/api/posts/' + original.id + '/repost').set(cookieHeader(aCookie)).send({ content: '带图', media: [img('img-1.png')] }).expect(400);
    expect(withMedia.body.error.code).toBe('MEDIA_INVALID');
    const tooLong = await request(server()).post('/api/posts/' + original.id + '/repost').set(cookieHeader(aCookie)).send({ content: '好'.repeat(301) }).expect(400);
    expect(tooLong.body.error.code).toBe('VALIDATION_ERROR');
    expect(tooLong.body.error.details.fields[0].field).toBe('content');
    const sensitive = await request(server()).post('/api/posts/' + original.id + '/repost').set(cookieHeader(aCookie)).send({ content: '转发代考信息' }).expect(400);
    expect(sensitive.body.error.code).toBe('SENSITIVE_CONTENT');
    expect(sensitive.body.error.details.field).toBe('content');
    const unknownField = await request(server()).post('/api/posts/' + original.id + '/repost').set(cookieHeader(aCookie)).send({ content: 'x', postId: 1 }).expect(400);
    expect(unknownField.body.error.code).toBe('VALIDATION_ERROR');
    await request(server()).post('/api/posts/999999/repost').set(cookieHeader(aCookie)).send({ content: 'x' }).expect(404);

    // 原动态被作者删除 -> 转发仍可访问，quoted=null、quotedUnavailable=true；feed 中同样
    await request(server()).delete('/api/posts/' + original.id).set(cookieHeader(bCookie)).expect(200);
    const repostAfterDelete = await request(server()).get('/api/posts/' + repost.id).set(cookieHeader(aCookie)).expect(200);
    expect(repostAfterDelete.body.quoted).toBeNull();
    expect(repostAfterDelete.body.quotedUnavailable).toBe(true);
    expect(repostAfterDelete.body.repostOfId).toBe(original.id);
    const feed = await request(server()).get('/api/posts?scope=all').set(cookieHeader(aCookie)).expect(200);
    const feedRepost = feed.body.items.find((p: { id: number }) => p.id === repost.id);
    expect(feedRepost).toMatchObject({ quoted: null, quotedUnavailable: true });
    const feedSelfRepost = feed.body.items.find((p: { id: number }) => p.id === selfRepost.id);
    expect(feedSelfRepost).toMatchObject({ quoted: null, quotedUnavailable: true });
    // 再转发已删除的原创 -> 404
    await request(server()).post('/api/posts/' + original.id + '/repost').set(cookieHeader(aCookie)).send({ content: 'x' }).expect(404);

    // 原创作者被禁用（另造一条）-> 转发 quotedUnavailable=true
    const original2 = (await createPost(bCookie, { content: '第二条原创' }).expect(201)).body;
    const repost2 = (await request(server()).post('/api/posts/' + original2.id + '/repost').set(cookieHeader(aCookie)).send({ content: '转发二' }).expect(201)).body;
    await ctx.prisma.user.update({ where: { id: b.id }, data: { status: 'DISABLED' } });
    const repost2View = await request(server()).get('/api/posts/' + repost2.id).set(cookieHeader(aCookie)).expect(200);
    expect(repost2View.body.quoted).toBeNull();
    expect(repost2View.body.quotedUnavailable).toBe(true);
    // 原动态详情 404；转发动态仍可见（feed all）
    await request(server()).get('/api/posts/' + original2.id).set(cookieHeader(aCookie)).expect(404);
    const feed2 = await request(server()).get('/api/posts?scope=all').set(cookieHeader(aCookie)).expect(200);
    expect(feed2.body.items.map((p: { id: number }) => p.id)).toContain(repost2.id);
    await ctx.prisma.user.update({ where: { id: b.id }, data: { status: 'ACTIVE' } });
    const restored = await request(server()).get('/api/posts/' + repost2.id).set(cookieHeader(aCookie)).expect(200);
    expect(restored.body.quoted).not.toBeNull();
    expect(restored.body.quotedUnavailable).toBe(false);
  });

  it('删除动态：仅作者可删；软删除后详情/评论/点赞不可用；清理该动态相关未读 LIKE/COMMENT/REPOST；已读保留', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const c = await makeUser('20230301', '予安');
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    const cCookie = userCookie(c.id);
    const post = (await createPost(bCookie, { content: 'B 的动态' }).expect(201)).body;
    // A 点赞 + 评论；C 引用转发 -> B 收到 3 条未读通知（LIKE, COMMENT, REPOST）
    await request(server()).post('/api/posts/' + post.id + '/like').set(cookieHeader(aCookie)).expect(200);
    const comment = (await request(server()).post('/api/posts/' + post.id + '/comments').set(cookieHeader(aCookie)).send({ content: '评论一下' }).expect(201)).body;
    const repost = (await request(server()).post('/api/posts/' + post.id + '/repost').set(cookieHeader(cCookie)).send({ content: '转发一下' }).expect(201)).body;
    let bNotes = await request(server()).get('/api/notifications').set(cookieHeader(bCookie)).expect(200);
    expect(bNotes.body.unreadCount).toBe(3);
    // B 先读掉 LIKE 通知：已读通知在删除动态后保留
    const likeNote = bNotes.body.items.find((item: { type: string }) => item.type === 'LIKE');
    await request(server()).post('/api/notifications/' + likeNote.id + '/read').set(cookieHeader(bCookie)).expect(200);

    // 非作者删除 -> 403
    const forbidden = await request(server()).delete('/api/posts/' + post.id).set(cookieHeader(aCookie)).expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
    // 不存在 -> 404
    await request(server()).delete('/api/posts/999999').set(cookieHeader(aCookie)).expect(404);

    // 作者删除
    const removed = await request(server()).delete('/api/posts/' + post.id).set(cookieHeader(bCookie)).expect(200);
    expect(removed.body).toEqual({ removed: true });
    const row = await ctx.prisma.post.findUnique({ where: { id: post.id } });
    expect(row?.status).toBe('REMOVED');
    expect(row?.removedAt).toBeInstanceOf(Date);
    // 详情 / 评论 / 点赞 / 取消点赞 / 再删除 -> 404
    await request(server()).get('/api/posts/' + post.id).set(cookieHeader(aCookie)).expect(404);
    await request(server()).get('/api/posts/' + post.id + '/comments').set(cookieHeader(aCookie)).expect(404);
    await request(server()).post('/api/posts/' + post.id + '/comments').set(cookieHeader(aCookie)).send({ content: '还能评吗' }).expect(404);
    await request(server()).post('/api/posts/' + post.id + '/like').set(cookieHeader(aCookie)).expect(404);
    await request(server()).delete('/api/posts/' + post.id + '/like').set(cookieHeader(aCookie)).expect(404);
    await request(server()).delete('/api/posts/' + post.id).set(cookieHeader(bCookie)).expect(404);
    // 评论删除也 404（评论随动态不可访问）
    await request(server()).delete('/api/comments/' + comment.id).set(cookieHeader(aCookie)).expect(404);
    // 未读清理（按规格：清理 postId=被删动态的未读 LIKE/COMMENT/REPOST）：
    // - LIKE 已读 -> 保留为历史；
    // - COMMENT（postId=原动态）未读 -> 清除；
    // - REPOST 通知的 postId 指向"新转发动态"，删除原动态不清理它（仍未读 1）。
    bNotes = await request(server()).get('/api/notifications').set(cookieHeader(bCookie)).expect(200);
    expect(bNotes.body.unreadCount).toBe(1);
    expect(bNotes.body.items).toHaveLength(2);
    const likeItem = bNotes.body.items.find((item: { type: string }) => item.type === 'LIKE');
    const repostItem = bNotes.body.items.find((item: { type: string }) => item.type === 'REPOST');
    expect(likeItem.readAt).not.toBeNull();
    expect(repostItem.readAt).toBeNull();
    expect(repostItem.postId).toBe(repost.id);
    // 转发保留并显示 quotedUnavailable
    const repostView = await request(server()).get('/api/posts/' + repost.id).set(cookieHeader(cCookie)).expect(200);
    expect(repostView.body.quoted).toBeNull();
    expect(repostView.body.quotedUnavailable).toBe(true);
    // feed 不再含原动态，含转发
    const feed = await request(server()).get('/api/posts?scope=all').set(cookieHeader(aCookie)).expect(200);
    const ids = feed.body.items.map((item: { id: number }) => item.id);
    expect(ids).not.toContain(post.id);
    expect(ids).toContain(repost.id);
    // B 的历史动态仍在库中（软删除）
    expect(await ctx.prisma.post.count({ where: { authorId: b.id, status: 'REMOVED' } })).toBe(1);
    // 转发作者 C 删除转发动态 -> 清理 postId=转发动态 的未读 REPOST 通知；B 仅剩已读 LIKE 历史
    await request(server()).delete('/api/posts/' + repost.id).set(cookieHeader(cCookie)).expect(200);
    bNotes = await request(server()).get('/api/notifications').set(cookieHeader(bCookie)).expect(200);
    expect(bNotes.body.unreadCount).toBe(0);
    expect(bNotes.body.items).toHaveLength(1);
    expect(bNotes.body.items[0].type).toBe('LIKE');
    const feedAfterRepostDelete = await request(server()).get('/api/posts?scope=all').set(cookieHeader(aCookie)).expect(200);
    expect(feedAfterRepostDelete.body.items.map((item: { id: number }) => item.id)).not.toContain(repost.id);
  });
});
