<script setup lang="ts">
import { computed } from 'vue';
import { RefreshCw } from 'lucide-vue-next';
import type { ConversationView } from '@meet/shared';
import type { ApiError } from '@/api/errors';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import EmptyArt from '@/components/brand/EmptyArt.vue';
import SkeletonBlock from '@/components/common/SkeletonBlock.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import { formatRelativeTime } from '@/utils/time';

const props = withDefaults(
  defineProps<{
    conversations: ConversationView[];
    activePeerId: number | null;
    myId: number | null;
    loading?: boolean;
    loaded?: boolean;
    error?: ApiError | null;
    totalUnread?: number;
  }>(),
  { loading: false, loaded: false, error: null, totalUnread: 0 },
);

const emit = defineEmits<{
  (e: 'select', peerId: number): void;
  (e: 'retry'): void;
  (e: 'go-friends'): void;
}>();

const unreadLabel = computed(() => (props.totalUnread > 99 ? '99+' : String(props.totalUnread)));

function previewOf(conv: ConversationView): string {
  if (!conv.lastMessage) return '互关啦，打个招呼吧';
  const last = conv.lastMessage;
  const prefix = last.senderId === props.myId ? '我：' : '';
  return prefix + (last.type === 'IMAGE' ? '[图片]' : last.textPreview);
}

function itemLabel(conv: ConversationView): string {
  const parts = [conv.peer.nickname || '同学'];
  if (conv.unreadCount > 0) parts.push(conv.unreadCount + ' 条未读');
  if (conv.readOnly) parts.push('已解除互关，仅可查看');
  return parts.join('，');
}

function badgeText(count: number): string {
  return count > 99 ? '99+' : String(count);
}

function select(peerId: number): void {
  emit('select', peerId);
}
</script>

<template>
  <aside class="card conv-panel" aria-label="会话列表">
    <header class="conv-panel__head">
      <div class="grow">
        <p class="eyebrow">会话</p>
        <h2 class="conv-panel__title">
          聊天列表
          <span v-if="totalUnread > 0" class="badge conv-panel__badge" :aria-label="totalUnread + ' 条未读消息'">
            {{ unreadLabel }}
          </span>
        </h2>
      </div>
      <button
        type="button"
        class="btn btn--ghost btn--icon btn--sm"
        aria-label="刷新会话列表"
        :disabled="loading"
        @click="emit('retry')"
      >
        <RefreshCw :size="15" :class="{ 'is-spinning': loading }" aria-hidden="true" />
      </button>
    </header>

    <div class="conv-panel__body">
      <div v-if="loading && !loaded" class="conv-skeleton" aria-hidden="true">
        <div v-for="index in 5" :key="index" class="conv-skeleton__row">
          <SkeletonBlock circle width="46px" height="46px" />
          <div class="conv-skeleton__text">
            <SkeletonBlock width="56%" height="13px" />
            <SkeletonBlock width="84%" height="11px" />
            <SkeletonBlock width="42%" height="10px" />
          </div>
        </div>
      </div>

      <div v-else-if="error && conversations.length === 0" class="conv-error" role="alert">
        <EmptyArt variant="error" :width="108" />
        <p class="conv-error__title">会话列表没能加载出来</p>
        <p class="conv-error__desc">{{ error.message }}</p>
        <MeetButton variant="outline" size="sm" @click="emit('retry')">
          <RefreshCw :size="14" aria-hidden="true" /> 再试一次
        </MeetButton>
      </div>

      <div v-else-if="conversations.length === 0" class="conv-empty">
        <EmptyArt variant="chat" :width="116" />
        <p class="conv-empty__title">还没有聊天</p>
        <p class="conv-empty__desc">和同学互相关注后，就会出现在这里；互关空会话也可以直接打招呼。</p>
        <MeetButton variant="primary" size="sm" @click="emit('go-friends')">去搭子页找好友</MeetButton>
      </div>

      <template v-else>
        <div v-if="error" class="conv-inline-error" role="status">
          <span>刷新失败，展示的可能不是最新会话。</span>
          <button type="button" class="btn-link" @click="emit('retry')">重试</button>
        </div>
        <ul class="conv-list" aria-label="会话">
          <li v-for="conv in conversations" :key="conv.peer.id">
            <button
              type="button"
              class="conv-item"
              :class="{
                'is-active': activePeerId === conv.peer.id,
                'is-unread': conv.unreadCount > 0,
                'is-readonly': conv.readOnly,
              }"
              :aria-current="activePeerId === conv.peer.id ? 'true' : undefined"
              :aria-label="itemLabel(conv)"
              @click="select(conv.peer.id)"
            >
              <span class="conv-item__avatar">
                <AvatarBubble :user="conv.peer" size="lg" decorative />
                <span v-if="conv.unreadCount > 0" class="conv-item__dot" aria-hidden="true"></span>
              </span>
              <span class="conv-item__main">
                <span class="conv-item__top">
                  <span class="conv-item__name ellipsis">{{ conv.peer.nickname || '同学' }}</span>
                  <span class="conv-item__time">{{ formatRelativeTime(conv.lastActivityAt) }}</span>
                </span>
                <span class="conv-item__meta ellipsis">{{ conv.peer.school.name }} · {{ conv.peer.mbti }}</span>
                <span class="conv-item__bottom">
                  <span class="conv-item__preview ellipsis" :class="{ 'is-unread': conv.unreadCount > 0 }">
                    {{ previewOf(conv) }}
                  </span>
                  <span v-if="conv.readOnly" class="pill pill--ghost pill--sm conv-item__readonly">已解除互关</span>
                  <span v-if="conv.unreadCount > 0" class="badge conv-item__badge">{{ badgeText(conv.unreadCount) }}</span>
                </span>
              </span>
            </button>
          </li>
        </ul>
      </template>
    </div>
  </aside>
</template>
