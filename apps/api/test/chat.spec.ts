import request from 'supertest';
import { buildPairKey } from '@meet/shared';
import { createTestApp, type TestApp } from './helpers/test-app';
import { cookieHeader, createSchool, createUser, makeFollow, makeMutual, pngBuffer, resetDatabase, userCookie, writeUpload } from './helpers/fixtures';

describe('私聊：互关、只读历史、分页、未读与已读（API 集成）', () => {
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

  async function makeUser(studentNo: string, nickname: string, options: Record<string, unknown> = {}) {
    const { user } = await createUser(ctx.prisma, { schoolId, studentNo, nickname, ...(options as object) });
    return user;
  }

  function send(cookie: string, peerId: number, body: Record<string, unknown>) {
    return request(server()).post('/api/chat/' + peerId + '/messages').set(cookieHeader(cookie)).send(body);
  }

  it('非互关：发送 / 读取无历史 / 已读均 403 NOT_MUTUAL；会话与未读为空；不存在或禁用对端 404', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const disabled = await makeUser('20230301', '已禁用', { status: 'DISABLED' });
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);

    for (const cookie of [aCookie, bCookie]) {
      const sent = await send(cookie, cookie === aCookie ? b.id : a.id, { type: 'TEXT', text: '在吗' }).expect(403);
      expect(sent.body.error.code).toBe('NOT_MUTUAL');
    }
    const history = await request(server()).get('/api/chat/' + b.id + '/messages').set(cookieHeader(aCookie)).expect(403);
    expect(history.body.error.code).toBe('NOT_MUTUAL');
    const read = await request(server()).post('/api/chat/' + b.id + '/read').set(cookieHeader(aCookie)).expect(403);
    expect(read.body.error.code).toBe('NOT_MUTUAL');
    expect((await request(server()).get('/api/chat/conversations').set(cookieHeader(aCookie)).expect(200)).body).toEqual({ items: [], totalUnread: 0 });
    expect((await request(server()).get('/api/chat/unread-count').set(cookieHeader(aCookie)).expect(200)).body).toEqual({ unreadCount: 0 });

    // 对端不存在 / 被禁用 -> 404
    for (const peerId of [999999, disabled.id]) {
      const res = await send(aCookie, peerId, { type: 'TEXT', text: '在吗' }).expect(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
      await request(server()).get('/api/chat/' + peerId + '/messages').set(cookieHeader(aCookie)).expect(404);
      await request(server()).post('/api/chat/' + peerId + '/read').set(cookieHeader(aCookie)).expect(404);
    }
    // 未登录 401
    await request(server()).get('/api/chat/conversations').expect(401);
    await request(server()).post('/api/chat/' + b.id + '/messages').send({ type: 'TEXT', text: 'x' }).expect(401);
  });

  it('互关发送文本与图片：消息视图、会话摘要、未读计数与校验规则', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    await makeMutual(ctx.prisma, a.id, b.id);
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);

    // 文本：去首尾空白
    const sent = await send(aCookie, b.id, { type: 'TEXT', text: '  你好呀  ' }).expect(201);
    const msg = sent.body.message;
    expect(msg).toMatchObject({ senderId: a.id, receiverId: b.id, type: 'TEXT', text: '你好呀', imageUrl: null });
    expect(new Date(msg.createdAt).toISOString()).toBe(msg.createdAt);
    expect(msg.id).toEqual(expect.any(Number));

    // B 未读 1；A 未读 0；会话列表
    expect((await request(server()).get('/api/chat/unread-count').set(cookieHeader(bCookie)).expect(200)).body).toEqual({ unreadCount: 1 });
    expect((await request(server()).get('/api/chat/unread-count').set(cookieHeader(aCookie)).expect(200)).body).toEqual({ unreadCount: 0 });
    const bConv = await request(server()).get('/api/chat/conversations').set(cookieHeader(bCookie)).expect(200);
    expect(bConv.body.totalUnread).toBe(1);
    expect(bConv.body.items).toHaveLength(1);
    expect(bConv.body.items[0]).toMatchObject({
      peer: { id: a.id, nickname: '小满', avatarUrl: null, school: { id: schoolId, name: '青禾大学' }, mbti: 'INFP' },
      mutual: true,
      mutualSince: expect.any(String),
      unreadCount: 1,
      readOnly: false,
      lastMessage: { id: msg.id, senderId: a.id, type: 'TEXT', textPreview: '你好呀', imageUrl: null },
    });
    expect(bConv.body.items[0].lastActivityAt).toBe(msg.createdAt);
    const aConv = await request(server()).get('/api/chat/conversations').set(cookieHeader(aCookie)).expect(200);
    expect(aConv.body.totalUnread).toBe(0);
    expect(aConv.body.items[0].unreadCount).toBe(0);
    expect(aConv.body.items[0].lastMessage.id).toBe(msg.id);

    // 图片消息：需要已上传的 chat-image 文件
    const imageUrl = writeUpload(ctx.uploadDir, 'chat-image', 'chat-test-1.png', pngBuffer());
    const imageMsg = await send(bCookie, a.id, { type: 'IMAGE', imageUrl }).expect(201);
    expect(imageMsg.body.message).toMatchObject({ senderId: b.id, receiverId: a.id, type: 'IMAGE', text: null, imageUrl });
    expect((await request(server()).get('/api/chat/unread-count').set(cookieHeader(aCookie)).expect(200)).body).toEqual({ unreadCount: 1 });
    // A 的会话最后一条为图片消息
    const aConv2 = await request(server()).get('/api/chat/conversations').set(cookieHeader(aCookie)).expect(200);
    expect(aConv2.body.items[0].lastMessage).toMatchObject({ type: 'IMAGE', textPreview: '[图片]', imageUrl, senderId: b.id });
    expect(aConv2.body.totalUnread).toBe(1);

    // 历史：双方可见、时间升序
    const aHist = await request(server()).get('/api/chat/' + b.id + '/messages').set(cookieHeader(aCookie)).expect(200);
    expect(aHist.body.peer).toMatchObject({ id: b.id, nickname: '一诺' });
    expect(aHist.body.mutual).toBe(true);
    expect(aHist.body.readOnly).toBe(false);
    expect(aHist.body.hasMore).toBe(false);
    expect(aHist.body.nextBefore).toBeNull();
    expect(aHist.body.messages.map((item: { id: number }) => item.id)).toEqual([msg.id, imageMsg.body.message.id]);
    const bHist = await request(server()).get('/api/chat/' + a.id + '/messages').set(cookieHeader(bCookie)).expect(200);
    expect(bHist.body.messages.map((item: { id: number }) => item.id)).toEqual([msg.id, imageMsg.body.message.id]);
    expect(bHist.body.messages[0].text).toBe('你好呀');
    expect(bHist.body.messages[0].imageUrl).toBeNull();

    // 校验：空白 / 超长 / 图文混带 / 非法图片地址 / 未知字段
    const invalidCases: Array<[Record<string, unknown>, string]> = [
      [{ type: 'TEXT', text: '   ' }, 'text'],
      [{ type: 'TEXT' }, 'text'],
      [{ type: 'TEXT', text: '字'.repeat(501) }, 'text'],
      [{ type: 'TEXT', text: '你好', imageUrl }, 'imageUrl'],
      [{ type: 'IMAGE', imageUrl, text: '附带文字' }, 'text'],
      [{ type: 'IMAGE' }, 'imageUrl'],
      [{ type: 'IMAGE', imageUrl: '/uploads/chat-image/missing.png' }, 'imageUrl'],
      [{ type: 'IMAGE', imageUrl: '/uploads/post-image/seed-post-01.jpg' }, 'imageUrl'],
      [{ type: 'IMAGE', imageUrl: 'https://evil.example/x.png' }, 'imageUrl'],
    ];
    for (const [body, field] of invalidCases) {
      const res = await send(aCookie, b.id, body).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.fields.some((item: { field: string }) => item.field === field)).toBe(true);
    }
    const badType = await send(aCookie, b.id, { type: 'AUDIO', text: 'x' }).expect(400);
    expect(badType.body.error.code).toBe('VALIDATION_ERROR');
    const unknownField = await send(aCookie, b.id, { type: 'TEXT', text: 'x', receiverId: b.id }).expect(400);
    expect(unknownField.body.error.code).toBe('VALIDATION_ERROR');
    // 恰好 500 字可发送
    const boundary = await send(aCookie, b.id, { type: 'TEXT', text: '好'.repeat(500) }).expect(201);
    expect(boundary.body.message.text).toHaveLength(500);
    expect(await ctx.prisma.chatMessage.count()).toBe(3);
  });

  it('历史分页：按 id 倒序取窗口、响应升序、nextBefore 与 hasMore、limit / before 校验', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    await makeMutual(ctx.prisma, a.id, b.id);
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    // 交替发送 5 条：id 1..5
    const ids: number[] = [];
    for (let i = 1; i <= 5; i += 1) {
      const sender = i % 2 === 1 ? aCookie : bCookie;
      const peer = i % 2 === 1 ? b.id : a.id;
      const res = await send(sender, peer, { type: 'TEXT', text: '第' + i + '条' }).expect(201);
      ids.push(res.body.message.id);
    }
    const page1 = await request(server()).get('/api/chat/' + b.id + '/messages?limit=2').set(cookieHeader(aCookie)).expect(200);
    expect(page1.body.messages.map((item: { id: number }) => item.id)).toEqual([ids[3], ids[4]]);
    expect(page1.body.hasMore).toBe(true);
    expect(page1.body.nextBefore).toBe(ids[3]);
    const page2 = await request(server()).get('/api/chat/' + b.id + '/messages?limit=2&before=' + page1.body.nextBefore).set(cookieHeader(aCookie)).expect(200);
    expect(page2.body.messages.map((item: { id: number }) => item.id)).toEqual([ids[1], ids[2]]);
    expect(page2.body.hasMore).toBe(true);
    expect(page2.body.nextBefore).toBe(ids[1]);
    const page3 = await request(server()).get('/api/chat/' + b.id + '/messages?limit=2&before=' + page2.body.nextBefore).set(cookieHeader(aCookie)).expect(200);
    expect(page3.body.messages.map((item: { id: number }) => item.id)).toEqual([ids[0]]);
    expect(page3.body.hasMore).toBe(false);
    expect(page3.body.nextBefore).toBeNull();
    // 默认 30 条；limit 越界 clamp
    const all = await request(server()).get('/api/chat/' + b.id + '/messages').set(cookieHeader(aCookie)).expect(200);
    expect(all.body.messages).toHaveLength(5);
    const big = await request(server()).get('/api/chat/' + b.id + '/messages?limit=999').set(cookieHeader(aCookie)).expect(200);
    expect(big.body.messages).toHaveLength(5);
    // 非法 before / limit
    const badBefore = await request(server()).get('/api/chat/' + b.id + '/messages?before=abc').set(cookieHeader(aCookie)).expect(400);
    expect(badBefore.body.error.code).toBe('VALIDATION_ERROR');
    const zeroBefore = await request(server()).get('/api/chat/' + b.id + '/messages?before=0').set(cookieHeader(aCookie)).expect(400);
    expect(zeroBefore.body.error.code).toBe('VALIDATION_ERROR');
    const badLimit = await request(server()).get('/api/chat/' + b.id + '/messages?limit=abc').set(cookieHeader(aCookie)).expect(400);
    expect(badLimit.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('未读与已读：lastReadMessageId 只增不减、幂等、多会话 totalUnread 一致', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const c = await makeUser('20230301', '予安');
    await makeMutual(ctx.prisma, a.id, b.id);
    await makeMutual(ctx.prisma, c.id, b.id);
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    const cCookie = userCookie(c.id);
    const pairAB = buildPairKey(a.id, b.id);
    const pairCB = buildPairKey(c.id, b.id);

    const m1 = (await send(aCookie, b.id, { type: 'TEXT', text: '第一条' }).expect(201)).body.message;
    const m2 = (await send(aCookie, b.id, { type: 'TEXT', text: '第二条' }).expect(201)).body.message;
    expect((await request(server()).get('/api/chat/unread-count').set(cookieHeader(bCookie)).expect(200)).body).toEqual({ unreadCount: 2 });

    // B 已读 A：返回总未读（当前 0）；记录 lastReadMessageId = 最大消息 id；幂等
    const read1 = await request(server()).post('/api/chat/' + a.id + '/read').set(cookieHeader(bCookie)).expect(200);
    expect(read1.body).toEqual({ unreadCount: 0 });
    let state = await ctx.prisma.chatReadState.findUnique({ where: { userId_peerId: { userId: b.id, peerId: a.id } } });
    expect(state?.lastReadMessageId).toBe(m2.id);
    const readAgain = await request(server()).post('/api/chat/' + a.id + '/read').set(cookieHeader(bCookie)).expect(200);
    expect(readAgain.body).toEqual({ unreadCount: 0 });

    // A 再发一条 -> B 未读 1；C 也发一条 -> B 未读 2；totalUnread 与 unread-count 一致
    const m3 = (await send(aCookie, b.id, { type: 'TEXT', text: '第三条' }).expect(201)).body.message;
    const mc = (await send(cCookie, b.id, { type: 'TEXT', text: '来自予安' }).expect(201)).body.message;
    expect((await request(server()).get('/api/chat/unread-count').set(cookieHeader(bCookie)).expect(200)).body).toEqual({ unreadCount: 2 });
    const conv = await request(server()).get('/api/chat/conversations').set(cookieHeader(bCookie)).expect(200);
    expect(conv.body.totalUnread).toBe(2);
    expect(conv.body.items).toHaveLength(2);
    const convA = conv.body.items.find((item: { peer: { id: number } }) => item.peer.id === a.id);
    const convC = conv.body.items.find((item: { peer: { id: number } }) => item.peer.id === c.id);
    expect(convA.unreadCount).toBe(1);
    expect(convC.unreadCount).toBe(1);
    // 读取 A 后 -> total 剩 1（C）
    const read2 = await request(server()).post('/api/chat/' + a.id + '/read').set(cookieHeader(bCookie)).expect(200);
    expect(read2.body).toEqual({ unreadCount: 1 });
    state = await ctx.prisma.chatReadState.findUnique({ where: { userId_peerId: { userId: b.id, peerId: a.id } } });
    expect(state?.lastReadMessageId).toBe(m3.id);
    // 读取 C 后 -> 0
    const read3 = await request(server()).post('/api/chat/' + c.id + '/read').set(cookieHeader(bCookie)).expect(200);
    expect(read3.body).toEqual({ unreadCount: 0 });
    expect((await ctx.prisma.chatReadState.findUnique({ where: { userId_peerId: { userId: b.id, peerId: c.id } } }))?.lastReadMessageId).toBe(mc.id);

    // lastReadMessageId 只增不减：人为设成更大值后调用 read 不回退
    await ctx.prisma.chatReadState.update({ where: { userId_peerId: { userId: b.id, peerId: a.id } }, data: { lastReadMessageId: 999999 } });
    await send(aCookie, b.id, { type: 'TEXT', text: '第四条' }).expect(201);
    await request(server()).post('/api/chat/' + a.id + '/read').set(cookieHeader(bCookie)).expect(200);
    state = await ctx.prisma.chatReadState.findUnique({ where: { userId_peerId: { userId: b.id, peerId: a.id } } });
    expect(state?.lastReadMessageId).toBe(999999);
    // A 的未读不受影响：A 从未收到 B 的消息
    expect((await request(server()).get('/api/chat/unread-count').set(cookieHeader(aCookie)).expect(200)).body).toEqual({ unreadCount: 0 });
    // 未读只统计"对方发给我的"：B 发给 A 的消息不增加 B 自己的未读
    await send(bCookie, a.id, { type: 'TEXT', text: '回你一条' }).expect(201);
    expect((await request(server()).get('/api/chat/unread-count').set(cookieHeader(bCookie)).expect(200)).body).toEqual({ unreadCount: 0 });
    expect((await request(server()).get('/api/chat/unread-count').set(cookieHeader(aCookie)).expect(200)).body).toEqual({ unreadCount: 1 });
    void pairAB;
    void pairCB;
    void m1;
  });

  it('会话列表：互关空会话 + 非互关历史（只读）；按 lastActivityAt 倒序；totalUnread 汇总', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const c = await makeUser('20230301', '予安');
    const d = await makeUser('20230401', '陈同学');
    const base = new Date('2026-12-20T10:00:00.000Z').getTime();
    // A↔B 互关：B 先关注 A(10:00)，A 回关 B(10:05) -> mutualSince 10:05；B 10:30 给 A 发消息（未读）
    await makeFollow(ctx.prisma, b.id, a.id, new Date(base));
    await makeFollow(ctx.prisma, a.id, b.id, new Date(base + 5 * 60000));
    await ctx.prisma.chatMessage.create({ data: { senderId: b.id, receiverId: a.id, pairKey: buildPairKey(a.id, b.id), type: 'TEXT', text: '晚上一起吃饭吗', createdAt: new Date(base + 30 * 60000) } });
    // A↔C 互关无消息：C 关注 A(10:10)，A 回关 C(10:12) -> mutualSince 10:12
    await makeFollow(ctx.prisma, c.id, a.id, new Date(base + 10 * 60000));
    await makeFollow(ctx.prisma, a.id, c.id, new Date(base + 12 * 60000));
    // D 与 A 非互关但有历史：D 10:15 给 A 发消息
    await ctx.prisma.chatMessage.create({ data: { senderId: d.id, receiverId: a.id, pairKey: buildPairKey(a.id, d.id), type: 'TEXT', text: '你好，请问是林小满吗', createdAt: new Date(base + 15 * 60000) } });
    const aCookie = userCookie(a.id);

    const conv = await request(server()).get('/api/chat/conversations').set(cookieHeader(aCookie)).expect(200);
    expect(conv.body.items.map((item: { peer: { id: number } }) => item.peer.id)).toEqual([b.id, d.id, c.id]);
    expect(conv.body.totalUnread).toBe(2);
    const [itemB, itemD, itemC] = conv.body.items;
    expect(itemB).toMatchObject({ mutual: true, readOnly: false, unreadCount: 1, mutualSince: new Date(base + 5 * 60000).toISOString(), lastActivityAt: new Date(base + 30 * 60000).toISOString() });
    expect(itemB.lastMessage).toMatchObject({ type: 'TEXT', textPreview: '晚上一起吃饭吗', senderId: b.id, imageUrl: null });
    expect(itemD).toMatchObject({ mutual: false, readOnly: true, unreadCount: 1, mutualSince: null, lastActivityAt: new Date(base + 15 * 60000).toISOString() });
    expect(itemD.lastMessage).toMatchObject({ type: 'TEXT', textPreview: '你好，请问是林小满吗' });
    expect(itemC).toMatchObject({ mutual: true, readOnly: false, unreadCount: 0, lastMessage: null, mutualSince: new Date(base + 12 * 60000).toISOString(), lastActivityAt: new Date(base + 12 * 60000).toISOString() });
    // 对 D 的只读会话：A 可读历史但发送 403
    const histD = await request(server()).get('/api/chat/' + d.id + '/messages').set(cookieHeader(aCookie)).expect(200);
    expect(histD.body).toMatchObject({ mutual: false, readOnly: true });
    expect(histD.body.messages).toHaveLength(1);
    await send(aCookie, d.id, { type: 'TEXT', text: '你好' }).expect(403);
    // D 的会话列表：有 A 的只读历史（A 未关注 D、D 未关注 A）
    const dConv = await request(server()).get('/api/chat/conversations').set(cookieHeader(userCookie(d.id))).expect(200);
    expect(dConv.body.items).toHaveLength(1);
    expect(dConv.body.items[0]).toMatchObject({ peer: { id: a.id }, mutual: false, readOnly: true, unreadCount: 0 });
    // C 的会话列表：A 空会话
    const cConv = await request(server()).get('/api/chat/conversations').set(cookieHeader(userCookie(c.id))).expect(200);
    expect(cConv.body.items).toHaveLength(1);
    expect(cConv.body.items[0]).toMatchObject({ peer: { id: a.id }, mutual: true, readOnly: false, lastMessage: null, unreadCount: 0 });
  });

  it('取消关注后历史只读、不能发送、可读已读；重新互关恢复发送；无历史则不可见', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    await makeMutual(ctx.prisma, a.id, b.id);
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    const sent = await send(aCookie, b.id, { type: 'TEXT', text: '互关时的消息' }).expect(201);
    const reply = await send(bCookie, a.id, { type: 'TEXT', text: '收到啦' }).expect(201);
    await request(server()).post('/api/chat/' + a.id + '/read').set(cookieHeader(bCookie)).expect(200);

    // A 取关 B（B 仍关注 A）-> 非互关但历史保留
    await request(server()).delete('/api/follows/' + b.id).set(cookieHeader(aCookie)).expect(200);
    const bHist = await request(server()).get('/api/chat/' + a.id + '/messages').set(cookieHeader(bCookie)).expect(200);
    expect(bHist.body).toMatchObject({ mutual: false, readOnly: true });
    expect(bHist.body.messages.map((item: { id: number }) => item.id)).toEqual([sent.body.message.id, reply.body.message.id]);
    // B 不能发送；A 也不能发送
    const blocked = await send(bCookie, a.id, { type: 'TEXT', text: '还能发吗' }).expect(403);
    expect(blocked.body.error.code).toBe('NOT_MUTUAL');
    await send(aCookie, b.id, { type: 'TEXT', text: '还能发吗' }).expect(403);
    // 只读会话可标记已读：B 读 A 的历史 -> unreadCount 0
    const read = await request(server()).post('/api/chat/' + a.id + '/read').set(cookieHeader(bCookie)).expect(200);
    expect(read.body).toEqual({ unreadCount: 0 });
    // A 的会话列表包含 B，只读、lastMessage 保留
    const aConv = await request(server()).get('/api/chat/conversations').set(cookieHeader(aCookie)).expect(200);
    const item = aConv.body.items.find((entry: { peer: { id: number } }) => entry.peer.id === b.id);
    expect(item).toMatchObject({ mutual: false, readOnly: true, mutualSince: null });
    expect(item.lastMessage.id).toBe(reply.body.message.id);
    // 重新互关（A 重新关注 B）-> 恢复发送
    await request(server()).post('/api/follows/' + b.id).set(cookieHeader(aCookie)).expect(200);
    const restored = await send(bCookie, a.id, { type: 'TEXT', text: '欢迎回来' }).expect(201);
    expect(restored.body.message.text).toBe('欢迎回来');
    const histAfter = await request(server()).get('/api/chat/' + a.id + '/messages').set(cookieHeader(bCookie)).expect(200);
    expect(histAfter.body).toMatchObject({ mutual: true, readOnly: false });

    // 无历史：取关后对端不可读（403）且会话从列表消失
    const c = await makeUser('20230301', '予安');
    await makeMutual(ctx.prisma, a.id, c.id);
    await request(server()).delete('/api/follows/' + c.id).set(cookieHeader(aCookie)).expect(200);
    const cRead = await request(server()).get('/api/chat/' + a.id + '/messages').set(cookieHeader(userCookie(c.id))).expect(403);
    expect(cRead.body.error.code).toBe('NOT_MUTUAL');
    const cConv = await request(server()).get('/api/chat/conversations').set(cookieHeader(userCookie(c.id))).expect(200);
    expect(cConv.body.items.some((entry: { peer: { id: number } }) => entry.peer.id === a.id)).toBe(false);
  });

  it('禁用对端：会话隐藏、历史 / 发送 / 已读 404、未读不计入；启用后恢复', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    await makeMutual(ctx.prisma, a.id, b.id);
    const aCookie = userCookie(a.id);
    const bCookie = userCookie(b.id);
    await send(bCookie, a.id, { type: 'TEXT', text: '未读消息' }).expect(201);
    expect((await request(server()).get('/api/chat/unread-count').set(cookieHeader(aCookie)).expect(200)).body).toEqual({ unreadCount: 1 });
    const before = await request(server()).get('/api/chat/conversations').set(cookieHeader(aCookie)).expect(200);
    expect(before.body.items).toHaveLength(1);

    // 管理员禁用 B
    await ctx.prisma.user.update({ where: { id: b.id }, data: { status: 'DISABLED' } });
    const after = await request(server()).get('/api/chat/conversations').set(cookieHeader(aCookie)).expect(200);
    expect(after.body).toEqual({ items: [], totalUnread: 0 });
    expect((await request(server()).get('/api/chat/unread-count').set(cookieHeader(aCookie)).expect(200)).body).toEqual({ unreadCount: 0 });
    const hist = await request(server()).get('/api/chat/' + b.id + '/messages').set(cookieHeader(aCookie)).expect(404);
    expect(hist.body.error.code).toBe('NOT_FOUND');
    await send(aCookie, b.id, { type: 'TEXT', text: '在吗' }).expect(404);
    await request(server()).post('/api/chat/' + b.id + '/read').set(cookieHeader(aCookie)).expect(404);
    // 被禁用用户自己的 Cookie 立即失效
    await request(server()).get('/api/chat/conversations').set(cookieHeader(bCookie)).expect(403);

    // 启用后恢复：历史与未读回来，仍互关
    await ctx.prisma.user.update({ where: { id: b.id }, data: { status: 'ACTIVE' } });
    const restored = await request(server()).get('/api/chat/conversations').set(cookieHeader(aCookie)).expect(200);
    expect(restored.body.items).toHaveLength(1);
    expect(restored.body.items[0]).toMatchObject({ peer: { id: b.id }, unreadCount: 1, mutual: true, readOnly: false });
    const histAfter = await request(server()).get('/api/chat/' + b.id + '/messages').set(cookieHeader(aCookie)).expect(200);
    expect(histAfter.body.messages).toHaveLength(1);
  });
});
