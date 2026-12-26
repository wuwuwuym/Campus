<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { Egg, RotateCcw, Sparkles } from 'lucide-vue-next';
import { useReducedMotion } from '@/composables/useReducedMotion';
import { SAMPLE_CARDS } from './landingData';
import { sampleAvatar } from './landingArt';

type Phase = 'idle' | 'shaking' | 'dropping' | 'ready' | 'opening' | 'opened';

const SHAKE_MS = 500;
const DROP_MS = 650;
const OPEN_MS = 450;
const COUNT_MS = 640;
const COUNT_TICK_MS = 24;

const props = withDefaults(
  defineProps<{
    /** 显式覆盖减少动态偏好（测试用） */
    reducedMotion?: boolean;
  }>(),
  { reducedMotion: undefined },
);

const prefersReduced = useReducedMotion();
const isReduced = computed(() => props.reducedMotion ?? prefersReduced.value);

const phase = ref<Phase>('idle');
const resultIndex = ref(0);
const displayedScore = ref(0);
const showBurst = ref(false);

const current = computed(() => SAMPLE_CARDS[resultIndex.value]);
/** 头像以 landingArt 兜底：即使 HMR/缓存里的 landingData 缺少 avatar 字段也不会渲染空 src */
const currentAvatar = computed(() => sampleAvatar(current.value));
const busy = computed(() => phase.value === 'shaking' || phase.value === 'dropping' || phase.value === 'opening');
const isOpened = computed(() => phase.value === 'opened');

const actionLabel = computed(() => {
  if (phase.value === 'idle') return '扭一颗';
  if (phase.value === 'shaking' || phase.value === 'dropping') return '扭蛋转动中…';
  if (phase.value === 'ready') return '点开这颗蛋';
  if (phase.value === 'opening') return '开蛋中…';
  return '再扭一颗';
});

const hint = computed(() => {
  if (phase.value === 'idle') return '点一下，把今天的同频摇出来';
  if (phase.value === 'shaking' || phase.value === 'dropping') return '听见扭蛋在星球里打滚了吗？';
  if (phase.value === 'ready') return '蛋掉出来啦，点开看看是谁';
  if (phase.value === 'opening') return '拆开这颗同频蛋…';
  return '再扭一颗，换一位同频搭子';
});

const waitingText = computed(() => {
  if (phase.value === 'ready') return '蛋已经掉出来啦，快开壳看看是谁。';
  if (phase.value === 'opening') return '缘分正在拆封…';
  return '今天的同频搭子，会是谁呢？';
});

const BURST_DOTS: ReadonlyArray<Record<string, string>> = [
  { '--dx': '-64px', '--dy': '-46px', '--dot': 'var(--coral)', '--dot-delay': '0ms' },
  { '--dx': '-28px', '--dy': '-66px', '--dot': 'var(--butter)', '--dot-delay': '25ms' },
  { '--dx': '12px', '--dy': '-70px', '--dot': 'var(--mint)', '--dot-delay': '50ms' },
  { '--dx': '52px', '--dy': '-54px', '--dot': 'var(--lilac)', '--dot-delay': '20ms' },
  { '--dx': '68px', '--dy': '-14px', '--dot': 'var(--bubble)', '--dot-delay': '55ms' },
  { '--dx': '54px', '--dy': '28px', '--dot': 'var(--coral)', '--dot-delay': '35ms' },
  { '--dx': '16px', '--dy': '42px', '--dot': 'var(--butter)', '--dot-delay': '60ms' },
  { '--dx': '-28px', '--dy': '40px', '--dot': 'var(--mint)', '--dot-delay': '45ms' },
  { '--dx': '-60px', '--dy': '18px', '--dot': 'var(--lilac)', '--dot-delay': '30ms' },
];

let timers: number[] = [];
let countTimer: number | null = null;

function clearTimers(): void {
  for (const id of timers) window.clearTimeout(id);
  timers = [];
  if (countTimer !== null) {
    window.clearInterval(countTimer);
    countTimer = null;
  }
}

function schedule(fn: () => void, ms: number): number {
  const id = window.setTimeout(() => {
    timers = timers.filter((timer) => timer !== id);
    fn();
  }, ms);
  timers.push(id);
  return id;
}

function startCountUp(): void {
  const target = current.value.matchScore;
  if (isReduced.value) {
    displayedScore.value = target;
    return;
  }
  if (countTimer !== null) {
    window.clearInterval(countTimer);
    countTimer = null;
  }
  let elapsed = 0;
  displayedScore.value = 0;
  countTimer = window.setInterval(() => {
    elapsed += COUNT_TICK_MS;
    const ratio = Math.min(1, elapsed / COUNT_MS);
    const eased = 1 - Math.pow(1 - ratio, 3);
    displayedScore.value = Math.round(target * eased);
    if (ratio >= 1) {
      displayedScore.value = target;
      if (countTimer !== null) {
        window.clearInterval(countTimer);
        countTimer = null;
      }
    }
  }, COUNT_TICK_MS);
}

function startDraw(): void {
  clearTimers();
  displayedScore.value = 0;
  showBurst.value = false;
  if (isReduced.value) {
    phase.value = 'opened';
    displayedScore.value = current.value.matchScore;
    showBurst.value = true;
    return;
  }
  phase.value = 'shaking';
  schedule(() => {
    phase.value = 'dropping';
    schedule(() => {
      phase.value = 'ready';
    }, DROP_MS);
  }, SHAKE_MS);
}

function openCapsule(): void {
  if (phase.value !== 'ready') return;
  clearTimers();
  if (isReduced.value) {
    phase.value = 'opened';
    displayedScore.value = current.value.matchScore;
    showBurst.value = true;
    return;
  }
  phase.value = 'opening';
  schedule(() => {
    phase.value = 'opened';
    showBurst.value = true;
    startCountUp();
  }, OPEN_MS);
}

function onAction(): void {
  if (phase.value === 'idle') {
    startDraw();
    return;
  }
  if (phase.value === 'ready') {
    openCapsule();
    return;
  }
  if (phase.value === 'opened') {
    resultIndex.value = (resultIndex.value + 1) % SAMPLE_CARDS.length;
    startDraw();
  }
}

onBeforeUnmount(clearTimers);
</script>

<template>
  <div class="lp-gacha" :class="['is-' + phase, { 'is-busy': busy }]" data-lp-gacha>
    <div class="lp-gacha__stage">
      <span class="lp-gacha__halo" aria-hidden="true"></span>
      <svg class="lp-gacha__machine" viewBox="0 0 420 450" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id="lpGlobeTint" cx="34%" cy="26%" r="78%">
            <stop offset="0" stop-color="#FFFDF8" />
            <stop offset="0.55" stop-color="#E9F6FC" />
            <stop offset="1" stop-color="#CBE9F6" />
          </radialGradient>
          <linearGradient id="lpBaseTint" x1="80" y1="310" x2="360" y2="410" gradientUnits="userSpaceOnUse">
            <stop offset="0" stop-color="#FF9280" />
            <stop offset="1" stop-color="#FF7B67" />
          </linearGradient>
        </defs>
        <ellipse cx="210" cy="421" rx="146" ry="16" fill="#2E2438" opacity="0.12" />
        <circle cx="210" cy="166" r="116" fill="url(#lpGlobeTint)" stroke="#2E2438" stroke-width="4.5" />
        <g stroke="#2E2438" stroke-width="3.2">
          <circle cx="154" cy="176" r="20" fill="#FF7B67" />
          <path d="M134 176 H174" stroke-width="2.6" />
          <circle cx="146" cy="168" r="3" fill="#FFFDF8" stroke="none" />
          <circle cx="238" cy="188" r="18" fill="#5FC7B2" />
          <path d="M220 188 H256" stroke-width="2.6" />
          <circle cx="232" cy="181" r="2.8" fill="#FFFDF8" stroke="none" />
          <circle cx="264" cy="132" r="18" fill="#FFD469" />
          <path d="M246 132 H282" stroke-width="2.6" />
          <circle cx="258" cy="125" r="2.8" fill="#FFFDF8" stroke="none" />
          <circle cx="196" cy="108" r="16" fill="#B9A7FF" />
          <path d="M180 108 H212" stroke-width="2.4" />
          <circle cx="190" cy="102" r="2.5" fill="#FFFDF8" stroke="none" />
          <circle cx="158" cy="222" r="15" fill="#A8D8F0" />
          <path d="M143 222 H173" stroke-width="2.4" />
          <circle cx="236" cy="234" r="13" fill="#FFD469" />
          <path d="M223 234 H249" stroke-width="2.2" />
          <circle cx="128" cy="140" r="10" fill="#FFFDF8" />
          <path d="M118 140 H138" stroke-width="2" />
          <circle cx="212" cy="140" r="7" fill="#A8D8F0" stroke-width="2.2" />
          <circle cx="276" cy="208" r="7" fill="#FFFDF8" stroke-width="2.2" />
        </g>
        <path d="M121 150 a 98 98 0 0 1 44 -56" stroke="#FFFDF8" stroke-width="9" stroke-linecap="round" opacity="0.9" />
        <circle cx="246" cy="78" r="6" fill="#FFFDF8" opacity="0.85" />
        <circle cx="270" cy="102" r="3.6" fill="#FFFDF8" opacity="0.75" />
        <rect x="140" y="270" width="140" height="28" rx="14" fill="#2E2438" />
        <circle cx="162" cy="284" r="4" fill="#FFD469" />
        <circle cx="190" cy="284" r="4" fill="#FFD469" />
        <circle cx="218" cy="284" r="4" fill="#FFD469" />
        <circle cx="246" cy="284" r="4" fill="#FFD469" />
        <circle cx="270" cy="284" r="4" fill="#FFD469" />
        <rect x="178" y="20" width="64" height="32" rx="14" fill="#FFD469" stroke="#2E2438" stroke-width="4.2" />
        <rect x="196" y="8" width="28" height="16" rx="8" fill="#FFFDF8" stroke="#2E2438" stroke-width="4" />
        <path d="M194 34 H226" stroke="#2E2438" stroke-width="3" stroke-linecap="round" opacity="0.4" />
        <rect x="70" y="310" width="280" height="96" rx="32" fill="url(#lpBaseTint)" stroke="#2E2438" stroke-width="4.5" />
        <path d="M96 322 C 118 314, 154 314, 180 314" stroke="#FFFDF8" stroke-width="6" stroke-linecap="round" opacity="0.45" />
        <rect x="92" y="331" width="236" height="58" rx="18" fill="#FFFDF8" stroke="#2E2438" stroke-width="3.4" />
        <rect x="170" y="340" width="80" height="48" rx="22" fill="#2E2438" />
        <path d="M190 352 H230" stroke="#FFFDF8" stroke-width="3" stroke-linecap="round" opacity="0.18" />
        <text x="110" y="367" fill="#2E2438" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="22" font-weight="900" letter-spacing="0.4">meet</text>
        <path d="M265 350 l3.2 6.4 7 1 -5 4.9 1.2 7 -6.4 -3.4 -6.4 3.4 1.2 -7 -5 -4.9 7 -1z" fill="#FFD469" stroke="#2E2438" stroke-width="1.8" stroke-linejoin="round" />
        <circle cx="296" cy="359" r="15" fill="#FFD469" stroke="#2E2438" stroke-width="3.2" />
        <path d="M296 351 V367 M291 356 H301" stroke="#2E2438" stroke-width="2.6" stroke-linecap="round" opacity="0.55" />
        <g fill="#FFD469" stroke="#2E2438" stroke-width="2.6" stroke-linejoin="round">
          <path d="M56 42 l7 18 18 7 -18 7 -7 18 -7 -18 -18 -7 18 -7z" />
          <path d="M362 86 l5.4 13.6 13.6 5.4 -13.6 5.4 -5.4 13.6 -5.4 -13.6 -13.6 -5.4 13.6 -5.4z" />
        </g>
        <g fill="#FF7B67" stroke="#2E2438" stroke-width="2.2" stroke-linejoin="round">
          <path d="M378 238 l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4z" />
        </g>
        <g fill="#B9A7FF" stroke="#2E2438" stroke-width="2.2" stroke-linejoin="round">
          <path d="M38 250 l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4z" />
        </g>
      </svg>
      <div class="lp-gacha__egg" aria-hidden="true">
        <span class="lp-gacha__egg-band"></span>
        <span class="lp-gacha__egg-shine"></span>
        <span class="lp-gacha__egg-star">✦</span>
      </div>
      <div v-if="showBurst" class="lp-gacha__burst" aria-hidden="true">
        <span v-for="(dot, index) in BURST_DOTS" :key="index" :style="dot"></span>
      </div>
    </div>

    <div class="lp-gacha__controls">
      <button type="button" class="lp-gacha__btn" :disabled="busy" :aria-busy="busy" @click="onAction">
        <component :is="isOpened ? RotateCcw : Egg" :size="17" aria-hidden="true" />
        {{ actionLabel }}
      </button>
      <p class="lp-gacha__hint hand" aria-hidden="true">{{ hint }}</p>
    </div>

    <div class="lp-gacha__result" role="status" aria-live="polite" aria-atomic="true">
      <article v-if="isOpened" :key="current.no" class="lp-card" :class="'lp-card--' + current.tone">
        <header class="lp-card__head">
          <span class="lp-card__label">示例搭子卡 · 本地演示</span>
          <span class="lp-card__no" aria-hidden="true">NO.{{ current.no }}</span>
        </header>
        <div class="lp-card__main">
          <img class="lp-card__avatar" :src="currentAvatar" alt="" width="48" height="48" decoding="async" />
          <div class="lp-card__who">
            <p class="lp-card__meta">{{ current.mbti }} · {{ current.zodiac }} · {{ current.school }} · {{ current.grade }}</p>
            <h3 class="lp-card__name">{{ current.name }}</h3>
          </div>
          <span class="lp-card__score" :aria-label="'同频指数 ' + current.matchScore + '%'">
            <span class="lp-card__score-num" aria-hidden="true">{{ displayedScore }}</span>
            <span class="lp-card__score-unit" aria-hidden="true">%</span>
            <span class="lp-card__score-cap">同频指数</span>
          </span>
        </div>
        <p class="lp-card__note hand">「{{ current.note }}」</p>
        <div class="lp-card__chips">
          <span v-for="tag in current.tags" :key="tag" class="lp-chip lp-chip--tag">{{ tag }}</span>
          <span v-for="hobby in current.hobbies" :key="hobby" class="lp-chip lp-chip--hobby">{{ hobby }}</span>
        </div>
        <footer class="lp-card__foot">
          <span><Sparkles :size="13" aria-hidden="true" /> 四项同频信号已对齐</span>
          <span class="lp-card__foot-mark" aria-hidden="true">meet ♥</span>
        </footer>
      </article>
      <p v-else class="lp-gacha__waiting hand">{{ waitingText }}</p>
    </div>
  </div>
</template>
