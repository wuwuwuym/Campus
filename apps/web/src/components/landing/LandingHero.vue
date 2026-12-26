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
  { id: 1, text: '同频', style: { top: '10px', left: '34%', '--size': '54px', '--tone': 'rgba(255, 212, 105, 0.9)', '--rot': '-7deg' } },
  { id: 2, text: '冒泡', style: { top: '262px', right: '1%', '--size': '52px', '--tone': 'rgba(168, 216, 240, 0.92)', '--rot': '6deg' } },
  { id: 3, text: '搭子', style: { top: '156px', left: '-2%', '--size': '48px', '--tone': 'rgba(185, 167, 255, 0.82)', '--rot': '-4deg' } },
  { id: 4, text: '好运', style: { top: '306px', left: '38%', '--size': '50px', '--tone': 'rgba(255, 123, 103, 0.62)', '--rot': '8deg' } },
  { id: 5, text: '慢一点', style: { top: '154px', left: '44%', '--size': '50px', '--tone': 'rgba(95, 199, 178, 0.72)', '--rot': '-2deg' } },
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
    <span class="lp-hero__giant" aria-hidden="true">meet</span>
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

        <div class="lp-hero__meta" aria-label="演示数据：4 所虚构校园，32 位演示同学">
          <span class="lp-hero__avatars" aria-hidden="true">
            <img :src="'/landing/avatar-lin.png'" alt="" width="30" height="30" loading="lazy" />
            <img :src="'/landing/avatar-jiang.png'" alt="" width="30" height="30" loading="lazy" />
            <img :src="'/landing/avatar-shen.png'" alt="" width="30" height="30" loading="lazy" />
            <span class="lp-hero__avatars-more">+29</span>
          </span>
          <p>4 所演示校园 · 32 位同学的手账，已经翻开</p>
          <span class="lp-hero__meta-tag hand">演示数据</span>
        </div>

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

        <div class="lp-hero__floats" aria-hidden="true">
          <div class="lp-float lp-float--chat">
            <div class="lp-float__in lp-note">
              <div class="lp-note__who">
                <img :src="'/landing/avatar-lin.png'" alt="" width="28" height="28" loading="lazy" />
                <span><b>林见夏</b><small>星屿大学 · 已互关</small></span>
              </div>
              <p class="lp-note__msg">晚上一起去图书馆吗？靠窗的位置我占到啦。</p>
              <span class="lp-note__tag hand">互关才聊</span>
              <span class="lp-note__pin" aria-hidden="true"></span>
            </div>
          </div>

          <div class="lp-float lp-float--photo">
            <figure class="lp-float__in lp-polaroid">
              <img :src="'/landing/post-campus.jpg'" alt="" width="140" height="102" loading="lazy" />
              <figcaption class="hand">今天的晚霞，<br />想分你一半</figcaption>
              <span class="lp-polaroid__tape" aria-hidden="true"></span>
            </figure>
          </div>

          <div class="lp-float lp-float--score">
            <div class="lp-float__in lp-mini-score">
              <span class="lp-mini-score__ring"><b>92</b><small>%</small></span>
              <span class="lp-mini-score__text"><b>同频指数</b><small>INFJ · 天秤座</small></span>
            </div>
          </div>

          <div class="lp-float lp-float--bubble">
            <div class="lp-float__in lp-mini-ach">
              <Sparkles :size="14" aria-hidden="true" />
              <span><b>默契冒泡</b><small>今日打卡 +1</small></span>
            </div>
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