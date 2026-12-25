<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Ref } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import {
  CalendarDays,
  Check,
  ChevronDown,
  CircleAlert,
  ExternalLink,
  HeartHandshake,
  ImageOff,
  ImagePlus,
  Lock,
  RefreshCw,
  Send,
  Smile,
  UserMinus,
  UserPlus,
} from 'lucide-vue-next';
import { LIMITS } from '@meet/shared';
import type {
  AchievementCardView,
  CheckinPairView,
  MessageView,
  PublicRelationship,
  UserSummary,
} from '@meet/shared';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import EmojiPicker from '@/components/common/EmojiPicker.vue';
import EmptyArt from '@/components/brand/EmptyArt.vue';
import ImageLightbox from '@/components/common/ImageLightbox.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import SkeletonBlock from '@/components/common/SkeletonBlock.vue';
import AchievementUnlockOverlay from '@/components/motion/AchievementUnlockOverlay.vue';
import { fetchCheckinPair } from '@/api/checkins';
import { normalizeApiError } from '@/api/errors';
import type { ApiError } from '@/api/errors';
import { uploadFile } from '@/api/upload';
import { fetchPublicProfile } from '@/api/users';
import { useReducedMotion } from '@/composables/useReducedMotion';
import { useAuthStore } from '@/stores/auth';
import { useChatStore } from '@/stores/chat';
import { useSocialStore } from '@/stores/social';
import { useToastStore } from '@/stores/toast';
import { codePointLength } from '@/utils/text';
import { formatChatDay, formatDateOnly, formatMessageTime } from '@/utils/time';
import { validateChatImageFile } from '@/utils/upload';

const props = defineProps<{ peerId: number }>();

const router = useRouter();
const auth = useAuthStore();
const chat = useChatStore();
const social = useSocialStore();
const toast = useToastStore();
const reduced = useReducedMotion();

const QUICK_OPENERS = [
  '嗨，很高兴认识你！',
  '看到我们有共同爱好，来打个招呼～',
  '今天过得怎么样？',
];

const bodyRef = ref<HTMLElement | null>(null);
const composerRef = ref<HTMLFormElement | null>(null);
const textareaRef = ref<HTMLTextAreaElement | null>(null);
const imageInput = ref<HTMLInputElement | null>(null);

/* ---------- 派生：当前会话 / 对端 ---------- */
const conv = computed(() => chat.conversations.find((item) => item.peer.id === props.peerId) ?? null);
const isActive = computed(() => chat.activePeerId === props.peerId);
const isLoaded = computed(() => isActive.value && chat.messagesLoaded);
const isLoading = computed(() => isActive.value && chat.messagesLoading && !chat.messagesLoaded);
const accessError = computed<ApiError | null>(() =>
  isActive.value && !chat.messagesLoaded && chat.messagesError ? chat.messagesError : null,
);
const isMutual = computed(() => {
  if (isLoaded.value) return chat.mutual;
  return Boolean(conv.value?.mutual);
});
const isReadOnly = computed(() => {
  if (isLoaded.value) return chat.readOnly;
  return conv.value ? conv.value.readOnly : true;
});
const peer = computed<UserSummary | null>(() => {
  const current = chat.activePeer;
  if (current && current.id === props.peerId) return current;
  return conv.value?.peer ?? null;
});
const peerName = computed(() => peer.value?.nickname?.trim() || '这位同学');
const peerForAvatar = computed(() => peer.value ?? { id: props.peerId, nickname: '同学', avatarUrl: null });
const myId = computed(() => auth.user?.id ?? null);
const ownUser = computed(() => ({
  id: auth.user?.id ?? null,
  nickname: auth.profile?.nickname?.trim() || '我',
  avatarUrl: auth.profile?.avatarUrl ?? null,
}));

const accessView = computed(() => {
  const err = accessError.value;
  if (!err) return null;
  if (err.code === 'NOT_MUTUAL') {
    return {
      title: '还看不到这段聊天',
      desc: '你们还没有互相关注，也没有历史消息。互相关注后就能开始聊天、登记打卡。',
      art: 'lock' as const,
    };
  }
  if (err.code === 'NOT_FOUND') {
    return {
      title: '无法查看与这位同学的聊天',
      desc: '对方可能已被禁用或暂时不可用；你们的聊天记录不会展示给其他人。',
      art: 'search' as const,
    };
  }
  return {
    title: '聊天加载失败',
    desc: err.message || '请稍后再试一次。',
    art: 'error' as const,
  };
});

/* ---------- 打卡状态 ---------- */
const pair = ref<CheckinPairView | null>(null);
const pairLoading = ref(false);
const checkinSaving = ref(false);
const unlockOpen = ref(false);
const unlockedCards = ref<AchievementCardView[]>([]);

async function loadPair(): Promise<void> {
  const id = props.peerId;
  if (!isActive.value) return;
  pairLoading.value = true;
  try {
    const res = await fetchCheckinPair(id);
    if (props.peerId !== id || chat.activePeerId !== id) return;
    pair.value = res;
  } catch {
    // 打卡状态读取失败不阻塞聊天；保留旧值，按钮自动禁用
  } finally {
    if (props.peerId === id) pairLoading.value = false;
  }
}

const canCheckin = computed(
  () =>
    isMutual.value &&
    Boolean(pair.value) &&
    !pair.value?.checkedInToday &&
    Boolean(pair.value?.bothMessagedToday) &&
    !checkinSaving.value &&
    !pairLoading.value,
);

const checkinButtonTitle = computed(() => {
  if (!pair.value) return '正在读取打卡状态';
  if (!pair.value.bothMessagedToday) return '今天你们互相发过消息后才能登记打卡';
  return '登记今日打卡';
});

const checkinHint = computed(() => {
  if (!pair.value) return '正在读取今日打卡状态…';
  if (pair.value.checkedInToday) return '今日已打卡，明天也可以继续哦';
  if (pair.value.bothMessagedToday) return '今天你们已经互相发过消息啦，可以登记打卡';
  return '今天互相发一条消息后，就可以登记打卡';
});

const checkinProgress = computed(() => {
  const value = pair.value;
  if (!value) return '';
  const base = '累计打卡 ' + value.totalCheckins + ' 次';
  if (value.nextMilestone) {
    return base + ' · 下一张「' + value.nextMilestone.title + '」还差 ' + value.nextMilestone.remaining + ' 次';
  }
  return base + ' · 4 张成就卡已全部解锁';
});

async function onCheckin(): Promise<void> {
  if (!canCheckin.value || checkinSaving.value) return;
  checkinSaving.value = true;
  try {
    const res = await social.checkin(props.peerId);
    pair.value = res.pair;
    if (res.alreadyCheckedIn) {
      toast.success('今天已经打过卡啦');
    } else {
      toast.success('今日打卡成功！');
    }
    if (res.newlyUnlocked && res.newlyUnlocked.length > 0) {
      unlockedCards.value = res.newlyUnlocked;
      unlockOpen.value = true;
    }
    void loadPair();
  } catch (e) {
    const err = normalizeApiError(e);
    if (err.code === 'REQUEST_CANCELLED') return;
    toast.error(err.message || '打卡没有成功，请稍后再试');
    if (err.code === 'CHECKIN_NOT_ELIGIBLE' || err.code === 'NOT_MUTUAL' || err.code === 'NOT_FOUND') {
      void loadPair();
      if (err.code === 'NOT_MUTUAL') {
        await chat.refreshConversations();
        await chat.refreshActive();
      }
    }
  } finally {
    checkinSaving.value = false;
  }
}

/* ---------- 关注关系（会话头部） ---------- */
const relation = ref<PublicRelationship | null>(null);
const following = ref(false);
const unfollowing = ref(false);
const confirmOpen = ref(false);

async function loadRelation(): Promise<void> {
  const id = props.peerId;
  try {
    const profile = await fetchPublicProfile(id);
    if (props.peerId === id) relation.value = profile.relationship;
  } catch {
    if (props.peerId === id) relation.value = null;
  }
}

const isFollowingPeer = computed(() => {
  if (isMutual.value) return true;
  return Boolean(relation.value?.isFollowing);
});
const isFollowedByPeer = computed(() => Boolean(relation.value?.isFollowedBy));

async function onFollow(): Promise<void> {
  if (following.value || unfollowing.value) return;
  following.value = true;
  try {
    const rel = await social.follow(props.peerId);
    relation.value = {
      isSelf: false,
      isFollowing: rel.isFollowing,
      isFollowedBy: rel.isFollowedBy,
      isMutual: rel.isMutual,
    };
    await chat.refreshConversations();
    await chat.refreshActive();
    await loadPair();
    if (rel.isMutual) toast.success('你们互关了，可以继续聊天与打卡啦');
    else if (rel.isFollowedBy) toast.success('已回关，你们成为搭子啦');
    else toast.success('已关注 TA，等待对方回关');
  } catch (e) {
    toast.error(normalizeApiError(e).message || '关注没有成功，请稍后再试');
  } finally {
    following.value = false;
  }
}

function askUnfollow(): void {
  if (unfollowing.value) return;
  confirmOpen.value = true;
}

async function doUnfollow(): Promise<void> {
  if (unfollowing.value) return;
  unfollowing.value = true;
  try {
    await social.unfollow(props.peerId);
    confirmOpen.value = false;
    relation.value = {
      isSelf: false,
      isFollowing: false,
      isFollowedBy: isFollowedByPeer.value,
      isMutual: false,
    };
    pair.value = null;
    await chat.refreshConversations();
    await chat.refreshActive();
    void loadRelation();
    void loadPair();
    toast.success('已取关，聊天历史变为只读');
  } catch (e) {
    toast.error(normalizeApiError(e).message || '取关没有成功，请稍后再试');
  } finally {
    unfollowing.value = false;
  }
}

function retryAccess(): void {
  void chat.openConversation(props.peerId);
}

/* ---------- 消息滚动 ---------- */
let lastPairMessageId: number | null = null;
let prependingOlder = false;
let shouldStick = true;
const hasNewMessages = ref(false);

function isNearBottom(): boolean {
  const el = bodyRef.value;
  if (!el) return true;
  return el.scrollHeight - el.scrollTop - el.clientHeight < 96;
}

function scrollToBottom(smooth = false): void {
  const el = bodyRef.value;
  shouldStick = true;
  hasNewMessages.value = false;
  if (!el) return;
  const behavior: ScrollBehavior = smooth && !reduced.value ? 'smooth' : 'auto';
  try {
    if (typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior });
    else el.scrollTop = el.scrollHeight;
  } catch {
    el.scrollTop = el.scrollHeight;
  }
}

function onScroll(): void {
  shouldStick = isNearBottom();
  if (shouldStick) hasNewMessages.value = false;
}

watch(
  () => chat.messages.length,
  async (len, oldLen) => {
    if (prependingOlder) return;
    if (len === 0) return;
    const last = chat.messages.at(-1);
    const fromMe = last?.senderId === myId.value;
    const wasStick = shouldStick;
    const initial = oldLen === 0;
    await nextTick();
    if (!isActive.value) return;
    if (initial || fromMe || wasStick) {
      scrollToBottom(fromMe && !initial);
    } else if (len > oldLen) {
      hasNewMessages.value = true;
    }
  },
);

async function onLoadEarlier(): Promise<void> {
  if (chat.loadingEarlier || !chat.hasMore || chat.nextBefore === null) return;
  const el = bodyRef.value;
  const prevHeight = el?.scrollHeight ?? 0;
  const prevTop = el?.scrollTop ?? 0;
  prependingOlder = true;
  try {
    await chat.loadEarlier();
    await nextTick();
    if (el) el.scrollTop = el.scrollHeight - prevHeight + prevTop;
    shouldStick = false;
    hasNewMessages.value = false;
  } finally {
    prependingOlder = false;
  }
}

/* ---------- 消息展示数据 ---------- */
type ChatDisplayItem =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'msg'; key: string; message: MessageView; mine: boolean; time: string };

const displayItems = computed<ChatDisplayItem[]>(() => {
  const items: ChatDisplayItem[] = [];
  let lastDay = '';
  for (const message of chat.messages) {
    const dayKey = formatDateOnly(message.createdAt);
    if (dayKey !== lastDay) {
      lastDay = dayKey;
      items.push({ kind: 'day', key: 'day-' + dayKey, label: formatChatDay(message.createdAt) });
    }
    items.push({
      kind: 'msg',
      key: 'msg-' + message.id,
      message,
      mine: message.senderId === myId.value,
      time: formatMessageTime(message.createdAt),
    });
  }
  return items;
});

const failedImageIds = ref<Set<number>>(new Set());
function markImageFailed(id: number): void {
  const next = new Set(failedImageIds.value);
  next.add(id);
  failedImageIds.value = next;
}

/* ---------- 图片灯箱 ---------- */
const lightboxOpen = ref(false);
const lightboxUrl = ref('');
const lightboxImages = computed(() => (lightboxUrl.value ? [{ url: lightboxUrl.value, alt: '聊天图片' }] : []));

function openLightbox(message: MessageView): void {
  if (!message.imageUrl || failedImageIds.value.has(message.id)) return;
  lightboxUrl.value = message.imageUrl;
  lightboxOpen.value = true;
}

/* ---------- 输入区 ---------- */
const inputText = ref('');
const inputLen = computed(() => codePointLength(inputText.value));
const overLimit = computed(() => inputLen.value > LIMITS.chatTextMax);
const emojiOpen = ref(false);
const sendError = ref('');
const imageUploading = ref(false);
const imageBusy = computed(() => imageUploading.value || chat.sendingImage);

const canSend = computed(
  () =>
    inputText.value.trim().length > 0 &&
    !overLimit.value &&
    !chat.sending &&
    !chat.sendingImage &&
    !imageUploading.value,
);

function resizeTextarea(): void {
  const el = textareaRef.value;
  if (!el) return;
  try {
    el.style.height = 'auto';
    const next = Math.min(Math.max(el.scrollHeight || 44, 44), 132);
    el.style.height = next + 'px';
  } catch {
    // 忽略尺寸计算失败
  }
}

function onInput(): void {
  if (sendError.value) sendError.value = '';
  resizeTextarea();
}

function toggleEmoji(): void {
  emojiOpen.value = !emojiOpen.value;
  if (!emojiOpen.value) textareaRef.value?.focus();
}

function insertEmoji(emoji: string): void {
  const el = textareaRef.value;
  const value = inputText.value;
  const start = el?.selectionStart ?? value.length;
  const end = el?.selectionEnd ?? value.length;
  inputText.value = value.slice(0, start) + emoji + value.slice(end);
  sendError.value = '';
  void nextTick(() => {
    el?.focus();
    const pos = start + emoji.length;
    try {
      el?.setSelectionRange(pos, pos);
    } catch {
      // 某些环境不支持 setSelectionRange
    }
    resizeTextarea();
  });
}

function useOpener(text: string): void {
  inputText.value = text;
  sendError.value = '';
  void nextTick(() => {
    textareaRef.value?.focus();
    resizeTextarea();
  });
}

function onDocPointer(event: Event): void {
  if (!emojiOpen.value) return;
  const target = event.target as Node | null;
  if (target && composerRef.value?.contains(target)) return;
  emojiOpen.value = false;
}

async function handleSendError(e: unknown, fallback: string, keepForRetry: boolean): Promise<void> {
  const err = normalizeApiError(e);
  if (err.code === 'REQUEST_CANCELLED') return;
  if (err.code === 'NOT_MUTUAL') {
    toast.error('你们已解除互关，消息已转为只读');
    await chat.refreshActive();
    await chat.refreshConversations();
    void loadPair();
    return;
  }
  if (keepForRetry) {
    sendError.value = '发送失败：' + (err.message || fallback) + '（内容已保留，再点一次发送重试）';
  } else {
    toast.error(err.message || fallback);
  }
}

async function submitText(): Promise<void> {
  if (!canSend.value) return;
  const text = inputText.value;
  sendError.value = '';
  emojiOpen.value = false;
  try {
    await chat.sendText(text);
    inputText.value = '';
    await nextTick();
    resizeTextarea();
  } catch (e) {
    await handleSendError(e, '发送没有成功', true);
  } finally {
    textareaRef.value?.focus();
  }
}

function onInputKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && emojiOpen.value) {
    emojiOpen.value = false;
    event.stopPropagation();
    return;
  }
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
    event.preventDefault();
    void submitText();
  }
}

function pickImage(): void {
  if (imageBusy.value || chat.sending) return;
  imageInput.value?.click();
}

async function onImageSelected(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0] ?? null;
  input.value = '';
  if (!file || imageBusy.value) return;
  const precheck = validateChatImageFile(file);
  if (precheck) {
    toast.error(precheck);
    return;
  }
  sendError.value = '';
  imageUploading.value = true;
  try {
    const uploaded = await uploadFile(file, 'chat-image');
    imageUploading.value = false;
    try {
      await chat.sendImage(uploaded.url);
    } catch (e) {
      await handleSendError(e, '图片发送失败', false);
    }
  } catch (e) {
    toast.error(normalizeApiError(e).message || '图片上传失败，请稍后重试');
  } finally {
    imageUploading.value = false;
  }
}

/* ---------- 导航 ---------- */
function goProfile(): void {
  void router.push('/profile/' + props.peerId);
}

function goFriends(): void {
  void router.push('/friends');
}

/* ---------- 生命周期 / 会话切换 ---------- */
function resetForPeer(): void {
  inputText.value = '';
  emojiOpen.value = false;
  sendError.value = '';
  hasNewMessages.value = false;
  shouldStick = true;
  prependingOlder = false;
  failedImageIds.value = new Set();
  lightboxOpen.value = false;
  lightboxUrl.value = '';
  pair.value = null;
  pairLoading.value = false;
  checkinSaving.value = false;
  unlockOpen.value = false;
  unlockedCards.value = [];
  relation.value = null;
  following.value = false;
  unfollowing.value = false;
  confirmOpen.value = false;
  imageUploading.value = false;
  lastPairMessageId = null;
  void nextTick(resizeTextarea);
}

async function initialize(id: number): Promise<void> {
  await chat.openConversation(id);
  if (props.peerId !== id || chat.activePeerId !== id) return;
  if (chat.messagesLoaded) {
    lastPairMessageId = chat.messages.at(-1)?.id ?? null;
    void loadPair();
    void loadRelation();
  }
}

watch(
  () => props.peerId,
  (id) => {
    resetForPeer();
    void initialize(id);
  },
  { immediate: true },
);

// 新消息（含对方消息）到达后刷新今日打卡资格；只关心最新一条 id 变化
watch(
  () => chat.messages.at(-1)?.id ?? null,
  (id) => {
    if (id === null || id === lastPairMessageId) return;
    lastPairMessageId = id;
    if (isActive.value && chat.mutual) void loadPair();
  },
);

function onVisibility(): void {
  if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
  if (!isActive.value || accessError.value) return;
  chat.onPageVisible();
  if (isMutual.value) void loadPair();
}

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('pointerdown', onDocPointer, true);
});

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility);
  document.removeEventListener('pointerdown', onDocPointer, true);
  chat.closeConversation();
});
</script>

<template>
  <section class="card chat-window" aria-label="聊天窗口">
    <!-- 不可访问：未互关且无历史 / 对方不可用 / 加载失败 -->
    <div v-if="accessView" class="chat-state">
      <EmptyArt :variant="accessView.art" :width="140" />
      <p class="chat-state__title">{{ accessView.title }}</p>
      <p class="chat-state__desc">{{ accessView.desc }}</p>
      <div class="chat-state__actions">
        <MeetButton variant="primary" size="sm" @click="retryAccess">
          <RefreshCw :size="14" aria-hidden="true" /> 再试一次
        </MeetButton>
        <MeetButton variant="outline" size="sm" @click="goFriends">去搭子页</MeetButton>
        <MeetButton
          v-if="accessError?.code === 'NOT_MUTUAL'"
          variant="ghost"
          size="sm"
          @click="goProfile"
        >
          去对方主页
        </MeetButton>
      </div>
    </div>

    <template v-else>
      <!-- 会话头部 -->
      <header class="chat-head">
        <div class="chat-head__peer">
          <RouterLink
            v-if="peer"
            :to="'/profile/' + peer.id"
            class="chat-head__avatar"
            :aria-label="'查看 ' + peerName + ' 的主页'"
          >
            <AvatarBubble :user="peer" size="lg" decorative />
          </RouterLink>
          <span v-else class="chat-head__avatar">
            <AvatarBubble :user="peerForAvatar" size="lg" decorative />
          </span>
          <div class="chat-head__info">
            <div class="chat-head__title-row">
              <h2 class="chat-head__name">{{ peerName }}</h2>
              <span v-if="isMutual" class="pill pill--coral pill--sm">
                <HeartHandshake :size="11" aria-hidden="true" /> 互关
              </span>
              <span v-else-if="isLoaded" class="pill pill--ghost pill--sm">仅可查看历史</span>
            </div>
            <p v-if="peer" class="chat-head__meta">
              {{ peer.school.name }} · {{ peer.mbti }}
              <template v-if="peer.avatarUrl === null"> · 默认气泡头像</template>
            </p>
            <p v-else class="chat-head__meta">正在读取对方资料…</p>
          </div>
        </div>

        <div class="chat-head__actions">
          <MeetButton variant="ghost" size="sm" aria-label="查看对方主页" @click="goProfile">
            <ExternalLink :size="14" aria-hidden="true" /> 主页
          </MeetButton>
          <template v-if="isMutual">
            <span v-if="isFollowingPeer" class="chat-head__relation">
              <Check :size="12" aria-hidden="true" /> 已互关
            </span>
            <MeetButton
              variant="outline"
              size="sm"
              :loading="unfollowing"
              aria-label="取消关注对方"
              @click="askUnfollow"
            >
              <UserMinus v-if="!unfollowing" :size="14" aria-hidden="true" /> 取关
            </MeetButton>
          </template>
          <template v-else>
            <span v-if="isFollowingPeer" class="pill pill--mint pill--sm">
              <Check :size="11" aria-hidden="true" /> 已关注
            </span>
            <MeetButton
              v-if="!isFollowingPeer"
              variant="primary"
              size="sm"
              :loading="following"
              :aria-label="isFollowedByPeer ? '回关对方' : '关注对方'"
              @click="onFollow"
            >
              <UserPlus v-if="!following" :size="14" aria-hidden="true" />
              {{ isFollowedByPeer ? '回关' : '关注' }}
            </MeetButton>
            <MeetButton
              v-else
              variant="outline"
              size="sm"
              :loading="unfollowing"
              aria-label="取消关注对方"
              @click="askUnfollow"
            >
              <UserMinus v-if="!unfollowing" :size="14" aria-hidden="true" /> 取关
            </MeetButton>
          </template>
        </div>
      </header>

      <!-- 每日打卡条（仅互关显示） -->
      <div v-if="isMutual" class="chat-checkin" role="group" aria-label="每日打卡">
        <span class="chat-checkin__icon" aria-hidden="true"><CalendarDays :size="16" /></span>
        <div class="chat-checkin__text grow">
          <p class="chat-checkin__line">
            <template v-if="pair?.checkedInToday">
              <Check :size="13" aria-hidden="true" /> {{ checkinHint }}
            </template>
            <template v-else>{{ checkinHint }}</template>
          </p>
          <p class="chat-checkin__progress">{{ pair ? checkinProgress : '正在读取打卡进度…' }}</p>
        </div>
        <span v-if="pair?.checkedInToday" class="sticker sticker--butter chat-checkin__done">
          <Check :size="12" aria-hidden="true" /> 今日已打卡
        </span>
        <MeetButton
          v-else
          variant="butter"
          size="sm"
          class="chat-checkin__btn"
          :loading="checkinSaving"
          :disabled="!canCheckin"
          :title="checkinButtonTitle"
          @click="onCheckin"
        >
          <CalendarDays v-if="!checkinSaving" :size="14" aria-hidden="true" />
          {{ pair?.bothMessagedToday ? '登记今日打卡' : '先互聊再打卡' }}
        </MeetButton>
      </div>

      <!-- 消息区 -->
      <div
        ref="bodyRef"
        class="chat-body"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="聊天消息"
        tabindex="0"
        @scroll.passive="onScroll"
      >
        <div class="chat-earlier">
          <button
            v-if="chat.hasMore && isLoaded"
            type="button"
            class="btn-link chat-earlier__btn"
            :disabled="chat.loadingEarlier"
            @click="onLoadEarlier"
          >
            <span v-if="chat.loadingEarlier" class="spinner spinner--sm" aria-hidden="true"></span>
            {{ chat.loadingEarlier ? '正在加载更早的消息…' : '加载更早的消息' }}
          </button>
          <span v-else-if="isLoaded" class="chat-earlier__end">没有更早的消息啦</span>
        </div>

        <div v-if="chat.earlierError" class="inline-alert inline-alert--danger chat-earlier-error" role="alert">
          <CircleAlert :size="14" aria-hidden="true" />
          <span class="grow">更早的消息没能加载出来：{{ chat.earlierError.message }}</span>
          <button type="button" class="btn-link" @click="onLoadEarlier">重试</button>
        </div>

        <div v-if="isLoading || (!isLoaded && !chat.messagesLoading && !accessError)" class="chat-skeleton" aria-hidden="true">
          <div class="chat-skeleton__row chat-skeleton__row--peer">
            <SkeletonBlock circle width="32px" height="32px" />
            <SkeletonBlock width="220px" height="46px" radius="16px" />
          </div>
          <div class="chat-skeleton__row chat-skeleton__row--mine">
            <SkeletonBlock width="170px" height="40px" radius="16px" />
            <SkeletonBlock circle width="32px" height="32px" />
          </div>
          <div class="chat-skeleton__row chat-skeleton__row--peer">
            <SkeletonBlock circle width="32px" height="32px" />
            <SkeletonBlock width="262px" height="64px" radius="16px" />
          </div>
          <div class="chat-skeleton__row chat-skeleton__row--mine">
            <SkeletonBlock width="140px" height="40px" radius="16px" />
            <SkeletonBlock circle width="32px" height="32px" />
          </div>
        </div>

        <div v-else-if="isLoaded && chat.messages.length === 0" class="chat-empty-history">
          <EmptyArt variant="chat" :width="126" />
          <p class="chat-empty-history__title">互关啦，打个招呼吧</p>
          <p class="chat-empty-history__desc">
            今天互相发过消息后，就可以一起登记打卡、解锁第一张成就卡。
          </p>
          <div v-if="isMutual" class="chat-openers" aria-label="开场白参考">
            <button
              v-for="text in QUICK_OPENERS"
              :key="text"
              type="button"
              class="quick-opener"
              @click="useOpener(text)"
            >
              {{ text }}
            </button>
          </div>
        </div>

        <template v-else>
          <template v-for="item in displayItems" :key="item.key">
            <div v-if="item.kind === 'day'" class="msg-day" role="separator" :aria-label="'日期分隔：' + item.label">
              <span>{{ item.label }}</span>
            </div>
            <div v-else class="msg-row" :class="item.mine ? 'msg-row--mine' : 'msg-row--peer'">
              <AvatarBubble
                v-if="!item.mine"
                :user="peerForAvatar"
                size="sm"
                decorative
                class="msg-avatar"
              />
              <div class="msg-content">
                <div class="msg-bubble" :class="item.mine ? 'msg-bubble--mine' : 'msg-bubble--peer'">
                  <template v-if="item.message.type === 'IMAGE'">
                    <button
                      v-if="item.message.imageUrl && !failedImageIds.has(item.message.id)"
                      type="button"
                      class="msg-image-btn"
                      aria-label="查看图片消息大图"
                      @click="openLightbox(item.message)"
                    >
                      <img
                        :src="item.message.imageUrl"
                        alt="聊天图片"
                        loading="lazy"
                        @error="markImageFailed(item.message.id)"
                      />
                    </button>
                    <span v-else class="msg-image-fallback">
                      <ImageOff :size="15" aria-hidden="true" /> 图片加载失败
                    </span>
                  </template>
                  <p v-else class="msg-text">{{ item.message.text }}</p>
                </div>
                <span class="msg-time">{{ item.time }}</span>
              </div>
              <AvatarBubble
                v-if="item.mine"
                :user="ownUser"
                size="sm"
                decorative
                class="msg-avatar"
              />
            </div>
          </template>
        </template>
      </div>

      <!-- 新消息浮动按钮 -->
      <button
        v-if="hasNewMessages"
        type="button"
        class="chat-new-btn"
        aria-label="有新消息，滚动到底部"
        @click="scrollToBottom(true)"
      >
        <ChevronDown :size="14" aria-hidden="true" /> 有新消息
      </button>

      <!-- 只读横幅（非互关有历史） -->
      <div v-if="isLoaded && isReadOnly" class="chat-readonly" role="status">
        <span class="chat-readonly__icon" aria-hidden="true"><Lock :size="17" /></span>
        <div class="grow">
          <p class="chat-readonly__title">你们已解除互关，仅可查看历史消息</p>
          <p class="chat-readonly__desc">重新关注对方后，就能继续聊天与打卡；已解锁的成就卡会保留。</p>
        </div>
        <MeetButton variant="outline" size="sm" @click="goProfile">
          <ExternalLink :size="14" aria-hidden="true" /> 去对方主页
        </MeetButton>
      </div>

      <!-- 输入区 -->
      <form v-else-if="isLoaded" ref="composerRef" class="chat-composer" novalidate @submit.prevent="submitText">
        <div v-if="sendError" class="chat-send-error" role="alert">
          <CircleAlert :size="14" aria-hidden="true" />
          <span class="grow">{{ sendError }}</span>
        </div>
        <div class="chat-composer__box">
          <label class="sr-only" for="chat-input">输入消息</label>
          <textarea
            id="chat-input"
            ref="textareaRef"
            v-model="inputText"
            class="chat-input"
            rows="1"
            placeholder="说点什么…（Enter 发送，Shift+Enter 换行）"
            :aria-invalid="overLimit ? 'true' : undefined"
            :aria-describedby="overLimit ? 'chat-input-error' : 'chat-input-hint'"
            @input="onInput"
            @keydown="onInputKeydown"
          />
          <div class="chat-composer__tools">
            <button
              type="button"
              class="chat-tool"
              :class="{ 'is-active': emojiOpen }"
              aria-label="表情"
              aria-haspopup="dialog"
              :aria-expanded="emojiOpen"
              @click="toggleEmoji"
            >
              <Smile :size="18" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="chat-tool"
              aria-label="发送图片"
              :disabled="imageBusy || chat.sending"
              @click="pickImage"
            >
              <span v-if="imageBusy" class="spinner spinner--sm" aria-hidden="true"></span>
              <ImagePlus v-else :size="18" aria-hidden="true" />
            </button>
            <span
              id="chat-input-hint"
              class="chat-counter"
              :class="{ 'is-over': overLimit }"
              :aria-label="'已输入 ' + inputLen + ' 个字符，最多 ' + LIMITS.chatTextMax + ' 个'"
            >
              {{ inputLen }}/{{ LIMITS.chatTextMax }}
            </span>
            <MeetButton
              type="submit"
              variant="primary"
              size="sm"
              :loading="chat.sending"
              :disabled="!canSend"
              aria-label="发送消息"
              class="chat-send-btn"
            >
              <Send v-if="!chat.sending" :size="14" aria-hidden="true" /> 发送
            </MeetButton>
          </div>
        </div>
        <p v-if="overLimit" id="chat-input-error" class="field__error chat-over-limit" role="alert">
          消息最多 {{ LIMITS.chatTextMax }} 个字符，请精简一下再发送。
        </p>
        <div v-if="emojiOpen" class="chat-emoji" role="dialog" aria-label="选择表情">
          <EmojiPicker @select="insertEmoji" />
        </div>
        <input
          ref="imageInput"
          class="sr-only"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          tabindex="-1"
          aria-hidden="true"
          @change="onImageSelected"
        />
      </form>
    </template>

    <ImageLightbox
      :open="lightboxOpen"
      :images="lightboxImages"
      :index="0"
      label="聊天图片预览"
      @update:open="lightboxOpen = $event"
    />

    <ConfirmDialog
      :open="confirmOpen"
      title="取消关注 TA？"
      :message="'取关后，你们将不再是搭子：不能继续发送消息或登记打卡，但可以继续查看历史消息。'"
      description="重新互关后可以恢复聊天与打卡；已获得的成就卡会保留。"
      confirm-text="取消关注"
      cancel-text="再想想"
      tone="danger"
      icon="unfollow"
      :loading="unfollowing"
      @update:open="confirmOpen = $event"
      @confirm="doUnfollow"
      @cancel="confirmOpen = false"
    />

    <AchievementUnlockOverlay
      :open="unlockOpen"
      :cards="unlockedCards"
      :with-machine="true"
      @update:open="unlockOpen = $event"
      @close="unlockOpen = false"
    />
  </section>
</template>
