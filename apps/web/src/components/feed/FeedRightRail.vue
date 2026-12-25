<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { ArrowRight, NotebookPen, Sparkles } from 'lucide-vue-next';
import { ACHIEVEMENT_CARDS, ZODIAC_LABELS } from '@meet/shared';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import Pill from '@/components/common/Pill.vue';
import SkeletonBlock from '@/components/common/SkeletonBlock.vue';
import BubbleMachine from '@/components/motion/BubbleMachine.vue';
import { useAuthStore } from '@/stores/auth';
import { useSocialStore } from '@/stores/social';

/**
 * 校园圈右栏：
 * - 个人迷你名片（来自 auth store 的 /api/users/me 数据：头像、昵称、学校、同频相关标签、统计）
 * - 成就进度小卡（socialStore.achievements ← GET /api/achievements）：已解锁 x/4 + 下一张门槛说明，点击去 /friends?tab=achievements
 * - BubbleMachine（复用 motion 组件；每页仅此一个实例）
 * - 静态「校园手账小贴士」
 * 成就加载失败不影响信息流 / 帖子卡；仅本卡显示重试。
 */
const auth = useAuthStore();
const social = useSocialStore();

const TONES = ['lilac', 'butter', 'mint', 'coral', 'bubble'] as const;
type TagTone = (typeof TONES)[number];

const profile = computed(() => auth.profile);
const nickname = computed(() => profile.value?.nickname?.trim() || '新同学');
const schoolName = computed(() => auth.user?.school?.name ?? '觅特校园');
const creatorAvatar = computed(() => ({
  id: auth.user?.id ?? null,
  nickname: nickname.value,
  avatarUrl: profile.value?.avatarUrl ?? null,
}));
const tags = computed<{ label: string; tone: TagTone }[]>(() => {
  const p = profile.value;
  if (!p) return [];
  const list: { label: string; tone: TagTone }[] = [];
  if (p.mbti) list.push({ label: p.mbti, tone: 'lilac' });
  if (p.zodiac && ZODIAC_LABELS[p.zodiac]) list.push({ label: ZODIAC_LABELS[p.zodiac], tone: 'butter' });
  for (const tag of (p.personalityTags ?? []).slice(0, 3)) list.push({ label: tag, tone: 'mint' });
  return list;
});
const stats = computed(() => auth.stats);

/* ---------- 成就进度小卡 ---------- */
const cards = computed(() => social.achievements ?? []);
const achReady = computed(() => cards.value.length > 0 || social.loaded.achievements);
const achError = computed(() => (achReady.value ? null : social.errors.achievements));
const achLoading = computed(() => !achReady.value && !achError.value);
const total = computed(() => (cards.value.length > 0 ? cards.value.length : ACHIEVEMENT_CARDS.length));
const unlockedCount = computed(() => cards.value.filter((card) => card.unlocked).length);
const nextCard = computed(() => cards.value.find((card) => !card.unlocked) ?? null);
const progressPercent = computed(() => {
  const value = Math.round((unlockedCount.value / Math.max(1, total.value)) * 100);
  return Math.max(0, Math.min(100, value));
});
const achStatusText = computed(() => {
  const next = nextCard.value;
  if (next) return '下一张「' + next.title + '」：和搭子累计打卡 ' + next.threshold + ' 次即可解锁';
  if (unlockedCount.value >= total.value) return '四张成就卡全部解锁啦，继续一起冒泡吧。';
  return '继续和搭子一起打卡，解锁下一张成就卡吧。';
});
const achLinkLabel = computed(
  () => '查看成就墙：已解锁 ' + unlockedCount.value + ' / ' + total.value + ' 张成就卡',
);

function retryAchievements(): void {
  void social.loadAchievements({ force: true });
}
</script>

<template>
  <aside class="feed-rail" aria-label="校园圈侧栏">
    <!-- 个人迷你名片 -->
    <section class="card feed-profile-card" aria-label="我的名片">
      <h2 class="feed-rail__title">我的名片</h2>
      <div class="feed-profile-card__top">
        <AvatarBubble :user="creatorAvatar" size="lg" />
        <div class="feed-profile-card__id">
          <p class="feed-profile-card__name">{{ nickname }}</p>
          <p class="feed-profile-card__school">{{ schoolName }}</p>
        </div>
      </div>

      <template v-if="profile">
        <ul v-if="tags.length" class="feed-profile-card__tags" aria-label="同频相关标签">
          <li v-for="tag in tags" :key="tag.label + '-' + tag.tone">
            <Pill size="sm" :tone="tag.tone">{{ tag.label }}</Pill>
          </li>
        </ul>
        <p v-if="profile.bio" class="feed-profile-card__bio clamp-2">{{ profile.bio }}</p>
        <div class="feed-profile-card__stats" aria-label="我的关注数据">
          <span class="feed-profile-card__stat"><strong>{{ stats.followingCount }}</strong> 关注</span>
          <span class="feed-profile-card__stat"><strong>{{ stats.followerCount }}</strong> 粉丝</span>
          <span class="feed-profile-card__stat"><strong>{{ stats.mutualCount }}</strong> 搭子</span>
        </div>
      </template>
      <p v-else class="feed-profile-card__fallback">你的名片还在准备中，去我的主页看看吧。</p>

      <RouterLink to="/me" class="feed-profile-card__more">
        <span>查看我的主页</span>
        <ArrowRight :size="14" aria-hidden="true" />
      </RouterLink>
    </section>

    <!-- 成就进度小卡 -->
    <div v-if="achError" class="card feed-ach-card" role="alert">
      <h2 class="feed-rail__title">
        <Sparkles :size="16" aria-hidden="true" />
        <span>成就进度</span>
      </h2>
      <p class="feed-ach-card__error-text">成就进度暂时没加载出来：{{ achError.message }}</p>
      <MeetButton variant="outline" size="sm" @click="retryAchievements">重新加载</MeetButton>
    </div>
    <div v-else-if="achLoading" class="card feed-ach-card" role="status" aria-live="polite">
      <h2 class="feed-rail__title">
        <Sparkles :size="16" aria-hidden="true" />
        <span>成就进度</span>
      </h2>
      <p class="feed-ach-card__loading">正在整理你们的成就小卡…</p>
      <SkeletonBlock width="100%" height="12px" radius="999px" />
      <SkeletonBlock width="72%" height="12px" />
    </div>
    <RouterLink
      v-else
      class="card feed-ach-card feed-ach-card--link"
      to="/friends?tab=achievements"
      :aria-label="achLinkLabel"
    >
      <div class="feed-ach-card__head">
        <h2 class="feed-rail__title">
          <Sparkles :size="16" aria-hidden="true" />
          <span>成就进度</span>
        </h2>
        <span class="feed-ach-card__count"><strong>{{ unlockedCount }}</strong> / {{ total }}</span>
      </div>
      <div
        class="progress feed-ach-card__bar"
        role="progressbar"
        :aria-valuemin="0"
        :aria-valuemax="total"
        :aria-valuenow="unlockedCount"
        :aria-valuetext="'已解锁 ' + unlockedCount + ' / ' + total + ' 张成就卡'"
        aria-label="成就解锁进度"
      >
        <div class="progress__bar" :style="{ width: progressPercent + '%' }"></div>
      </div>
      <p class="feed-ach-card__next">{{ achStatusText }}</p>
      <span class="feed-ach-card__more">
        <span>去成就墙看看</span>
        <ArrowRight :size="14" aria-hidden="true" />
      </span>
    </RouterLink>

    <!-- 泡泡机（每页仅一个实例） -->
    <section class="card feed-bubble-card" aria-label="解压泡泡机">
      <h2 class="feed-rail__title">解压泡泡机</h2>
      <BubbleMachine title="泡泡机" hint="点一下吹出 6–8 个泡泡，点泡泡还能戳破" />
    </section>

    <!-- 静态小贴士 -->
    <section class="card feed-tips-card" aria-label="校园手账小贴士">
      <h2 class="feed-rail__title">
        <NotebookPen :size="16" aria-hidden="true" />
        <span>校园手账小贴士</span>
      </h2>
      <ul class="feed-tips-card__list">
        <li>配一张随手拍，比十行字更容易被看见。</li>
        <li>写清具体的小事和地点，同频的人更好接话。</li>
        <li>友善发言，给彼此留一点边界感。</li>
        <li>星座和 MBTI 只是趣味参考，真实相处更重要。</li>
      </ul>
      <p class="feed-tips-card__sign hand">—— 来自校园手账本</p>
    </section>
  </aside>
</template>
