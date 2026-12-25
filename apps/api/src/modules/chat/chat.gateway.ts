import { Inject } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import { parseCookieHeader, USER_COOKIE } from '../../common/cookies';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeService } from '../../common/realtime/realtime.service';

interface UserJwtPayload {
  sub?: unknown;
  typ?: unknown;
}

/**
 * Socket.IO 网关：仅服务端推送（chat:message / notification:new），不注册任何客户端事件处理器。
 * 握手：解析 Cookie meet_session → 校验 JWT → 查库校验用户 ACTIVE 且资料完善；失败拒绝连接。
 * 连接成功加入 room user:{id}，并登记到 RealtimeService 以便禁用时断开。
 */
@WebSocketGateway({ path: '/socket.io' })
export class ChatGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly realtime: RealtimeService,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  afterInit(server: Server): void {
    this.realtime.attach(server);
    server.use((socket, next) => {
      this.authenticate(socket)
        .then((ok) => {
          if (ok) {
            next();
          } else {
            next(new Error('UNAUTHORIZED'));
          }
        })
        .catch(() => next(new Error('UNAUTHORIZED')));
    });
  }

  private async authenticate(socket: Socket): Promise<boolean> {
    const cookieHeader = socket.handshake.headers.cookie;
    const cookies = parseCookieHeader(typeof cookieHeader === 'string' ? cookieHeader : undefined);
    const token = cookies[USER_COOKIE];
    if (!token) {
      return false;
    }
    let payload: UserJwtPayload;
    try {
      payload = await this.jwt.verifyAsync<UserJwtPayload>(token, { secret: this.config.jwtSecret });
    } catch {
      return false;
    }
    if (!payload || payload.typ !== 'user' || typeof payload.sub !== 'number' || !Number.isInteger(payload.sub)) {
      return false;
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, include: { profile: true } });
    if (!user || user.status !== 'ACTIVE' || !user.onboardingCompleted || !user.profile) {
      return false;
    }
    socket.data.userId = user.id;
    return true;
  }

  handleConnection(client: Socket): void {
    const userId = client.data?.userId as number | undefined;
    if (typeof userId !== 'number') {
      client.disconnect(true);
      return;
    }
    void client.join('user:' + userId);
    this.realtime.registerSocket(userId, client.id);
  }

  handleDisconnect(client: Socket): void {
    const userId = client.data?.userId as number | undefined;
    if (typeof userId === 'number') {
      this.realtime.unregisterSocket(userId, client.id);
    }
  }
}
