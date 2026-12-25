import request from 'supertest';
import { createTestApp, type TestApp } from './helpers/test-app';
import { cookieHeader, createSchool, createUser, fakeImageBuffer, gifBuffer, jpegBuffer, mp4Buffer, oversized, pngBuffer, resetDatabase, userCookie, webmBuffer, webpBuffer } from './helpers/fixtures';

const MB = 1024 * 1024;

function binaryParser(res: NodeJS.ReadableStream, callback: (err: Error | null, body?: Buffer) => void): void {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
  res.on('error', (error: Error) => callback(error));
}

describe('上传与静态托管（API 集成）', () => {
  let ctx: TestApp;
  let schoolId: number;
  let completeCookie: string;
  let completeUserId: number;
  let incompleteCookie: string;
  let baseUrl = '';

  beforeAll(async () => {
    ctx = await createTestApp();
    await ctx.app.listen(0, '127.0.0.1');
    const address = ctx.app.getHttpServer().address();
    const port = address && typeof address === 'object' ? address.port : 0;
    baseUrl = 'http://127.0.0.1:' + port;
    const school = await createSchool(ctx.prisma, 'QH', '青禾大学');
    schoolId = school.id;
    const complete = await createUser(ctx.prisma, { schoolId, studentNo: '20230101', nickname: '完整同学' });
    const incomplete = await createUser(ctx.prisma, { schoolId, studentNo: '20230201', withProfile: false, onboardingCompleted: false });
    completeCookie = userCookie(complete.user.id);
    completeUserId = complete.user.id;
    incompleteCookie = userCookie(incomplete.user.id);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const server = () => ctx.app.getHttpServer();

  function upload(cookie: string, purpose: string | null, file: { buffer: Buffer; filename: string; contentType?: string } | null, fieldName = 'file') {
    let req = request(server()).post('/api/uploads').set(cookieHeader(cookie));
    if (purpose !== null) {
      req = req.field('purpose', purpose);
    }
    if (file) {
      req = req.attach(fieldName, file.buffer, { filename: file.filename, contentType: file.contentType ?? 'application/octet-stream' });
    }
    return req;
  }

  it('合法上传：各用途文件头识别、UUID 文件名、落盘与返回结构', async () => {
    // 头像 PNG
    let res = await upload(completeCookie, 'avatar', { buffer: pngBuffer('avatar-body'), filename: 'avatar.png', contentType: 'image/png' }).expect(201);
    expect(res.body).toMatchObject({ purpose: 'avatar', type: 'IMAGE', size: pngBuffer('avatar-body').length });
    expect(res.body.url).toMatch(/^\/uploads\/avatar\/[0-9a-f-]{36}\.png$/);
    expect((await fsStat(ctx.uploadDir, res.body.url))).toBe(pngBuffer('avatar-body').length);

    // 头像 JPEG / WebP
    res = await upload(completeCookie, 'avatar', { buffer: jpegBuffer('a'), filename: 'a.jpg', contentType: 'image/jpeg' }).expect(201);
    expect(res.body.url).toMatch(/^\/uploads\/avatar\/[0-9a-f-]{36}\.jpg$/);
    expect(res.body.type).toBe('IMAGE');
    res = await upload(completeCookie, 'avatar', { buffer: webpBuffer('a'), filename: 'a.webp', contentType: 'image/webp' }).expect(201);
    expect(res.body.url).toMatch(/^\/uploads\/avatar\/[0-9a-f-]{36}\.webp$/);

    // 动态图：PNG / JPEG / WebP / GIF；GIF 仅 post-image / chat-image 允许
    res = await upload(completeCookie, 'post-image', { buffer: gifBuffer('g'), filename: 'g.png', contentType: 'image/gif' }).expect(201);
    expect(res.body.url).toMatch(/^\/uploads\/post-image\/[0-9a-f-]{36}\.gif$/);
    expect(res.body.type).toBe('IMAGE');
    res = await upload(completeCookie, 'post-image', { buffer: jpegBuffer('j'), filename: 'j.jpg', contentType: 'image/jpeg' }).expect(201);
    expect(res.body.url).toMatch(/^\/uploads\/post-image\/[0-9a-f-]{36}\.jpg$/);

    // 聊天图：GIF 允许
    res = await upload(completeCookie, 'chat-image', { buffer: gifBuffer('c'), filename: 'c.gif', contentType: 'image/gif' }).expect(201);
    expect(res.body.url).toMatch(/^\/uploads\/chat-image\/[0-9a-f-]{36}\.gif$/);

    // 视频：MP4 / WebM
    res = await upload(completeCookie, 'post-video', { buffer: mp4Buffer('v'), filename: 'v.mp4', contentType: 'video/mp4' }).expect(201);
    expect(res.body).toMatchObject({ purpose: 'post-video', type: 'VIDEO' });
    expect(res.body.url).toMatch(/^\/uploads\/post-video\/[0-9a-f-]{36}\.mp4$/);
    res = await upload(completeCookie, 'post-video', { buffer: webmBuffer('w'), filename: 'w.webm', contentType: 'video/webm' }).expect(201);
    expect(res.body.url).toMatch(/^\/uploads\/post-video\/[0-9a-f-]{36}\.webm$/);

    // 不使用原始文件名与路径
    res = await upload(completeCookie, 'avatar', { buffer: pngBuffer('x'), filename: '../../evil name.PNG', contentType: 'image/png' }).expect(201);
    expect(res.body.url).not.toContain('evil');
    expect(res.body.url).toMatch(/^\/uploads\/avatar\/[0-9a-f-]{36}\.png$/);
  });

  it('文件头与用途校验：伪造扩展名 / 错误用途 / 非法用途 / 缺文件 / 错误字段 -> 400', async () => {
    // 伪造扩展名与 Content-Type：HTML 冒充 PNG
    let res = await upload(completeCookie, 'avatar', { buffer: fakeImageBuffer(), filename: 'evil.png', contentType: 'image/png' }).expect(400);
    expect(res.body.error.code).toBe('UPLOAD_INVALID_TYPE');
    // 文本冒充 JPEG
    res = await upload(completeCookie, 'post-image', { buffer: Buffer.from('not an image'), filename: 'x.jpg', contentType: 'image/jpeg' }).expect(400);
    expect(res.body.error.code).toBe('UPLOAD_INVALID_TYPE');
    // GIF 不允许作为头像
    res = await upload(completeCookie, 'avatar', { buffer: gifBuffer(), filename: 'a.gif', contentType: 'image/gif' }).expect(400);
    expect(res.body.error.code).toBe('UPLOAD_INVALID_TYPE');
    // 视频不允许作为动态图 / 图片不允许作为视频 / MP4 不允许作为聊天图
    for (const [purpose, buffer] of [['post-image', mp4Buffer()], ['post-video', pngBuffer()], ['chat-image', mp4Buffer()], ['avatar', mp4Buffer()], ['post-video', gifBuffer()]] as Array<[string, Buffer]>) {
      const bad = await upload(completeCookie, purpose, { buffer, filename: 'x.bin', contentType: 'application/octet-stream' }).expect(400);
      expect(bad.body.error.code).toBe('UPLOAD_INVALID_TYPE');
    }
    // 非法用途 / 缺用途
    let bad = await upload(completeCookie, 'video', { buffer: pngBuffer(), filename: 'a.png' }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    expect(bad.body.error.details.fields[0].field).toBe('purpose');
    bad = await upload(completeCookie, null, { buffer: pngBuffer(), filename: 'a.png' }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    // 缺文件
    bad = await upload(completeCookie, 'avatar', null).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    expect(bad.body.error.details.fields[0].field).toBe('file');
    // 空文件
    bad = await upload(completeCookie, 'avatar', { buffer: Buffer.alloc(0), filename: 'a.png' }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    // 错误字段名（应为 file）
    bad = await upload(completeCookie, 'avatar', { buffer: pngBuffer(), filename: 'a.png' }, 'image').expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    // 多个文件
    const multi = await request(server())
      .post('/api/uploads')
      .set(cookieHeader(completeCookie))
      .field('purpose', 'avatar')
      .attach('file', pngBuffer(), { filename: 'a.png', contentType: 'image/png' })
      .attach('file', pngBuffer(), { filename: 'b.png', contentType: 'image/png' })
      .expect(400);
    expect(multi.body.error.code).toBe('VALIDATION_ERROR');
    // 未登录
    await request(server()).post('/api/uploads').field('purpose', 'avatar').attach('file', pngBuffer(), { filename: 'a.png', contentType: 'image/png' }).expect(401);
  });

  it('用途权限：未完善资料仅可上传头像，其余 403 PROFILE_INCOMPLETE', async () => {
    const ok = await upload(incompleteCookie, 'avatar', { buffer: pngBuffer(), filename: 'a.png', contentType: 'image/png' }).expect(201);
    expect(ok.body.purpose).toBe('avatar');
    for (const purpose of ['post-image', 'post-video', 'chat-image']) {
      const buffer = purpose === 'post-video' ? mp4Buffer() : pngBuffer();
      const res = await upload(incompleteCookie, purpose, { buffer, filename: 'x.bin' }).expect(403);
      expect(res.body.error.code).toBe('PROFILE_INCOMPLETE');
    }
  });

  it('大小限制：头像 >2MB、动态图/聊天图 >5MB 返回 413 UPLOAD_TOO_LARGE；恰好上限允许', async () => {
    // 恰好 2MB 头像允许
    const exactAvatar = oversized(pngBuffer(), 2 * MB);
    let res = await upload(completeCookie, 'avatar', { buffer: exactAvatar, filename: 'a.png', contentType: 'image/png' }).expect(201);
    expect(res.body.size).toBe(2 * MB);
    // 2MB + 1 -> 413
    res = await upload(completeCookie, 'avatar', { buffer: oversized(pngBuffer(), 2 * MB + 1), filename: 'a.png', contentType: 'image/png' }).expect(413);
    expect(res.body.error.code).toBe('UPLOAD_TOO_LARGE');
    // 动态图 5MB + 1 -> 413
    res = await upload(completeCookie, 'post-image', { buffer: oversized(jpegBuffer(), 5 * MB + 1), filename: 'a.jpg', contentType: 'image/jpeg' }).expect(413);
    expect(res.body.error.code).toBe('UPLOAD_TOO_LARGE');
    // 聊天图 5MB + 1 -> 413
    res = await upload(completeCookie, 'chat-image', { buffer: oversized(pngBuffer(), 5 * MB + 1), filename: 'a.png', contentType: 'image/png' }).expect(413);
    expect(res.body.error.code).toBe('UPLOAD_TOO_LARGE');
    // 动态图恰好 5MB 允许
    res = await upload(completeCookie, 'post-image', { buffer: oversized(pngBuffer(), 5 * MB), filename: 'a.png', contentType: 'image/png' }).expect(201);
    expect(res.body.size).toBe(5 * MB);
  });

  it('静态 /uploads：nosniff、Range 206、HEAD、禁止目录列表与不存在路径', async () => {
    const uploaded = await upload(completeCookie, 'avatar', { buffer: pngBuffer('static-body'), filename: 's.png', contentType: 'image/png' }).expect(201);
    const url = uploaded.body.url as string;
    const full = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('static-body', 'utf8')]);

    const fullRes = await fetch(baseUrl + url);
    expect(fullRes.status).toBe(200);
    expect(fullRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(fullRes.headers.get('content-type')).toMatch(/image\/png/);
    expect(fullRes.headers.get('accept-ranges')).toBe('bytes');
    expect(Buffer.from(await fullRes.arrayBuffer()).equals(full)).toBe(true);

    const rangeRes = await fetch(baseUrl + url, { headers: { Range: 'bytes=0-3' } });
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(rangeRes.headers.get('content-range')).toBe('bytes 0-3/' + full.length);
    const rangeBody = Buffer.from(await rangeRes.arrayBuffer());
    expect(rangeBody.length).toBe(4);
    expect(rangeBody.equals(full.subarray(0, 4))).toBe(true);

    const headRes = await fetch(baseUrl + url, { method: 'HEAD' });
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get('x-content-type-options')).toBe('nosniff');

    // 不存在文件 -> 404 JSON
    const missing = await fetch(baseUrl + '/uploads/avatar/00000000-0000-0000-0000-000000000000.png');
    expect(missing.status).toBe(404);
    expect(missing.headers.get('x-content-type-options')).toBe('nosniff');
    const missingBody = (await missing.json()) as { error: { code: string } };
    expect(missingBody.error.code).toBe('NOT_FOUND');
    // 目录 / 根路径 -> 404（不列目录）
    for (const path of ['/uploads', '/uploads/', '/uploads/avatar', '/uploads/avatar/']) {
      const res = await fetch(baseUrl + path);
      expect(res.status).toBe(404);
    }
    // 路径穿越 -> 不泄露其他文件（编码穿越在 /uploads 内被拒；/uploads/../x 会被规范化到根路径，
    // 未构建前端时由 SPA 回退返回 503 说明页，同样不泄露文件）
    for (const path of ['/uploads/avatar/..%2f..%2f..%2fpackage.json', '/uploads/avatar/%2e%2e/%2e%2e/package.json', '/uploads/../package.json']) {
      const res = await fetch(baseUrl + path);
      expect([403, 404, 503]).toContain(res.status);
      const text = await res.text();
      expect(text).not.toContain('"dependencies"');
      expect(text).not.toContain('"name": "meet-campus"');
    }
    // 非 GET 方法不提供静态文件
    const postRes = await fetch(baseUrl + url, { method: 'POST' });
    expect([404, 405]).toContain(postRes.status);
  });

  it('上传后返回的 URL 可直接用于资料头像、聊天图片与动态媒体（端到端连通）', async () => {
    // 上传头像 -> 更新资料
    const avatar = await upload(completeCookie, 'avatar', { buffer: pngBuffer('a'), filename: 'a.png', contentType: 'image/png' }).expect(201);
    const profile = await request(server())
      .put('/api/users/me/profile')
      .set(cookieHeader(completeCookie))
      .send({
        nickname: '完整同学',
        avatarUrl: avatar.body.url,
        gender: 'FEMALE',
        birthDate: '2004-03-21',
        mbti: 'INFP',
        personalityTags: ['慢热', '安静'],
        hobbies: ['音乐', '电影', '阅读'],
        bio: '你好',
        preferredGender: 'ANY',
      })
      .expect(200);
    expect(profile.body.profile.avatarUrl).toBe(avatar.body.url);

    // 上传动态图 -> 发布动态（1 张图）
    const postImage = await upload(completeCookie, 'post-image', { buffer: jpegBuffer('p'), filename: 'p.jpg', contentType: 'image/jpeg' }).expect(201);
    const post = await request(server())
      .post('/api/posts')
      .set(cookieHeader(completeCookie))
      .send({ content: '上传后发布', media: [{ type: 'IMAGE', url: postImage.body.url }] })
      .expect(201);
    expect(post.body.media[0]).toEqual({ type: 'IMAGE', url: postImage.body.url });

    // 上传视频 -> 发布视频动态
    const video = await upload(completeCookie, 'post-video', { buffer: mp4Buffer('v'), filename: 'v.mp4', contentType: 'video/mp4' }).expect(201);
    const videoPost = await request(server())
      .post('/api/posts')
      .set(cookieHeader(completeCookie))
      .send({ media: [{ type: 'VIDEO', url: video.body.url }] })
      .expect(201);
    expect(videoPost.body.media[0].type).toBe('VIDEO');

    // 聊天图片：两个互关用户间发送
    const other = await createUser(ctx.prisma, { schoolId, studentNo: '20230301', nickname: '聊天对象' });
    const otherCookie = userCookie(other.user.id);
    await ctx.prisma.follow.create({ data: { followerId: completeUserId, followingId: other.user.id } });
    await ctx.prisma.follow.create({ data: { followerId: other.user.id, followingId: completeUserId } });
    const chatImage = await upload(otherCookie, 'chat-image', { buffer: gifBuffer('c'), filename: 'c.gif', contentType: 'image/gif' }).expect(201);
    const sent = await request(server())
      .post('/api/chat/' + completeUserId + '/messages')
      .set(cookieHeader(otherCookie))
      .send({ type: 'IMAGE', imageUrl: chatImage.body.url })
      .expect(201);
    expect(sent.body.message).toMatchObject({ type: 'IMAGE', imageUrl: chatImage.body.url, text: null });
    // 静态可访问
    const fetched = await fetch(baseUrl + chatImage.body.url);
    expect(fetched.status).toBe(200);
    expect(fetched.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

async function fsStat(uploadDir: string, url: string): Promise<number> {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const relative = url.replace(/^\/uploads\//, '');
  return fs.statSync(path.join(uploadDir, relative)).size;
}
