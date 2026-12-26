<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useReducedMotion } from '@/composables/useReducedMotion';
import LandingNav from '@/components/landing/LandingNav.vue';
import LandingHero from '@/components/landing/LandingHero.vue';
import LandingMarquee from '@/components/landing/LandingMarquee.vue';
import LandingFeatures from '@/components/landing/LandingFeatures.vue';
import LandingShowcase from '@/components/landing/LandingShowcase.vue';
import LandingSteps from '@/components/landing/LandingSteps.vue';
import LandingNotes from '@/components/landing/LandingNotes.vue';
import LandingFooter from '@/components/landing/LandingFooter.vue';

const REVEAL_FALLBACK_MS = 1200;

const rootEl = ref<HTMLElement | null>(null);
const prefersReduced = useReducedMotion();

let observer: IntersectionObserver | null = null;
let fallbackTimer: number | null = null;
let cleanupReveal: (() => void) | null = null;

/**
 * 滚动入场渐进增强：
 * - 默认内容可见；仅在 JS 成功挂载、非减少动态、支持 IO 时才加待入场类
 * - 元素进入视口后移除等待类并加揭示类（CSS 过渡）
 * - IO 从未回调（异常/不支持/测试环境）时 1.2s 兜底全部显示
 */
function setupReveal(): void {
  const root = rootEl.value;
  if (!root || typeof window === 'undefined') return;
  if (prefersReduced.value || !('IntersectionObserver' in window)) return;
  const nodes = Array.from(root.querySelectorAll<HTMLElement>('[data-lp-reveal]'));
  if (nodes.length === 0) return;

  nodes.forEach((node) => node.classList.add('lp-reveal--wait'));
  let sawCallback = false;

  const reveal = (node: HTMLElement): void => {
    node.classList.remove('lp-reveal--wait');
    node.classList.add('lp-reveal--in');
    observer?.unobserve(node);
  };

  observer = new IntersectionObserver(
    (entries) => {
      sawCallback = true;
      for (const entry of entries) {
        if (entry.isIntersecting) reveal(entry.target as HTMLElement);
      }
    },
    { rootMargin: '0px 0px -7% 0px', threshold: 0.08 },
  );
  nodes.forEach((node) => observer?.observe(node));

  fallbackTimer = window.setTimeout(() => {
    fallbackTimer = null;
    if (sawCallback) return;
    nodes.forEach((node) => {
      node.classList.remove('lp-reveal--wait');
      node.classList.add('lp-reveal--in');
    });
    observer?.disconnect();
    observer = null;
  }, REVEAL_FALLBACK_MS);

  cleanupReveal = () => {
    nodes.forEach((node) => node.classList.remove('lp-reveal--wait'));
    observer?.disconnect();
    observer = null;
  };
}

onMounted(() => {
  document.documentElement.classList.add('lp-scroll-smooth');
  setupReveal();
});

onBeforeUnmount(() => {
  document.documentElement.classList.remove('lp-scroll-smooth');
  if (fallbackTimer !== null) {
    window.clearTimeout(fallbackTimer);
    fallbackTimer = null;
  }
  cleanupReveal?.();
  cleanupReveal = null;
});
</script>

<template>
  <div ref="rootEl" class="lp-root">
    <a class="skip-link" href="#main-content">跳到主要内容</a>
    <LandingNav />
    <main id="main-content" class="lp-main" tabindex="-1">
      <LandingHero />
      <LandingMarquee />
      <LandingFeatures />
      <LandingShowcase />
      <LandingSteps />
      <LandingNotes />
      <LandingFooter />
    </main>
  </div>
</template>
