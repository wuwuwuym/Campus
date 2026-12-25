<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const props = withDefaults(
  defineProps<{
    count?: number;
    fixed?: boolean;
    behind?: boolean;
  }>(),
  { count: 10, fixed: false, behind: false },
);

const TONES = ['coral', 'mint', 'butter', 'lilac', 'bubble'] as const;

function pseudo(index: number, salt: number): number {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

const bubbles = computed(() =>
  Array.from({ length: Math.max(0, Math.min(24, props.count)) }, (_, index) => {
    const left = Math.round(3 + pseudo(index, 1) * 92);
    const size = Math.round(22 + pseudo(index, 2) * 48);
    const dur = (17 + pseudo(index, 3) * 15).toFixed(1);
    const delay = (-pseudo(index, 4) * 24).toFixed(1);
    const sway = Math.round((pseudo(index, 5) * 2 - 1) * 44);
    const alpha = (0.24 + pseudo(index, 6) * 0.32).toFixed(2);
    const tone = TONES[index % TONES.length];
    return {
      key: index,
      tone,
      style: {
        '--left': left + '%',
        '--size': size + 'px',
        '--dur': dur + 's',
        '--delay': delay + 's',
        '--sway': sway + 'px',
        '--bubble-alpha': alpha,
      } as Record<string, string>,
    };
  }),
);

const paused = ref(false);

function onVisibility(): void {
  paused.value = typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

onMounted(() => {
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
    onVisibility();
  }
});

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
});
</script>

<template>
  <div
    class="bubble-field"
    :class="{ 'bubble-field--fixed': fixed, 'bubble-field--behind': behind, 'is-paused': paused }"
    aria-hidden="true"
  >
    <span
      v-for="bubble in bubbles"
      :key="bubble.key"
      class="ambient-bubble"
      :class="`ambient-bubble--${bubble.tone}`"
      :style="bubble.style"
    />
  </div>
</template>
