<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { ArrowRight, ArrowUp, Sparkles } from 'lucide-vue-next';
import BrandWordmark from '@/components/brand/BrandWordmark.vue';
import { useReducedMotion } from '@/composables/useReducedMotion';

const prefersReduced = useReducedMotion();
const year = 2026;

function scrollToTop(): void {
  if (typeof window === 'undefined') return;
  try {
    window.scrollTo({ top: 0, left: 0, behavior: prefersReduced.value ? 'auto' : 'smooth' });
  } catch {
    // jsdom / 旧环境可能未实现 scrollTo；不影响主体功能
  }
}
</script>

<template>
  <section class="lp-final" aria-labelledby="lp-final-title">
    <div class="lp-wrap">
      <div class="lp-final__card" data-lp-reveal>
        <div class="lp-final__deco" aria-hidden="true">
          <span class="lp-final__bubble lp-final__bubble--1 hand">同频</span>
          <span class="lp-final__bubble lp-final__bubble--2 hand">好运</span>
          <span class="lp-final__bubble lp-final__bubble--3 hand">冒泡</span>
          <span class="lp-final__bubble lp-final__bubble--4 hand">搭子</span>
          <span class="lp-final__bubble lp-final__bubble--5 hand">慢一点</span>
          <span class="lp-final__star lp-final__star--1">✦</span>
          <span class="lp-final__star lp-final__star--2">✦</span>
        </div>

        <p class="lp-eyebrow lp-eyebrow--center">
          <Sparkles :size="13" aria-hidden="true" />
          现在就出发
        </p>
        <h2 id="lp-final-title" class="lp-final__title">
          校园很大，<br />先认识一个<span class="lp-mark-underline">同频</span>的人吧。
        </h2>
        <p class="lp-final__desc">带上你的白名单学号，来扭第一颗缘分蛋。</p>
        <div class="lp-final__friends" aria-hidden="true">
          <span class="lp-final__friends-imgs">
            <img :src="'/landing/avatar-lin.png'" alt="" width="28" height="28" loading="lazy" />
            <img :src="'/landing/avatar-jiang.png'" alt="" width="28" height="28" loading="lazy" />
            <img :src="'/landing/avatar-shen.png'" alt="" width="28" height="28" loading="lazy" />
            <span>+29</span>
          </span>
          <span class="lp-final__friends-text hand">林见夏、江予辰、沈星晚…和 29 位演示同学，在手账里等你</span>
        </div>
        <div class="lp-final__actions">
          <RouterLink to="/register" class="lp-cta lp-cta--primary lp-cta--lg">
            注册加入觅特
            <ArrowRight class="lp-cta__arrow" :size="17" aria-hidden="true" />
          </RouterLink>
          <RouterLink to="/login" class="lp-cta lp-cta--ghost lp-cta--lg">我已有账号</RouterLink>
        </div>
        <p class="lp-final__note hand" aria-hidden="true">记得带上白名单学号，再来扭一颗～</p>
      </div>
    </div>
  </section>

  <footer class="lp-footer" aria-label="页脚">
    <div class="lp-wrap lp-footer__grid">
      <div class="lp-footer__brand">
        <RouterLink to="/" class="lp-footer__logo" aria-label="返回觅特meet首页">
          <BrandWordmark size="md" tone="ink" tagline />
        </RouterLink>
        <p class="lp-footer__blurb">
          为校园里的每一次相遇，留一点手账式的浪漫。<br />
          选好同频信号，扭一颗缘分蛋，从一句「你好」开始。
        </p>
      </div>

      <nav class="lp-footer__col" aria-label="探索">
        <h2 class="lp-footer__h">探索</h2>
        <a href="#features">核心功能</a>
        <a href="#showcase">手账内页</a>
        <a href="#how">怎么玩</a>
        <a href="#notes">手账摘录</a>
        <RouterLink to="/login">登录</RouterLink>
        <RouterLink to="/register">注册</RouterLink>
      </nav>

      <div class="lp-footer__col">
        <h2 class="lp-footer__h">关于</h2>
        <p>觅特meet · 校园交友平台</p>
        <p class="lp-footer__muted">校园同频，觅见搭子</p>
        <p class="lp-footer__muted">4 所虚构校园 · 32 位演示同学</p>
        <RouterLink to="/admin/login" class="lp-footer__admin">管理后台</RouterLink>
      </div>
    </div>

    <div class="lp-wrap lp-footer__bottom">
      <p>© {{ year }} 觅特meet · 校园同频，觅见搭子</p>
      <p class="lp-footer__disclaimer">课程 / 毕设演示项目 · 数据为虚构演示，非真实校园认证</p>
      <button type="button" class="lp-footer__top" aria-label="回到顶部" @click="scrollToTop">
        <ArrowUp :size="14" aria-hidden="true" /> 回到顶部
      </button>
    </div>
  </footer>
</template>