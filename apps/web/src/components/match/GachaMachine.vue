<script setup lang="ts">
import { computed } from 'vue';
import { useReducedMotion } from '@/composables/useReducedMotion';
import type { GachaPhase } from '@/composables/useGacha';

const props = withDefaults(
  defineProps<{
    phase: GachaPhase;
    reducedMotion?: boolean;
  }>(),
  { reducedMotion: undefined },
);

const emit = defineEmits<{
  (e: 'request-draw'): void;
  (e: 'open-capsule'): void;
}>();

const prefersReduced = useReducedMotion();
const reduced = computed(() => props.reducedMotion ?? prefersReduced.value);

const TRIGGER_LABELS: Record<GachaPhase, string> = {
  idle: '扭蛋机：点击开始抽取一颗缘分蛋',
  drawing: '扭蛋机正在摇一摇',
  'capsule-ready': '扭蛋机：胶囊已经掉落在托盘里',
  opening: '扭蛋机正在打开胶囊',
  revealed: '扭蛋已经揭晓',
  error: '扭蛋机：本次没有抽到结果',
};

const HINTS: Record<GachaPhase, string> = {
  idle: '点一下扭蛋机，或按右侧「扭一颗缘分蛋」',
  drawing: '扭蛋机正在摇一摇…',
  'capsule-ready': '胶囊掉出来啦，点击胶囊打开',
  opening: '正在开壳，看看是谁…',
  revealed: '缘分揭晓！',
  error: '这次没扭出来，看看右侧的提示再试一次',
};

const triggerLabel = computed(() =>
  props.phase === 'idle' && reduced.value ? '扭蛋机：点击直接揭晓缘分' : TRIGGER_LABELS[props.phase],
);
const hintText = computed(() => {
  if (props.phase === 'drawing' && reduced.value) return '正在为你抽取…';
  return HINTS[props.phase];
});
const triggerDisabled = computed(() => props.phase !== 'idle');

const BURST_COLORS = ['#FF7B67', '#5FC7B2', '#FFD469', '#B9A7FF', '#A8D8F0'];
const burst = Array.from({ length: 10 }, (_, index) => {
  const angle = ((index * 36 - 90) * Math.PI) / 180;
  const distance = 44 + (index % 3) * 20;
  return {
    key: index,
    color: BURST_COLORS[index % BURST_COLORS.length],
    size: 6 + (index % 3) * 2,
    delay: (index * 0.022).toFixed(2),
    style: {
      '--bx': (Math.cos(angle) * distance).toFixed(1) + 'px',
      '--by': (Math.sin(angle) * distance + 14).toFixed(1) + 'px',
      '--s': 6 + (index % 3) * 2 + 'px',
      '--c': BURST_COLORS[index % BURST_COLORS.length],
      '--d': (index * 0.022).toFixed(2) + 's',
    } as Record<string, string>,
  };
});

function onTrigger(): void {
  if (props.phase !== 'idle') return;
  emit('request-draw');
}

function onCapsule(): void {
  if (props.phase !== 'capsule-ready') return;
  emit('open-capsule');
}
void burst;
</script>

<template>
  <div class="gacha" :class="[`gacha--${phase}`, { 'is-reduced': reduced }]">
    <div class="gacha__scene">
      <span class="gacha__glow" aria-hidden="true"></span>
      <span class="gacha__star gacha__star--1" aria-hidden="true">✦</span>
      <span class="gacha__star gacha__star--2" aria-hidden="true">✦</span>
      <span class="gacha__star gacha__star--3" aria-hidden="true">✦</span>
      <span class="gacha__star gacha__star--4" aria-hidden="true">✦</span>

      <button
        type="button"
        class="gacha__trigger"
        :disabled="triggerDisabled"
        :aria-label="triggerLabel"
        :title="phase === 'idle' ? (reduced ? '点击直接揭晓' : '点击开始抽取') : undefined"
        @click="onTrigger"
      >
        <svg
          class="gacha__machine"
          viewBox="0 0 320 350"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <radialGradient id="gachaGlobe" cx="34%" cy="26%" r="78%">
              <stop offset="0" stop-color="#FFFDF8" />
              <stop offset="0.55" stop-color="#E9F6FC" />
              <stop offset="1" stop-color="#C9E8F6" />
            </radialGradient>
          </defs>

          <!-- 地面投影 -->
          <ellipse cx="160" cy="334" rx="92" ry="11" fill="rgba(46,36,56,0.12)" />

          <!-- 顶部旋钮 -->
          <rect x="138" y="14" width="44" height="24" rx="12" fill="#FFD469" stroke="#2E2438" stroke-width="4.5" />
          <path d="M150 26 h20" stroke="#2E2438" stroke-width="3.4" stroke-linecap="round" opacity="0.5" />

          <!-- 球舱 -->
          <circle cx="160" cy="118" r="76" fill="url(#gachaGlobe)" stroke="#2E2438" stroke-width="4.5" />
          <!-- 球舱里的扭蛋 -->
          <g class="gacha__balls" stroke="#2E2438" stroke-width="3.4">
            <circle cx="120" cy="140" r="16" fill="#FF7B67" />
            <path d="M104 140 H136" stroke-width="2.6" />
            <circle cx="116" cy="135" r="2.4" fill="#FFFDF8" stroke="none" />
            <circle cx="170" cy="150" r="15" fill="#5FC7B2" />
            <path d="M155 150 H185" stroke-width="2.6" />
            <circle cx="166" cy="145" r="2.2" fill="#FFFDF8" stroke="none" />
            <circle cx="196" cy="110" r="14" fill="#FFD469" />
            <path d="M182 110 H210" stroke-width="2.6" />
            <circle cx="150" cy="86" r="13" fill="#B9A7FF" />
            <path d="M137 86 H163" stroke-width="2.4" />
            <circle cx="112" cy="96" r="12" fill="#A8D8F0" />
            <path d="M100 96 H124" stroke-width="2.4" />
            <circle cx="168" cy="100" r="10" fill="#FF7B67" />
            <path d="M158 100 H178" stroke-width="2.2" />
            <circle cx="132" cy="94" r="10" fill="#FFFDF8" />
            <path d="M122 94 H142" stroke-width="2.2" />
            <circle cx="190" cy="138" r="11" fill="#FFFDF8" />
            <path d="M179 138 H201" stroke-width="2.2" />
          </g>
          <!-- 玻璃高光 -->
          <path d="M108 100 A62 62 0 0 1 142 66" stroke="#FFFDF8" stroke-width="7.5" stroke-linecap="round" opacity="0.9" />
          <circle cx="194" cy="74" r="5" fill="#FFFDF8" opacity="0.86" />
          <circle cx="208" cy="92" r="2.8" fill="#FFFDF8" opacity="0.7" />

          <!-- 颈环 -->
          <rect x="104" y="196" width="112" height="22" rx="11" fill="#2E2438" />
          <circle cx="128" cy="207" r="3.2" fill="#FFD469" />
          <circle cx="160" cy="207" r="3.2" fill="#FFD469" />
          <circle cx="192" cy="207" r="3.2" fill="#FFD469" />

          <!-- 机身 -->
          <rect x="78" y="214" width="164" height="92" rx="22" fill="#FFFDF8" stroke="#2E2438" stroke-width="4.5" />
          <rect x="92" y="226" width="136" height="32" rx="11" fill="#FF7B67" stroke="#2E2438" stroke-width="4" />
          <text
            x="160"
            y="248"
            text-anchor="middle"
            font-size="16"
            font-weight="900"
            fill="#2E2438"
            font-family="PingFang SC, Microsoft YaHei, SimHei, sans-serif"
            letter-spacing="2"
          >觅特扭蛋</text>
          <path
            d="M100 238 l2.4 5 5 0.5 -3.8 3.4 1 5.1 -4.6 -2.6 -4.6 2.6 1 -5.1 -3.8 -3.4 5 -0.5z"
            fill="#FFD469"
            stroke="#2E2438"
            stroke-width="2"
            stroke-linejoin="round"
          />
          <circle cx="216" cy="238" r="4" fill="#FFD469" stroke="#2E2438" stroke-width="2" />
          <!-- 指示灯（drawing 时点亮） -->
          <rect class="gacha__neon" x="92" y="262" width="136" height="5" rx="2.5" fill="#FFD469" stroke="#2E2438" stroke-width="2" />

          <!-- 出蛋口 -->
          <rect x="110" y="270" width="100" height="24" rx="12" fill="#2E2438" />
          <rect x="122" y="277" width="76" height="6" rx="3" fill="#FFD469" opacity="0.9" />

          <!-- 摇柄 -->
          <g class="gacha__handle">
            <circle cx="256" cy="262" r="14" fill="#FFD469" stroke="#2E2438" stroke-width="4.5" />
            <circle cx="256" cy="262" r="4" fill="#2E2438" />
            <rect x="254" y="228" width="10" height="24" rx="5" fill="#FF7B67" stroke="#2E2438" stroke-width="3.6" />
            <circle cx="260" cy="224" r="9" fill="#FFFDF8" stroke="#2E2438" stroke-width="4" />
            <circle cx="257.4" cy="221.4" r="2.6" fill="#FFFDF8" />
          </g>

          <!-- 脚 -->
          <rect x="98" y="306" width="38" height="16" rx="8" fill="#2E2438" />
          <rect x="184" y="306" width="38" height="16" rx="8" fill="#2E2438" />
        </svg>
      </button>

      <button
        v-if="phase === 'capsule-ready' || phase === 'opening'"
        type="button"
        class="gacha__capsule"
        :class="{ 'gacha__capsule--opening': phase === 'opening' }"
        :disabled="phase !== 'capsule-ready'"
        aria-label="点击打开扭蛋"
        @click="onCapsule"
      >
        <span class="gacha-capsule__half gacha-capsule__half--top" aria-hidden="true"></span>
        <span class="gacha-capsule__half gacha-capsule__half--bottom" aria-hidden="true"></span>
      </button>

      <span v-if="!reduced" class="gacha__burst" aria-hidden="true">
        <span v-for="item in burst" :key="item.key" :style="item.style"></span>
      </span>
    </div>

    <p class="gacha__hint" role="status" aria-live="polite">{{ hintText }}</p>
  </div>
</template>
