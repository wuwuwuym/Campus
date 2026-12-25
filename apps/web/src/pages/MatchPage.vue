<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { Component } from 'vue';
import { useRouter } from 'vue-router';
import {
  CircleAlert,
  Clock,
  Compass,
  Egg,
  Info,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-vue-next';
import {
  GENDER_PREFERENCE_LABELS,
  MATCH_PRESETS,
  detectPreset,
} from '@meet/shared';
import type {
  GenderPreference,
  MatchCriteria,
  MatchDrawView,
} from '@meet/shared';
import PageHeader from '@/components/common/PageHeader.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import BaseModal from '@/components/common/BaseModal.vue';
import BubbleMachine from '@/components/motion/BubbleMachine.vue';
import CriteriaPanel from '@/components/match/CriteriaPanel.vue';
import GachaMachine from '@/components/match/GachaMachine.vue';
import MatchResultCard from '@/components/match/MatchResultCard.vue';
import MatchHistoryList from '@/components/match/MatchHistoryList.vue';
import { drawMatch } from '@/api/matching';
import { normalizeApiError } from '@/api/errors';
import { useGachaMachine } from '@/composables/useGacha';
import { useReducedMotion } from '@/composables/useReducedMotion';
import { useAuthStore } from '@/stores/auth';
import { useMatchStore } from '@/stores/match';
import { useSocialStore } from '@/stores/social';
import { useToastStore } from '@/stores/toast';
import {
  buildRelaxSuggestions,
  criteriaBadges,
  modePillClass,
  summarizeCriteria,
} from '@/utils/match';
import type { RelaxSuggestion } from '@/utils/match';

const HINT_KEY = 'meet.matchHintDismissed';

const router = useRouter();
const auth = useAuthStore();
const match = useMatchStore();
const social = useSocialStore();
const toast = useToastStore();

const reduced = useReducedMotion();
const gacha = useGachaMachine({
  draw: (criteria) => drawMatch(criteria).then((res) => res.draw),
  reducedMotion: () => reduced.value,
});

/* ---------- 页面派生状态 ---------- */
const preferredGender = computed<GenderPreference>(() => auth.profile?.preferredGender ?? 'ANY');
const phase = computed(() => gacha.phase.value);
const panelDisabled = computed(
  () => phase.value === 'drawing' || phase.value === 'opening',
);
const ctaLoading = computed(() => phase.value === 'drawing' || phase.value === 'opening');
const ctaDisabled = computed(() => !gacha.canDraw.value);
const ctaLabel = computed(() => {
  if (phase.value === 'drawing') return '正在摇蛋…';
  if (phase.value === 'opening') return '正在开壳…';
  if (phase.value === 'capsule-ready') return '点击胶囊打开';
  if (gacha.error.value) return '再扭一次';
  return '扭一颗缘分蛋';
});
const presetKey = computed(() => detectPreset(match.criteria));
const presetLabel = computed(() =>
  presetKey.value ? MATCH_PRESETS[presetKey.value].label : '自定义组合',
);
const badges = computed(() => criteriaBadges(match.criteria));
const summaryLine = computed(() => summarizeCriteria(match.criteria));

/* ---------- 提示条（localStorage 记忆关闭） ---------- */
const showHint = ref(false);

function dismissHint(): void {
  showHint.value = false;
  try {
    localStorage.setItem(HINT_KEY, '1');
  } catch {
    // 无法写入 localStorage 时仅本次隐藏
  }
}

/* ---------- 历史回看 ---------- */
const reviewing = ref<MatchDrawView | null>(null);

function openHistory(draw: MatchDrawView): void {
  if (phase.value !== 'idle' && phase.value !== 'error') return;
  reviewing.value = draw;
}

/* ---------- 结果弹层 ---------- */
const overlayDraw = computed<MatchDrawView | null>(() => {
  if (gacha.phase.value === 'revealed' && gacha.result.value) return gacha.result.value;
  return reviewing.value;
});
const overlayMode = computed<'live' | 'review'>(() =>
  gacha.phase.value === 'revealed' ? 'live' : 'review',
);
const overlayOpen = computed(() => overlayDraw.value !== null);
const overlayCriteria = computed<MatchCriteria>(() => {
  if (overlayMode.value === 'live') {
    return gacha.requestCriteria.value ?? overlayDraw.value?.criteria ?? match.criteria;
  }
  return overlayDraw.value?.criteria ?? match.criteria;
});

const followSaving = ref(false);
const recordedDrawId = ref<number | null>(null);

// 揭晓时写入最近记录（回看 / 再扭不会重复写；记录与弹层共用同一对象，关注后状态同步）
watch(
  () => gacha.result.value,
  (draw) => {
    if (gacha.phase.value !== 'revealed' || !draw) return;
    if (recordedDrawId.value === draw.id) return;
    recordedDrawId.value = draw.id;
    match.recordDraw(draw);
  },
  { flush: 'sync' },
);

function closeOverlay(): void {
  if (gacha.phase.value === 'revealed') gacha.closeResult();
  if (reviewing.value) reviewing.value = null;
  followSaving.value = false;
}

function handleOverlayOpen(value: boolean): void {
  if (!value) closeOverlay();
}

/* ---------- 抽取与条件 ---------- */
function startDraw(): void {
  if (!gacha.canDraw.value) return;
  // 结果按请求发出时的条件快照展示；重复点击由 canDraw / 状态机忽略
  void gacha.draw(match.criteria);
}

function onCriteria(next: MatchCriteria): void {
  match.setCriteria(next);
}

async function onPreferredGender(next: GenderPreference): Promise<void> {
  if (match.preferenceSaving || next === preferredGender.value) return;
  try {
    await match.savePreferredGender(next);
    toast.success('性别偏好已保存：' + GENDER_PREFERENCE_LABELS[next] + '（双向生效）');
  } catch (e) {
    toast.error(normalizeApiError(e).message || '保存性别偏好失败，请稍后再试');
  }
}

function onAgain(): void {
  closeOverlay();
  if (gacha.canDraw.value) void gacha.draw(match.criteria);
}

async function onFollow(userId: number): Promise<void> {
  if (followSaving.value) return;
  const draw = overlayDraw.value;
  if (!draw || draw.target.id !== userId) return;
  followSaving.value = true;
  try {
    const relationship = await social.follow(userId);
    // 结果对象已写入 history（live 揭晓时），统一同步关系与统计
    match.patchTargetRelationship(userId, relationship);
    if (relationship.isMutual) toast.success('你们互关了，去聊聊吧');
    else toast.success('已关注 TA；互关后就能聊天与打卡啦');
  } catch (e) {
    toast.error(normalizeApiError(e).message || '关注没有成功，请稍后再试');
  } finally {
    followSaving.value = false;
  }
}

async function onOpenProfile(userId: number): Promise<void> {
  closeOverlay();
  await router.push('/profile/' + userId);
}

async function onChat(userId: number): Promise<void> {
  closeOverlay();
  await router.push('/messages/' + userId);
}

/* ---------- 无候选 / 错误提示 ---------- */
interface ErrorView {
  kind: 'no-candidates' | 'network' | 'rate' | 'generic';
  title: string;
  message: string;
  summary: string;
  suggestions: RelaxSuggestion[];
  icon: Component;
}

const errorView = computed<ErrorView | null>(() => {
  const err = gacha.error.value;
  if (!err) return null;
  if (err.code === 'NO_MATCH_CANDIDATES') {
    const set = buildRelaxSuggestions(match.criteria, preferredGender.value);
    return {
      kind: 'no-candidates',
      title: '这次没有遇到合适的同学',
      message: err.message || '当前条件下暂时没有合适的同学，试试放宽一个条件。',
      summary: set.summary,
      suggestions: set.suggestions,
      icon: Compass,
    };
  }
  if (err.code === 'NETWORK_ERROR' || err.code === 'TIMEOUT') {
    return {
      kind: 'network',
      title: '网络开小差了',
      message: '没有抽到结果，也没有写入任何记录。检查网络后再试一次就好。',
      summary: '',
      suggestions: [],
      icon: WifiOff,
    };
  }
  if (err.code === 'RATE_LIMITED') {
    return {
      kind: 'rate',
      title: '慢一点点',
      message: '操作太频繁啦，请稍等片刻再试；当前条件与记录都保留着。',
      summary: '',
      suggestions: [],
      icon: Clock,
    };
  }
  return {
    kind: 'generic',
    title: '这次没能扭出结果',
    message: err.message || '请稍后再试一次；当前条件与记录都保留着。',
    summary: '',
    suggestions: [],
    icon: CircleAlert,
  };
});

/** 一键放宽：只更新条件 / 性别偏好，不自动抽取；用户再次点击「再扭一次」。 */
async function applySuggestion(suggestion: RelaxSuggestion): Promise<void> {
  if (gacha.isBusy.value) return;
  if (suggestion.criteria) match.setCriteria(suggestion.criteria);
  if (suggestion.preferredGender) {
    try {
      await match.savePreferredGender(suggestion.preferredGender);
    } catch (e) {
      toast.error(normalizeApiError(e).message || '保存性别偏好失败，请稍后再试');
      return;
    }
  }
  toast.info('已按建议调整条件，点「再扭一次」继续');
}

function refreshHistory(): void {
  void match.fetchHistory();
}

onMounted(() => {
  try {
    showHint.value = localStorage.getItem(HINT_KEY) !== '1';
  } catch {
    showHint.value = true;
  }
  void match.fetchHistory();
});
</script>

<template>
  <div class="page match-page">
    <PageHeader
      title="缘分扭蛋"
      eyebrow="缘分扭蛋 · 校园同频"
      subtitle="扭一颗缘分蛋，遇见同频的 TA · 不限次数，优先避开已关注与最近抽到的同学"
    />

    <div class="match-layout">
      <div class="match-left stack">
        <section class="card match-stage" aria-label="扭蛋机与当前条件">
          <div class="match-stage__grid">
            <GachaMachine
              :phase="phase"
              :reduced-motion="reduced"
              @request-draw="startDraw"
              @open-capsule="gacha.openCapsule"
            />

            <div class="match-stage__side">
              <div class="match-summary">
                <div class="row-between">
                  <span class="eyebrow"><SlidersHorizontal :size="12" aria-hidden="true" /> 当前条件</span>
                  <span class="pill pill--sm" :class="presetKey ? 'pill--butter' : 'pill--ghost'">
                    {{ presetLabel }}
                  </span>
                </div>
                <p class="match-summary__line">{{ summaryLine }}</p>
                <div class="row row--wrap match-summary__badges">
                  <span
                    v-for="badge in badges"
                    :key="badge.dimension"
                    class="pill pill--sm"
                    :class="modePillClass(badge.mode)"
                  >
                    {{ badge.label }} · {{ badge.modeLabel }}
                  </span>
                </div>
                <p class="match-summary__note">
                  <Info :size="12" aria-hidden="true" />
                  性别偏好：{{ GENDER_PREFERENCE_LABELS[preferredGender] }}（双向生效）
                </p>
              </div>

              <div class="match-bubble">
                <BubbleMachine
                  :reduced-motion="reduced"
                  title="等蛋泡泡机"
                  hint="等蛋时戳几个泡泡；点一下吹出 6–8 个"
                />
              </div>
            </div>
          </div>
        </section>

        <section class="card match-history-card" aria-label="最近扭蛋记录">
          <MatchHistoryList
            :items="match.history"
            :loading="match.historyLoading"
            :loaded="match.historyLoaded"
            :error="match.historyError"
            @select="openHistory"
            @retry="refreshHistory"
          />
        </section>
      </div>

      <aside class="match-right stack" aria-label="条件与抽取">
        <div v-if="showHint" class="match-hint">
          <span class="match-hint__icon" aria-hidden="true"><Sparkles :size="15" /></span>
          <div class="grow">
            <p class="match-hint__title">第一次来？三档这样选</p>
            <p class="match-hint__text">
              「必须」是硬门槛，「优先」提高被抽中的概率，「不限」不参与筛选；也可以直接选快捷预设。胶囊掉出来后点一下才会开壳。
            </p>
          </div>
          <button type="button" class="match-hint__close" aria-label="关闭新手提示" @click="dismissHint">
            <X :size="14" aria-hidden="true" />
          </button>
        </div>

        <section class="card match-panel" aria-label="条件面板">
          <CriteriaPanel
            :criteria="match.criteria"
            :preferred-gender="preferredGender"
            :disabled="panelDisabled"
            :preference-saving="match.preferenceSaving"
            @update:criteria="onCriteria"
            @update:preferred-gender="onPreferredGender"
          />
          <div class="match-cta">
            <MeetButton
              variant="primary"
              size="lg"
              block
              :loading="ctaLoading"
              :disabled="ctaDisabled"
              class="match-cta__btn"
              @click="startDraw"
            >
              <Egg v-if="!ctaLoading" :size="18" aria-hidden="true" />
              {{ ctaLabel }}
            </MeetButton>
            <p class="match-cta__note">
              <Info :size="12" aria-hidden="true" /> 不限次数 · 优先避开已关注与最近抽到的同学
            </p>
          </div>
        </section>

        <section v-if="errorView" class="card match-error-card" role="alert" aria-live="assertive">
          <div class="match-error__head">
            <span class="match-error__icon" aria-hidden="true">
              <component :is="errorView.icon" :size="17" />
            </span>
            <div class="grow">
              <p class="match-error__title">{{ errorView.title }}</p>
              <p class="match-error__msg">{{ errorView.message }}</p>
            </div>
          </div>

          <div v-if="errorView.suggestions.length">
            <p class="match-error__label">一键放宽（只改条件，不会自动抽取）</p>
            <div class="suggest-list">
              <button
                v-for="suggestion in errorView.suggestions"
                :key="suggestion.id"
                type="button"
                class="suggest-btn"
                :disabled="gacha.isBusy.value"
                @click="applySuggestion(suggestion)"
              >
                <Sparkles :size="13" aria-hidden="true" />
                <span class="suggest-btn__text">
                  <strong>{{ suggestion.label }}</strong>
                  <small>{{ suggestion.description }}</small>
                </span>
              </button>
            </div>
          </div>
          <p v-else class="match-error__summary">{{ errorView.summary }}</p>

          <div class="match-error__actions">
            <MeetButton
              variant="outline"
              size="sm"
              :loading="phase === 'drawing'"
              :disabled="gacha.isBusy.value"
              @click="startDraw"
            >
              <RefreshCw v-if="phase !== 'drawing'" :size="14" aria-hidden="true" /> 再扭一次
            </MeetButton>
            <span class="text-xs muted">修改后点「再扭一次」，不会自动消耗或写入记录</span>
          </div>
        </section>
      </aside>
    </div>

    <BaseModal
      :open="overlayOpen"
      plain
      size="xl"
      :hide-header="true"
      :hide-close="true"
      aria-label="扭蛋结果"
      @update:open="handleOverlayOpen"
    >
      <MatchResultCard
        v-if="overlayDraw"
        :draw="overlayDraw"
        :criteria="overlayCriteria"
        :mode="overlayMode"
        :reduced-motion="reduced"
        :follow-loading="followSaving"
        @close="closeOverlay"
        @follow="onFollow"
        @open-profile="onOpenProfile"
        @chat="onChat"
        @again="onAgain"
      />
    </BaseModal>
  </div>
</template>
