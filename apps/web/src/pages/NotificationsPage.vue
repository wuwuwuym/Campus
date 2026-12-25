<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { Component } from 'vue';
import { useRouter } from 'vue-router';
import {
  Award,
  Bell,
  CheckCheck,
  ChevronRight,
  CircleAlert,
  Flag,
  Heart,
  HeartHandshake,
  Megaphone,
  MessageCircle,
  RefreshCw,
  UserPlus,
} from 'lucide-vue-next';
import type { NotificationType, NotificationView } from '@meet/shared';
import PageHeader from '@/components/common/PageHeader.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import SkeletonBlock from '@/components/common/SkeletonBlock.vue';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import { normalizeApiError } from '@/api/errors';
import { useNotificationsStore } from '@/stores/notifications';
import type { NotificationFilter } from '@/stores/notifications';
import { useToastStore } from '@/stores/toast';
import {
  NOTIFICATION_TONE,
  notificationLink,
  notificationSummary,
} from '@/utils/notifications';
import { formatRelativeTime } from '@/utils/time';

const router = useRouter();
const notifications = useNotificationsStore();
const toast = useToastStore();

const FILTERS: { key: NotificationFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'unread', label: '未读' },
];

const TYPE_ICONS: Record<NotificationType, Component> = {
  FOLLOW: UserPlus,
  MUTUAL_FOLLOW: HeartHandshake,
  LIKE: Heart,
  COMMENT: MessageCircle,
  REPOST: Megaphone,
  ACHIEVEMENT: Award,
  REPORT_RESULT: Flag,
};

const markingAll = ref(false);
const unreadBadge = computed(() =>
  notifications.unreadCount > 99 ? '99+' : String(notifications.unreadCount),
);
const subtitle = computed(() =>
  notifications.unreadCount > 0
    ? '有 ' + notifications.unreadCount + ' 条未读通知；通知未读与聊天未读相互独立'
    : '通知未读与聊天未读相互独立；新的互动会第一时间出现在这里',
);
const emptyTitle = computed(() =>
  notifications.filter === 'unread' ? '没有未读通知' : '还没有通知',
);
const emptyDesc = computed(() =>
  notifications.filter === 'unread'
    ? '新的关注、点赞、评论、转发与成就都会在这里提醒你；已读通知可以在「全部」里回看。'
    : '去扭蛋、发一条校园圈动态，或者和搭子聊聊天，新的互动会出现在这里。',
);

function refresh(): void {
  void notifications.refresh();
}

async function changeFilter(next: NotificationFilter): Promise<void> {
  await notifications.changeFilter(next);
}

async function markAll(): Promise<void> {
  if (markingAll.value || notifications.unreadCount <= 0) return;
  markingAll.value = true;
  try {
    await notifications.markAllRead();
    toast.success('已全部标为已读');
  } catch (e) {
    toast.error(normalizeApiError(e).message || '操作没有成功，请稍后再试');
  } finally {
    markingAll.value = false;
  }
}

async function onClick(item: NotificationView): Promise<void> {
  const link = notificationLink(item);
  await notifications.markRead(item.id);
  if (link) await router.push(link);
}

function onEmptyAction(): void {
  if (notifications.filter === 'unread') {
    void changeFilter('all');
  } else {
    void router.push('/feed');
  }
}

function onEmptySecondary(): void {
  void router.push('/match');
}

void onEmptySecondary;

onMounted(() => {
  refresh();
});
</script>

<template>
  <div class="page notifications-page">
    <PageHeader title="通知" eyebrow="站内消息 · 与聊天未读相互独立" :subtitle="subtitle">
      <template #actions>
        <MeetButton variant="outline" size="sm" :loading="notifications.loading" @click="refresh">
          <RefreshCw v-if="!notifications.loading" :size="15" aria-hidden="true" /> 刷新
        </MeetButton>
        <MeetButton
          variant="primary"
          size="sm"
          :loading="markingAll"
          :disabled="notifications.unreadCount <= 0 || markingAll"
          @click="markAll"
        >
          <CheckCheck v-if="!markingAll" :size="15" aria-hidden="true" />
          全部已读{{ notifications.unreadCount > 0 ? '（' + notifications.unreadCount + '）' : '' }}
        </MeetButton>
      </template>
    </PageHeader>

    <div class="notif-toolbar">
      <div class="tabs" role="tablist" aria-label="通知筛选">
        <button
          v-for="tab in FILTERS"
          :key="tab.key"
          type="button"
          role="tab"
          class="tab notif-tab"
          :class="{ 'is-active': notifications.filter === tab.key }"
          :aria-selected="notifications.filter === tab.key"
          @click="changeFilter(tab.key)"
        >
          {{ tab.label }}
          <span
            v-if="tab.key === 'unread' && notifications.unreadCount > 0"
            class="badge notif-tab__badge"
            :aria-label="notifications.unreadCount + ' 条未读通知'"
          >
            {{ unreadBadge }}
          </span>
        </button>
      </div>
      <p class="notif-toolbar__note">
        点击通知会先标记已读，再按链接跳转；带动态链接的通知会打开对应动态详情。
      </p>
    </div>

    <section class="card notif-card" aria-label="通知列表">
      <div v-if="notifications.loading && !notifications.loaded" class="notif-skeleton" aria-hidden="true">
        <div v-for="index in 5" :key="index" class="notif-skeleton__row">
          <SkeletonBlock circle width="42px" height="42px" />
          <div class="grow stack stack--sm">
            <SkeletonBlock width="64%" height="13px" />
            <SkeletonBlock width="34%" height="10px" />
          </div>
          <SkeletonBlock width="42px" height="10px" />
        </div>
      </div>

      <ErrorState
        v-else-if="notifications.error && notifications.items.length === 0"
        title="通知没能加载出来"
        :message="notifications.error.message || '请稍后再试一次。'"
        :retrying="notifications.loading"
        @retry="refresh"
      />

      <template v-else>
        <div
          v-if="notifications.error"
          class="inline-alert inline-alert--danger notif-inline-error"
          role="alert"
        >
          <CircleAlert :size="14" aria-hidden="true" />
          <span class="grow">刷新失败，当前展示的可能是稍早的通知：{{ notifications.error.message }}</span>
          <button type="button" class="btn-link" @click="refresh">重试</button>
        </div>

        <EmptyState
          v-if="notifications.items.length === 0"
          art="bell"
          :title="emptyTitle"
          :description="emptyDesc"
          :action-text="notifications.filter === 'unread' ? '查看全部通知' : '去校园圈'"
          :secondary-text="notifications.filter === 'unread' ? '' : '去缘分扭蛋'"
          @action="onEmptyAction"
          @secondary="onEmptySecondary"
        />

        <template v-else>
          <ul class="notif-list" aria-label="通知列表">
            <li v-for="item in notifications.items" :key="item.id">
              <button
                type="button"
                class="notif-item"
                :class="{ 'is-unread': !item.readAt, 'is-read': Boolean(item.readAt) }"
                :aria-label="(!item.readAt ? '未读通知：' : '通知：') + notificationSummary(item) + '，' + formatRelativeTime(item.createdAt)"
                @click="onClick(item)"
              >
                <span class="notif-item__avatar-wrap">
                  <AvatarBubble
                    v-if="item.actor"
                    :user="{ id: item.actor.id, nickname: item.actor.nickname, avatarUrl: item.actor.avatarUrl }"
                    size="md"
                    decorative
                  />
                  <span
                    v-else
                    class="notif-item__type-icon"
                    :class="'notif-item__type-icon--' + NOTIFICATION_TONE[item.type]"
                    aria-hidden="true"
                  >
                    <component :is="TYPE_ICONS[item.type] ?? Bell" :size="18" />
                  </span>
                  <span
                    v-if="item.actor"
                    class="notif-item__type-tag"
                    :class="'notif-item__type-tag--' + NOTIFICATION_TONE[item.type]"
                    aria-hidden="true"
                  >
                    <component :is="TYPE_ICONS[item.type] ?? Bell" :size="10" />
                  </span>
                </span>

                <span class="notif-item__main">
                  <span class="notif-item__text">
                    {{ notificationSummary(item) }}
                  </span>
                  <span
                    v-if="item.type === 'ACHIEVEMENT' && item.actor"
                    class="notif-item__sub"
                  >
                    来自 {{ item.actor.nickname }} 登记的打卡
                  </span>
                  <span class="notif-item__meta">
                    <span>{{ formatRelativeTime(item.createdAt) }}</span>
                    <span v-if="!item.readAt" class="notif-item__unread-tag">未读</span>
                    <span v-if="notificationLink(item)" class="notif-item__link-hint">点击查看</span>
                  </span>
                </span>

                <span class="notif-item__end" aria-hidden="true">
                  <span v-if="!item.readAt" class="notif-item__dot"></span>
                  <ChevronRight v-if="notificationLink(item)" :size="16" class="notif-item__chevron" />
                </span>
              </button>
            </li>
          </ul>

          <div class="notif-foot">
            <div v-if="notifications.loadMoreError" class="inline-alert inline-alert--danger notif-more-error" role="alert">
              <CircleAlert :size="14" aria-hidden="true" />
              <span class="grow">加载更多失败：{{ notifications.loadMoreError.message }}</span>
              <button type="button" class="btn-link" @click="notifications.loadMore()">重试</button>
            </div>
            <MeetButton
              v-if="notifications.hasMore"
              variant="outline"
              size="sm"
              :loading="notifications.loadingMore"
              @click="notifications.loadMore()"
            >
              加载更多通知
            </MeetButton>
            <p v-else class="notif-foot__end">没有更多通知啦</p>
          </div>
        </template>
      </template>
    </section>
  </div>
</template>
