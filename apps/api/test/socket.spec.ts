import request from 'supertest';
import { io, type Socket } from 'socket.io-client';
import { createTestApp, type TestApp } from './helpers/test-app';
import { adminCookie, cookieHeader, createAdmin, createSchool, createUser, makeMutual, resetDatabase, userCookie } from './helpers/fixtures';

function connectSocket(baseUrl: string, cookie: string | null): Socket {
  return io(baseUrl, {
    path: '/socket.io',
    transports: ['websocket'],
    reconnection: false,
    timeout: 5000,
    forceNew: true,
    ...(cookie ? { extraHeaders: { Cookie: cookie } } : {}),
  });
}

function waitConnect(socket: Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', (error) => reject(error));
  });
}

function waitEvent<T = Record<string, unknown>>(socket: Socket, event: string, timeoutMs = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error('timeout waiting for ' + event));
    }, timeoutMs);
    const handler = (payload: T): void => {
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    };
    socket.once(event, handler);
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('Socket.IO：握手鉴权、chat:message、notification:new、禁用断连（集成）', () => {
  let ctx: TestApp;
  let baseUrl = '';
  let schoolId: number;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    ctx = await createTestApp();
    await ctx.app.listen(0, '127.0.0.1');
    const address = ctx.app.getHttpServer().address();
    const port = address && typeof address === 'object' ? address.port : 0;
    baseUrl = 'http://127.0.0.1:' + port;
  });

  afterAll(async () => {
    for (const socket of sockets.splice(0)) {
      socket.close();
    }
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    const school = await createSchool(ctx.prisma, 'QH', '青禾大学');
    schoolId = school.id;
  });

  afterEach(() => {
    for (const socket of sockets.splice(0)) {
      socket.close();
    }
  });

  const server = () => ctx.app.getHttpServer();

  async function makeUser(studentNo: string, nickname: string, options: { withProfile?: boolean; status?: 'ACTIVE' | 'DISABLED' } = {}) {
    const { user } = await createUser(ctx.prisma, { schoolId, studentNo, nickname, withProfile: options.withProfile, status: options.status });
    return user;
  }

  function open(cookie: string | null): Socket {
    const socket = connectSocket(baseUrl, cookie);
    sockets.push(socket);
    return socket;
  }

  it('握手鉴权：无 Cookie / 伪造 / 未完善资料 / 禁用用户均被拒绝；资料完善用户连接成功', async () => {
    const ok = await makeUser('20230101', '正常同学');
    const incomplete = await createUser(ctx.prisma, { schoolId, studentNo: '20230201', withProfile: false, onboardingCompleted: false });
    const disabled = await makeUser('20230301', '禁用同学', { status: 'DISABLED' });

    // 无 Cookie
    let socket = open(null);
    await expect(waitConnect(socket)).rejects.toBeTruthy();
    socket.close();
    // 伪造 Cookie
    socket = open('meet_session=not-a-jwt');
    await expect(waitConnect(socket)).rejects.toBeTruthy();
    socket.close();
    // 管理员 Cookie 不能用于 Socket
    const admin = await createAdmin(ctx.prisma);
    socket = open(adminCookie(admin.id));
    await expect(waitConnect(socket)).rejects.toBeTruthy();
    socket.close();
    // 未完善资料
    socket = open(userCookie(incomplete.user.id));
    await expect(waitConnect(socket)).rejects.toBeTruthy();
    socket.close();
    // 禁用用户
    socket = open(userCookie(disabled.id));
    await expect(waitConnect(socket)).rejects.toBeTruthy();
    socket.close();
    // 正常用户
    socket = open(userCookie(ok.id));
    await waitConnect(socket);
    expect(socket.connected).toBe(true);
    socket.close();
  });

  it('chat:message：发送消息后双方（含多标签页）实时收到与 REST 一致的 message，客户端事件被忽略', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    await makeMutual(ctx.prisma, a.id, b.id);
    const aSocket = open(userCookie(a.id));
    const aSocket2 = open(userCookie(a.id)); // 同一用户第二个标签页
    const bSocket = open(userCookie(b.id));
    await Promise.all([waitConnect(aSocket), waitConnect(aSocket2), waitConnect(bSocket)]);

    // 监听在 REST 之前挂好
    const aEvent = waitEvent(aSocket, 'chat:message');
    const a2Event = waitEvent(aSocket2, 'chat:message');
    const bEvent = waitEvent(bSocket, 'chat:message');
    const rest = await request(server()).post('/api/chat/' + b.id + '/messages').set(cookieHeader(userCookie(a.id))).send({ type: 'TEXT', text: '实时消息' }).expect(201);
    const [pa, pa2, pb] = await Promise.all([aEvent, a2Event, bEvent]);
    expect(pa).toEqual({ message: rest.body.message });
    expect(pb).toEqual({ message: rest.body.message });
    expect(pa2).toEqual({ message: rest.body.message });
    expect((pb as { message: { senderId: number; receiverId: number; text: string; type: string } }).message).toMatchObject({ senderId: a.id, receiverId: b.id, text: '实时消息', type: 'TEXT' });

    // B 回复：A 的两个标签页都收到（发送方与接收方均收到）
    const aEvent2 = waitEvent(aSocket, 'chat:message');
    const a2Event2 = waitEvent(aSocket2, 'chat:message');
    const bEvent2 = waitEvent(bSocket, 'chat:message');
    const reply = await request(server()).post('/api/chat/' + a.id + '/messages').set(cookieHeader(userCookie(b.id))).send({ type: 'TEXT', text: '收到啦' }).expect(201);
    const [r1, r2, r3] = await Promise.all([aEvent2, a2Event2, bEvent2]);
    expect((r1 as { message: unknown }).message).toEqual(reply.body.message);
    expect((r2 as { message: unknown }).message).toEqual(reply.body.message);
    expect((r3 as { message: unknown }).message).toEqual(reply.body.message);

    // 客户端发送的事件不被服务端处理、不广播、不落库（Socket 仅服务端推送）
    let extra = 0;
    bSocket.on('chat:message', () => {
      extra += 1;
    });
    aSocket.emit('chat:message', { message: { id: 999, senderId: a.id, receiverId: b.id, type: 'TEXT', text: '伪造' } });
    aSocket.emit('notification:new', { notification: { id: 1 } });
    await delay(300);
    expect(extra).toBe(0);
    expect(await ctx.prisma.chatMessage.count()).toBe(2);

    for (const s of [aSocket, aSocket2, bSocket]) {
      s.close();
    }
  });

  it('notification:new：关注 / 互关事件仅推送给接收者，含 NotificationView 与最新 unreadCount', async () => {
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const aSocket = open(userCookie(a.id));
    const bSocket = open(userCookie(b.id));
    await Promise.all([waitConnect(aSocket), waitConnect(bSocket)]);

    // A 关注 B -> B 收到 FOLLOW 通知（actor=A，link=/profile/A，unreadCount=1）；A 不收到
    let aReceived = 0;
    aSocket.on('notification:new', () => {
      aReceived += 1;
    });
    const bNote = waitEvent<{ notification: Record<string, unknown>; unreadCount: number }>(bSocket, 'notification:new');
    await request(server()).post('/api/follows/' + b.id).set(cookieHeader(userCookie(a.id))).expect(200);
    const bEvent = await bNote;
    expect(bEvent.unreadCount).toBe(1);
    expect(bEvent.notification).toMatchObject({
      type: 'FOLLOW',
      actor: { id: a.id, nickname: '小满', avatarUrl: null },
      postId: null,
      commentId: null,
      message: null,
      link: '/profile/' + a.id,
      readAt: null,
    });
    await delay(250);
    expect(aReceived).toBe(0);

    // B 回关 A -> A 收到 MUTUAL_FOLLOW（unreadCount=1）；B 不再收到（B 未被回关触发）
    const aNote = waitEvent<{ notification: Record<string, unknown>; unreadCount: number }>(aSocket, 'notification:new');
    let bExtra = 0;
    bSocket.on('notification:new', () => {
      bExtra += 1;
    });
    await request(server()).post('/api/follows/' + a.id).set(cookieHeader(userCookie(b.id))).expect(200);
    const aEvent = await aNote;
    expect(aEvent.unreadCount).toBe(1);
    expect(aEvent.notification).toMatchObject({ type: 'MUTUAL_FOLLOW', actor: { id: b.id, nickname: '一诺' }, link: '/profile/' + b.id });
    await delay(250);
    expect(bExtra).toBe(0);

    // 读掉 B 的通知后，再来新通知时 unreadCount 正确：
    // A 取关 B 后 B 仍关注 A；A 重新关注 B 会再次形成互关 -> B 收到 MUTUAL_FOLLOW（B 未读 0 -> 1）
    await request(server()).post('/api/notifications/read-all').set(cookieHeader(userCookie(b.id))).expect(200);
    await request(server()).delete('/api/follows/' + b.id).set(cookieHeader(userCookie(a.id))).expect(200);
    const bNote2 = waitEvent<{ notification: Record<string, unknown>; unreadCount: number }>(bSocket, 'notification:new');
    await request(server()).post('/api/follows/' + b.id).set(cookieHeader(userCookie(a.id))).expect(200);
    const bEvent2 = await bNote2;
    expect(bEvent2.notification.type).toBe('MUTUAL_FOLLOW');
    expect(bEvent2.notification.link).toBe('/profile/' + a.id);
    expect(bEvent2.unreadCount).toBe(1);

    aSocket.close();
    bSocket.close();
  });

  it('管理员禁用用户：实时断开其 Socket、既有 Cookie 立即失效；启用后可重新连接', async () => {
    const admin = await createAdmin(ctx.prisma);
    const a = await makeUser('20230101', '小满');
    const b = await makeUser('20230201', '一诺');
    const aSocket = open(userCookie(a.id));
    const bSocket = open(userCookie(b.id));
    await Promise.all([waitConnect(aSocket), waitConnect(bSocket)]);
    // 确保 B 的 Socket 已注册（连接事件在服务端注册后；稍等）
    await delay(100);

    const bDisconnect = waitEvent(bSocket, 'disconnect');
    const patch = await request(server()).patch('/api/admin/users/' + b.id + '/status').set(cookieHeader(adminCookie(admin.id))).send({ status: 'DISABLED' }).expect(200);
    expect(patch.body).toMatchObject({ id: b.id, status: 'DISABLED' });
    await bDisconnect;
    expect(bSocket.connected).toBe(false);
    // A 不受影响
    expect(aSocket.connected).toBe(true);

    // B 既有 Cookie 立即失效；重连被拒
    const blocked = await request(server()).get('/api/users/me').set(cookieHeader(userCookie(b.id))).expect(403);
    expect(blocked.body.error.code).toBe('ACCOUNT_DISABLED');
    const reconnectDenied = open(userCookie(b.id));
    await expect(waitConnect(reconnectDenied)).rejects.toBeTruthy();
    reconnectDenied.close();
    // A 的 Socket 仍可收到 B 之后重新启用时的通知？不要求；A 仍在线
    // 启用 B -> 可重新连接
    await request(server()).patch('/api/admin/users/' + b.id + '/status').set(cookieHeader(adminCookie(admin.id))).send({ status: 'ACTIVE' }).expect(200);
    const reconnectOk = open(userCookie(b.id));
    await waitConnect(reconnectOk);
    expect(reconnectOk.connected).toBe(true);
    reconnectOk.close();
    aSocket.close();
  });
});
