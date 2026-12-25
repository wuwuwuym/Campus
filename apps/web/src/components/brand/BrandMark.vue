<script setup lang="ts">
withDefaults(
  defineProps<{
    size?: number;
    decorative?: boolean;
  }>(),
  { size: 40, decorative: false },
);
</script>

<template>
  <svg
    class="brand-mark"
    :width="size"
    :height="size"
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    :role="decorative ? undefined : 'img'"
    :aria-label="decorative ? undefined : '觅特meet 品牌标记'"
    :aria-hidden="decorative ? 'true' : undefined"
    focusable="false"
  >
    <rect x="3" y="3" width="58" height="58" rx="19" fill="#FFF3D6" stroke="#2E2438" stroke-width="3" />
    <g transform="rotate(-14 32 34)">
      <rect x="13" y="18" width="38" height="30" rx="15" fill="#FFFDF8" stroke="#2E2438" stroke-width="3" />
      <path d="M28 18 H36 A15 15 0 0 1 51 33 H13 A15 15 0 0 1 28 18 Z" fill="#FF7B67" stroke="#2E2438" stroke-width="3" stroke-linejoin="round" />
      <path d="M14.5 33 H49.5" stroke="#2E2438" stroke-width="2.6" stroke-linecap="round" />
      <circle cx="32" cy="33" r="5" fill="#FFD469" stroke="#2E2438" stroke-width="2.6" />
      <circle cx="30.4" cy="31.4" r="1.6" fill="#FFFDF8" />
    </g>
    <circle cx="50" cy="14" r="5.6" fill="#5FC7B2" stroke="#2E2438" stroke-width="2.6" />
    <circle cx="48.3" cy="12.4" r="1.6" fill="#FFFDF8" />
    <circle cx="14.5" cy="50" r="4.4" fill="#A8D8F0" stroke="#2E2438" stroke-width="2.4" />
    <circle cx="53" cy="49" r="2.6" fill="#B9A7FF" stroke="#2E2438" stroke-width="1.8" />
  </svg>
</template>
