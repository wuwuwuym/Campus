<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { ArrowLeft, BookOpen, HeartHandshake, Sparkles } from 'lucide-vue-next';
import BrandWordmark from '@/components/brand/BrandWordmark.vue';
import BubbleField from '@/components/motion/BubbleField.vue';

withDefaults(
  defineProps<{
    title: string;
    subtitle?: string;
    mode?: 'login' | 'register';
  }>(),
  { subtitle: '', mode: 'login' },
);
</script>

<template>
  <div class="auth-page">
    <BubbleField :count="10" class="auth-page__bubbles" />

    <section class="auth-brand" aria-label="觅特meet 品牌介绍">
      <div class="auth-brand__top">
        <RouterLink to="/" class="auth-brand__home" aria-label="返回觅特meet首页">
          <BrandWordmark size="lg" tone="ink" />
        </RouterLink>
        <RouterLink to="/" class="auth-brand__back">
          <ArrowLeft :size="13" aria-hidden="true" />
          返回首页
        </RouterLink>
      </div>

      <div class="auth-brand__copy">
        <p class="auth-brand__eyebrow"><Sparkles :size="13" aria-hidden="true" /> 校园同频 · 觅见搭子</p>
        <h1 class="auth-brand__slogan">
          扭一颗缘分蛋，<br />
          遇见同频的 <em>TA</em>。
        </h1>
        <p class="auth-brand__desc">
          按你定下的条件，在校园里慢慢遇见聊得来的人：一起打卡、攒成就卡，把日常过成冒泡的手账。
        </p>
      </div>

      <div class="auth-brand__art" aria-hidden="true">
        <div class="auth-art">
          <span class="auth-art__bubble auth-art__bubble--1">同频</span>
          <span class="auth-art__bubble auth-art__bubble--2">好运</span>
          <span class="auth-art__bubble auth-art__bubble--3">搭子</span>
          <span class="auth-art__bubble auth-art__bubble--4">慢一点</span>
          <span class="auth-art__bubble auth-art__bubble--5">冒泡</span>
          <span class="auth-art__bubble auth-art__bubble--6">刚好</span>

          <svg class="auth-art__machine" viewBox="0 0 380 410" fill="none" xmlns="http://www.w3.org/2000/svg" focusable="false">
            <defs>
              <radialGradient id="authGlobeTint" cx="34%" cy="26%" r="78%">
                <stop offset="0" stop-color="#FFFDF8" />
                <stop offset="0.55" stop-color="#E9F6FC" />
                <stop offset="1" stop-color="#CBE9F6" />
              </radialGradient>
            </defs>
            <ellipse cx="190" cy="380" rx="126" ry="14" fill="rgba(46,36,56,0.12)" />
            <!-- 顶部旋钮 -->
            <rect x="158" y="16" width="64" height="30" rx="14" fill="#FFD469" stroke="#2E2438" stroke-width="5" />
            <path d="M174 30 h32" stroke="#2E2438" stroke-width="4" stroke-linecap="round" opacity="0.45" />
            <!-- 球舱 -->
            <circle cx="190" cy="140" r="96" fill="url(#authGlobeTint)" stroke="#2E2438" stroke-width="5" />
            <!-- 球舱里的扭蛋 -->
            <g stroke="#2E2438" stroke-width="4.2">
              <circle cx="146" cy="166" r="20" fill="#FF7B67" />
              <path d="M126 166 H166" stroke-width="3" />
              <circle cx="142" cy="160" r="3" fill="#FFFDF8" stroke="none" />
              <circle cx="206" cy="176" r="17" fill="#5FC7B2" />
              <path d="M189 176 H223" stroke-width="3" />
              <circle cx="236" cy="128" r="17" fill="#FFD469" />
              <path d="M219 128 H253" stroke-width="3" />
              <circle cx="176" cy="106" r="15" fill="#B9A7FF" />
              <path d="M161 106 H191" stroke-width="3" />
              <circle cx="128" cy="112" r="14" fill="#A8D8F0" />
              <path d="M114 112 H142" stroke-width="3" />
              <circle cx="208" cy="100" r="12" fill="#FF7B67" />
              <path d="M196 100 H220" stroke-width="2.6" />
              <circle cx="184" cy="176" r="11" fill="#FFFDF8" />
              <path d="M173 176 H195" stroke-width="2.4" />
            </g>
            <!-- 玻璃高光 -->
            <path d="M120 116 a78 78 0 0 1 46 -48" stroke="#FFFDF8" stroke-width="9" stroke-linecap="round" opacity="0.9" />
            <circle cx="226" cy="66" r="6" fill="#FFFDF8" opacity="0.85" />
            <circle cx="246" cy="90" r="3.6" fill="#FFFDF8" opacity="0.75" />
            <!-- 颈环 -->
            <rect x="114" y="232" width="152" height="26" rx="13" fill="#2E2438" />
            <circle cx="140" cy="245" r="4" fill="#FFD469" />
            <circle cx="190" cy="245" r="4" fill="#FFD469" />
            <circle cx="240" cy="245" r="4" fill="#FFD469" />
            <!-- 机身 -->
            <rect x="86" y="254" width="208" height="110" rx="28" fill="#FFFDF8" stroke="#2E2438" stroke-width="5" />
            <rect x="102" y="266" width="176" height="44" rx="14" fill="#FF7B67" stroke="#2E2438" stroke-width="4.5" />
            <text x="190" y="296" text-anchor="middle" font-size="21" font-weight="900" fill="#2E2438" font-family="PingFang SC, Microsoft YaHei, SimHei, sans-serif" letter-spacing="3">觅特扭蛋</text>
            <path d="M114 284 l3 6 6 0.6 -4.4 4.2 1.2 6 -5.8 -3 -5.8 3 1.2 -6 -4.4 -4.2 6 -0.6z" fill="#FFD469" stroke="#2E2438" stroke-width="2.4" stroke-linejoin="round" />
            <circle cx="266" cy="286" r="5" fill="#FFD469" stroke="#2E2438" stroke-width="2.4" />
            <!-- 出蛋口 -->
            <rect x="128" y="320" width="124" height="32" rx="14" fill="#2E2438" />
            <rect x="140" y="329" width="100" height="7" rx="3.5" fill="#FFD469" opacity="0.9" />
            <path d="M146 340 h88" stroke="#FFF8ED" stroke-width="3" stroke-linecap="round" opacity="0.35" />
            <!-- 摇柄 -->
            <g class="auth-art__crank">
              <circle cx="294" cy="308" r="17" fill="#FFD469" stroke="#2E2438" stroke-width="5" />
              <circle cx="294" cy="308" r="5" fill="#2E2438" />
              <rect x="291" y="270" width="12" height="26" rx="6" fill="#FF7B67" stroke="#2E2438" stroke-width="4.2" />
              <circle cx="297" cy="267" r="11" fill="#FFFDF8" stroke="#2E2438" stroke-width="4.5" />
              <circle cx="294" cy="264" r="3" fill="#FFFDF8" />
            </g>
            <!-- 脚 -->
            <rect x="112" y="358" width="46" height="20" rx="9" fill="#2E2438" />
            <rect x="222" y="358" width="46" height="20" rx="9" fill="#2E2438" />
            <!-- 小贴纸 -->
            <g transform="rotate(-8 102 300)">
              <rect x="66" y="322" width="78" height="26" rx="13" fill="#5FC7B2" stroke="#2E2438" stroke-width="3.4" />
              <text x="105" y="340" text-anchor="middle" font-size="12.5" font-weight="800" fill="#2E2438" font-family="PingFang SC, Microsoft YaHei, sans-serif">今日好运 +1</text>
            </g>
            <g transform="rotate(7 296 210)">
              <rect x="262" y="196" width="72" height="26" rx="13" fill="#FFFDF8" stroke="#2E2438" stroke-width="3.4" />
              <text x="298" y="214" text-anchor="middle" font-size="12.5" font-weight="800" fill="#2E2438" font-family="PingFang SC, Microsoft YaHei, sans-serif">校园手账</text>
            </g>
            <circle cx="82" cy="160" r="8" fill="#FFD469" stroke="#2E2438" stroke-width="3" />
            <circle cx="308" cy="176" r="6" fill="#FF7B67" stroke="#2E2438" stroke-width="2.8" />
            <path d="M322 92 l3.2 7.2 7.8 0.9 -5.8 5.4 1.4 7.8 -6.6 -3.6 -6.6 3.6 1.4 -7.8 -5.8 -5.4 7.8 -0.9z" fill="#B9A7FF" stroke="#2E2438" stroke-width="2.8" stroke-linejoin="round" />
            <path d="M56 68 l2.6 5.8 6.2 0.7 -4.6 4.3 1.1 6.2 -5.3 -2.9 -5.3 2.9 1.1 -6.2 -4.6 -4.3 6.2 -0.7z" fill="#A8D8F0" stroke="#2E2438" stroke-width="2.4" stroke-linejoin="round" />
          </svg>
        </div>
      </div>

      <ul class="auth-brand__chips" aria-label="平台特色">
        <li class="auth-chip"><Sparkles :size="13" aria-hidden="true" /> 自选条件扭蛋</li>
        <li class="auth-chip"><BookOpen :size="13" aria-hidden="true" /> 同校圈手账</li>
        <li class="auth-chip"><HeartHandshake :size="13" aria-hidden="true" /> 搭子打卡成就</li>
      </ul>
    </section>

    <section class="auth-panel">
      <div class="auth-card card">
        <header class="auth-card__head">
          <p class="eyebrow">{{ mode === 'register' ? '新同学 · 登记入校' : '欢迎回来 · 继续冒泡' }}</p>
          <h2 class="auth-card__title">{{ title }}</h2>
          <p v-if="subtitle" class="auth-card__sub">{{ subtitle }}</p>
        </header>
        <slot />
      </div>
      <p class="auth-page__foot">觅特meet · 校园同频，觅见搭子 · 星座与 MBTI 仅供趣味参考</p>
    </section>
  </div>
</template>
