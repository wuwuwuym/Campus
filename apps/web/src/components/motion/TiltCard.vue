<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { useReducedMotion } from '@/composables/useReducedMotion';

const props = withDefaults(
  defineProps<{
    maxTilt?: number;
    glare?: boolean;
    disabled?: boolean;
    /** 显式覆盖减少动态偏好（测试 / 特殊场景） */
    reducedMotion?: boolean;
  }>(),
  { maxTilt: 6, glare: true, disabled: false, reducedMotion: undefined },
);

const rootRef = ref<HTMLElement | null>(null);
const tilting = ref(false);
const prefersReduced = useReducedMotion();
const isReduced = computed(() => props.reducedMotion ?? prefersReduced.value);

function reset(): void {
  const el = rootRef.value;
  tilting.value = false;
  if (!el) return;
  el.style.setProperty('--tilt-x', '0deg');
  el.style.setProperty('--tilt-y', '0deg');
  el.style.setProperty('--glare-o', '0');
}

function onMove(event: PointerEvent): void {
  if (props.disabled || isReduced.value) return;
  if (event.pointerType && event.pointerType !== 'mouse') return;
  const el = rootRef.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const fx = (event.clientX - rect.left) / rect.width;
  const fy = (event.clientY - rect.top) / rect.height;
  const x = Math.max(0, Math.min(1, fx));
  const y = Math.max(0, Math.min(1, fy));
  const rotateY = (x - 0.5) * 2 * props.maxTilt;
  const rotateX = -(y - 0.5) * 2 * props.maxTilt;
  tilting.value = true;
  el.style.setProperty('--tilt-x', rotateX.toFixed(2) + 'deg');
  el.style.setProperty('--tilt-y', rotateY.toFixed(2) + 'deg');
  el.style.setProperty('--glare-x', (x * 100).toFixed(1) + '%');
  el.style.setProperty('--glare-y', (y * 100).toFixed(1) + '%');
  el.style.setProperty('--glare-o', '0.9');
}

onBeforeUnmount(() => reset());
</script>

<template>
  <div
    ref="rootRef"
    class="tilt-card"
    :class="{ 'is-tilting': tilting, 'is-tilt-disabled': disabled || isReduced }"
    @pointermove="onMove"
    @pointerleave="reset"
    @pointercancel="reset"
  >
    <slot />
    <span v-if="glare && !disabled && !isReduced" class="tilt-glare" aria-hidden="true"></span>
  </div>
</template>
