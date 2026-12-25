<script setup lang="ts">
import { computed } from 'vue';
import BrandMark from './BrandMark.vue';

const props = withDefaults(
  defineProps<{
    size?: 'sm' | 'md' | 'lg';
    tone?: 'ink' | 'light';
    tagline?: boolean;
  }>(),
  { size: 'md', tone: 'ink', tagline: false },
);

const markSize = computed(() => (props.size === 'sm' ? 28 : props.size === 'lg' ? 52 : 38));
</script>

<template>
  <span class="brand-wordmark" :class="[`brand-wordmark--${size}`, `brand-wordmark--${tone}`]">
    <BrandMark :size="markSize" decorative />
    <span class="brand-wordmark__text">
      <span class="brand-wordmark__name">
        <span class="brand-wordmark__cn">觅特</span><span class="brand-wordmark__en">meet</span>
      </span>
      <span v-if="tagline" class="brand-wordmark__tag">校园同频，觅见搭子</span>
    </span>
  </span>
</template>
