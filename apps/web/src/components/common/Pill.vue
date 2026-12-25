<script setup lang="ts">
withDefaults(
  defineProps<{
    tone?: 'default' | 'coral' | 'mint' | 'butter' | 'lilac' | 'bubble' | 'ink' | 'ghost' | 'danger' | 'success';
    size?: 'md' | 'sm';
  }>(),
  { tone: 'default', size: 'md' },
);
</script>

<template>
  <span
    class="pill"
    :class="[tone !== 'default' ? `pill--${tone}` : '', size === 'sm' ? 'pill--sm' : '']"
  >
    <slot />
  </span>
</template>
