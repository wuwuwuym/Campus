<script setup lang="ts">
import SkeletonBlock from '@/components/common/SkeletonBlock.vue';

/** 信息流首屏 / 切换范围时的骨架卡 */
withDefaults(defineProps<{ count?: number }>(), { count: 3 });
</script>

<template>
  <div class="feed-skeleton" role="status" aria-live="polite">
    <span class="sr-only">正在加载动态…</span>
    <div v-for="n in count" :key="n" class="card post-card post-card--skeleton" aria-hidden="true">
      <div class="post-card__head">
        <SkeletonBlock circle width="42px" height="42px" />
        <div class="feed-skeleton__author">
          <SkeletonBlock width="120px" height="14px" />
          <SkeletonBlock width="180px" height="11px" />
        </div>
      </div>
      <div class="feed-skeleton__body">
        <SkeletonBlock width="100%" height="14px" />
        <SkeletonBlock width="86%" height="14px" />
        <SkeletonBlock width="62%" height="14px" />
      </div>
      <SkeletonBlock width="100%" height="160px" radius="16px" />
      <div class="feed-skeleton__actions">
        <SkeletonBlock width="58px" height="26px" radius="999px" />
        <SkeletonBlock width="58px" height="26px" radius="999px" />
        <SkeletonBlock width="58px" height="26px" radius="999px" />
      </div>
    </div>
  </div>
</template>
