import { Injectable, Logger } from '@nestjs/common';
import type { Server } from 'socket.io';

/**
 * Socket.IO 房间与推送辅助。仅服务端向 room user:{id} 推送事件；
 * 连接注册表用于管理员禁用用户时主动断开其全部 Socket。
 */
@Injectable()
export class RealtimeService {
  private readonly logger = new Logger(RealtimeService.name);
  private server: Server | null = null;
  private readonly socketsByUser = new Map<number, Set<string>>();

  attach(server: Server): void {
    this.server = server;
  }

  registerSocket(userId: number, socketId: string): void {
    let sockets = this.socketsByUser.get(userId);
    if (!sockets) {
      sockets = new Set<string>();
      this.socketsByUser.set(userId, sockets);
    }
    sockets.add(socketId);
  }

  unregisterSocket(userId: number, socketId: string): void {
    const sockets = this.socketsByUser.get(userId);
    if (!sockets) {
      return;
    }
    sockets.delete(socketId);
    if (sockets.size === 0) {
      this.socketsByUser.delete(userId);
    }
  }

  isOnline(userId: number): boolean {
    const sockets = this.socketsByUser.get(userId);
    return !!sockets && sockets.size > 0;
  }

  emitToUser(userId: number, event: string, payload: unknown): void {
    if (!this.server) {
      return;
    }
    try {
      this.server.to('user:' + userId).emit(event, payload);
    } catch (error) {
      this.logger.warn('Socket 推送失败：' + (error instanceof Error ? error.message : String(error)));
    }
  }

  emitToUsers(userIds: number[], event: string, payload: unknown): void {
    for (const userId of Array.from(new Set(userIds))) {
      this.emitToUser(userId, event, payload);
    }
  }

  disconnectUser(userId: number): void {
    const sockets = this.socketsByUser.get(userId);
    if (!sockets || !this.server) {
      return;
    }
    for (const socketId of Array.from(sockets)) {
      const socket = this.server.sockets?.sockets?.get(socketId);
      if (socket) {
        try {
          socket.disconnect(true);
        } catch {
          // 忽略：连接可能已断开
        }
      }
    }
    this.socketsByUser.delete(userId);
  }

  /** 测试用：重置连接状态（服务关闭时调用）。 */
  reset(): void {
    this.socketsByUser.clear();
    this.server = null;
  }
}
