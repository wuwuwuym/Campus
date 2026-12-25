import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { ConversationView, MessageView, UserSummary } from '@meet/shared';
import * as chatApi from '@/api/chat';
import { ApiError, normalizeApiError } from '@/api/errors';
import type { ApiError as ApiErrorType } from '@/api/errors';
import { useAuthStore } from './auth';
import { isDocumentVisible, mergeMessages } from '@/utils/messages';

const HISTORY_LIMIT = 30;

function sortConversations(list: ConversationView[]): ConversationView[] {
  return [...list].sort((a, b) => {
    const at = new Date(a.lastActivityAt).getTime();
    const bt = new Date(b.lastActivityAt).getTime();
    if (Number.isFinite(at) && Number.isFinite(bt) && at !== bt) return bt - at;
    return (b.lastMessage?.id ?? 0) - (a.lastMessage?.id ?? 0);
  });
}

/**
 * 私聊状态：会话列表、聊天总未读、当前会话历史 / 只读 / 分页 / 发送 / Socket 去重与已读。
 * - 发送与历史全部走 REST；Socket 仅负责即时提醒
 * - 未读以服务端返回为准；进入会话 / 页面可见时补调已读
 */
export const useChatStore = defineStore('chat', () => {
  const auth = useAuthStore();

  /* ---------- 会话列表 ---------- */
  const conversations = ref<ConversationView[]>([]);
  const conversationsLoaded = ref(false);
  const conversationsLoading = ref(false);
  const conversationsError = ref<ApiErrorType | null>(null);
  const totalUnread = ref(0);
  let conversationsSeq = 0;

  /* ---------- 当前会话 ---------- */
  const activePeerId = ref<number | null>(null);
  const activePeer = ref<UserSummary | null>(null);
  const messages = ref<MessageView[]>([]);
  const messagesLoading = ref(false);
  const messagesLoaded = ref(false);
  const messagesError = ref<ApiErrorType | null>(null);
  const mutual = ref(false);
  const readOnly = ref(true);
  const hasMore = ref(false);
  const nextBefore = ref<number | null>(null);
  const loadingEarlier = ref(false);
  const earlierError = ref<ApiErrorType | null>(null);
  const sending = ref(false);
  const sendingImage = ref(false);
  let openSeq = 0;

  const activeConversation = computed(() =>
    activePeerId.value === null
      ? null
      : conversations.value.find((conv) => conv.peer.id === activePeerId.value) ?? null,
  );
  const earlierAvailable = computed(() => hasMore.value && nextBefore.value !== null);

  function isMutualWith(peerId: number): boolean {
    const conv = conversations.value.find((entry) => entry.peer.id === peerId);
    if (conv) return conv.mutual;
    return false;
  }

  /* ---------- 会话列表加载 ---------- */

  async function fetchConversations(): Promise<void> {
    const run = ++conversationsSeq;
    conversationsLoading.value = true;
    conversationsError.value = null;
    try {
      const res = await chatApi.fetchConversations();
      if (run !== conversationsSeq) return;
      conversations.value = sortConversations(res.items ?? []);
      totalUnread.value = Math.max(0, res.totalUnread ?? 0);
      conversationsLoaded.value = true;
    } catch (e) {
      if (run !== conversationsSeq) return;
      conversationsError.value = normalizeApiError(e);
      if (!conversationsLoaded.value) conversations.value = [];
    } finally {
      if (run === conversationsSeq) conversationsLoading.value = false;
    }
  }

  /** 页面进入时调用：已加载则不重复请求；错误后允许重试。 */
  async function ensureConversations(): Promise<void> {
    if (conversationsLoading.value) return;
    if (conversationsLoaded.value && !conversationsError.value) return;
    await fetchConversations();
  }

  async function refreshConversations(): Promise<void> {
    await fetchConversations();
  }

  async function fetchUnreadTotal(): Promise<void> {
    try {
      const res = await chatApi.fetchChatUnreadCount();
      totalUnread.value = Math.max(0, res?.unreadCount ?? 0);
    } catch {
      // 静默失败：角标保持旧值
    }
  }

  /* ---------- 当前会话加载 ---------- */

  function resetActiveState(): void {
    activePeerId.value = null;
    activePeer.value = null;
    messages.value = [];
    messagesLoading.value = false;
    messagesLoaded.value = false;
    messagesError.value = null;
    mutual.value = false;
    readOnly.value = true;
    hasMore.value = false;
    nextBefore.value = null;
    loadingEarlier.value = false;
    earlierError.value = null;
  }

  /** 关闭当前会话（离开聊天页 / 切到无 peerId 路由）。 */
  function closeConversation(): void {
    openSeq += 1;
    resetActiveState();
  }

  /** 标记当前会话已读（以服务端聊天总未读为准），失败不打断。 */
  async function markActiveRead(peerId: number): Promise<void> {
    try {
      const res = await chatApi.markChatRead(peerId);
      const conversation = conversations.value.find((conv) => conv.peer.id === peerId);
      if (conversation) {
        const before = Math.max(0, conversation.unreadCount);
        conversation.unreadCount = 0;
        if (activePeerId.value !== peerId && before > 0) {
          totalUnread.value = Math.max(0, totalUnread.value - before);
        }
      }
      if (typeof res?.unreadCount === 'number') {
        totalUnread.value = Math.max(0, res.unreadCount);
      }
    } catch {
      // 已读失败不阻塞浏览
    }
  }

  async function openConversation(peerId: number): Promise<void> {
    if (!Number.isInteger(peerId) || peerId <= 0) return;
    if (activePeerId.value === peerId && messagesLoaded.value && !messagesError.value) {
      // 同一会话重复进入：保留历史，仅补一次已读
      if (isDocumentVisible()) void markActiveRead(peerId);
      return;
    }
    const run = ++openSeq;
    activePeerId.value = peerId;
    const existing = conversations.value.find((conv) => conv.peer.id === peerId);
    activePeer.value = existing?.peer ?? null;
    messages.value = [];
    messagesLoading.value = true;
    messagesLoaded.value = false;
    messagesError.value = null;
    earlierError.value = null;
    loadingEarlier.value = false;
    mutual.value = existing?.mutual ?? false;
    readOnly.value = existing ? existing.readOnly : true;
    hasMore.value = false;
    nextBefore.value = null;
    try {
      const res = await chatApi.fetchMessages(peerId, { limit: HISTORY_LIMIT });
      if (run !== openSeq) return;
      activePeer.value = res.peer;
      mutual.value = res.mutual;
      readOnly.value = res.readOnly;
      hasMore.value = res.hasMore;
      nextBefore.value =
        res.nextBefore ?? (res.hasMore && res.messages.length > 0 ? res.messages[0].id : null);
      messages.value = mergeMessages([], res.messages ?? []);
      messagesLoaded.value = true;
      messagesLoading.value = false;
      if (isDocumentVisible()) void markActiveRead(peerId);
    } catch (e) {
      if (run !== openSeq) return;
      messagesError.value = normalizeApiError(e);
      messagesLoaded.value = false;
      messagesLoading.value = false;
      messages.value = [];
      hasMore.value = false;
      nextBefore.value = null;
    }
  }

  /** 向上加载更早消息（prepend，由页面保持滚动位置）。 */
  async function loadEarlier(): Promise<void> {
    const peerId = activePeerId.value;
    if (peerId === null || loadingEarlier.value || !hasMore.value || nextBefore.value === null) return;
    const run = openSeq;
    loadingEarlier.value = true;
    earlierError.value = null;
    try {
      const res = await chatApi.fetchMessages(peerId, {
        before: nextBefore.value,
        limit: HISTORY_LIMIT,
      });
      if (run !== openSeq || activePeerId.value !== peerId) return;
      messages.value = mergeMessages(messages.value, res.messages ?? []);
      mutual.value = res.mutual;
      readOnly.value = res.readOnly;
      hasMore.value = res.hasMore;
      nextBefore.value =
        res.nextBefore ?? (res.hasMore && res.messages.length > 0 ? res.messages[0].id : null);
    } catch (e) {
      if (run === openSeq) earlierError.value = normalizeApiError(e);
    } finally {
      if (run === openSeq) loadingEarlier.value = false;
    }
  }

  /** 静默刷新当前会话最新消息与关系（关注 / 取关 / 重连后）。 */
  async function refreshActive(): Promise<void> {
    const peerId = activePeerId.value;
    if (peerId === null || messagesLoading.value) return;
    const run = openSeq;
    try {
      const res = await chatApi.fetchMessages(peerId, { limit: HISTORY_LIMIT });
      if (run !== openSeq || activePeerId.value !== peerId) return;
      const hadOlder =
        messages.value.length > 0 &&
        res.messages.length > 0 &&
        messages.value[0].id < res.messages[0].id;
      activePeer.value = res.peer;
      mutual.value = res.mutual;
      readOnly.value = res.readOnly;
      messages.value = mergeMessages(messages.value, res.messages ?? []);
      if (!hadOlder) {
        hasMore.value = res.hasMore;
        nextBefore.value =
          res.nextBefore ?? (res.hasMore && res.messages.length > 0 ? res.messages[0].id : null);
      }
      messagesLoaded.value = true;
      messagesError.value = null;
      if (isDocumentVisible()) void markActiveRead(peerId);
    } catch (e) {
      // 关系变化后可能 403/404：交给页面按错误展示；这里不破坏已有历史
      const apiError = normalizeApiError(e);
      if (run === openSeq && (apiError.status === 403 || apiError.status === 404)) {
        messagesError.value = apiError;
        messagesLoaded.value = false;
      }
    }
  }

  /* ---------- 发送 ---------- */

  function applyMessage(message: MessageView, source: 'socket' | 'rest'): void {
    const myId = auth.user?.id;
    if (!myId) return;
    const fromMe = message.senderId === myId;
    const peerId = fromMe ? message.receiverId : message.senderId;
    const isActive = activePeerId.value === peerId;

    // 1) 当前会话消息（按 id 去重并入队）
    if (isActive && !messages.value.some((item) => item.id === message.id)) {
      messages.value = mergeMessages(messages.value, [message]);
    }

    // 2) 更新会话列表
    const conversation = conversations.value.find((conv) => conv.peer.id === peerId);
    if (!conversation) {
      // 会话不存在（新的互关 / 首次消息）：拉取会话列表校准
      if (fromMe) {
        void fetchConversations();
      } else {
        if (isActive && isDocumentVisible()) {
          // 当前正在看且可见：不增加未读，直接标已读并刷新列表
          void markActiveRead(peerId);
          void fetchConversations();
        } else {
          if (!conversationsLoaded.value) {
            totalUnread.value += 1;
          }
          void fetchConversations();
        }
      }
      return;
    }

    const lastId = conversation.lastMessage?.id ?? 0;
    const isNewer = message.id > lastId;
    if (isNewer) {
      conversation.lastMessage = {
        id: message.id,
        senderId: message.senderId,
        type: message.type,
        textPreview: message.type === 'IMAGE' ? '[图片]' : (message.text ?? ''),
        imageUrl: message.type === 'IMAGE' ? (message.imageUrl ?? null) : null,
        createdAt: message.createdAt,
      };
      conversation.lastActivityAt = message.createdAt;
      conversations.value = sortConversations(conversations.value);
    }

    if (!fromMe) {
      const activeVisible = isActive && isDocumentVisible();
      if (activeVisible) {
        if (isNewer) {
          const before = Math.max(0, conversation.unreadCount);
          conversation.unreadCount = 0;
          if (before > 0) totalUnread.value = Math.max(0, totalUnread.value - before);
        }
        // 正在查看且页面可见：立即标已读（含重复事件兜底）
        void markActiveRead(peerId);
      } else if (isNewer) {
        conversation.unreadCount = Math.max(0, conversation.unreadCount) + 1;
        totalUnread.value += 1;
      }
    }

    // 3) 若发送方是自己且不在当前会话（多标签页），会话已更新即可
    void source;
  }

  /** Socket chat:message：按 id 去重，更新当前会话 / 会话列表 / 未读。 */
  function receiveMessage(message: MessageView): void {
    if (!message || typeof message.id !== 'number') return;
    applyMessage(message, 'socket');
  }

  /** 发送文本消息；成功后并入当前会话（Socket 回显按 id 去重）。 */
  async function sendText(text: string): Promise<MessageView> {
    const peerId = activePeerId.value;
    if (peerId === null) {
      throw new ApiError('NOT_MUTUAL', '还没有选择聊天对象', 400);
    }
    if (sending.value) {
      throw new ApiError('REQUEST_CANCELLED', '消息正在发送中，请稍候', 0);
    }
    const trimmed = text.trim();
    if (!trimmed) {
      throw new ApiError('VALIDATION_ERROR', '说点什么再发送吧', 400);
    }
    sending.value = true;
    try {
      const res = await chatApi.sendMessage(peerId, { type: 'TEXT', text: trimmed });
      applyMessage(res.message, 'rest');
      return res.message;
    } finally {
      sending.value = false;
    }
  }

  /** 发送图片消息（图片已上传成功后调用）。 */
  async function sendImage(imageUrl: string): Promise<MessageView> {
    const peerId = activePeerId.value;
    if (peerId === null) {
      throw new ApiError('NOT_MUTUAL', '还没有选择聊天对象', 400);
    }
    if (sendingImage.value) {
      throw new ApiError('REQUEST_CANCELLED', '图片正在发送中，请稍候', 0);
    }
    sendingImage.value = true;
    try {
      const res = await chatApi.sendMessage(peerId, { type: 'IMAGE', imageUrl });
      applyMessage(res.message, 'rest');
      return res.message;
    } finally {
      sendingImage.value = false;
    }
  }

  /** 页面恢复可见：补调当前会话已读（隐藏期间保留的未读在此清零）。 */
  function onPageVisible(): void {
    const peerId = activePeerId.value;
    if (peerId === null || !messagesLoaded.value || messagesError.value) return;
    void markActiveRead(peerId);
  }

  /** 重连后刷新会话列表与当前会话最新消息。 */
  async function handleReconnect(): Promise<void> {
    await fetchConversations();
    if (activePeerId.value !== null && messagesLoaded.value) {
      await refreshActive();
    }
  }

  function resetLocal(): void {
    conversationsSeq += 1;
    openSeq += 1;
    conversations.value = [];
    conversationsLoaded.value = false;
    conversationsLoading.value = false;
    conversationsError.value = null;
    totalUnread.value = 0;
    resetActiveState();
    sending.value = false;
    sendingImage.value = false;
  }

  return {
    conversations,
    conversationsLoaded,
    conversationsLoading,
    conversationsError,
    totalUnread,
    activePeerId,
    activePeer,
    messages,
    messagesLoading,
    messagesLoaded,
    messagesError,
    mutual,
    readOnly,
    hasMore,
    nextBefore,
    loadingEarlier,
    earlierError,
    sending,
    sendingImage,
    activeConversation,
    earlierAvailable,
    isMutualWith,
    ensureConversations,
    fetchConversations,
    refreshConversations,
    fetchUnreadTotal,
    openConversation,
    closeConversation,
    loadEarlier,
    refreshActive,
    receiveMessage,
    sendText,
    sendImage,
    markActiveRead,
    onPageVisible,
    handleReconnect,
    resetLocal,
  };
});
