<script setup lang="ts">
withDefaults(
  defineProps<{
    tone?: 'default' | 'coral' | 'mint' | 'butter' | 'lilac' | 'bubble';
    tilt?: 'l' | 'r' | null;
  }>(),
  { tone: 'default', tilt: null },
);
</script>

<template>
  <span
    class="sticker"
    :class="[tone !== 'default' ? `sticker--${tone}` : '', tilt === 'l' ? 'sticker--tilt-l' : tilt === 'r' ? 'sticker--tilt-r' : '']"
  >
    <slot />
  </span>
</template>
