import request from 'supertest';
import { computeCompatibility } from '@meet/shared';
import { createTestApp, type TestApp } from './helpers/test-app';
import {
  adminCookie,
  cookieHeader,
  createAdmin,
  createSchool,
  createUser,
  createWhitelist,
  jpegBuffer,
  resetDatabase,
  userCookie,
  writeUpload,
} from './helpers/fixtures';

describe('管理后台：管理员会话、概览、学校白名单、用户与举报处理（API 集成）', () => {
  let ctx: TestApp;
  let adminId: number;
  let admin: { id: number; username: string };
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
    const created = await createAdmin(ctx.prisma);
    admin = { id: created.id, username: created.username };
    adminId = created.id;
    writeUpload(ctx.uploadDir, 'post-image', 'seed-post-01.jpg', jpegBuffer());
  });

  const server = () => ctx.app.getHttpServer();
  const adminHeader = () => cookieHeader(adminCookie(adminId));

  async function makeUser(studentNo: string, nickname: string, options: { schoolId?: number; status?: 'ACTIVE' | 'DISABLED'; withProfile?: boolean } = {}) {
    const { user } = await createUser(ctx.prisma, { schoolId: options.schoolId ?? schoolId, studentNo, nickname, status: options.status, withProfile: options.withProfile });
    return user;
  }

  it('管理员登录 / 登出 / me：独立 Cookie 与密钥；用户 Cookie 不能访问管理接口，管理员 Cookie 不能访问用户接口', async () => {
    // 错误密码 / 不存在用户 -> 401 INVALID_CREDENTIALS
    let res = await request(server()).post('/api/admin/auth/login').send({ username: 'admin', password: 'WrongPass123' }).expect(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    res = await request(server()).post('/api/admin/auth/login').send({ username: 'nobody', password: 'MeetAdmin@123456' }).expect(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');

    // 登录成功：独立 Cookie（HttpOnly / SameSite=Lax / 7 天）
    const login = await request(server()).post('/api/admin/auth/login').send({ username: 'admin', password: 'MeetAdmin@123456' }).expect(200);
    expect(login.body).toEqual({ admin: { id: admin.id, username: 'admin' } });
    const raw = login.headers['set-cookie'];
    const cookies = Array.isArray(raw) ? raw : [raw];
    const session = cookies.find((value) => value.startsWith('meet_admin_session='));
    expect(session).toBeDefined();
    expect(session as string).toMatch(/HttpOnly/i);
    expect(session as string).toMatch(/SameSite=Lax/i);
    expect(session as string).toMatch(/Max-Age=604800/);
    expect(cookies.some((value) => value.startsWith('meet_session='))).toBe(false);
    const adminSession = (session as string).split(';')[0];

    // me
    const me = await request(server()).get('/api/admin/auth/me').set(cookieHeader(adminSession)).expect(200);
    expect(me.body).toEqual({ admin: { id: admin.id, username: 'admin' } });

    // 登出：清除 Cookie
    const out = await request(server()).post('/api/admin/auth/logout').set(cookieHeader(adminSession)).expect(204);
    const outCookies = out.headers['set-cookie'];
    const cleared = (Array.isArray(outCookies) ? outCookies : [outCookies]).find((value) => value.startsWith('meet_admin_session=')) as string;
    expect(cleared).toMatch(/meet_admin_session=;/);
    expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970/);
    // 未登录访问 me / 管理接口 -> 401
    await request(server()).get('/api/admin/auth/me').expect(401);
    await request(server()).get('/api/admin/stats').expect(401);

    // 用户 Cookie 不能访问管理接口（各端点同为 401）
    const user = await makeUser('20230101', '普通同学');
    const userHeader = cookieHeader(userCookie(user.id));
    for (const [method, url] of [
      ['get', '/api/admin/stats'],
      ['get', '/api/admin/schools'],
      ['post', '/api/admin/schools'],
      ['get', '/api/admin/whitelist'],
      ['post', '/api/admin/whitelist'],
      ['post', '/api/admin/whitelist/import'],
      ['delete', '/api/admin/whitelist/1'],
      ['get', '/api/admin/users'],
      ['patch', '/api/admin/users/1/status'],
      ['get', '/api/admin/reports'],
      ['post', '/api/admin/reports/1/resolve'],
    ] as Array<[string, string]>) {
      const response = await (request(server()) as unknown as Record<string, (url: string) => request.Test>)[method](url).set(userHeader).send({});
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    }
    // 管理员 Cookie 不能访问用户接口
    const asUser = await request(server()).get('/api/users/me').set(cookieHeader(adminSession)).expect(401);
    expect(asUser.body.error.code).toBe('UNAUTHENTICATED');
    const adminOnAuthMe = await request(server()).get('/api/auth/me').set(adminHeader()).expect(401);
    expect(adminOnAuthMe.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('概览统计：用户 / 学校 / 白名单 / 动态 / 评论 / 举报 / 扭蛋 / 打卡 / 成就', async () => {
    const school2 = await createSchool(ctx.prisma, 'LJ', '临江大学');
    const u1 = await makeUser('20230001', '活跃甲');
    const u2 = await makeUser('20230003', '活跃乙', { schoolId: school2.id });
    await makeUser('20230004', '禁用丙', { status: 'DISABLED', withProfile: false });
    await makeUser('20230005', '未完善丁', { withProfile: false });
    await createWhitelist(ctx.prisma, schoolId, '20230001');
    await createWhitelist(ctx.prisma, schoolId, '20230002');
    await createWhitelist(ctx.prisma, school2.id, '20230003');
    // 动态：2 ACTIVE + 1 REMOVED；评论：1 ACTIVE + 1 REMOVED
    const p1 = await ctx.prisma.post.create({ data: { authorId: u1.id, content: '动态一', status: 'ACTIVE', createdAt: new Date('2026-12-20T10:00:00Z') } });
    await ctx.prisma.post.create({ data: { authorId: u1.id, content: '动态二', status: 'ACTIVE', createdAt: new Date('2026-12-20T11:00:00Z') } });
    await ctx.prisma.post.create({ data: { authorId: u2.id, content: '已下架', status: 'REMOVED', removedAt: new Date(), createdAt: new Date('2026-12-20T12:00:00Z') } });
    const c1 = await ctx.prisma.comment.create({ data: { postId: p1.id, authorId: u2.id, content: '评论一', status: 'ACTIVE', createdAt: new Date('2026-12-20T13:00:00Z') } });
    await ctx.prisma.comment.create({ data: { postId: p1.id, authorId: u1.id, content: '已删评论', status: 'REMOVED', removedAt: new Date(), createdAt: new Date('2026-12-20T14:00:00Z') } });
    // 举报：1 PENDING + 1 RESOLVED
    await ctx.prisma.report.create({ data: { reporterId: u2.id, targetType: 'POST', targetId: p1.id, reason: 'SPAM', status: 'PENDING' } });
    await ctx.prisma.report.create({ data: { reporterId: u1.id, targetType: 'COMMENT', targetId: c1.id, reason: 'OTHER', status: 'RESOLVED', action: 'DISMISS', handledByAdminId: adminId, handledAt: new Date() } });
    await ctx.prisma.matchDraw.create({ data: { userId: u1.id, targetId: u2.id, criteriaJson: '{}', breakdownJson: '{}', compatibility: 60 } });
    await ctx.prisma.checkin.create({ data: { pairKey: '1:2', userAId: Math.min(u1.id, u2.id), userBId: Math.max(u1.id, u2.id), date: '2026-12-24', registeredById: u1.id } });
    await ctx.prisma.friendshipAchievement.create({ data: { pairKey: '1:2', userAId: Math.min(u1.id, u2.id), userBId: Math.max(u1.id, u2.id), milestone: 3, unlockedAt: new Date() } });

    const res = await request(server()).get('/api/admin/stats').set(adminHeader()).expect(200);
    expect(res.body).toEqual({
      users: { total: 4, active: 3, disabled: 1, onboarded: 2 },
      schools: 2,
      whitelist: { total: 3, used: 2, unused: 1 },
      posts: { total: 3, active: 2, removed: 1 },
      comments: { total: 2, active: 1, removed: 1 },
      reports: { pending: 1, resolved: 1 },
      matches: 1,
      checkins: 1,
      achievements: 1,
    });
    // 统计随禁用 / 新增实时变化
    await request(server()).patch('/api/admin/users/' + u2.id + '/status').set(adminHeader()).send({ status: 'DISABLED' }).expect(200);
    const after = await request(server()).get('/api/admin/stats').set(adminHeader()).expect(200);
    expect(after.body.users).toEqual({ total: 4, active: 2, disabled: 2, onboarded: 2 });
  });

  it('学校：列表含白名单统计；新增校验唯一与格式；不提供修改 / 删除', async () => {
    await createWhitelist(ctx.prisma, schoolId, '20230001');
    await createWhitelist(ctx.prisma, schoolId, '20230002');
    await createWhitelist(ctx.prisma, schoolId, '20230003');
    const u = await makeUser('20230002', '已使用学号');
    void u;

    let res = await request(server()).get('/api/admin/schools').set(adminHeader()).expect(200);
    expect(res.body.items).toEqual([{ id: schoolId, code: 'QH', name: '青禾大学', whitelistCount: 3, usedCount: 1, createdAt: expect.any(String) }]);

    // 新增（编码去空格转大写；名称去首尾空白）
    res = await request(server()).post('/api/admin/schools').set(adminHeader()).send({ code: ' zx ', name: ' 知行大学 ' }).expect(201);
    expect(res.body).toMatchObject({ code: 'ZX', name: '知行大学', whitelistCount: 0, usedCount: 0 });
    const newId = res.body.id as number;
    res = await request(server()).get('/api/admin/schools').set(adminHeader()).expect(200);
    expect(res.body.items.map((item: { code: string }) => item.code)).toEqual(['QH', 'ZX']);

    // 唯一冲突 -> 409 SCHOOL_DUPLICATE
    res = await request(server()).post('/api/admin/schools').set(adminHeader()).send({ code: 'QH', name: '另一所大学' }).expect(409);
    expect(res.body.error.code).toBe('SCHOOL_DUPLICATE');
    res = await request(server()).post('/api/admin/schools').set(adminHeader()).send({ code: 'XX', name: '青禾大学' }).expect(409);
    expect(res.body.error.code).toBe('SCHOOL_DUPLICATE');
    // 格式校验
    res = await request(server()).post('/api/admin/schools').set(adminHeader()).send({ code: 'A', name: '一两字大学' }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    res = await request(server()).post('/api/admin/schools').set(adminHeader()).send({ code: 'TOOLONG', name: '太长的编码大学' }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    res = await request(server()).post('/api/admin/schools').set(adminHeader()).send({ code: 'AB', name: '短' }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    res = await request(server()).post('/api/admin/schools').set(adminHeader()).send({ code: 'AB', name: '名'.repeat(21) }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    res = await request(server()).post('/api/admin/schools').set(adminHeader()).send({ code: 'AB', name: '正常大学', extra: 1 }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    // 不提供删除 / 修改学校
    await request(server()).delete('/api/admin/schools/' + newId).set(adminHeader()).expect(404);
    await request(server()).patch('/api/admin/schools/' + newId).set(adminHeader()).send({ name: '改名大学' }).expect(404);
  });

  it('白名单：单条新增 / 规范化学号 / 重复 409 / 列表筛选与分页 / 删除（已使用 409）', async () => {
    // 单条新增：去空格转大写、备注去空白
    let res = await request(server()).post('/api/admin/whitelist').set(adminHeader()).send({ schoolId, studentNo: ' 2026 9001 ', note: '  新生  ' }).expect(201);
    const item = res.body;
    expect(item).toMatchObject({ school: { id: schoolId, code: 'QH', name: '青禾大学' }, studentNo: '20269001', note: '新生', used: false, usedBy: null });
    expect(item.id).toEqual(expect.any(Number));
    // 重复 -> 409 WHITELIST_DUPLICATE
    res = await request(server()).post('/api/admin/whitelist').set(adminHeader()).send({ schoolId, studentNo: '20269001' }).expect(409);
    expect(res.body.error.code).toBe('WHITELIST_DUPLICATE');
    // 校验：学校不存在 / 学号格式 / 备注过长 / 未知字段
    res = await request(server()).post('/api/admin/whitelist').set(adminHeader()).send({ schoolId: 99999, studentNo: '20269002' }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.fields[0].field).toBe('schoolId');
    res = await request(server()).post('/api/admin/whitelist').set(adminHeader()).send({ schoolId, studentNo: '123' }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.fields[0].field).toBe('studentNo');
    res = await request(server()).post('/api/admin/whitelist').set(adminHeader()).send({ schoolId, studentNo: '20269009', note: '长'.repeat(51) }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.fields[0].field).toBe('note');
    res = await request(server()).post('/api/admin/whitelist').set(adminHeader()).send({ schoolId, studentNo: '20269009', extra: 1 }).expect(400);

    // 再插两条：一条被使用（有用户）、一条未使用（其他学校）
    const school2 = await createSchool(ctx.prisma, 'LJ', '临江大学');
    const usedUser = await makeUser('20269002', '已注册同学');
    await createWhitelist(ctx.prisma, schoolId, '20269002');
    await createWhitelist(ctx.prisma, schoolId, '20269003');
    await createWhitelist(ctx.prisma, school2.id, '20269010');
    void usedUser;

    // 列表：按创建时间倒序；含 used / usedBy
    res = await request(server()).get('/api/admin/whitelist').set(adminHeader()).expect(200);
    expect(res.body.total).toBe(4);
    expect(res.body.page).toBe(1);
    expect(res.body.pageSize).toBe(20);
    expect(res.body.items).toHaveLength(4);
    expect(res.body.items.map((w: { studentNo: string }) => w.studentNo)).toEqual(['20269010', '20269003', '20269002', '20269001']);
    const used = res.body.items.find((w: { school: { code: string }; studentNo: string }) => w.school.code === 'QH' && w.studentNo === '20269002');
    expect(used).toMatchObject({ used: true, usedBy: { id: usedUser.id, nickname: '已注册同学' } });
    const unused = res.body.items.find((w: { school: { code: string }; studentNo: string }) => w.school.code === 'QH' && w.studentNo === '20269001');
    expect(unused).toMatchObject({ used: false, usedBy: null });

    // 筛选：usage=used / unused；schoolId；query（学号 / 备注）；分页
    res = await request(server()).get('/api/admin/whitelist?usage=used').set(adminHeader()).expect(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0]).toMatchObject({ studentNo: '20269002', used: true });
    res = await request(server()).get('/api/admin/whitelist?usage=unused&schoolId=' + schoolId).set(adminHeader()).expect(200);
    expect(res.body.total).toBe(2);
    expect(res.body.items.map((w: { studentNo: string }) => w.studentNo).sort()).toEqual(['20269001', '20269003']);
    res = await request(server()).get('/api/admin/whitelist?query=9001').set(adminHeader()).expect(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0].studentNo).toBe('20269001');
    res = await request(server()).get('/api/admin/whitelist?query=' + encodeURIComponent('新生')).set(adminHeader()).expect(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0].studentNo).toBe('20269001');
    res = await request(server()).get('/api/admin/whitelist?page=2&pageSize=2').set(adminHeader()).expect(200);
    expect(res.body).toMatchObject({ total: 4, page: 2, pageSize: 2 });
    expect(res.body.items).toHaveLength(2);
    res = await request(server()).get('/api/admin/whitelist?pageSize=999').set(adminHeader()).expect(200);
    expect(res.body.pageSize).toBe(100);
    await request(server()).get('/api/admin/whitelist?usage=bad').set(adminHeader()).expect(400);
    await request(server()).get('/api/admin/whitelist?schoolId=abc').set(adminHeader()).expect(400);

    // 删除未使用 -> 200；已使用 -> 409 WHITELIST_IN_USE；不存在 -> 404
    res = await request(server()).delete('/api/admin/whitelist/' + item.id).set(adminHeader()).expect(200);
    expect(res.body).toEqual({ removed: true });
    await request(server()).delete('/api/admin/whitelist/' + item.id).set(adminHeader()).expect(404);
    res = await request(server()).delete('/api/admin/whitelist/' + used.id).set(adminHeader()).expect(409);
    expect(res.body.error.code).toBe('WHITELIST_IN_USE');
    expect(await ctx.prisma.studentWhitelist.count()).toBe(3);
  });

  it('CSV 导入：表头 / 引号与转义 / 空行 / 大小写空格 / 重复跳过 / 行级错误 / 部分成功 / 上限 1000', async () => {
    const school2 = await createSchool(ctx.prisma, 'LJ', '临江大学');
    await createWhitelist(ctx.prisma, schoolId, '20230001');
    const csv = [
      'schoolCode,studentNo,note',
      'QH, 2026 9001 ,第一行,注释', // 4 列 -> 错误行
      'qh,20269001,"备注,带逗号"',
      'LJ,20269002,"带""引号""的备注"',
      'QH,20230001,已存在', // 数据库已存在 -> skipped
      'QH,20269001,本批重复', // 本批已导入 -> skipped
      '',
      'ZZ,20269003,未知学校', // 错误：学校不存在
      'QH,123,学号太短', // 错误：学号格式
      'QH,20269004,' + '长'.repeat(51), // 错误：备注过长
      '  QH  ,  20269005  ,正常备注',
    ].join('\r\n');
    let res = await request(server()).post('/api/admin/whitelist/import').set(adminHeader()).send({ csv }).expect(200);
    expect(res.body.totalDataRows).toBe(9);
    expect(res.body.imported).toBe(3);
    expect(res.body.skipped).toBe(2);
    expect(res.body.errors).toHaveLength(4);
    // 行号与原因（含表头与空行后的物理行号）
    const errorLines = res.body.errors.map((e: { line: number }) => e.line).sort((a: number, b: number) => a - b);
    expect(errorLines).toEqual([2, 8, 9, 10]);
    const byLine = new Map(res.body.errors.map((e: { line: number }) => [e.line, e]));
    expect((byLine.get(2) as { message: string }).message).toContain('列数');
    expect((byLine.get(8) as { message: string }).message).toContain('ZZ');
    expect((byLine.get(9) as { studentNo?: string }).studentNo).toBe('123');
    expect((byLine.get(10) as { message: string }).message).toContain('备注');
    // 落库：翻译后的数据正确（含引号 / 逗号 / 大小写空格规范化）
    const rows = await ctx.prisma.studentWhitelist.findMany({ orderBy: { id: 'asc' } });
    const imported = rows.filter((row) => ['20269001', '20269002', '20269005'].includes(row.studentNo));
    expect(imported).toHaveLength(3);
    const qh = imported.find((row) => row.studentNo === '20269001');
    expect(qh).toMatchObject({ schoolId, note: '备注,带逗号' });
    const lj = imported.find((row) => row.studentNo === '20269002');
    expect(lj).toMatchObject({ schoolId: school2.id, note: '带"引号"的备注' });
    const spaced = imported.find((row) => row.studentNo === '20269005');
    expect(spaced).toMatchObject({ schoolId, note: '正常备注' });
    // 重复导入：全部 skipped（已存在），无错误
    res = await request(server()).post('/api/admin/whitelist/import').set(adminHeader()).send({ csv }).expect(200);
    expect(res.body).toMatchObject({ imported: 0, skipped: 5, totalDataRows: 9 });
    expect(res.body.errors).toHaveLength(4);

    // 无表头 CSV（含 UTF-8 BOM）
    const noHeader = '\ufeffQH,20269011,无表头一\r\nLJ,20269012,无表头二\r\n';
    res = await request(server()).post('/api/admin/whitelist/import').set(adminHeader()).send({ csv: noHeader }).expect(200);
    expect(res.body).toMatchObject({ imported: 2, skipped: 0, errors: [], totalDataRows: 2 });
    // 空 CSV -> 0 行
    res = await request(server()).post('/api/admin/whitelist/import').set(adminHeader()).send({ csv: '' }).expect(200);
    expect(res.body).toEqual({ imported: 0, skipped: 0, errors: [], totalDataRows: 0 });
    // 缺少 csv 字段 / 非字符串 -> 400
    await request(server()).post('/api/admin/whitelist/import').set(adminHeader()).send({}).expect(400);
    await request(server()).post('/api/admin/whitelist/import').set(adminHeader()).send({ csv: 123 }).expect(400);
    // 超过 1000 条数据行 -> 400
    const tooMany = Array.from({ length: 1001 }, (_, i) => 'QH,' + String(20270000 + i) + ',x').join('\n');
    const tooManyRes = await request(server()).post('/api/admin/whitelist/import').set(adminHeader()).send({ csv: tooMany }).expect(400);
    expect(tooManyRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(tooManyRes.body.error.details.fields[0].field).toBe('csv');
    // 恰好 1000 行允许（用无表头 + 未存在学号，避免与上面冲突）
    const exactly = Array.from({ length: 1000 }, (_, i) => 'QH,' + String(20280000 + i) + ',x').join('\n');
    const ok = await request(server()).post('/api/admin/whitelist/import').set(adminHeader()).send({ csv: exactly }).expect(200);
    expect(ok.body).toMatchObject({ imported: 1000, skipped: 0, totalDataRows: 1000 });
  });

  it('用户管理：搜索 / 筛选 / 分页 / 字段；禁用后既有会话失效、内容隐藏，启用后恢复', async () => {
    const school2 = await createSchool(ctx.prisma, 'LJ', '临江大学');
    const u1 = await makeUser('20230101', '林小满');
    const u2 = await makeUser('20230201', '陈一诺', { schoolId: school2.id });
    const incomplete = await createUser(ctx.prisma, { schoolId, studentNo: '20230301', withProfile: false, onboardingCompleted: false });
    const disabled = await makeUser('20230401', '禁用同学', { status: 'DISABLED' });

    // 全量列表：包含禁用与未完善；默认按注册时间倒序（同毫秒按 id 倒序）；字段不含敏感项
    let res = await request(server()).get('/api/admin/users').set(adminHeader()).expect(200);
    expect(res.body.total).toBe(4);
    expect(res.body.page).toBe(1);
    expect(res.body.pageSize).toBe(20);
    const allIds = res.body.items.map((u: { id: number }) => u.id);
    expect(allIds).toEqual(expect.arrayContaining([u1.id, u2.id, incomplete.user.id, disabled.id]));
    const rowIncomplete = res.body.items.find((u: { id: number }) => u.id === incomplete.user.id);
    expect(rowIncomplete).toMatchObject({ nickname: null, avatarUrl: null, school: { id: schoolId, code: 'QH', name: '青禾大学' }, studentNo: '20230301', gender: null, mbti: null, status: 'ACTIVE', onboardingCompleted: false });
    expect(rowIncomplete.createdAt).toEqual(expect.any(String));
    expect(JSON.stringify(res.body.items)).not.toContain('passwordHash');
    const rowU1 = res.body.items.find((u: { id: number }) => u.id === u1.id);
    expect(rowU1).toMatchObject({ nickname: '林小满', school: { id: schoolId, name: '青禾大学' }, studentNo: '20230101', gender: 'FEMALE', mbti: 'INFP', status: 'ACTIVE', onboardingCompleted: true });

    // 搜索：昵称 / 学号（大小写不敏感）/ 学校名称 / 学校编码
    res = await request(server()).get('/api/admin/users?query=' + encodeURIComponent('一诺')).set(adminHeader()).expect(200);
    expect(res.body.items.map((u: { id: number }) => u.id)).toEqual([u2.id]);
    res = await request(server()).get('/api/admin/users?query=20230301').set(adminHeader()).expect(200);
    expect(res.body.items.map((u: { id: number }) => u.id)).toEqual([incomplete.user.id]);
    res = await request(server()).get('/api/admin/users?query=' + encodeURIComponent('临江')).set(adminHeader()).expect(200);
    expect(res.body.items.map((u: { id: number }) => u.id)).toEqual([u2.id]);
    res = await request(server()).get('/api/admin/users?query=lj').set(adminHeader()).expect(200);
    expect(res.body.items.map((u: { id: number }) => u.id)).toEqual([u2.id]);
    // 状态 / 学校筛选
    res = await request(server()).get('/api/admin/users?status=DISABLED').set(adminHeader()).expect(200);
    expect(res.body.items.map((u: { id: number }) => u.id)).toEqual([disabled.id]);
    res = await request(server()).get('/api/admin/users?status=ACTIVE').set(adminHeader()).expect(200);
    expect(res.body.total).toBe(3);
    res = await request(server()).get('/api/admin/users?schoolId=' + school2.id).set(adminHeader()).expect(200);
    expect(res.body.items.map((u: { id: number }) => u.id)).toEqual([u2.id]);
    // 分页
    res = await request(server()).get('/api/admin/users?page=2&pageSize=2').set(adminHeader()).expect(200);
    expect(res.body).toMatchObject({ total: 4, page: 2, pageSize: 2 });
    expect(res.body.items).toHaveLength(2);
    await request(server()).get('/api/admin/users?status=BAD').set(adminHeader()).expect(400);
    await request(server()).get('/api/admin/users?pageSize=999').set(adminHeader()).expect(200).then((r) => expect(r.body.pageSize).toBe(100));

    // 禁用用户：PATCH -> ADMIN；既有 Cookie 立即 403；动态隐藏；幂等；不存在 404；非法状态 400
    const post = await ctx.prisma.post.create({ data: { authorId: u1.id, content: '林小满的动态', status: 'ACTIVE', createdAt: new Date() } });
    res = await request(server()).patch('/api/admin/users/' + u1.id + '/status').set(adminHeader()).send({ status: 'DISABLED' }).expect(200);
    expect(res.body).toMatchObject({ id: u1.id, status: 'DISABLED', nickname: '林小满' });
    const blocked = await request(server()).get('/api/users/me').set(cookieHeader(userCookie(u1.id))).expect(403);
    expect(blocked.body.error.code).toBe('ACCOUNT_DISABLED');
    await request(server()).get('/api/posts/' + post.id).set(cookieHeader(userCookie(u2.id))).expect(404);
    const feed = await request(server()).get('/api/posts?scope=all').set(cookieHeader(userCookie(u2.id))).expect(200);
    expect(feed.body.items.some((p: { id: number }) => p.id === post.id)).toBe(false);
    // 幂等
    res = await request(server()).patch('/api/admin/users/' + u1.id + '/status').set(adminHeader()).send({ status: 'DISABLED' }).expect(200);
    expect(res.body.status).toBe('DISABLED');
    await request(server()).patch('/api/admin/users/999999/status').set(adminHeader()).send({ status: 'DISABLED' }).expect(404);
    await request(server()).patch('/api/admin/users/' + u1.id + '/status').set(adminHeader()).send({ status: 'BANNED' }).expect(400);
    // 启用恢复：Cookie 恢复可用、内容恢复可见、关注关系保留
    await request(server()).patch('/api/admin/users/' + u1.id + '/status').set(adminHeader()).send({ status: 'ACTIVE' }).expect(200);
    await request(server()).get('/api/users/me').set(cookieHeader(userCookie(u1.id))).expect(200);
    const restoredFeed = await request(server()).get('/api/posts?scope=all').set(cookieHeader(userCookie(u2.id))).expect(200);
    expect(restoredFeed.body.items.some((p: { id: number }) => p.id === post.id)).toBe(true);
  });

  it('举报处理：默认 PENDING 列表与目标快照；下架动态（记录、清理未读、通知举报人）；重复处理 409；驳回；下架评论；目标已删除仍可处理', async () => {
    const a = await makeUser('20230101', '小满'); // 举报人
    const b = await makeUser('20230201', '一诺'); // 内容作者
    const c = await makeUser('20230301', '予安'); // 另一举报人
    const adminHeaderValue = adminHeader();
    const post = await ctx.prisma.post.create({ data: { authorId: b.id, content: '待处理动态内容', status: 'ACTIVE', createdAt: new Date('2026-12-20T10:00:00Z') } });
    await ctx.prisma.postMedia.create({ data: { postId: post.id, type: 'IMAGE', url: '/uploads/post-image/seed-post-01.jpg', sortOrder: 0 } });
    const comment = await ctx.prisma.comment.create({ data: { postId: post.id, authorId: b.id, content: '待处理评论内容', status: 'ACTIVE', createdAt: new Date('2026-12-20T10:05:00Z') } });
    // 投诉：A 举报动态；C 举报评论；B 举报另一条已下架动态
    const reportPost = await ctx.prisma.report.create({ data: { reporterId: a.id, targetType: 'POST', targetId: post.id, reason: 'SPAM', detail: '像广告', status: 'PENDING', createdAt: new Date('2026-12-20T11:00:00Z') } });
    const reportComment = await ctx.prisma.report.create({ data: { reporterId: c.id, targetType: 'COMMENT', targetId: comment.id, reason: 'HARASSMENT', status: 'PENDING', createdAt: new Date('2026-12-20T11:10:00Z') } });
    const removedPost = await ctx.prisma.post.create({ data: { authorId: b.id, content: '已被用户删除的动态', status: 'REMOVED', removedAt: new Date('2026-12-20T12:00:00Z'), createdAt: new Date('2026-12-20T09:00:00Z') } });
    const reportRemoved = await ctx.prisma.report.create({ data: { reporterId: c.id, targetType: 'POST', targetId: removedPost.id, reason: 'FAKE', status: 'PENDING', createdAt: new Date('2026-12-20T11:20:00Z') } });

    // 列表默认 PENDING，按 createdAt 倒序；包含目标快照
    let res = await request(server()).get('/api/admin/reports').set(adminHeaderValue).expect(200);
    expect(res.body.total).toBe(3);
    expect(res.body.items.map((r: { id: number }) => r.id)).toEqual([reportRemoved.id, reportComment.id, reportPost.id]);
    const itemPost = res.body.items.find((r: { id: number }) => r.id === reportPost.id);
    expect(itemPost).toMatchObject({
      reporter: { id: a.id, nickname: '小满' },
      targetType: 'POST',
      targetId: post.id,
      reason: 'SPAM',
      detail: '像广告',
      status: 'PENDING',
      action: null,
      resolutionNote: null,
      handledByAdminId: null,
      handledAt: null,
      target: { kind: 'POST', id: post.id, postId: post.id, content: '待处理动态内容', author: { id: b.id, nickname: '一诺' }, status: 'ACTIVE', postStatus: 'ACTIVE', mediaCount: 1 },
    });
    const itemComment = res.body.items.find((r: { id: number }) => r.id === reportComment.id);
    expect(itemComment.target).toEqual({ kind: 'COMMENT', id: comment.id, postId: post.id, content: '待处理评论内容', author: { id: b.id, nickname: '一诺' }, status: 'ACTIVE', postStatus: 'ACTIVE', mediaCount: 0 });
    // 筛选与分页
    res = await request(server()).get('/api/admin/reports?status=RESOLVED').set(adminHeaderValue).expect(200);
    expect(res.body).toEqual({ items: [], total: 0, page: 1, pageSize: 20 });
    res = await request(server()).get('/api/admin/reports?status=ALL&pageSize=2&page=2').set(adminHeaderValue).expect(200);
    expect(res.body).toMatchObject({ total: 3, page: 2, pageSize: 2 });
    expect(res.body.items).toHaveLength(1);
    await request(server()).get('/api/admin/reports?status=BAD').set(adminHeaderValue).expect(400);

    // 准备通知：B 对 post 的未读 LIKE / COMMENT / REPOST 通知（下架动态时应清理）
    await ctx.prisma.notification.create({ data: { userId: b.id, type: 'LIKE', actorId: a.id, postId: post.id, createdAt: new Date() } });
    await ctx.prisma.notification.create({ data: { userId: b.id, type: 'COMMENT', actorId: a.id, postId: post.id, commentId: comment.id, createdAt: new Date() } });
    await ctx.prisma.notification.create({ data: { userId: b.id, type: 'REPOST', actorId: c.id, postId: post.id, createdAt: new Date() } });
    await ctx.prisma.notification.create({ data: { userId: b.id, type: 'FOLLOW', actorId: c.id, createdAt: new Date() } }); // 非该动态，保留

    // 下架动态：note 为处理备注
    res = await request(server()).post('/api/admin/reports/' + reportPost.id + '/resolve').set(adminHeaderValue).send({ action: 'REMOVE_CONTENT', note: '  经核实为广告  ' }).expect(200);
    expect(res.body).toMatchObject({
      id: reportPost.id,
      status: 'RESOLVED',
      action: 'REMOVE_CONTENT',
      resolutionNote: '经核实为广告',
      handledByAdminId: adminId,
      handledAt: expect.any(String),
      target: { kind: 'POST', id: post.id, status: 'REMOVED', postStatus: 'REMOVED' },
    });
    const postRow = await ctx.prisma.post.findUnique({ where: { id: post.id } });
    expect(postRow).toMatchObject({ status: 'REMOVED', removedByAdminId: adminId, removalReason: '经核实为广告' });
    expect(postRow?.removedAt).toBeInstanceOf(Date);
    // 清理该动态相关未读 LIKE/COMMENT/REPOST；FOLLOW 保留
    const bNotes = await ctx.prisma.notification.findMany({ where: { userId: b.id }, orderBy: { id: 'asc' } });
    expect(bNotes.map((n) => n.type)).toEqual(['FOLLOW']);
    // 举报人 A 收到 REPORT_RESULT 通知（actor null，link null，message 固定）
    const aNotes = await request(server()).get('/api/notifications').set(cookieHeader(userCookie(a.id))).expect(200);
    expect(aNotes.body.unreadCount).toBe(1);
    expect(aNotes.body.items[0]).toMatchObject({
      type: 'REPORT_RESULT',
      actor: null,
      postId: null,
      commentId: null,
      message: '你的举报已处理，相关内容已下架',
      link: null,
      readAt: null,
    });
    // 动态详情 / 评论不可用；引用转发占位
    await request(server()).get('/api/posts/' + post.id).set(cookieHeader(userCookie(a.id))).expect(404);
    await request(server()).get('/api/posts/' + post.id + '/comments').set(cookieHeader(userCookie(a.id))).expect(404);

    // 重复处理 -> 409 REPORT_ALREADY_HANDLED；不存在 -> 404；非法 action / 超长 note -> 400
    res = await request(server()).post('/api/admin/reports/' + reportPost.id + '/resolve').set(adminHeaderValue).send({ action: 'DISMISS' }).expect(409);
    expect(res.body.error.code).toBe('REPORT_ALREADY_HANDLED');
    await request(server()).post('/api/admin/reports/999999/resolve').set(adminHeaderValue).send({ action: 'DISMISS' }).expect(404);
    await request(server()).post('/api/admin/reports/' + reportComment.id + '/resolve').set(adminHeaderValue).send({ action: 'BAD' }).expect(400);
    await request(server()).post('/api/admin/reports/' + reportComment.id + '/resolve').set(adminHeaderValue).send({ action: 'DISMISS', note: '长'.repeat(201) }).expect(400);

    // 驳回举报（评论）：不改动目标；通知举报人 C；清理该评论未读 COMMENT 通知（若驳回则不清）
    await ctx.prisma.notification.create({ data: { userId: b.id, type: 'COMMENT', actorId: c.id, postId: post.id, commentId: comment.id, createdAt: new Date() } });
    res = await request(server()).post('/api/admin/reports/' + reportComment.id + '/resolve').set(adminHeaderValue).send({ action: 'DISMISS' }).expect(200);
    expect(res.body).toMatchObject({ status: 'RESOLVED', action: 'DISMISS', resolutionNote: null, target: { kind: 'COMMENT', status: 'ACTIVE' } });
    const commentRow = await ctx.prisma.comment.findUnique({ where: { id: comment.id } });
    expect(commentRow?.status).toBe('ACTIVE');
    // 驳回不清理未读 COMMENT 通知（该评论仍存在）
    expect(await ctx.prisma.notification.count({ where: { userId: b.id, type: 'COMMENT', commentId: comment.id, readAt: null } })).toBe(1);
    const cNotes = await request(server()).get('/api/notifications').set(cookieHeader(userCookie(c.id))).expect(200);
    expect(cNotes.body.items[0]).toMatchObject({ type: 'REPORT_RESULT', actor: null, message: '你的举报已审核，暂未发现违规', link: null });

    // 目标已被用户删除（removedPost）仍可处理并通知举报人（C 已有 1 条未读，再 +1）
    res = await request(server()).post('/api/admin/reports/' + reportRemoved.id + '/resolve').set(adminHeaderValue).send({ action: 'REMOVE_CONTENT', note: '目标已提前删除' }).expect(200);
    expect(res.body).toMatchObject({ status: 'RESOLVED', action: 'REMOVE_CONTENT', resolutionNote: '目标已提前删除', target: { kind: 'POST', id: removedPost.id, status: 'REMOVED' } });
    expect((await ctx.prisma.post.findUnique({ where: { id: removedPost.id } }))?.status).toBe('REMOVED');
    const cNotes2 = await request(server()).get('/api/notifications').set(cookieHeader(userCookie(c.id))).expect(200);
    expect(cNotes2.body.unreadCount).toBe(2);
    expect(cNotes2.body.items.map((n: { message: string }) => n.message).sort()).toEqual(['你的举报已处理，相关内容已下架', '你的举报已审核，暂未发现违规'].sort());

    // 下架评论（REMOVE_CONTENT）：评论 REMOVED、记录管理员；清理该评论未读 COMMENT 通知
    const post2 = await ctx.prisma.post.create({ data: { authorId: b.id, content: '另一条动态', status: 'ACTIVE', createdAt: new Date() } });
    const comment2 = await ctx.prisma.comment.create({ data: { postId: post2.id, authorId: b.id, content: '待下架评论', status: 'ACTIVE', createdAt: new Date() } });
    await ctx.prisma.notification.create({ data: { userId: b.id, type: 'COMMENT', actorId: a.id, postId: post2.id, commentId: comment2.id, createdAt: new Date() } });
    const reportComment2 = await ctx.prisma.report.create({ data: { reporterId: a.id, targetType: 'COMMENT', targetId: comment2.id, reason: 'ILLEGAL', status: 'PENDING' } });
    res = await request(server()).post('/api/admin/reports/' + reportComment2.id + '/resolve').set(adminHeaderValue).send({ action: 'REMOVE_CONTENT' }).expect(200);
    expect(res.body).toMatchObject({ status: 'RESOLVED', action: 'REMOVE_CONTENT', resolutionNote: null, target: { kind: 'COMMENT', status: 'REMOVED' } });
    const comment2Row = await ctx.prisma.comment.findUnique({ where: { id: comment2.id } });
    expect(comment2Row).toMatchObject({ status: 'REMOVED', removedByAdminId: adminId });
    expect(comment2Row?.removedAt).toBeInstanceOf(Date);
    expect(await ctx.prisma.notification.count({ where: { userId: b.id, type: 'COMMENT', commentId: comment2.id } })).toBe(0);
    const comments = await request(server()).get('/api/posts/' + post2.id + '/comments').set(cookieHeader(userCookie(a.id))).expect(200);
    expect(comments.body.total).toBe(0);

    // 举报人已禁用：仍保留 REPORT_RESULT 通知记录；恢复后可见未读
    const post3 = await ctx.prisma.post.create({ data: { authorId: b.id, content: '第三条动态', status: 'ACTIVE', createdAt: new Date() } });
    const reportByDisabled = await ctx.prisma.report.create({ data: { reporterId: c.id, targetType: 'POST', targetId: post3.id, reason: 'SPAM', status: 'PENDING' } });
    await ctx.prisma.user.update({ where: { id: c.id }, data: { status: 'DISABLED' } });
    await request(server()).post('/api/admin/reports/' + reportByDisabled.id + '/resolve').set(adminHeaderValue).send({ action: 'DISMISS' }).expect(200);
    expect(await ctx.prisma.notification.count({ where: { userId: c.id, type: 'REPORT_RESULT', readAt: null } })).toBe(3);
    await ctx.prisma.user.update({ where: { id: c.id }, data: { status: 'ACTIVE' } });
    const cRestored = await request(server()).get('/api/notifications').set(cookieHeader(userCookie(c.id))).expect(200);
    expect(cRestored.body.unreadCount).toBe(3);
    void computeCompatibility;
  });
});
