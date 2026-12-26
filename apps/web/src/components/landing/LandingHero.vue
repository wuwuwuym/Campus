<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { ArrowRight, CalendarCheck, HeartHandshake, ShieldCheck, Sparkles } from 'lucide-vue-next';
import BubbleField from '@/components/motion/BubbleField.vue';
import HeroGacha from './HeroGacha.vue';
import { useReducedMotion } from '@/composables/useReducedMotion';

interface PopBubble {
  id: number;
  text: string;
  style: Record<string, string>;
}

const POP_BUBBLES: readonly PopBubble[] = [
  { id: 1, text: '同频', style: { top: '4%', left: '2%', '--size': '62px', '--tone': 'rgba(255, 212, 105, 0.86)', '--rot': '-7deg' } },
  { id: 2, text: '冒泡', style: { top: '9%', right: '1%', '--size': '54px', '--tone': 'rgba(168, 216, 240, 0.9)', '--rot': '6deg' } },
  { id: 3, text: '搭子', style: { top: '27%', left: '-3%', '--size': '48px', '--tone': 'rgba(185, 167, 255, 0.78)', '--rot': '-4deg' } },
  { id: 4, text: '好运', style: { top: '25%', right: '-3%', '--size': '58px', '--tone': 'rgba(255, 123, 103, 0.62)', '--rot': '8deg' } },
  { id: 5, text: '慢一点', style: { top: '44%', left: '-4%', '--size': '50px', '--tone': 'rgba(95, 199, 178, 0.66)', '--rot': '-2deg' } },
];

const prefersReduced = useReducedMotion();
const popped = ref<number[]>([]);
const px = ref(0);
const py = ref(0);

const target = { x: 0, y: 0 };
let rafId: number | null = null;

const artStyle = computed<Record<string, string>>(() => ({
  '--lp-px': px.value.toFixed(3),
  '--lp-py': py.value.toFixed(3),
}));

function popBubble(id: number): void {
  if (popped.value.includes(id)) return;
  popped.value = [...popped.value, id];
}

function finePointer(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches;
}

function onPointerMove(event: PointerEvent): void {
  if (prefersReduced.value || event.pointerType === 'touch' || !finePointer()) return;
  const el = event.currentTarget as HTMLElement | null;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  target.x = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1));
  target.y = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1));
  if (rafId !== null) return;
  rafId = window.requestAnimationFrame(() => {
    rafId = null;
    px.value = target.x;
    py.value = target.y;
  });
}

function resetParallax(): void {
  target.x = 0;
  target.y = 0;
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
  px.value = 0;
  py.value = 0;
}

onBeforeUnmount(() => {
  if (rafId !== null) window.cancelAnimationFrame(rafId);
});
</script>

<template>
  <section class="lp-hero" aria-labelledby="lp-hero-title">
    <BubbleField :count="9" class="lp-hero__bubbles" />
    <div class="lp-wrap lp-hero__grid">
      <div class="lp-hero__copy">
        <p class="lp-hero__eyebrow">
          <Sparkles :size="13" aria-hidden="true" />
          觅特meet · 校园同频，觅见搭子
        </p>
        <h1 id="lp-hero-title" class="lp-hero__title" data-page-heading tabindex="-1">
          把同频的人，<br />
          <span class="lp-hero__hl">扭<svg class="lp-hero__hl-line" viewBox="0 0 160 22" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><path d="M7 14 C 38 5, 92 19, 153 9" /></svg></span>进你的校园生活
        </h1>
        <p class="lp-hero__sub">
          选好 MBTI、星座、性格与爱好里的同频信号，扭一颗缘分蛋；互关之后，从一句「你好」开始。
        </p>
        <div class="lp-hero__actions">
          <RouterLink to="/register" class="lp-cta lp-cta--primary lp-cta--lg">
            开始扭蛋
            <ArrowRight class="lp-cta__arrow" :size="17" aria-hidden="true" />
          </RouterLink>
          <RouterLink to="/login" class="lp-cta lp-cta--ghost lp-cta--lg">我已有账号</RouterLink>
        </div>
        <ul class="lp-hero__trust" aria-label="平台特点">
          <li><ShieldCheck :size="15" aria-hidden="true" /> 学号白名单</li>
          <li><HeartHandshake :size="15" aria-hidden="true" /> 互关才聊</li>
          <li><CalendarCheck :size="15" aria-hidden="true" /> 每日打卡</li>
        </ul>
        <p class="lp-hero__aside hand" aria-hidden="true">
          <span class="lp-hero__aside-star">✦</span> 今日宜 · 扭一颗同频蛋，认识一个新搭子
        </p>
      </div>

      <div class="lp-hero__art" :style="artStyle" @pointermove="onPointerMove" @pointerleave="resetParallax">
        <div class="lp-hero__art-bg" aria-hidden="true">
          <div class="lp-art__parallax">
            <span class="lp-art__ring lp-art__ring--1"></span>
            <span class="lp-art__ring lp-art__ring--2"></span>
            <div class="lp-art__planet">
              <span class="lp-art__planet-text hand">meet</span>
              <span class="lp-art__planet-star">✦</span>
            </div>
            <span class="lp-art__capsule lp-art__capsule--1"></span>
            <span class="lp-art__capsule lp-art__capsule--2"></span>
            <span class="lp-art__capsule lp-art__capsule--3"></span>
            <span class="lp-art__capsule lp-art__capsule--4"></span>
            <svg class="lp-art__stars" viewBox="0 0 520 520" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
              <g stroke="#2E2438" stroke-linejoin="round">
                <path d="M78 118 l6 15 15 6 -15 6 -6 15 -6 -15 -15 -6 15 -6z" fill="#FFD469" stroke-width="2.2" />
                <path d="M448 170 l5 12 12 5 -12 5 -5 12 -5 -12 -12 -5 12 -5z" fill="#FF7B67" stroke-width="2.2" />
                <path d="M102 388 l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4z" fill="#B9A7FF" stroke-width="2.2" />
                <circle cx="430" cy="352" r="5" fill="#5FC7B2" stroke-width="1.8" />
                <circle cx="48" cy="242" r="4" fill="#FFD469" stroke-width="1.8" />
                <circle cx="480" cy="72" r="4" fill="#A8D8F0" stroke-width="1.8" />
                <path d="M360 58 v18 M351 67 h18" stroke-linecap="round" stroke-width="2.6" />
                <path d="M132 468 v14 M125 475 h14" stroke-linecap="round" stroke-width="2.4" />
              </g>
            </svg>
          </div>
        </div>

        <HeroGacha class="lp-hero__gacha" />

        <span
          v-for="bubble in POP_BUBBLES"
          :key="bubble.id"
          class="lp-pop-bubble"
          :class="{ 'is-popped': popped.includes(bubble.id) }"
          :style="bubble.style"
          aria-hidden="true"
          @click="popBubble(bubble.id)"
        >{{ bubble.text }}</span>

        <p class="lp-hero__art-note hand" aria-hidden="true">
          点一下扭蛋机，把今天的同频摇出来 <span>↗</span>
        </p>
      </div>
    </div>
  </section>
</template>
