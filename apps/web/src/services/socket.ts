import { ref } from 'vue';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import type { MessageView, NotificationView } from '@meet/shared';

export type SocketStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting';

export interface NotificationSocketPayload {
  notification: NotificationView;
  unreadCount?: number;
}

export interface SocketHandlers {
  onChatMessage?: (message: MessageView) => void;
  onNotification?: (payload: NotificationSocketPayload) => void;
  /** 断线后重新连接成功（非首次连接） */
  onReconnect?: () => void;
  /** 首次连接成功 */
  onConnect?: () => void;
}

/** 响应式连接状态：AppShell 顶部断线提示条读取（idle 表示未启用）。 */
export const socketStatus = ref<SocketStatus>('idle');

let socket: Socket | null = null;
let handlers: SocketHandlers = {};
let hasConnectedOnce = false;
let manualClose = false;

export function setSocketHandlers(next: SocketHandlers): void {
  handlers = { ...next };
}

function extractMessage(payload: unknown): MessageView | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  const message = (record.message ?? record) as MessageView | undefined;
  if (message && typeof message.id === 'number' && typeof message.senderId === 'number') {
    return message;
  }
  return null;
}

function extractNotification(payload: unknown): NotificationSocketPayload | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  const notification = record.notification as NotificationView | undefined;
  if (notification && typeof notification.id === 'number') {
    return {
      notification,
      unreadCount: typeof record.unreadCount === 'number' ? record.unreadCount : undefined,
    };
  }
  return null;
}

/**
 * 建立单例 Socket 连接（同源、/socket.io、携带 HttpOnly Cookie）。
 * 仅服务端推送：chat:message、notification:new；重连由 socket.io-client 处理。
 */
export function connectSocket(): void {
  if (typeof window === 'undefined') return;
  if (socket) {
    if (!socket.connected && socket.disconnected) socket.connect();
    return;
  }
  manualClose = false;
  hasConnectedOnce = false;
  socketStatus.value = 'connecting';
  const instance = io({
    path: '/socket.io',
    withCredentials: true,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    randomizationFactor: 0.3,
    timeout: 10000,
    autoConnect: true,
  });
  socket = instance;

  instance.on('connect', () => {
    if (socket !== instance) return;
    socketStatus.value = 'connected';
    const isReconnect = hasConnectedOnce;
    hasConnectedOnce = true;
    if (isReconnect) handlers.onReconnect?.();
    else handlers.onConnect?.();
  });

  instance.on('disconnect', () => {
    if (socket !== instance) return;
    if (manualClose) {
      socketStatus.value = 'idle';
      return;
    }
    socketStatus.value = 'reconnecting';
  });

  instance.on('connect_error', () => {
    if (socket !== instance) return;
    socketStatus.value = 'reconnecting';
  });

  instance.io.on('reconnect_attempt', () => {
    if (socket !== instance) return;
    socketStatus.value = 'reconnecting';
  });

  instance.io.on('reconnect_error', () => {
    if (socket !== instance) return;
    socketStatus.value = 'reconnecting';
  });

  instance.on('chat:message', (payload: unknown) => {
    const message = extractMessage(payload);
    if (message) handlers.onChatMessage?.(message);
  });

  instance.on('notification:new', (payload: unknown) => {
    const parsed = extractNotification(payload);
    if (parsed) handlers.onNotification?.(parsed);
  });
}

/** 断开并释放 Socket（登出 / 禁用 / 401）；清理所有监听。 */
export function disconnectSocket(): void {
  manualClose = true;
  const current = socket;
  socket = null;
  hasConnectedOnce = false;
  socketStatus.value = 'idle';
  if (current) {
    current.removeAllListeners();
    try {
      current.disconnect();
    } catch {
      // 忽略断开异常
    }
  }
}

export function isSocketConnected(): boolean {
  return Boolean(socket?.connected);
}

/** 仅测试使用：重置模块状态。 */
export function resetSocketStateForTests(): void {
  disconnectSocket();
  handlers = {};
}
