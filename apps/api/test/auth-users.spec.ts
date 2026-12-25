import request from 'supertest';
import { createTestApp, type TestApp } from './helpers/test-app';
import { adminCookie, cookieHeader, createAdmin, createSchool, createUser, createWhitelist, pngBuffer, userCookie, writeUpload } from './helpers/fixtures';

function setCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (!raw) {
    return [];
  }
  return Array.isArray(raw) ? raw : [raw];
}

function sessionCookie(res: request.Response, name = 'meet_session'): string {
  const found = setCookies(res).find((value) => value.startsWith(name + '='));
  if (!found) {
    throw new Error('missing cookie ' + name);
  }
  return found.split(';')[0];
}

function baseProfile(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    nickname: '小满',
    gender: 'FEMALE',
    birthDate: '2004-03-21',
    mbti: 'INFP',
    personalityTags: ['慢热', '安静'],
    hobbies: ['音乐', '电影', '阅读'],
    bio: '喜欢在图书馆看书，也爱散步。',
    major: '计算机学院',
    grade: 'JUNIOR',
    preferredGender: 'ANY',
    ...overrides,
  };
}

function expectValidationField(res: request.Response, field: string): void {
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('VALIDATION_ERROR');
  const fields = (res.body.error.details?.fields ?? []) as Array<{ field: string; message: string }>;
  expect(fields.some((item) => item.field === field)).toBe(true);
}

describe('认证、资料与隐私（API 集成）', () => {
  let ctx: TestApp;
  let schoolId: number;
  let adminId: number;

  beforeAll(async () => {
    ctx = await createTestApp();
    const school = await createSchool(ctx.prisma, 'QH', '青禾大学');
    schoolId = school.id;
    for (const no of ['20269001', '20269002', '20269003', '20269004', '20269005', '20269006']) {
      await createWhitelist(ctx.prisma, schoolId, no);
    }
    const admin = await createAdmin(ctx.prisma);
    adminId = admin.id;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('GET /api/health 与公开学校列表', async () => {
    const health = await request(ctx.app.getHttpServer()).get('/api/health').expect(200);
    expect(health.body).toEqual({ status: 'ok' });
    const schools = await request(ctx.app.getHttpServer()).get('/api/schools').expect(200);
    expect(schools.body.items).toEqual([{ id: schoolId, code: 'QH', name: '青禾大学' }]);
  });

  it('注册：白名单成功、Cookie 属性、身份字段；规范化去空格转大写', async () => {
    const server = ctx.app.getHttpServer();
    const res = await request(server)
      .post('/api/auth/register')
      .send({ schoolId, studentNo: ' 2026 9001 ', password: 'Meet@123456' })
      .expect(201);
    expect(res.body.user).toMatchObject({ school: { id: schoolId, code: 'QH', name: '青禾大学' }, studentNo: '20269001', status: 'ACTIVE', onboardingCompleted: false });
    expect(res.body.user.id).toEqual(expect.any(Number));
    const cookies = setCookies(res);
    const session = cookies.find((value) => value.startsWith('meet_session='));
    expect(session).toBeDefined();
    const raw = session as string;
    expect(raw).toMatch(/meet_session=[^;]+/);
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/SameSite=Lax/i);
    expect(raw).toMatch(/Path=\//);
    expect(raw).toMatch(/Max-Age=604800/);
    expect(raw).not.toMatch(/Secure/);
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
  });

  it('注册：弱密码 / 非法字段 / 学校不存在 / 非白名单 / 重复注册', async () => {
    const server = ctx.app.getHttpServer();
    // 弱密码（无数字）
    const weak = await request(server)
      .post('/api/auth/register')
      .send({ schoolId, studentNo: '20269003', password: 'abcdefgh' })
      .expect(400);
    expectValidationField(weak, 'password');
    const weak2 = await request(server)
      .post('/api/auth/register')
      .send({ schoolId, studentNo: '20269003', password: '1234567' })
      .expect(400);
    expectValidationField(weak2, 'password');
    // 未知字段被拒绝
    const extra = await request(server)
      .post('/api/auth/register')
      .send({ schoolId, studentNo: '20269003', password: 'Meet@123456', role: 'admin' })
      .expect(400);
    expectValidationField(extra, 'role');
    // 学校不存在
    const badSchool = await request(server)
      .post('/api/auth/register')
      .send({ schoolId: 99999, studentNo: '20269003', password: 'Meet@123456' })
      .expect(400);
    expectValidationField(badSchool, 'schoolId');
    // 非白名单
    const notListed = await request(server)
      .post('/api/auth/register')
      .send({ schoolId, studentNo: '20269999', password: 'Meet@123456' })
      .expect(400);
    expect(notListed.body.error.code).toBe('STUDENT_ID_NOT_WHITELISTED');
    expect(notListed.body.error.message).toContain('认证名单');
    // 重复注册
    const dup = await request(server)
      .post('/api/auth/register')
      .send({ schoolId, studentNo: '20269001', password: 'Meet@123456' })
      .expect(409);
    expect(dup.body.error.code).toBe('STUDENT_ID_ALREADY_REGISTERED');
  });

  it('登录：成功（新 Cookie）、错误统一 401、禁用 403、登出与 auth/me', async () => {
    const server = ctx.app.getHttpServer();
    // 先注册 20269002 用于登录
    await request(server).post('/api/auth/register').send({ schoolId, studentNo: '20269002', password: 'Meet@123456' }).expect(201);

    const ok = await request(server).post('/api/auth/login').send({ schoolId, studentNo: '2026 9002', password: 'Meet@123456' }).expect(200);
    expect(ok.body.user).toMatchObject({ studentNo: '20269002', onboardingCompleted: false, status: 'ACTIVE' });
    const cookie = sessionCookie(ok);

    // 错误密码 / 不存在学号统一 401 INVALID_CREDENTIALS
    const wrong = await request(server).post('/api/auth/login').send({ schoolId, studentNo: '20269002', password: 'WrongPass123' }).expect(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    const missing = await request(server).post('/api/auth/login').send({ schoolId, studentNo: '20269998', password: 'Meet@123456' }).expect(401);
    expect(missing.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrong.body.error.message).toBe(missing.body.error.message);

    // 禁用用户：密码正确也返回 403 ACCOUNT_DISABLED（用夹具用户避免消耗登录限流）
    const disabled = await createUser(ctx.prisma, { schoolId, studentNo: '20269006', status: 'DISABLED', password: 'Meet@123456' });
    const disabledLogin = await request(server).post('/api/auth/login').send({ schoolId, studentNo: disabled.user.studentNo, password: 'Meet@123456' }).expect(403);
    expect(disabledLogin.body.error.code).toBe('ACCOUNT_DISABLED');

    // auth/me：带 Cookie 返回身份；无 Cookie / 伪造 Cookie 401
    const me = await request(server).get('/api/auth/me').set(cookieHeader(cookie)).expect(200);
    expect(me.body.user.studentNo).toBe('20269002');
    const anon = await request(server).get('/api/auth/me').expect(401);
    expect(anon.body.error.code).toBe('UNAUTHENTICATED');
    const forged = await request(server).get('/api/auth/me').set(cookieHeader('meet_session=abc.def.ghi')).expect(401);
    expect(forged.body.error.code).toBe('UNAUTHENTICATED');
    const tampered = await request(server).get('/api/auth/me').set({ Cookie: 'meet_session=' + cookie.split('=')[1] + 'x' }).expect(401);
    expect(tampered.body.error.code).toBe('UNAUTHENTICATED');

    // 登出清除 Cookie（Max-Age=0 / Expires 过去），随后无 Cookie 访问 401
    const out = await request(server).post('/api/auth/logout').set(cookieHeader(cookie)).expect(204);
    const cleared = setCookies(out).find((value) => value.startsWith('meet_session='));
    expect(cleared).toBeDefined();
    expect(cleared as string).toMatch(/meet_session=;/);
    expect(cleared as string).toMatch(/Expires=Thu, 01 Jan 1970/);
    await request(server).get('/api/auth/me').expect(401);
  });

  it('管理员 Cookie 不能访问用户接口，用户 Cookie 不能访问管理接口', async () => {
    const server = ctx.app.getHttpServer();
    const adminAuth = await request(server).get('/api/auth/me').set(cookieHeader(adminCookie(adminId))).expect(401);
    expect(adminAuth.body.error.code).toBe('UNAUTHENTICATED');
    const user = await createUser(ctx.prisma, { schoolId, studentNo: '20269005' });
    const userOnAdmin = await request(server).get('/api/admin/stats').set(cookieHeader(userCookie(user.user.id))).expect(401);
    expect(userOnAdmin.body.error.code).toBe('UNAUTHENTICATED');
    const anonOnAdmin = await request(server).get('/api/admin/stats').expect(401);
    expect(anonOnAdmin.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('未完善资料：仅 auth/me、users/me、资料提交、头像上传可用；主功能 403 PROFILE_INCOMPLETE', async () => {
    const server = ctx.app.getHttpServer();
    const user = await createUser(ctx.prisma, { schoolId, studentNo: '20269004', withProfile: false, onboardingCompleted: false });
    const cookie = userCookie(user.user.id);
    const me = await request(server).get('/api/users/me').set(cookieHeader(cookie)).expect(200);
    expect(me.body.profile).toBeNull();
    expect(me.body.user.onboardingCompleted).toBe(false);
    const identity = await request(server).get('/api/auth/me').set(cookieHeader(cookie)).expect(200);
    expect(identity.body.user.onboardingCompleted).toBe(false);

    for (const [method, url] of [
      ['get', '/api/posts'],
      ['post', '/api/matching/draw'],
      ['get', '/api/matching/history'],
      ['get', '/api/notifications'],
      ['get', '/api/chat/conversations'],
      ['get', '/api/checkins/friends'],
      ['get', '/api/achievements'],
      ['get', '/api/follows/friends'],
      ['patch', '/api/users/me/preferences'],
    ] as Array<[string, string]>) {
      const res = await (request(server) as unknown as Record<string, (url: string) => request.Test>)[method](url).set(cookieHeader(cookie));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('PROFILE_INCOMPLETE');
    }

    // 提交资料后解锁
    const patched = await request(server).put('/api/users/me/profile').set(cookieHeader(cookie)).send(baseProfile({ nickname: '阿青' })).expect(200);
    expect(patched.body.user.onboardingCompleted).toBe(true);
    expect(patched.body.profile.zodiac).toBe('ARIES');
    await request(server).get('/api/posts').set(cookieHeader(cookie)).expect(200);
  });

  it('资料：星座服务端计算、校验规则、敏感词与头像 URL', async () => {
    const server = ctx.app.getHttpServer();
    const user = await createUser(ctx.prisma, { schoolId, studentNo: '20269007', withProfile: false, onboardingCompleted: false });
    const agent = request.agent(server);
    // 直接注入 Cookie 的 agent 不方便；改用 header 发送
    const cookie = userCookie(user.user.id);
    const put = (body: Record<string, unknown>) => request(server).put('/api/users/me/profile').set(cookieHeader(cookie)).send(body);

    // 完整提交、星座由服务端计算
    const aquarius = await put(baseProfile({ nickname: '水瓶同学', birthDate: '2000-01-20' })).expect(200);
    expect(aquarius.body.profile.zodiac).toBe('AQUARIUS');
    expect(aquarius.body.profile.birthDate).toBe('2000-01-20');
    const capricorn = await put(baseProfile({ nickname: '摩羯同学', birthDate: '2000-12-22' })).expect(200);
    expect(capricorn.body.profile.zodiac).toBe('CAPRICORN');
    const aries = await put(baseProfile()).expect(200);
    expect(aries.body.profile.zodiac).toBe('ARIES');
    expect(aries.body.profile.personalityTags).toEqual(['慢热', '安静']);
    expect(aries.body.profile.hobbies).toEqual(['音乐', '电影', '阅读']);
    expect(aries.body.stats).toEqual({ followingCount: 0, followerCount: 0, mutualCount: 0 });

    // 昵称长度（码点）与换行
    expectValidationField(await put(baseProfile({ nickname: '小' })), 'nickname');
    expectValidationField(await put(baseProfile({ nickname: '一二三四五六七八九十十一十二十三' })), 'nickname');
    expectValidationField(await put(baseProfile({ nickname: '小\n满' })), 'nickname');
    // 标签数量 / 重复 / 非法
    expectValidationField(await put(baseProfile({ personalityTags: ['慢热'] })), 'personalityTags');
    expectValidationField(await put(baseProfile({ personalityTags: ['慢热', '慢热'] })), 'personalityTags');
    expectValidationField(await put(baseProfile({ personalityTags: ['慢热', '不存在'] })), 'personalityTags');
    expectValidationField(await put(baseProfile({ hobbies: ['音乐', '电影'] })), 'hobbies');
    expectValidationField(await put(baseProfile({ hobbies: ['音乐', '音乐', '电影'] })), 'hobbies');
    // 枚举 / 日期
    expectValidationField(await put(baseProfile({ mbti: 'ABCD' })), 'mbti');
    expectValidationField(await put(baseProfile({ gender: 'OTHER' })), 'gender');
    expectValidationField(await put(baseProfile({ preferredGender: 'X' })), 'preferredGender');
    expectValidationField(await put(baseProfile({ grade: 'PHD' })), 'grade');
    const future = await put(baseProfile({ birthDate: '2099-01-01' }));
    expectValidationField(future, 'birthDate');
    expect(future.body.error.details.fields.some((item: { message: string }) => item.message.includes('晚于今天'))).toBe(true);
    expectValidationField(await put(baseProfile({ birthDate: '2003-02-30' })), 'birthDate');
    expectValidationField(await put(baseProfile({ birthDate: '2003/02/30' })), 'birthDate');
    // 简介/院系超长
    expectValidationField(await put(baseProfile({ bio: '很'.repeat(161) })), 'bio');
    expectValidationField(await put(baseProfile({ major: '院'.repeat(21) })), 'major');
    // 昵称/简介/院系敏感词
    const sNick = await put(baseProfile({ nickname: '代考小能手' }));
    expect(sNick.status).toBe(400);
    expect(sNick.body.error.code).toBe('SENSITIVE_CONTENT');
    expect(sNick.body.error.details.field).toBe('nickname');
    const sBio = await put(baseProfile({ bio: '可以帮忙代考，价格私聊' }));
    expect(sBio.status).toBe(400);
    expect(sBio.body.error.code).toBe('SENSITIVE_CONTENT');
    expect(sBio.body.error.details.field).toBe('bio');
    const sMajor = await put(baseProfile({ major: '赌博专业' }));
    expect(sMajor.status).toBe(400);
    expect(sMajor.body.error.code).toBe('SENSITIVE_CONTENT');
    expect(sMajor.body.error.details.field).toBe('major');
    // 未知字段
    expectValidationField(await put(baseProfile({ zodiac: 'ARIES' })), 'zodiac');
    expectValidationField(await put(baseProfile({ studentNo: '20269007' })), 'studentNo');

    // 头像 URL 校验
    expectValidationField(await put(baseProfile({ avatarUrl: '/uploads/avatar/missing.png' })), 'avatarUrl');
    expectValidationField(await put(baseProfile({ avatarUrl: '/uploads/post-image/x.png' })), 'avatarUrl');
    expectValidationField(await put(baseProfile({ avatarUrl: 'https://evil.example/a.png' })), 'avatarUrl');
    writeUpload(ctx.uploadDir, 'avatar', 'seed-avatar-test.png', pngBuffer());
    // 带未知字段 -> 400 VALIDATION_ERROR（forbidNonWhitelisted）
    const unknownField = await put(baseProfile({ avatarUrl: '/uploads/avatar/seed-avatar-test.png', extra: 'x' })).expect(400);
    expect(unknownField.body.error.code).toBe('VALIDATION_ERROR');
    const okAvatar = await put(baseProfile({ avatarUrl: '/uploads/avatar/seed-avatar-test.png', bio: '', major: null, grade: null })).expect(200);
    expect(okAvatar.body.profile.avatarUrl).toBe('/uploads/avatar/seed-avatar-test.png');
    expect(okAvatar.body.profile.bio).toBe('');
    expect(okAvatar.body.profile.major).toBeNull();
    expect(okAvatar.body.profile.grade).toBeNull();
    // 编辑可反复进行
    const edited = await put(baseProfile({ nickname: '编辑后昵称', preferredGender: 'SAME' })).expect(200);
    expect(edited.body.profile.nickname).toBe('编辑后昵称');
    expect(edited.body.profile.preferredGender).toBe('SAME');
    // 不完整提交被拒（完整提交语义）
    const partial = await request(server).put('/api/users/me/profile').set(cookieHeader(cookie)).send({ nickname: '只提交昵称' }).expect(400);
    expect(partial.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('偏好切换：PATCH preferences 影响资料与后续匹配（写入 preferredGender）', async () => {
    const server = ctx.app.getHttpServer();
    const user = await createUser(ctx.prisma, { schoolId, studentNo: '20269008' });
    const cookie = userCookie(user.user.id);
    const res = await request(server).patch('/api/users/me/preferences').set(cookieHeader(cookie)).send({ preferredGender: 'SAME' }).expect(200);
    expect(res.body.profile.preferredGender).toBe('SAME');
    expect(res.body.user.id).toBe(user.user.id);
    const bad = await request(server).patch('/api/users/me/preferences').set(cookieHeader(cookie)).send({ preferredGender: 'NOPE' }).expect(400);
    expectValidationField(bad, 'preferredGender');
    const extra = await request(server).patch('/api/users/me/preferences').set(cookieHeader(cookie)).send({ preferredGender: 'ANY', userId: 1 }).expect(400);
    expectValidationField(extra, 'userId');
    const me = await request(server).get('/api/users/me').set(cookieHeader(cookie)).expect(200);
    expect(me.body.profile.preferredGender).toBe('SAME');
  });

  it('公开资料：字段最小化（不泄露学号/生日/偏好）、关系与统计实时', async () => {
    const server = ctx.app.getHttpServer();
    const viewer = await createUser(ctx.prisma, { schoolId, studentNo: '20269010', nickname: '查看者' });
    const target = await createUser(ctx.prisma, { schoolId, studentNo: '20269011', nickname: '被查看者' });
    const other = await createUser(ctx.prisma, { schoolId, studentNo: '20269012', nickname: '路人甲' });
    const viewerCookie = userCookie(viewer.user.id);

    const before = await request(server).get('/api/users/' + target.user.id).set(cookieHeader(viewerCookie)).expect(200);
    expect(before.body).toMatchObject({
      id: target.user.id,
      nickname: '被查看者',
      school: { id: schoolId, name: '青禾大学' },
      gender: 'FEMALE',
      zodiac: 'ARIES',
      mbti: 'INFP',
      personalityTags: ['慢热', '安静', '理性', '认真'],
      hobbies: ['音乐', '电影', '阅读', '咖啡'],
      relationship: { isSelf: false, isFollowing: false, isFollowedBy: false, isMutual: false },
      stats: { followingCount: 0, followerCount: 0, mutualCount: 0 },
    });
    expect(before.body.joinedAt).toEqual(expect.any(String));
    const keys = Object.keys(before.body);
    expect(keys).not.toContain('studentNo');
    expect(keys).not.toContain('birthDate');
    expect(keys).not.toContain('preferredGender');
    expect(keys).not.toContain('passwordHash');
    expect(keys).not.toContain('status');
    expect(JSON.stringify(before.body)).not.toContain('20269011');
    expect(JSON.stringify(before.body)).not.toContain('2004-03-21');

    // 关系：viewer 关注 target；other 关注 viewer；target 未被回关
    await ctx.prisma.follow.create({ data: { followerId: viewer.user.id, followingId: target.user.id } });
    await ctx.prisma.follow.create({ data: { followerId: other.user.id, followingId: viewer.user.id } });
    const after = await request(server).get('/api/users/' + target.user.id).set(cookieHeader(viewerCookie)).expect(200);
    expect(after.body.relationship).toEqual({ isSelf: false, isFollowing: true, isFollowedBy: false, isMutual: false });
    // 统计属于被查看者 target：被 viewer 关注 -> followerCount=1
    expect(after.body.stats).toEqual({ followingCount: 0, followerCount: 1, mutualCount: 0 });
    // target 看 viewer：isFollowedBy=true；viewer 的统计 follower=1
    const targetView = await request(server).get('/api/users/' + viewer.user.id).set(cookieHeader(userCookie(target.user.id))).expect(200);
    expect(targetView.body.relationship).toEqual({ isSelf: false, isFollowing: false, isFollowedBy: true, isMutual: false });
    expect(targetView.body.stats).toEqual({ followingCount: 1, followerCount: 1, mutualCount: 0 });
    // 回关 -> 互关
    await ctx.prisma.follow.create({ data: { followerId: target.user.id, followingId: viewer.user.id } });
    const mutual = await request(server).get('/api/users/' + target.user.id).set(cookieHeader(viewerCookie)).expect(200);
    expect(mutual.body.relationship).toEqual({ isSelf: false, isFollowing: true, isFollowedBy: true, isMutual: true });
    expect(mutual.body.stats).toEqual({ followingCount: 1, followerCount: 1, mutualCount: 1 });
    // 自己看自己：isSelf=true
    const self = await request(server).get('/api/users/' + viewer.user.id).set(cookieHeader(viewerCookie)).expect(200);
    expect(self.body.relationship.isSelf).toBe(true);
    // 统计只计入 ACTIVE 且资料完善的用户：把 other 禁用后 followerCount 减少
    await ctx.prisma.user.update({ where: { id: other.user.id }, data: { status: 'DISABLED' } });
    const afterDisable = await request(server).get('/api/users/' + viewer.user.id).set(cookieHeader(viewerCookie)).expect(200);
    expect(afterDisable.body.stats.followerCount).toBe(1);
  });

  it('公开主页可见性：禁用 / 未完善 / 不存在统一 404；禁用后既有会话立即 403', async () => {
    const server = ctx.app.getHttpServer();
    const viewer = await createUser(ctx.prisma, { schoolId, studentNo: '20269020', nickname: '观察员' });
    const viewerCookie = userCookie(viewer.user.id);
    const disabled = await createUser(ctx.prisma, { schoolId, studentNo: '20269021', nickname: '已禁用', status: 'DISABLED' });
    const incomplete = await createUser(ctx.prisma, { schoolId, studentNo: '20269022', withProfile: false, onboardingCompleted: false });
    for (const id of [disabled.user.id, incomplete.user.id, 999999]) {
      const res = await request(server).get('/api/users/' + id).set(cookieHeader(viewerCookie)).expect(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
      const posts = await request(server).get('/api/users/' + id + '/posts').set(cookieHeader(viewerCookie)).expect(404);
      expect(posts.body.error.code).toBe('NOT_FOUND');
    }
    // 在线用户被禁用：既有 Cookie 立即失效
    const online = await createUser(ctx.prisma, { schoolId, studentNo: '20269023', nickname: '在线同学' });
    const onlineCookie = userCookie(online.user.id);
    await request(server).get('/api/users/me').set(cookieHeader(onlineCookie)).expect(200);
    await ctx.prisma.user.update({ where: { id: online.user.id }, data: { status: 'DISABLED' } });
    const blocked = await request(server).get('/api/users/me').set(cookieHeader(onlineCookie)).expect(403);
    expect(blocked.body.error.code).toBe('ACCOUNT_DISABLED');
    const authMe = await request(server).get('/api/auth/me').set(cookieHeader(onlineCookie)).expect(403);
    expect(authMe.body.error.code).toBe('ACCOUNT_DISABLED');
  });

  it('错误结构：404 未知路由、非法路径参数、非法 JSON 均返回统一 error 模型', async () => {
    const server = ctx.app.getHttpServer();
    const notFound = await request(server).get('/api/not-exist-route').expect(404);
    expect(notFound.body).toEqual({ error: { code: 'NOT_FOUND', message: expect.any(String) } });
    expect(JSON.stringify(notFound.body)).not.toContain('stack');
    const probe = await createUser(ctx.prisma, { schoolId, studentNo: '20269030', nickname: '探针同学' });
    const badParam = await request(server).get('/api/users/not-a-number').set(cookieHeader(userCookie(probe.user.id))).expect(400);
    expect(badParam.body.error.code).toBe('VALIDATION_ERROR');
    const badJson = await request(server)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"schoolId": 1, "studentNo": ')
      .expect(400);
    expect(badJson.body.error.code).toBe('VALIDATION_ERROR');
  });
});
