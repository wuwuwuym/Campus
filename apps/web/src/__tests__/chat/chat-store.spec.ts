import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import type {
  ConversationView,
  MessageHistoryResponse,
  MessageView,
  UserSummary,
} from '@meet/shared';
import { ApiError } from '@/api/errors';
import { mergeMessages, peerIdForMessage, textPreviewOfMessage } from '@/utils/messages';
import { useAuthStore } from '@/stores/auth';
import { useChatStore } from '@/stores/chat';

vi.mock('@/api/chat', () => ({
  fetchConversations: vi.fn(),
  fetchMessages: vi.fn(),
  sendMessage: vi.fn(),
  markChatRead: vi.fn(),
  fetchChatUnreadCount: vi.fn(),
}));

import * as chatApi from '@/api/chat';

const ME = 1;

function peer(id: number): UserSummary {
  return {
    id,
    nickname: '同学' + id,
    avatarUrl: null,
    school: { id: 9, name: '青禾大学' },
    mbti: 'ENFP',
  };
}

function conversation(peerId: number, over: Partial<ConversationView> = {}): ConversationView {
  return {
    peer: peer(peerId),
    mutual: true,
    mutualSince: '2026-12-20T00:00:00.000Z',
    lastMessage: null,
    unreadCount: 0,
    readOnly: false,
    lastActivityAt: '2026-12-20T00:00:00.000Z',
    ...over,
  };
}

function lastMessageOf(id: number, senderId: number, text: string, createdAt = '2026-12-25T10:00:00.000Z') {
  return { id, senderId, type: 'TEXT' as const, textPreview: text, imageUrl: null, createdAt };
}

function message(id: number, senderId: number, receiverId: number, over: Partial<MessageView> = {}): MessageView {
  return {
    id,
    senderId,
    receiverId,
    type: 'TEXT',
    text: 'm' + id,
    imageUrl: null,
    createdAt: new Date(Date.UTC(2026, 11, 25, 10, 0, id)).toISOString(),
    ...over,
  };
}

function history(peerId: number, over: Partial<MessageHistoryResponse> = {}): MessageHistoryResponse {
  return {
    peer: peer(peerId),
    mutual: true,
    readOnly: false,
    messages: [],
    hasMore: false,
    nextBefore: null,
    ...over,
  };
}

const api = {
  fetchConversations: vi.mocked(chatApi.fetchConversations),
  fetchMessages: vi.mocked(chatApi.fetchMessages),
  sendMessage: vi.mocked(chatApi.sendMessage),
  markChatRead: vi.mocked(chatApi.markChatRead),
  fetchChatUnreadCount: vi.mocked(chatApi.fetchChatUnreadCount),
};

let chat: ReturnType<typeof useChatStore>;
let visibility: 'visible' | 'hidden' = 'visible';

function setVisibility(next: 'visible' | 'hidden'): void {
  visibility = next;
}

beforeEach(() => {
  setActivePinia(createPinia());
  const auth = useAuthStore();
  auth.user = {
    id: ME,
    school: { id: 9, code: 'QH', name: '青禾大学' },
    studentNo: '20230101',
    status: 'ACTIVE',
    onboardingCompleted: true,
  };
  chat = useChatStore();
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  });
  api.fetchConversations.mockResolvedValue({ items: [], totalUnread: 0 });
  api.fetchMessages.mockResolvedValue(history(2));
  api.sendMessage.mockResolvedValue({ message: message(90, ME, 2) });
  api.markChatRead.mockResolvedValue({ unreadCount: 0 });
  api.fetchChatUnreadCount.mockResolvedValue({ unreadCount: 0 });
});

afterEach(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  vi.restoreAllMocks();
});

describe('消息工具（纯函数）', () => {
  it('mergeMessages 按 id 去重并升序排列，保留已有对象引用', () => {
    const m1 = message(1, 2, ME);
    const m2 = message(2, ME, 2);
    const m1Dup = { ...m1, text: 'changed' };
    const merged = mergeMessages([m2], [m1, m1Dup]);
    expect(merged.map((item) => item.id)).toEqual([1, 2]);
    expect(merged[0]).toBe(m1);
    expect(merged[1]).toBe(m2);
    expect(merged[0].text).not.toBe('changed');
    // 已有对象不被覆盖
    const again = mergeMessages([m1], [{ ...m1, text: 'new' }]);
    expect(again[0]).toBe(m1);
    expect(again[0].text).toBe(m1.text);
    expect(mergeMessages([], [])).toEqual([]);
  });

  it('peerIdForMessage / textPreviewOfMessage 处理对端与图片摘要', () => {
    expect(peerIdForMessage(message(1, 2, ME), ME)).toBe(2);
    expect(peerIdForMessage(message(2, ME, 3), ME)).toBe(3);
    expect(textPreviewOfMessage({ type: 'TEXT', text: '你好', imageUrl: null })).toBe('你好');
    expect(textPreviewOfMessage({ type: 'IMAGE', text: null, imageUrl: '/uploads/chat-image/a.png' })).toBe('[图片]');
  });
});

describe('useChatStore：会话列表、已读、去重与未读（规格 8.6）', () => {
  it('fetchConversations 写入会话列表、聊天总未读与加载状态', async () => {
    api.fetchConversations.mockResolvedValue({
      items: [conversation(3, { unreadCount: 2, lastMessage: lastMessageOf(9, 3, '在吗') }), conversation(2)],
      totalUnread: 2,
    });
    await chat.fetchConversations();
    expect(chat.conversations.map((conv) => conv.peer.id)).toEqual([3, 2]);
    expect(chat.totalUnread).toBe(2);
    expect(chat.conversationsLoaded).toBe(true);
    expect(chat.conversationsLoading).toBe(false);
    expect(chat.conversationsError).toBeNull();
  });

  it('fetchConversations 失败记录错误；会话列表为空且未加载', async () => {
    api.fetchConversations.mockRejectedValue(new ApiError('NETWORK_ERROR', '网络开小差了', 0));
    await chat.fetchConversations();
    expect(chat.conversationsError?.code).toBe('NETWORK_ERROR');
    expect(chat.conversationsLoaded).toBe(false);
    expect(chat.conversations).toEqual([]);
  });

  it('openConversation：加载历史升序、设置互关/只读，并立即标已读', async () => {
    api.fetchMessages.mockResolvedValue(
      history(2, { messages: [message(11, 2, ME, { text: '在吗' }), message(12, ME, 2, { text: '在的' })], hasMore: true, nextBefore: 11 }),
    );
    await chat.openConversation(2);
    expect(api.fetchMessages).toHaveBeenCalledWith(2, { limit: 30 });
    expect(chat.messages.map((item) => item.id)).toEqual([11, 12]);
    expect(chat.messagesLoaded).toBe(true);
    expect(chat.messagesLoading).toBe(false);
    expect(chat.mutual).toBe(true);
    expect(chat.readOnly).toBe(false);
    expect(chat.hasMore).toBe(true);
    expect(chat.nextBefore).toBe(11);
    expect(chat.activePeer?.nickname).toBe('同学2');
    await flushPromises();
    expect(api.markChatRead).toHaveBeenCalledWith(2);
  });

  it('openConversation 失败（未互关）：保留错误、不写入已加载标记、不标已读', async () => {
    api.fetchMessages.mockRejectedValue(new ApiError('NOT_MUTUAL', '你们还没有互相关注', 403));
    await chat.openConversation(5);
    expect(chat.messagesError?.code).toBe('NOT_MUTUAL');
    expect(chat.messagesLoaded).toBe(false);
    expect(chat.messagesLoading).toBe(false);
    expect(chat.messages).toEqual([]);
    await flushPromises();
    expect(api.markChatRead).not.toHaveBeenCalled();
  });

  it('当前会话在页面可见时收到消息：追加、不增加未读、调已读', async () => {
    api.fetchMessages.mockResolvedValue(history(2));
    await chat.openConversation(2);
    await flushPromises();
    api.markChatRead.mockClear();
    api.markChatRead.mockResolvedValue({ unreadCount: 0 });
    chat.receiveMessage(message(20, 2, ME, { text: '嗨' }));
    expect(chat.messages.map((item) => item.id)).toEqual([20]);
    expect(chat.messages[0].text).toBe('嗨');
    await flushPromises();
    expect(api.markChatRead).toHaveBeenCalledWith(2);
    expect(chat.totalUnread).toBe(0);
  });

  it('页面隐藏时收到当前会话消息：保留未读并累计；恢复可见后补调已读清零', async () => {
    api.fetchConversations.mockResolvedValue({ items: [conversation(2)], totalUnread: 0 });
    api.fetchMessages.mockResolvedValue(history(2));
    await chat.fetchConversations();
    await chat.openConversation(2);
    await flushPromises();
    api.markChatRead.mockClear();
    api.markChatRead.mockResolvedValue({ unreadCount: 0 });

    setVisibility('hidden');
    chat.receiveMessage(message(21, 2, ME));
    chat.receiveMessage(message(22, 2, ME));
    expect(chat.messages.map((item) => item.id)).toEqual([21, 22]);
    expect(chat.conversations[0].unreadCount).toBe(2);
    expect(chat.totalUnread).toBe(2);
    await flushPromises();
    expect(api.markChatRead).not.toHaveBeenCalled();

    // 重复的 Socket 消息不重复累计未读
    chat.receiveMessage(message(22, 2, ME));
    expect(chat.messages.map((item) => item.id)).toEqual([21, 22]);
    expect(chat.conversations[0].unreadCount).toBe(2);
    expect(chat.totalUnread).toBe(2);

    setVisibility('visible');
    chat.onPageVisible();
    await flushPromises();
    expect(api.markChatRead).toHaveBeenCalledWith(2);
    expect(chat.conversations[0].unreadCount).toBe(0);
    expect(chat.totalUnread).toBe(0);
  });

  it('非当前会话收到消息：更新摘要、未读 +1、总未读 +1、会话置顶；重复消息忽略', async () => {
    api.fetchConversations.mockResolvedValue({
      items: [
        conversation(2, { lastMessage: lastMessageOf(30, 2, '旧消息'), lastActivityAt: '2026-12-25T10:00:00.000Z' }),
        conversation(3, { lastMessage: lastMessageOf(28, 3, '更旧'), unreadCount: 0, lastActivityAt: '2026-12-24T10:00:00.000Z' }),
      ],
      totalUnread: 0,
    });
    api.fetchMessages.mockResolvedValue(history(2));
    await chat.fetchConversations();
    await chat.openConversation(2);
    await flushPromises();
    expect(chat.messages).toEqual([]);

    const incoming = message(31, 3, ME, { text: '晚上一起吃饭吗', createdAt: '2026-12-25T11:00:00.000Z' });
    chat.receiveMessage(incoming);
    // 当前会话没有追加别人的消息
    expect(chat.messages).toEqual([]);
    const conv3 = chat.conversations.find((conv) => conv.peer.id === 3);
    expect(conv3?.unreadCount).toBe(1);
    expect(conv3?.lastMessage?.id).toBe(31);
    expect(conv3?.lastMessage?.textPreview).toBe('晚上一起吃饭吗');
    expect(conv3?.lastActivityAt).toBe('2026-12-25T11:00:00.000Z');
    expect(chat.totalUnread).toBe(1);
    // 会话按最近活跃置顶
    expect(chat.conversations[0].peer.id).toBe(3);

    // 重复事件不再累计
    chat.receiveMessage(incoming);
    expect(conv3?.unreadCount).toBe(1);
    expect(chat.totalUnread).toBe(1);

    // 更旧的消息（id 小于会话最新）不改变未读/摘要
    chat.receiveMessage(message(29, 3, ME, { text: '旧', createdAt: '2026-12-25T09:00:00.000Z' }));
    expect(conv3?.unreadCount).toBe(1);
    expect(conv3?.lastMessage?.id).toBe(31);
    expect(chat.totalUnread).toBe(1);
    await flushPromises();
    // 非当前会话不触发已读
    expect(api.markChatRead.mock.calls.every((call) => call[0] === 2)).toBe(true);
  });

  it('当前会话收到重复的 Socket 回显：不重复追加；自己的消息回显也不增加未读', async () => {
    api.fetchConversations.mockResolvedValue({ items: [conversation(2)], totalUnread: 0 });
    api.fetchMessages.mockResolvedValue(history(2, { messages: [message(50, ME, 2, { text: '我发的' })] }));
    await chat.fetchConversations();
    await chat.openConversation(2);
    await flushPromises();
    api.markChatRead.mockClear();
    chat.receiveMessage(message(50, ME, 2, { text: '我发的' }));
    expect(chat.messages.map((item) => item.id)).toEqual([50]);
    expect(chat.conversations[0].unreadCount).toBe(0);
    expect(chat.totalUnread).toBe(0);
    await flushPromises();
    expect(api.markChatRead).not.toHaveBeenCalled();
  });

  it('会话列表缺失的新会话消息：拉取会话列表校准；当前会话可见时标已读', async () => {
    api.fetchConversations.mockResolvedValueOnce({ items: [], totalUnread: 0 });
    api.fetchMessages.mockResolvedValue(history(2));
    await chat.fetchConversations();
    await chat.openConversation(2);
    await flushPromises();
    api.markChatRead.mockClear();
    api.fetchConversations.mockResolvedValueOnce({
      items: [conversation(9, { lastMessage: lastMessageOf(60, 9, '新搭子你好') })],
      totalUnread: 0,
    });
    chat.receiveMessage(message(60, 9, ME, { text: '新搭子你好' }));
    await flushPromises();
    expect(api.fetchConversations).toHaveBeenCalledTimes(2);
    // 当前会话（peer 2）消息不变
    expect(chat.messages).toEqual([]);
    const conv9 = chat.conversations.find((conv) => conv.peer.id === 9);
    expect(conv9?.lastMessage?.id).toBe(60);
  });

  it('发送文本：成功并入历史与会话摘要并排序；Socket 回显按 id 去重', async () => {
    api.fetchConversations.mockResolvedValue({
      items: [
        conversation(2, { lastActivityAt: '2026-12-25T09:00:00.000Z' }),
        conversation(3, { lastActivityAt: '2026-12-25T10:00:00.000Z' }),
      ],
      totalUnread: 0,
    });
    api.fetchMessages.mockResolvedValue(history(2, { messages: [message(10, 2, ME)] }));
    await chat.fetchConversations();
    await chat.openConversation(2);
    await flushPromises();

    api.sendMessage.mockClear();
    api.sendMessage.mockResolvedValue({
      message: message(70, ME, 2, { text: '晚上好呀', createdAt: '2026-12-25T12:00:00.000Z' }),
    });
    const sent = await chat.sendText('  晚上好呀  ');
    expect(api.sendMessage).toHaveBeenCalledWith(2, { type: 'TEXT', text: '晚上好呀' });
    expect(sent.id).toBe(70);
    expect(chat.sending).toBe(false);
    expect(chat.messages.map((item) => item.id)).toEqual([10, 70]);
    const conv2 = chat.conversations.find((conv) => conv.peer.id === 2);
    expect(conv2?.lastMessage?.id).toBe(70);
    expect(conv2?.lastMessage?.textPreview).toBe('晚上好呀');
    expect(conv2?.lastActivityAt).toBe('2026-12-25T12:00:00.000Z');
    expect(chat.conversations[0].peer.id).toBe(2);

    // Socket 回显同一条消息：去重，不重复追加或更新
    chat.receiveMessage(message(70, ME, 2, { text: '晚上好呀', createdAt: '2026-12-25T12:00:00.000Z' }));
    expect(chat.messages.map((item) => item.id)).toEqual([10, 70]);
    expect(conv2?.lastMessage?.id).toBe(70);
  });

  it('发送失败：抛出 ApiError、清空 sending，保留已有消息与会话摘要不变', async () => {
    api.fetchConversations.mockResolvedValue({ items: [conversation(2, { lastMessage: lastMessageOf(10, 2, '旧') })], totalUnread: 0 });
    api.fetchMessages.mockResolvedValue(history(2, { messages: [message(10, 2, ME)] }));
    await chat.fetchConversations();
    await chat.openConversation(2);
    await flushPromises();

    api.sendMessage.mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了，请检查网络连接后重试', 0));
    await expect(chat.sendText('发不出去的话')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(chat.sending).toBe(false);
    expect(chat.messages.map((item) => item.id)).toEqual([10]);
    expect(chat.conversations[0].lastMessage?.id).toBe(10);

    // 空白内容本地拦截，不发请求
    api.sendMessage.mockClear();
    await expect(chat.sendText('   ')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(api.sendMessage).not.toHaveBeenCalled();
  });

  it('发送图片：IMAGE 消息摘要为 [图片]，带 imageUrl', async () => {
    api.fetchConversations.mockResolvedValue({ items: [conversation(2)], totalUnread: 0 });
    api.fetchMessages.mockResolvedValue(history(2));
    await chat.fetchConversations();
    await chat.openConversation(2);
    await flushPromises();
    api.sendMessage.mockClear();
    api.sendMessage.mockResolvedValue({
      message: message(80, ME, 2, {
        type: 'IMAGE',
        text: null,
        imageUrl: '/uploads/chat-image/x.png',
        createdAt: '2026-12-25T12:05:00.000Z',
      }),
    });
    await chat.sendImage('/uploads/chat-image/x.png');
    expect(api.sendMessage).toHaveBeenCalledWith(2, { type: 'IMAGE', imageUrl: '/uploads/chat-image/x.png' });
    expect(chat.sendingImage).toBe(false);
    expect(chat.messages.map((item) => item.id)).toEqual([80]);
    expect(chat.messages[0].imageUrl).toBe('/uploads/chat-image/x.png');
    const conv2 = chat.conversations.find((conv) => conv.peer.id === 2);
    expect(conv2?.lastMessage?.type).toBe('IMAGE');
    expect(conv2?.lastMessage?.textPreview).toBe('[图片]');
    expect(conv2?.lastMessage?.imageUrl).toBe('/uploads/chat-image/x.png');
  });

  it('加载更早消息：prepend 去重升序；更新 hasMore / nextBefore；失败保留现有消息', async () => {
    api.fetchMessages.mockResolvedValueOnce(
      history(2, { messages: [message(10, 2, ME), message(11, ME, 2)], hasMore: true, nextBefore: 10 }),
    );
    await chat.openConversation(2);
    await flushPromises();

    api.fetchMessages.mockResolvedValueOnce(
      history(2, { messages: [message(8, 2, ME), message(9, 2, ME), message(10, 2, ME)], hasMore: true, nextBefore: 8 }),
    );
    await chat.loadEarlier();
    expect(api.fetchMessages).toHaveBeenLastCalledWith(2, { before: 10, limit: 30 });
    expect(chat.messages.map((item) => item.id)).toEqual([8, 9, 10, 11]);
    expect(chat.hasMore).toBe(true);
    expect(chat.nextBefore).toBe(8);
    expect(chat.loadingEarlier).toBe(false);
    expect(chat.earlierError).toBeNull();

    api.fetchMessages.mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了', 0));
    await chat.loadEarlier();
    expect(chat.earlierError?.code).toBe('NETWORK_ERROR');
    expect(chat.loadingEarlier).toBe(false);
    expect(chat.messages.map((item) => item.id)).toEqual([8, 9, 10, 11]);
  });

  it('refreshActive：取消关注后转为只读并同步互关状态与新消息', async () => {
    api.fetchConversations.mockResolvedValue({ items: [conversation(2)], totalUnread: 0 });
    api.fetchMessages.mockResolvedValue(history(2, { messages: [message(10, 2, ME)] }));
    await chat.fetchConversations();
    await chat.openConversation(2);
    await flushPromises();
    expect(chat.readOnly).toBe(false);

    api.fetchMessages.mockResolvedValue(
      history(2, { mutual: false, readOnly: true, messages: [message(10, 2, ME), message(12, 2, ME, { text: '最后一条' })] }),
    );
    await chat.refreshActive();
    expect(chat.mutual).toBe(false);
    expect(chat.readOnly).toBe(true);
    expect(chat.messages.map((item) => item.id)).toEqual([10, 12]);
  });

  it('resetLocal 清空会话与当前会话的全部状态', async () => {
    api.fetchConversations.mockResolvedValue({ items: [conversation(2)], totalUnread: 1 });
    api.fetchMessages.mockResolvedValue(history(2, { messages: [message(10, 2, ME)] }));
    await chat.fetchConversations();
    await chat.openConversation(2);
    await flushPromises();
    chat.receiveMessage(message(13, 2, ME));
    chat.resetLocal();
    expect(chat.conversations).toEqual([]);
    expect(chat.totalUnread).toBe(0);
    expect(chat.activePeerId).toBeNull();
    expect(chat.activePeer).toBeNull();
    expect(chat.messages).toEqual([]);
    expect(chat.messagesLoaded).toBe(false);
    expect(chat.messagesError).toBeNull();
    expect(chat.conversationsLoaded).toBe(false);
    expect(chat.mutual).toBe(false);
    expect(chat.readOnly).toBe(true);
  });

  it('重连：刷新会话列表与当前会话；fetchUnreadTotal 更新角标', async () => {
    api.fetchConversations.mockResolvedValue({ items: [conversation(2)], totalUnread: 3 });
    api.fetchMessages.mockResolvedValue(history(2, { messages: [message(10, 2, ME)] }));
    await chat.fetchConversations();
    await chat.openConversation(2);
    await flushPromises();

    api.fetchConversations.mockClear();
    api.fetchMessages.mockClear();
    api.fetchConversations.mockResolvedValue({ items: [conversation(2, { unreadCount: 0, lastMessage: lastMessageOf(14, 2, '重连后的新消息') })], totalUnread: 0 });
    api.fetchMessages.mockResolvedValue(history(2, { messages: [message(10, 2, ME), message(14, 2, ME, { text: '重连后的新消息' })] }));
    await chat.handleReconnect();
    expect(api.fetchConversations).toHaveBeenCalledTimes(1);
    expect(api.fetchMessages).toHaveBeenCalledTimes(1);
    expect(chat.messages.map((item) => item.id)).toEqual([10, 14]);
    await flushPromises();
    expect(chat.totalUnread).toBe(0);

    api.fetchChatUnreadCount.mockResolvedValue({ unreadCount: 5 });
    await chat.fetchUnreadTotal();
    expect(chat.totalUnread).toBe(5);
  });

  it('closeConversation 关闭当前会话并丢弃迟到的响应', async () => {
    const deferred: { resolve?: (value: MessageHistoryResponse) => void } = {};
    api.fetchMessages.mockReturnValue(
      new Promise<MessageHistoryResponse>((resolve) => {
        deferred.resolve = resolve;
      }),
    );
    const pending = chat.openConversation(2);
    expect(chat.activePeerId).toBe(2);
    chat.closeConversation();
    expect(chat.activePeerId).toBeNull();
    deferred.resolve?.(history(2, { messages: [message(10, 2, ME)] }));
    await pending;
    expect(chat.activePeerId).toBeNull();
    expect(chat.messages).toEqual([]);
    expect(chat.messagesLoaded).toBe(false);
  });
});
