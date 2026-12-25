<script setup lang="ts">
export type EmptyArtVariant =
  | 'capsule'
  | 'chat'
  | 'feed'
  | 'friends'
  | 'achievement'
  | 'bell'
  | 'search'
  | 'error'
  | 'lock'
  | 'planet';

withDefaults(
  defineProps<{
    variant?: EmptyArtVariant;
    width?: number;
  }>(),
  { variant: 'capsule', width: 168 },
);
</script>

<template>
  <svg
    class="empty-art"
    :width="width"
    :height="Math.round((width * 170) / 220)"
    viewBox="0 0 220 170"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
  >
    <!-- 背景柔色块 -->
    <circle cx="44" cy="102" r="34" fill="#FFE5DF" />
    <circle cx="178" cy="52" r="25" fill="#EFEAFF" />
    <circle cx="188" cy="128" r="14" fill="#DFF5F0" />
    <ellipse cx="110" cy="153" rx="66" ry="9" fill="rgba(46,36,56,0.1)" />

    <!-- 星星与漂浮泡泡 -->
    <path
      d="M30 44 l3.2 7.4 7.8 0.9 -5.6 5.2 1.4 7.8 -6.8 -3.7 -6.8 3.7 1.4 -7.8 -5.6 -5.2 7.8 -0.9 z"
      fill="#FFD469"
      stroke="#2E2438"
      stroke-width="2.2"
      stroke-linejoin="round"
    />
    <circle cx="166" cy="22" r="4.4" fill="#A8D8F0" stroke="#2E2438" stroke-width="2" />
    <circle cx="203" cy="92" r="3.2" fill="#FF7B67" stroke="#2E2438" stroke-width="1.8" />
    <circle cx="18" cy="70" r="2.6" fill="#5FC7B2" stroke="#2E2438" stroke-width="1.6" />

    <!-- 星球环（planet 变体） -->
    <g v-if="variant === 'planet'" transform="rotate(-16 110 100)">
      <ellipse cx="110" cy="102" rx="84" ry="24" stroke="#2E2438" stroke-width="3" fill="none" stroke-dasharray="1 0" />
      <ellipse cx="110" cy="102" rx="84" ry="24" stroke="#FFD469" stroke-width="7" fill="none" opacity="0.5" />
    </g>

    <!-- 扭蛋角色 -->
    <g transform="rotate(-7 110 98)">
      <rect x="96" y="40" width="28" height="18" rx="9" fill="#FFD469" stroke="#2E2438" stroke-width="3.2" />
      <circle cx="110" cy="98" r="46" fill="#FFFDF8" stroke="#2E2438" stroke-width="3.5" />
      <path
        d="M64 98 A46 46 0 0 1 156 98 Z"
        fill="#FF7B67"
        stroke="#2E2438"
        stroke-width="3.5"
        stroke-linejoin="round"
      />
      <path d="M69 98 H151" stroke="#2E2438" stroke-width="3" stroke-linecap="round" />
      <circle cx="82" cy="76" r="7" fill="#FF9382" />
      <circle cx="82" cy="76" r="7" stroke="#2E2438" stroke-width="2.4" />
      <path d="M86 67 a14 14 0 0 1 9 -8" stroke="#FFFDF8" stroke-width="3.6" stroke-linecap="round" opacity="0.75" />
      <!-- 表情 -->
      <template v-if="variant === 'error'">
        <path d="M92 100 l6 6 M98 100 l-6 6" stroke="#2E2438" stroke-width="3.4" stroke-linecap="round" />
        <path d="M122 100 l6 6 M128 100 l-6 6" stroke="#2E2438" stroke-width="3.4" stroke-linecap="round" />
        <path d="M100 120 q10 -8 20 0" stroke="#2E2438" stroke-width="3.2" stroke-linecap="round" fill="none" />
      </template>
      <template v-else-if="variant === 'search'">
        <circle cx="93" cy="102" r="5" fill="#2E2438" />
        <circle cx="127" cy="102" r="5" fill="#2E2438" />
        <circle cx="94.8" cy="100" r="1.7" fill="#FFFDF8" />
        <circle cx="128.8" cy="100" r="1.7" fill="#FFFDF8" />
        <path d="M101 117 q9 5 18 0" stroke="#2E2438" stroke-width="3.2" stroke-linecap="round" fill="none" />
      </template>
      <template v-else>
        <circle cx="92" cy="102" r="5" fill="#2E2438" />
        <circle cx="128" cy="102" r="5" fill="#2E2438" />
        <circle cx="93.8" cy="100" r="1.7" fill="#FFFDF8" />
        <circle cx="129.8" cy="100" r="1.7" fill="#FFFDF8" />
        <path d="M99 113 q11 9 22 0" stroke="#2E2438" stroke-width="3.2" stroke-linecap="round" fill="none" />
        <circle cx="82" cy="112" r="5.4" fill="#FFD0C7" />
        <circle cx="138" cy="112" r="5.4" fill="#FFD0C7" />
      </template>
    </g>

    <!-- 变体小道具 -->
    <g v-if="variant === 'chat'">
      <g transform="rotate(6 172 46)">
        <rect x="148" y="24" width="52" height="34" rx="14" fill="#FFFDF8" stroke="#2E2438" stroke-width="3" />
        <path d="M160 58 l-4 11 12 -8" fill="#FFFDF8" stroke="#2E2438" stroke-width="3" stroke-linejoin="round" />
        <circle cx="164" cy="41" r="3.2" fill="#2E2438" />
        <circle cx="174" cy="41" r="3.2" fill="#2E2438" />
        <circle cx="184" cy="41" r="3.2" fill="#2E2438" />
      </g>
    </g>
    <g v-else-if="variant === 'feed'">
      <g transform="rotate(7 164 44)">
        <rect x="140" y="18" width="56" height="48" rx="10" fill="#FFFDF8" stroke="#2E2438" stroke-width="3" />
        <rect x="150" y="30" width="36" height="5" rx="2.5" fill="#FFD469" stroke="#2E2438" stroke-width="1.6" />
        <rect x="150" y="41" width="26" height="4" rx="2" fill="#A8D8F0" stroke="#2E2438" stroke-width="1.4" />
        <rect x="150" y="50" width="18" height="4" rx="2" fill="#B9A7FF" stroke="#2E2438" stroke-width="1.4" />
      </g>
    </g>
    <g v-else-if="variant === 'friends'">
      <circle cx="172" cy="44" r="24" fill="#FFFDF8" stroke="#2E2438" stroke-width="3" />
      <path
        d="M172 57 c-12 -8 -14 -17 -8 -22 c4 -3 8 -2 8 2 c0 -4 4 -5 8 -2 c6 5 4 14 -8 22 z"
        fill="#FF7B67"
        stroke="#2E2438"
        stroke-width="2.8"
        stroke-linejoin="round"
      />
    </g>
    <g v-else-if="variant === 'achievement'">
      <circle cx="172" cy="44" r="24" fill="#FFFDF8" stroke="#2E2438" stroke-width="3" />
      <path
        d="M172 29 l4.6 9.8 10.8 1.3 -7.9 7.4 2 10.7 -9.5 -5.2 -9.5 5.2 2 -10.7 -7.9 -7.4 10.8 -1.3 z"
        fill="#FFD469"
        stroke="#2E2438"
        stroke-width="2.8"
        stroke-linejoin="round"
      />
    </g>
    <g v-else-if="variant === 'bell'">
      <circle cx="172" cy="44" r="24" fill="#FFFDF8" stroke="#2E2438" stroke-width="3" />
      <path
        d="M160 52 c3 -4 4 -8 4 -13 a8 8 0 0 1 16 0 c0 5 1 9 4 13 z"
        fill="#FFD469"
        stroke="#2E2438"
        stroke-width="2.8"
        stroke-linejoin="round"
      />
      <circle cx="172" cy="57" r="3.2" fill="#2E2438" />
    </g>
    <g v-else-if="variant === 'search'">
      <circle cx="174" cy="42" r="17" fill="#E7F5FC" stroke="#2E2438" stroke-width="3.2" />
      <path d="M186 55 l12 12" stroke="#2E2438" stroke-width="4.4" stroke-linecap="round" />
      <path d="M167 42 a8 8 0 0 1 8 -7" stroke="#FFFDF8" stroke-width="3" stroke-linecap="round" />
    </g>
    <g v-else-if="variant === 'error'">
      <g transform="rotate(-8 172 48)">
        <rect x="150" y="26" width="46" height="46" rx="16" fill="#FFFDF8" stroke="#2E2438" stroke-width="3" />
        <path d="M173 37 v16" stroke="#D9534F" stroke-width="4.6" stroke-linecap="round" />
        <circle cx="173" cy="61" r="3" fill="#D9534F" />
      </g>
    </g>
    <g v-else-if="variant === 'lock'">
      <circle cx="172" cy="46" r="24" fill="#FFFDF8" stroke="#2E2438" stroke-width="3" />
      <rect x="159" y="44" width="26" height="20" rx="7" fill="#FFD469" stroke="#2E2438" stroke-width="2.8" />
      <path d="M164 44 v-5 a8 8 0 0 1 16 0 v5" stroke="#2E2438" stroke-width="3" fill="none" stroke-linecap="round" />
      <circle cx="172" cy="53" r="2.8" fill="#2E2438" />
    </g>
    <g v-else>
      <path d="M170 22 l2.6 6 6.4 0.8 -4.6 4.2 1.2 6.4 -5.6 -3 -5.6 3 1.2 -6.4 -4.6 -4.2 6.4 -0.8 z" fill="#FFFDF8" stroke="#2E2438" stroke-width="2.4" stroke-linejoin="round" />
      <circle cx="192" cy="58" r="7" fill="#A8D8F0" stroke="#2E2438" stroke-width="2.4" />
      <circle cx="189.6" cy="55.6" r="2" fill="#FFFDF8" />
      <circle cx="140" cy="28" r="5" fill="#FF7B67" stroke="#2E2438" stroke-width="2.2" />
    </g>
  </svg>
</template>
