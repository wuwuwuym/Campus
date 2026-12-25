<script setup lang="ts">
import { computed, useId } from 'vue';
import {
  ArrowUpRight,
  Check,
  Heart,
  HeartHandshake,
  MapPin,
  MessageCircle,
  RotateCcw,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-vue-next';
import {
  GENDER_LABELS,
  MATCH_DIMENSION_LABELS,
  ZODIAC_LABELS,
} from '@meet/shared';
import type { MatchCriteria, MatchDrawView } from '@meet/shared';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import TiltCard from '@/components/motion/TiltCard.vue';
import { MBTI_NICKNAMES } from '@/utils/mbti';
import {
  DIMENSION_ORDER,
  criteriaBadges,
  dimensionBasis,
  modePillClass,
} from '@/utils/match';

const props = withDefaults(
  defineProps<{
    draw: MatchDrawView;
    criteria: MatchCriteria;
    mode?: 'live' | 'review';
    reducedMotion?: boolean;
    followLoading?: boolean;
  }>(),
  { mode: 'live', reducedMotion: undefined, followLoading: false },
);

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'follow', userId: number): void;
  (e: 'open-profile', userId: number): void;
  (e: 'chat', userId: number): void;
  (e: 'again'): void;
}>();

const gradientId = useId();
const RING_R = 54;
const RING_C = 2 * Math.PI * RING_R;

const target = computed(() => props.draw.target);
const relationship = computed(() => target.value.relationship);
const total = computed(() => Math.max(0, Math.min(100, props.draw.compatibility.total)));
const ringOffset = computed(() => RING_C * (1 - total.value / 100));
const scoreLabel = computed(() => {
  const value = total.value;
  if (value >= 85) return '非常同频';
  if (value >= 70) return '很合拍';
  if (value >= 55) return '有默契';
  return '慢慢了解';
});

const genderLabel = computed(() => GENDER_LABELS[target.value.gender] + '生');
const mbtiLabel = computed(() => target.value.mbti + ' · ' + (MBTI_NICKNAMES[target.value.mbti] ?? ''));
const zodiacLabel = computed(() => ZODIAC_LABELS[target.value.zodiac]);
const bioText = computed(() => target.value.bio?.trim() ?? '');
const stats = computed(() => target.value.stats);

const dimensionRows = computed(() =>
  DIMENSION_ORDER.map((dimension) => {
    const score = Math.max(0, Math.min(100, props.draw.compatibility.dimensions[dimension]));
    return {
      dimension,
      label: MATCH_DIMENSION_LABELS[dimension],
      score,
      basis: dimensionBasis(dimension, score, props.draw.compatibility),
    };
  }),
);

const highlights = computed(() => props.draw.compatibility.highlights);
const sharedHobbies = computed(() => highlights.value.sharedHobbies ?? []);
const sharedTags = computed(() => highlights.value.sharedPersonalityTags ?? []);
const pairs = computed(() => highlights.value.complementaryPairs ?? []);
const hasHighlights = computed(
  () => sharedHobbies.value.length > 0 || sharedTags.value.length > 0 || pairs.value.length > 0,
);
const badges = computed(() => criteriaBadges(props.criteria));
const isMutual = computed(() => relationship.value.isMutual);
const isFollowing = computed(() => relationship.value.isFollowing);
const isFollowedBy = computed(() => relationship.value.isFollowedBy);
const followLabel = computed(() => (isFollowedBy.value ? '回关 TA' : '关注 TA'));
</script>

<template>
  <div class="result-wrap">
    <TiltCard
      class="result-card card"
      :max-tilt="6"
      :reduced-motion="reducedMotion"
      :aria-label="mode === 'review' ? '回看扭蛋结果' : '扭蛋结果'"
    >
      <span class="tape tape--tl" aria-hidden="true"></span>
      <span class="tape tape--tr tape--mint" aria-hidden="true"></span>

      <button
        type="button"
        class="result-close"
        aria-label="关闭结果卡"
        data-autofocus
        @click="emit('close')"
      >
        <X :size="18" aria-hidden="true" />
      </button>

      <header class="result-head">
        <div class="result-person">
          <AvatarBubble :user="target" size="2xl" ring decorative />
          <div class="result-person__text">
            <p class="eyebrow">
              <Sparkles :size="12" aria-hidden="true" />
              {{ mode === 'review' ? '回看这次遇见' : '这次遇见' }}
            </p>
            <h2 class="result-name">{{ target.nickname }}</h2>
            <p class="result-school">
              <MapPin :size="13" aria-hidden="true" />
              <span>{{ target.school.name }}</span>
              <span class="result-school__dot" aria-hidden="true">·</span>
              <span>粉丝 {{ stats.followerCount }}</span>
              <span class="result-school__dot" aria-hidden="true">·</span>
              <span>搭子 {{ stats.mutualCount }}</span>
            </p>
            <div class="row row--wrap result-pills">
              <span class="pill pill--coral">{{ genderLabel }}</span>
              <span class="pill pill--butter">{{ mbtiLabel }}</span>
              <span class="pill pill--lilac">{{ zodiacLabel }}</span>
              <span v-if="isMutual" class="pill pill--ink"><HeartHandshake :size="12" aria-hidden="true" /> 互关</span>
              <span v-else-if="isFollowing" class="pill pill--mint"><Check :size="12" aria-hidden="true" /> 已关注</span>
              <span v-else-if="isFollowedBy" class="pill pill--butter">关注了你</span>
            </div>
          </div>
        </div>

        <div class="score-ring" role="img" :aria-label="`同频指数 ${total} 分，${scoreLabel}`">
          <svg viewBox="0 0 140 140" class="score-ring__svg" aria-hidden="true" focusable="false">
            <defs>
              <linearGradient :id="gradientId" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#FFD469" />
                <stop offset="0.55" stop-color="#FF7B67" />
                <stop offset="1" stop-color="#B9A7FF" />
              </linearGradient>
            </defs>
            <circle cx="70" cy="70" :r="RING_R" fill="none" stroke="rgba(46,36,56,0.1)" stroke-width="11" />
            <circle
              class="score-ring__track"
              cx="70"
              cy="70"
              :r="RING_R"
              fill="none"
              :stroke="`url(#${gradientId})`"
              stroke-width="11"
              stroke-linecap="round"
              :stroke-dasharray="RING_C"
              :stroke-dashoffset="ringOffset"
              transform="rotate(-90 70 70)"
            />
          </svg>
          <span class="score-ring__center" aria-hidden="true">
            <span class="score-ring__num">{{ total }}</span>
            <span class="score-ring__label">同频指数</span>
          </span>
          <span class="score-ring__badge sticker sticker--butter">{{ scoreLabel }}</span>
        </div>
      </header>

      <p class="result-bio" :class="{ 'result-bio--empty': !bioText }">
        {{ bioText || 'TA 还没有写简介，不如打个招呼慢慢了解。' }}
      </p>

      <div class="result-tags">
        <div v-if="target.personalityTags.length" class="result-tag-group">
          <span class="result-tag-group__label">性格标签</span>
          <div class="row row--wrap">
            <span v-for="tag in target.personalityTags" :key="tag" class="pill pill--lilac">{{ tag }}</span>
          </div>
        </div>
        <div v-if="target.hobbies.length" class="result-tag-group">
          <span class="result-tag-group__label">爱好</span>
          <div class="row row--wrap">
            <span v-for="hobby in target.hobbies" :key="hobby" class="pill pill--mint">{{ hobby }}</span>
          </div>
        </div>
      </div>

      <section class="result-section" aria-labelledby="result-dims-title">
        <div class="result-section__head">
          <h3 id="result-dims-title" class="eyebrow">四维明细</h3>
          <span class="result-section__note">同频指数 = MBTI 30% + 星座 15% + 性格 25% + 爱好 30%（展示性指标）</span>
        </div>
        <ul class="dim-list">
          <li v-for="row in dimensionRows" :key="row.dimension" class="dim-row" :class="`dim-row--${row.dimension}`">
            <div class="dim-row__top">
              <span class="dim-row__label">{{ row.label }}</span>
              <span class="dim-row__score">{{ row.score }}<small> / 100</small></span>
            </div>
            <div class="dim-row__bar" aria-hidden="true">
              <span class="dim-row__fill" :style="{ width: row.score + '%' }"></span>
            </div>
            <p class="dim-row__basis">{{ row.basis }}</p>
          </li>
        </ul>
      </section>

      <section class="result-section" aria-labelledby="result-highlight-title">
        <div class="result-section__head">
          <h3 id="result-highlight-title" class="eyebrow">同频亮点</h3>
          <span class="result-section__note">共同与互补，都是聊天的开头</span>
        </div>
        <div v-if="hasHighlights" class="highlight-grid">
          <div v-if="sharedHobbies.length" class="highlight-block">
            <span class="highlight-label"><Heart :size="12" aria-hidden="true" /> 共同爱好</span>
            <div class="row row--wrap">
              <span v-for="hobby in sharedHobbies" :key="hobby" class="pill pill--mint">{{ hobby }}</span>
            </div>
          </div>
          <div v-if="sharedTags.length" class="highlight-block">
            <span class="highlight-label"><Sparkles :size="12" aria-hidden="true" /> 共同性格标签</span>
            <div class="row row--wrap">
              <span v-for="tag in sharedTags" :key="tag" class="pill pill--lilac">{{ tag }}</span>
            </div>
          </div>
          <div v-if="pairs.length" class="highlight-block highlight-block--wide">
            <span class="highlight-label"><HeartHandshake :size="12" aria-hidden="true" /> 互补标签对 <small>我的标签 → 对方的标签</small></span>
            <div class="row row--wrap">
              <span v-for="(pair, index) in pairs" :key="index" class="pair-chip">
                <span class="pair-chip__mine">{{ pair.mine }}</span>
                <span class="pair-chip__arrow" aria-hidden="true">→</span>
                <span class="pair-chip__theirs">{{ pair.theirs }}</span>
              </span>
            </div>
          </div>
        </div>
        <p v-else class="result-empty-note">这次没有重合或互补的标签，但差异也可以是好玩的开始。</p>
      </section>

      <section class="result-section result-section--criteria" aria-labelledby="result-criteria-title">
        <div class="result-section__head">
          <h3 id="result-criteria-title" class="eyebrow">本次条件</h3>
          <span class="result-section__note">按本次请求的条件快照展示</span>
        </div>
        <div class="row row--wrap">
          <span v-for="badge in badges" :key="badge.dimension" class="pill pill--sm" :class="modePillClass(badge.mode)">
            {{ badge.label }} · {{ badge.modeLabel }}
          </span>
        </div>
      </section>

      <footer class="result-actions">
        <div class="result-actions__left">
          <template v-if="isMutual">
            <MeetButton variant="primary" @click="emit('chat', target.id)">
              <MessageCircle :size="16" aria-hidden="true" /> 发消息
            </MeetButton>
            <span class="result-state"><HeartHandshake :size="14" aria-hidden="true" /> 你们已经互关啦</span>
          </template>
          <template v-else-if="isFollowing">
            <span class="pill pill--mint result-state-pill"><Check :size="13" aria-hidden="true" /> 已关注</span>
            <span class="result-state">等 TA 回关，就能聊天与打卡</span>
          </template>
          <MeetButton
            v-else
            variant="primary"
            :loading="followLoading"
            :disabled="followLoading"
            @click="emit('follow', target.id)"
          >
            <UserPlus v-if="!followLoading" :size="16" aria-hidden="true" /> {{ followLabel }}
          </MeetButton>
          <span v-if="!isMutual && !isFollowing" class="result-state">关注不会通知对方；互关后才能聊天</span>
        </div>
        <div class="result-actions__right">
          <MeetButton variant="outline" @click="emit('open-profile', target.id)">
            <ArrowUpRight :size="15" aria-hidden="true" /> 查看主页
          </MeetButton>
          <MeetButton variant="butter" @click="emit('again')">
            <RotateCcw :size="15" aria-hidden="true" /> 再扭一次
          </MeetButton>
        </div>
      </footer>
    </TiltCard>
  </div>
</template>
