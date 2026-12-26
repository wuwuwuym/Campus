<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import BrandWordmark from '@/components/brand/BrandWordmark.vue';

const NAV_LINKS = [
  { id: 'features', label: '核心功能' },
  { id: 'showcase', label: '手账内页' },
  { id: 'how', label: '怎么玩' },
] as const;

const scrolled = ref(false);
const progress = ref(0);
const activeSection = ref<string | null>(null);

let rafId: number | null = null;
let observer: IntersectionObserver | null = null;

function measure(): void {
  if (typeof window === 'undefined') return;
  const doc = document.documentElement;
  const top = window.scrollY || doc.scrollTop || 0;
  const max = Math.max(1, doc.scrollHeight - window.innerHeight);
  progress.value = Math.min(1, Math.max(0, top / max));
  scrolled.value = top > 16;
}

function onScroll(): void {
  if (rafId !== null) return;
  rafId = window.requestAnimationFrame(() => {
    rafId = null;
    measure();
  });
}

function setupSpy(): void {
  if (!('IntersectionObserver' in window)) return;
  const targets = NAV_LINKS.map((link) => document.getElementById(link.id)).filter(
    (el): el is HTMLElement => el !== null,
  );
  if (targets.length === 0) return;
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const id = entry.target.id;
        if (entry.isIntersecting) {
          activeSection.value = id;
        } else if (activeSection.value === id) {
          activeSection.value = null;
        }
      }
    },
    { rootMargin: '-38% 0px -52% 0px', threshold: 0 },
  );
  targets.forEach((target) => observer?.observe(target));
}

onMounted(() => {
  measure();
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  setupSpy();
});

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll);
  window.removeEventListener('resize', onScroll);
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
  observer?.disconnect();
  observer = null;
});
</script>

<template>
  <header class="lp-nav" :class="{ 'is-scrolled': scrolled }">
    <div class="lp-nav__inner">
      <RouterLink to="/" class="lp-nav__brand" aria-label="觅特meet 首页">
        <BrandWordmark size="md" tone="ink" />
        <span class="lp-nav__home-tag hand" aria-hidden="true">校园同频手账</span>
      </RouterLink>

      <nav class="lp-nav__links" aria-label="页面导航">
        <a
          v-for="link in NAV_LINKS"
          :key="link.id"
          :href="'#' + link.id"
          class="lp-nav__link"
          :class="{ 'is-active': activeSection === link.id }"
          :aria-current="activeSection === link.id ? 'location' : undefined"
        >
          {{ link.label }}
        </a>
      </nav>

      <div class="lp-nav__auth">
        <RouterLink to="/login" class="lp-nav__login">登录</RouterLink>
        <RouterLink to="/register" class="lp-nav__register">注册</RouterLink>
      </div>
    </div>
    <span class="lp-nav__progress" aria-hidden="true" :style="{ transform: 'scaleX(' + progress + ')' }"></span>
  </header>
</template>
