<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import type { Component } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Check,
  CircleAlert,
  ExternalLink,
  HeartHandshake,
  Info,
  Lock,
  MessageCircle,
  RefreshCw,
  Sparkles,
  UserMinus,
  UserPlus,
  UserRound,
  Users,
} from 'lucide-vue-next';
import { ACHIEVEMENT_CARDS, ZODIAC_LABELS } from '@meet/shared';
import type { AchievementCardView } from '@meet/shared';
import PageHeader from '@/components/common/PageHeader.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import BaseModal from '@/components/common/BaseModal.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import SkeletonBlock from '@/components/common/SkeletonBlock.vue';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import AchievementCard from '@/components/friends/AchievementCard.vue';
import FriendCard from '@/components/friends/FriendCard.vue';
import AchievementUnlockOverlay from '@/components/motion/AchievementUnlockOverlay.vue';
import BubbleMachine from '@/components/motion/BubbleMachine.vue';
import { normalizeApiError } from '@/api/errors';
import { useReducedMotion } from '@/composables/useReducedMotion';
import { useAuthStore } from '@/stores/auth';
import { useSocialStore } from '@/stores/social';
import type { SocialTabKey } from '@/stores/social';
import { useToastStore } from '@/stores/toast';
import { MBTI_NICKNAMES } from '@/utils/mbti';
import { formatDateOnly } from '@/utils/time';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const social = useSocialStore();
const toast = useToastStore();
const reduced = useReducedMotion();

const TAB_KEYS: SocialTabKey[] = ['friends', 'following', 'followers', 'achievements'];

const TABS: { key: SocialTabKey; label: string; icon: Component }[] = [
  { key: 'friends', label: '搭子', icon: HeartHandshake },
  { key: 'following', label: '关注', icon: UserRound },
  { key: 'followers', label: '粉丝', icon: Users },
  { key: 'achievements', label: '成就', icon: Sparkles },
];

const activeTab = computed<SocialTabKey>(() => {
  const raw = route.query.tab;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return TAB_KEYS.includes(value as SocialTabKey) ? (value as SocialTabKey) : 'friends';
});

const loading = computed(() => social.loading[activeTab.value]);
const loaded = computed(() => social.loaded[activeTab.value]);
const error = computed(() => social.errors[activeTab.value]);

const unlockedCount = computed(() => social.achievements.filter((card) => card.unlocked).length);

function isThresholdUnlocked(threshold: number): boolean {
  return social.achievements.some((card) => card.threshold === threshold && card.unlocked);
}

function tabCount(key: SocialTabKey): string | null {
  switch (key) {
    case 'friends':
      return social.loaded.friends ? String(social.friends.length) : null;
    case 'following':
      return social.loaded.following ? String(social.following.length) : null;
    case 'followers':
      return social.loaded.followers ? String(social.followers.length) : null;
    case 'achievements':
      return social.loaded.achievements ? unlockedCount.value + '/4' : null;
    default:
      return null;
  }
}

function refreshActive(): void {
  void social.loadTab(activeTab.value, { force: true });
}

function selectTab(key: SocialTabKey): void {
  if (key === activeTab.value) return;
  void router.replace({ path: '/friends', query: { tab: key } });
}

async function onTabKeydown(event: KeyboardEvent, index: number): Promise<void> {
  let target = index;
  if (event.key === 'ArrowRight') target = (index + 1) % TABS.length;
  else if (event.key === 'ArrowLeft') target = (index - 1 + TABS.length) % TABS.length;
  else if (event.key === 'Home') target = 0;
  else if (event.key === 'End') target = TABS.length - 1;
  else return;
  event.preventDefault();
  const next = TABS[target];
  selectTab(next.key);
  await nextTick();
  document.getElementById('friends-tab-' + next.key)?.focus();
}

watch(
  activeTab,
  (tab) => {
    void social.loadTab(tab, { force: true });
  },
  { immediate: true },
);

/* ---------- 导航 ---------- */
function sendMessage(userId: number): void {
  void router.push('/messages/' + userId);
}

function goProfile(userId: number): void {
  void router.push('/profile/' + userId);
}

function goMatch(): void {
  void router.push('/match');
}

function goFeed(): void {
  void router.push('/feed');
}

/* ---------- 取关确认 ---------- */
const unfollowTarget = ref<{ id: number; nickname: string } | null>(null);
const unfollowing = ref(false);

function askUnfollow(target: { id: number; nickname: string }): void {
  if (unfollowing.value) return;
  unfollowTarget.value = target;
}

function cancelUnfollow(): void {
  if (unfollowing.value) return;
  unfollowTarget.value = null;
}

async function doUnfollow(): Promise<void> {
  const target = unfollowTarget.value;
  if (!target || unfollowing.value) return;
  unfollowing.value = true;
  try {
    await social.unfollow(target.id);
    toast.success('已取消关注 ' + target.nickname + '，聊天历史将变为只读');
    unfollowTarget.value = null;
  } catch (e) {
    toast.error(normalizeApiError(e).message || '取关没有成功，请稍后再试');
  } finally {
    unfollowing.value = false;
  }
}

/* ---------- 回关 ---------- */
const followBackId = ref<number | null>(null);

async function followBack(userId: number, nickname: string): Promise<void> {
  if (followBackId.value !== null) return;
  followBackId.value = userId;
  try {
    const relationship = await social.follow(userId);
    if (relationship.isMutual) toast.success('已回关，你和 ' + nickname + ' 成为搭子啦');
    else toast.success('已关注 ' + nickname);
  } catch (e) {
    toast.error(normalizeApiError(e).message || '回关没有成功，请稍后再试');
  } finally {
    followBackId.value = null;
  }
}

/* ---------- 打卡与解锁弹层 ---------- */
const unlockOpen = ref(false);
const unlockCards = ref<AchievementCardView[]>([]);

async function onCheckin(peerId: number): Promise<void> {
  if (social.checkinPending === peerId) return;
  try {
    const res = await social.checkin(peerId);
    if (res.newlyUnlocked && res.newlyUnlocked.length > 0) {
      unlockCards.value = res.newlyUnlocked;
      unlockOpen.value = true;
      toast.success(
        res.newlyUnlocked.length === 1
          ? '今日打卡成功，解锁了「' + res.newlyUnlocked[0].title + '」！'
          : '今日打卡成功，一次解锁 ' + res.newlyUnlocked.length + ' 张成就卡！',
      );
    } else if (res.alreadyCheckedIn) {
      toast.info('今天已经打过卡啦');
    } else {
      toast.success('今日打卡成功，累计 ' + res.totalCheckins + ' 次');
    }
  } catch (e) {
    const apiError = normalizeApiError(e);
    if (apiError.code === 'REQUEST_CANCELLED') return;
    toast.error(apiError.message || '打卡没有成功，请稍后再试');
  }
}

/* ---------- 成就卡详情 ---------- */
const detailCard = ref<AchievementCardView | null>(null);

function openDetail(card: AchievementCardView): void {
  if (!card.unlocked) return;
  detailCard.value = card;
}

function onDetailOpen(value: boolean): void {
  if (!value) detailCard.value = null;
}

function chatPartner(userId: number): void {
  detailCard.value = null;
  void router.push('/messages/' + userId);
}
</script>

<template>
  <div class="page friends-page">
    <PageHeader
      title="搭子与成就"
      eyebrow="关系 · 打卡 · 成就墙"
      subtitle="和互关搭子一起打卡攒成就卡；取关后聊天变只读，已解锁的成就卡会保留"
    >
      <template #actions>
        <MeetButton variant="outline" size="sm" :loading="loading" @click="refreshActive">
          <RefreshCw v-if="!loading" :size="15" aria-hidden="true" /> 刷新当前页签
        </MeetButton>
      </template>
    </PageHeader>

    <div class="friends-tabs-row">
      <div class="tabs friends-tabs" role="tablist" aria-label="搭子与成就页签">
        <button
          v-for="(item, index) in TABS"
          :id="'friends-tab-' + item.key"
          :key="item.key"
          type="button"
          role="tab"
          class="tab friends-tab"
          :class="{ 'is-active': activeTab === item.key }"
          :aria-selected="activeTab === item.key"
          :aria-controls="'friends-panel-' + item.key"
          :tabindex="activeTab === item.key ? 0 : -1"
          @click="selectTab(item.key)"
          @keydown="onTabKeydown($event, index)"
        >
          <component :is="item.icon" :size="15" aria-hidden="true" />
          <span>{{ item.label }}</span>
          <span v-if="tabCount(item.key) !== null" class="badge friends-tab__count">{{ tabCount(item.key) }}</span>
        </button>
      </div>
      <p class="friends-tabs-row__note">
        <Info :size="12" aria-hidden="true" />
        共 {{ social.friends.length }} 位搭子 · {{ unlockedCount }} 张成就卡
      </p>
    </div>

    <div
      :id="'friends-panel-' + activeTab"
      class="friends-panel"
      role="tabpanel"
      :aria-labelledby="'friends-tab-' + activeTab"
    >
      <!-- 首次加载骨架 -->
      <div v-if="loading && !loaded" class="friends-skeleton" aria-hidden="true">
        <div v-if="activeTab === 'friends' || activeTab === 'achievements'" class="friends-grid">
          <div v-for="index in 4" :key="index" class="card friends-skeleton__card">
            <div class="row">
              <SkeletonBlock circle width="64px" height="64px" />
              <div class="grow stack stack--sm">
                <SkeletonBlock width="48%" height="16px" />
                <SkeletonBlock width="78%" height="11px" />
              </div>
            </div>
            <SkeletonBlock width="100%" height="12px" radius="999px" />
            <SkeletonBlock width="64%" height="11px" />
            <div class="row">
              <SkeletonBlock width="86px" height="32px" radius="12px" />
              <SkeletonBlock width="74px" height="32px" radius="12px" />
              <SkeletonBlock width="104px" height="32px" radius="12px" />
            </div>
          </div>
        </div>
        <div v-else class="people-grid">
          <div v-for="index in 4" :key="index" class="card friends-skeleton__row">
            <SkeletonBlock circle width="48px" height="48px" />
            <div class="grow stack stack--sm">
              <SkeletonBlock width="42%" height="14px" />
              <SkeletonBlock width="72%" height="11px" />
              <SkeletonBlock width="56%" height="10px" />
            </div>
          </div>
        </div>
      </div>

      <!-- 加载失败（无数据） -->
      <ErrorState
        v-else-if="error && !loaded"
        :title="activeTab === 'achievements' ? '成就墙没能加载出来' : '列表没能加载出来'"
        :message="error.message || '请稍后再试一次。'"
        :retrying="loading"
        @retry="refreshActive"
      />

      <template v-else>
        <div v-if="error" class="inline-alert inline-alert--danger friends-inline-error" role="alert">
          <CircleAlert :size="14" aria-hidden="true" />
          <span class="grow">刷新失败，当前展示的可能是稍早的数据：{{ error.message }}</span>
          <button type="button" class="btn-link" @click="refreshActive">重试</button>
        </div>

        <!-- ============ 搭子 ============ -->
        <template v-if="activeTab === 'friends'">
          <EmptyState
            v-if="social.friends.length === 0"
            art="friends"
            title="还没有搭子"
            description="互相关注后就会成为搭子：可以聊天、每日打卡，一起解锁成就卡。去扭蛋或校园圈遇见同频同学吧。"
            action-text="去缘分扭蛋"
            secondary-text="去校园圈"
            @action="goMatch"
            @secondary="goFeed"
          />
          <div v-else class="friends-grid">
            <FriendCard
              v-for="card in social.friends"
              :key="card.user.id"
              :card="card"
              :my-id="auth.user?.id ?? null"
              :checkin-loading="social.checkinPending === card.user.id"
              @checkin="onCheckin"
              @chat="sendMessage"
              @profile="goProfile"
              @unfollow="askUnfollow"
            />
          </div>
        </template>

        <!-- ============ 关注 ============ -->
        <template v-else-if="activeTab === 'following'">
          <EmptyState
            v-if="social.following.length === 0"
            art="friends"
            title="还没有关注的人"
            description="去缘分扭蛋或校园圈遇见同频同学，点下关注；对方回关后你们就成为搭子啦。"
            action-text="去缘分扭蛋"
            secondary-text="去校园圈"
            @action="goMatch"
            @secondary="goFeed"
          />
          <div v-else class="people-grid">
            <article v-for="item in social.following" :key="item.user.id" class="card follow-card">
              <AvatarBubble :user="item.user" size="lg" ring decorative />
              <div class="follow-card__main">
                <div class="row row--wrap">
                  <h3 class="follow-card__name">{{ item.user.nickname }}</h3>
                  <span v-if="item.user.relationship.isMutual" class="pill pill--coral pill--sm">
                    <HeartHandshake :size="11" aria-hidden="true" /> 互关
                  </span>
                  <span v-else class="pill pill--mint pill--sm">
                    <Check :size="11" aria-hidden="true" /> 已关注
                  </span>
                </div>
                <p class="follow-card__meta">
                  {{ item.user.school.name }} · {{ item.user.mbti }} {{ MBTI_NICKNAMES[item.user.mbti] ?? '' }} ·
                  {{ ZODIAC_LABELS[item.user.zodiac] }}
                </p>
                <p class="follow-card__since">自 {{ formatDateOnly(item.since) }} 关注</p>
              </div>
              <div class="follow-card__actions">
                <MeetButton
                  v-if="item.user.relationship.isMutual"
                  variant="primary"
                  size="sm"
                  :aria-label="'和 ' + item.user.nickname + ' 发消息'"
                  @click="sendMessage(item.user.id)"
                >
                  <MessageCircle :size="14" aria-hidden="true" /> 发消息
                </MeetButton>
                <MeetButton variant="outline" size="sm" @click="goProfile(item.user.id)">
                  <ExternalLink :size="14" aria-hidden="true" /> 主页
                </MeetButton>
                <MeetButton
                  variant="ghost"
                  size="sm"
                  :aria-label="'取消关注 ' + item.user.nickname"
                  @click="askUnfollow({ id: item.user.id, nickname: item.user.nickname })"
                >
                  <UserMinus :size="14" aria-hidden="true" /> 取关
                </MeetButton>
              </div>
            </article>
          </div>
        </template>

        <!-- ============ 粉丝 ============ -->
        <template v-else-if="activeTab === 'followers'">
          <EmptyState
            v-if="social.followers.length === 0"
            art="friends"
            title="还没有粉丝"
            description="完善资料、在校园圈发布动态，同频的人更容易发现你；也可以主动去认识新同学。"
            action-text="去校园圈"
            secondary-text="去缘分扭蛋"
            @action="goFeed"
            @secondary="goMatch"
          />
          <div v-else class="people-grid">
            <article v-for="item in social.followers" :key="item.user.id" class="card follow-card">
              <AvatarBubble :user="item.user" size="lg" ring decorative />
              <div class="follow-card__main">
                <div class="row row--wrap">
                  <h3 class="follow-card__name">{{ item.user.nickname }}</h3>
                  <span v-if="item.user.relationship.isMutual" class="pill pill--coral pill--sm">
                    <HeartHandshake :size="11" aria-hidden="true" /> 互关
                  </span>
                  <span v-else class="pill pill--butter pill--sm">关注了你</span>
                </div>
                <p class="follow-card__meta">
                  {{ item.user.school.name }} · {{ item.user.mbti }} {{ MBTI_NICKNAMES[item.user.mbti] ?? '' }} ·
                  {{ ZODIAC_LABELS[item.user.zodiac] }}
                </p>
                <p class="follow-card__since">自 {{ formatDateOnly(item.since) }} 关注了你</p>
              </div>
              <div class="follow-card__actions">
                <MeetButton
                  v-if="item.user.relationship.isMutual"
                  variant="primary"
                  size="sm"
                  :aria-label="'和 ' + item.user.nickname + ' 发消息'"
                  @click="sendMessage(item.user.id)"
                >
                  <MessageCircle :size="14" aria-hidden="true" /> 发消息
                </MeetButton>
                <MeetButton
                  v-else
                  variant="primary"
                  size="sm"
                  :loading="followBackId === item.user.id"
                  :disabled="followBackId !== null && followBackId !== item.user.id"
                  :aria-label="'回关 ' + item.user.nickname"
                  @click="followBack(item.user.id, item.user.nickname)"
                >
                  <UserPlus v-if="followBackId !== item.user.id" :size="14" aria-hidden="true" /> 回关
                </MeetButton>
                <MeetButton variant="outline" size="sm" @click="goProfile(item.user.id)">
                  <ExternalLink :size="14" aria-hidden="true" /> 主页
                </MeetButton>
                <MeetButton
                  v-if="item.user.relationship.isFollowing"
                  variant="ghost"
                  size="sm"
                  :aria-label="'取消关注 ' + item.user.nickname"
                  @click="askUnfollow({ id: item.user.id, nickname: item.user.nickname })"
                >
                  <UserMinus :size="14" aria-hidden="true" /> 取关
                </MeetButton>
              </div>
            </article>
          </div>
        </template>

        <!-- ============ 成就 ============ -->
        <template v-else>
          <div class="ach-overview card">
            <div class="ach-overview__main">
              <p class="eyebrow"><Sparkles :size="12" aria-hidden="true" /> 成就墙</p>
              <h2 class="ach-overview__title">
                已解锁 <strong>{{ unlockedCount }}</strong> / 4 张成就卡
              </h2>
              <p class="ach-overview__desc">
                和搭子累计打卡达到 3 / 7 / 15 / 30 次即可解锁；漏打卡不清零，4 张卡由所有搭子一起攒。
              </p>
              <div
                class="progress progress--coral ach-overview__bar"
                role="progressbar"
                aria-valuemin="0"
                aria-valuemax="4"
                :aria-valuenow="unlockedCount"
                :aria-label="'已解锁 ' + unlockedCount + ' / 4 张成就卡'"
              >
                <span class="progress__bar" :style="{ width: (unlockedCount / 4) * 100 + '%' }"></span>
              </div>
              <div class="row row--wrap ach-overview__chips">
                <span
                  v-for="item in ACHIEVEMENT_CARDS"
                  :key="item.key"
                  class="pill pill--sm"
                  :class="isThresholdUnlocked(item.threshold) ? 'pill--butter' : 'pill--ghost'"
                >
                  <component :is="isThresholdUnlocked(item.threshold) ? Check : Lock" :size="11" aria-hidden="true" />
                  {{ item.threshold }} 次 · {{ item.title }}
                </span>
              </div>
              <div v-if="unlockedCount === 0" class="ach-overview__empty">
                <p class="ach-overview__hint">
                  还没有解锁成就卡——去搭子页和搭子互相发消息、登记打卡，累计 3 次就能解锁「同频初遇」。
                </p>
                <MeetButton variant="outline" size="sm" @click="selectTab('friends')">
                  <HeartHandshake :size="14" aria-hidden="true" /> 去搭子页打卡
                </MeetButton>
              </div>
              <p v-else class="ach-overview__hint">点击已解锁的卡片，可以翻看一起解锁的搭子与时间。</p>
            </div>
            <div class="ach-overview__bubble">
              <BubbleMachine
                :reduced-motion="reduced"
                title="成就泡泡机"
                hint="点一下，为解锁的成就吹几个泡泡"
              />
            </div>
          </div>

          <EmptyState
            v-if="social.achievements.length === 0"
            art="achievement"
            title="成就卡暂时没有数据"
            description="稍后再试一次，或者先去搭子页和搭子打个招呼、登记打卡。"
            action-text="重新加载"
            secondary-text="去搭子页"
            @action="refreshActive"
            @secondary="selectTab('friends')"
          />
          <div v-else class="ach-wall">
            <AchievementCard
              v-for="card in social.achievements"
              :key="card.key"
              :card="card"
              :interactive="card.unlocked"
              :reduced-motion="reduced"
              @open="openDetail"
            />
          </div>
        </template>
      </template>
    </div>

    <!-- 取关确认 -->
    <ConfirmDialog
      :open="unfollowTarget !== null"
      :title="unfollowTarget ? '取消关注 ' + unfollowTarget.nickname + '？' : '取消关注？'"
      message="取关后，你们将不再是搭子：不能继续发送消息或登记打卡，但可以继续查看历史消息。"
      description="重新互关后可以恢复聊天与打卡；已获得的成就卡会保留，不会被清除。"
      confirm-text="取消关注"
      cancel-text="再想想"
      tone="danger"
      icon="unfollow"
      :loading="unfollowing"
      @update:open="(value) => { if (!value) cancelUnfollow(); }"
      @confirm="doUnfollow"
      @cancel="cancelUnfollow"
    />

    <!-- 成就卡详情 -->
    <BaseModal
      :open="detailCard !== null"
      size="md"
      :title="detailCard ? '成就卡 · ' + detailCard.title : '成就卡'"
      @update:open="onDetailOpen"
    >
      <div v-if="detailCard" class="ach-detail">
        <AchievementCard :card="detailCard" :interactive="false" :reduced-motion="reduced" />
        <section class="ach-detail__partners" aria-labelledby="ach-detail-partners-title">
          <h3 id="ach-detail-partners-title" class="ach-detail__title">
            <HeartHandshake :size="15" aria-hidden="true" /> 一起解锁的搭子
          </h3>
          <p class="ach-detail__sub">
            解锁于 {{ formatDateOnly(detailCard.unlockedAt) }} · 共 {{ detailCard.partners.length }} 位搭子
          </p>
          <ul v-if="detailCard.partners.length" class="ach-detail__list">
            <li v-for="partner in detailCard.partners" :key="partner.pairKey + '-' + partner.id" class="ach-detail__partner">
              <AvatarBubble
                :user="{ id: partner.id, nickname: partner.nickname, avatarUrl: partner.avatarUrl }"
                size="md"
                decorative
              />
              <div class="grow">
                <p class="ach-detail__partner-name">{{ partner.nickname }}</p>
                <p class="ach-detail__partner-date">{{ formatDateOnly(partner.unlockedAt) }} 解锁</p>
              </div>
              <MeetButton variant="outline" size="sm" @click="chatPartner(partner.id)">
                <MessageCircle :size="14" aria-hidden="true" /> 去聊天
              </MeetButton>
            </li>
          </ul>
          <p v-else class="ach-detail__empty">暂时没有记录到伙伴信息；成就卡仍会保留。</p>
        </section>
        <div class="modal__foot">
          <MeetButton variant="primary" @click="detailCard = null">收好这张卡</MeetButton>
        </div>
      </div>
    </BaseModal>

    <!-- 成就解锁庆祝层 -->
    <AchievementUnlockOverlay
      :open="unlockOpen"
      :cards="unlockCards"
      :with-machine="activeTab !== 'achievements'"
      @update:open="unlockOpen = $event"
      @close="unlockOpen = false"
    />
  </div>
</template>
