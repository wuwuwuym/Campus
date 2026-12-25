<script setup lang="ts">
withDefaults(
  defineProps<{
    width?: string;
    height?: string;
    radius?: string;
    circle?: boolean;
  }>(),
  { width: '100%', height: '14px', radius: undefined, circle: false },
);
</script>

<template>
  <div
    class="skeleton"
    :class="{ 'skeleton--circle': circle }"
    :style="{ width, height, borderRadius: circle ? '50%' : radius }"
    aria-hidden="true"
  />
</template>
