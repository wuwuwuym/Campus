import type {
  ConversationsResponse,
  MessageHistoryResponse,
  SendMessageInput,
  SendMessageResponse,
  UnreadCountResponse,
} from '@meet/shared';
import { compactParams } from './params';
import { request } from './client';

/** GET /api/chat/conversations —— 会话列表与聊天总未读。 */
export function fetchConversations(): Promise<ConversationsResponse> {
  return request<ConversationsResponse>({ method: 'GET', url: '/chat/conversations' });
}

/** GET /api/chat/unread-count —— 当前用户聊天未读总数（侧栏角标）。 */
export function fetchChatUnreadCount(): Promise<UnreadCountResponse> {
  return request<UnreadCountResponse>({ method: 'GET', url: '/chat/unread-count' });
}

/** GET /api/chat/:peerId/messages?before=&limit= —— 消息历史（返回按时间升序）。 */
export function fetchMessages(
  peerId: number,
  params: { before?: number | null; limit?: number } = {},
): Promise<MessageHistoryResponse> {
  return request<MessageHistoryResponse>({
    method: 'GET',
    url: '/chat/' + peerId + '/messages',
    params: compactParams({ before: params.before ?? undefined, limit: params.limit }),
  });
}

/** POST /api/chat/:peerId/messages —— 发送文本或图片消息（201）。 */
export function sendMessage(peerId: number, input: SendMessageInput): Promise<SendMessageResponse> {
  return request<SendMessageResponse>({
    method: 'POST',
    url: '/chat/' + peerId + '/messages',
    data: input,
  });
}

/** POST /api/chat/:peerId/read —— 标记已读；返回 { unreadCount }（聊天未读总数）。 */
export function markChatRead(peerId: number): Promise<UnreadCountResponse> {
  return request<UnreadCountResponse>({
    method: 'POST',
    url: '/chat/' + peerId + '/read',
  });
}
