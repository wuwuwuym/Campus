<script setup lang="ts">
import { computed } from 'vue';
import {
  Bubbles,
  CalendarDays,
  Check,
  Egg,
  ExternalLink,
  HeartHandshake,
  HeartPulse,
  MessageCircle,
  Orbit,
  UserMinus,
} from 'lucide-vue-next';
import { ACHIEVEMENT_CARDS, ZODIAC_LABELS } from '@meet/shared';
import type { AchievementCardKey, CheckinFriendView } from '@meet/shared';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import { MBTI_NICKNAMES } from '@/utils/mbti';
import { formatDateOnly } from '@/utils/time';

const props = withDefaults(
  defineProps<{
    card: CheckinFriendView;
    myId?: number | null;
    checkinLoading?: boolean;
  }>(),
  { myId: null, checkinLoading: false },
);

const emit = defineEmits<{
  (e: 'checkin', peerId: number): void;
  (e: 'chat', peerId: number): void;
  (e: 'profile', peerId: number): void;
  (e: 'unfollow', payload: { id: number; nickname: string }): void;
}>();

const CARD_ICONS: Record<AchievementCardKey, typeof Egg> = {
  'first-meet': Egg,
  'tacit-bubble': Bubbles,
  'heartbeat-bubble': HeartPulse,
  'together-planet': Orbit,
};

const peer = computed(() => props.card.user);
const today = computed(() => props.card.today);
const nextMilestone = computed(() => props.card.nextMilestone);
const unlocked = computed(() =>
  ACHIEVEMENT_CARDS.filter((item) => props.card.unlockedMilestones.includes(item.threshold)),
);
const progressMax = computed(() => nextMilestone.value?.milestone ?? 100);
const progressNow = computed(() =>
  nextMilestone.value
    ? Math.min(progressMax.value, Math.max(0, props.card.totalCheckins))
    : 100,
);
const progressPercent = computed(() => {
  if (!nextMilestone.value) return 100;
  return Math.min(100, Math.round((progressNow.value / progressMax.value) * 100));
});
const nextText = computed(() => {
  const next = nextMilestone.value;
  if (!next) return '4 张成就卡已全部解锁';
  return '下一张「' + next.title + '」还差 ' + next.remaining + ' 次';
});
const progressAria = computed(() => {
  const next = nextMilestone.value;
  if (!next) return '累计打卡 ' + props.card.totalCheckins + ' 次，4 张成就卡已全部解锁';
  return '累计打卡 ' + props.card.totalCheckins + ' 次，距离「' + next.title + '」还差 ' + next.remaining + ' 次';
});
const checkinDisabled = computed(
  () => props.checkinLoading || today.value.checkedInToday || !today.value.bothMessagedToday,
);
const todayHint = computed(() => {
  if (today.value.checkedInToday) {
    if (today.value.checkedInBy === null) return '今日已打卡，明天也可以继续哦。';
    return today.value.checkedInBy === props.myId
      ? '今日已打卡（你登记的），明天也可以继续哦。'
      : '今日已打卡（对方登记的），明天也可以继续哦。';
  }
  if (today.value.bothMessagedToday) {
    return '今天你们已经互相发过消息啦，可以登记今日打卡。';
  }
  return '今天还没互相发消息；互相发过消息后才能登记打卡。';
});
const checkinTitle = computed(() => {
  if (today.value.checkedInToday) return '今天已经打过卡啦';
  if (!today.value.bothMessagedToday) return '今天你们互相发过消息后才能登记打卡';
  return '登记今日打卡（双方各发过至少一条消息）';
});
const metaLine = computed(
  () => peer.value.school.name + ' · ' + peer.value.mbti + ' ' + (MBTI_NICKNAMES[peer.value.mbti] ?? '') + ' · ' + ZODIAC_LABELS[peer.value.zodiac],
);

function iconOf(key: AchievementCardKey) {
  return CARD_ICONS[key] ?? Egg;
}
</script>

<template>
  <article class="card friend-card" :class="{ 'is-checked': today.checkedInToday }">
    <header class="friend-card__head">
      <AvatarBubble :user="peer" size="xl" ring decorative />
      <div class="friend-card__intro">
        <div class="row row--wrap">
          <h3 class="friend-card__name">{{ peer.nickname }}</h3>
          <span class="pill pill--coral pill--sm">
            <HeartHandshake :size="11" aria-hidden="true" /> 互关搭子
          </span>
        </div>
        <p class="friend-card__meta">{{ metaLine }}</p>
        <p class="friend-card__since">
          <CalendarDays :size="11" aria-hidden="true" /> 自 {{ formatDateOnly(card.mutualSince) }} 成为搭子
        </p>
      </div>
    </header>

    <div class="friend-card__progress">
      <div class="row-between">
        <span class="friend-card__progress-label">
          <strong>{{ card.totalCheckins }}</strong> 次累计打卡
        </span>
        <span class="friend-card__next">{{ nextText }}</span>
      </div>
      <div
        class="progress"
        :class="{ 'progress--coral': unlocked.length > 0 }"
        role="progressbar"
        :aria-valuemin="0"
        :aria-valuemax="progressMax"
        :aria-valuenow="progressNow"
        :aria-label="progressAria"
      >
        <span class="progress__bar" :style="{ width: progressPercent + '%' }"></span>
      </div>
      <div v-if="unlocked.length" class="friend-card__cards">
        <span
          v-for="item in unlocked"
          :key="item.key"
          class="sticker friend-card__card"
          :class="'sticker--' + item.accent"
        >
          <component :is="iconOf(item.key)" :size="12" aria-hidden="true" /> {{ item.title }}
        </span>
      </div>
      <p v-else class="friend-card__nocards">
        还没有解锁成就卡；今天互相发消息并登记打卡，就能存下第一张。
      </p>
    </div>

    <footer class="friend-card__foot">
      <p class="friend-card__today-hint" :class="{ 'is-ready': today.bothMessagedToday && !today.checkedInToday }">
        {{ todayHint }}
      </p>
      <div class="friend-card__actions">
        <MeetButton
          variant="outline"
          size="sm"
          :aria-label="'和 ' + peer.nickname + ' 去聊天'"
          @click="emit('chat', peer.id)"
        >
          <MessageCircle :size="14" aria-hidden="true" /> 去聊天
        </MeetButton>
        <MeetButton
          variant="outline"
          size="sm"
          :aria-label="'查看 ' + peer.nickname + ' 的主页'"
          @click="emit('profile', peer.id)"
        >
          <ExternalLink :size="14" aria-hidden="true" /> 主页
        </MeetButton>
        <MeetButton
          variant="ghost"
          size="sm"
          class="friend-card__unfollow"
          :aria-label="'取消关注 ' + peer.nickname"
          @click="emit('unfollow', { id: peer.id, nickname: peer.nickname })"
        >
          <UserMinus :size="14" aria-hidden="true" /> 取关
        </MeetButton>
        <MeetButton
          variant="butter"
          size="sm"
          class="friend-card__checkin"
          :class="{ 'is-done': today.checkedInToday }"
          :loading="checkinLoading"
          :disabled="checkinDisabled"
          :title="checkinTitle"
          :aria-label="today.checkedInToday ? '今日已打卡' : today.bothMessagedToday ? '登记今日打卡' : '先互聊再打卡'"
          @click="emit('checkin', peer.id)"
        >
          <Check v-if="today.checkedInToday && !checkinLoading" :size="14" aria-hidden="true" />
          <CalendarDays v-else-if="!checkinLoading" :size="14" aria-hidden="true" />
          {{ today.checkedInToday ? '今日已打卡' : today.bothMessagedToday ? '登记今日打卡' : '先互聊再打卡' }}
        </MeetButton>
      </div>
    </footer>
  </article>
</template>
