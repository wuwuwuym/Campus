<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { Bubbles } from 'lucide-vue-next';
import { useReducedMotion } from '@/composables/useReducedMotion';

interface Bubble {
  id: number;
  text: string;
  ox: number;
  oy: number;
  size: number;
  dx: number;
  dy: number;
  dur: number;
  delay: number;
  static: boolean;
}

interface PopRing {
  id: number;
  ox: number;
  oy: number;
  size: number;
}

const DEFAULT_SENTENCES = [
  '同频', '好运', '搭子', '冒泡', '心动', '慢一点',
  '遇见', '合拍', '咕嘟', '刚好', '开心', '加油',
] as const;

const props = withDefaults(
  defineProps<{
    /** 显式覆盖减少动态偏好（测试用） */
    reducedMotion?: boolean;
    sentences?: readonly string[];
    title?: string;
    hint?: string;
    max?: number;
    cooldownMs?: number;
  }>(),
  {
    reducedMotion: undefined,
    sentences: () => ['同频', '好运', '搭子', '冒泡', '心动', '慢一点', '遇见', '合拍', '咕嘟', '刚好', '开心', '加油'],
    title: '泡泡机',
    hint: '点一下吹出 6–8 个泡泡，点泡泡还能戳破',
    max: 24,
    cooldownMs: 500,
  },
);

const prefersReduced = useReducedMotion();
const isReduced = computed(() => props.reducedMotion ?? prefersReduced.value);

const bubbles = ref<Bubble[]>([]);
const rings = ref<PopRing[]>([]);
const bubbleTimers = new Map<number, ReturnType<typeof setTimeout>>();
const ringTimers = new Map<number, ReturnType<typeof setTimeout>>();
let bubbleSeq = 0;
let ringSeq = 0;
let lastBlowAt: number | null = null;

function bubbleStyle(bubble: Bubble): Record<string, string> {
  return {
    '--ox': bubble.ox + '%',
    '--oy': bubble.oy + 'px',
    '--size': bubble.size + 'px',
    '--dx': bubble.dx + 'px',
    '--dy': bubble.dy + 'px',
    '--dur': bubble.dur + 'ms',
    '--delay': bubble.delay + 'ms',
  };
}

function ringStyle(ring: PopRing): Record<string, string> {
  return {
    '--ox': ring.ox + '%',
    '--oy': ring.oy + 'px',
    '--size': ring.size + 'px',
  };
}

function removeBubble(id: number): void {
  const timer = bubbleTimers.get(id);
  if (timer) {
    clearTimeout(timer);
    bubbleTimers.delete(id);
  }
  bubbles.value = bubbles.value.filter((bubble) => bubble.id !== id);
}

function removeRing(id: number): void {
  const timer = ringTimers.get(id);
  if (timer) {
    clearTimeout(timer);
    ringTimers.delete(id);
  }
  rings.value = rings.value.filter((ring) => ring.id !== id);
}

/** 点击泡泡机：冷却 500ms、每次吹 6–8 个、同时最多 24 个；不调用后端。 */
function blow(): void {
  const now = Date.now();
  if (lastBlowAt !== null && now - lastBlowAt < props.cooldownMs) return;
  const cap = Math.max(0, props.max);
  const space = cap - bubbles.value.length;
  if (space <= 0) return;
  lastBlowAt = now;

  const pool = props.sentences && props.sentences.length > 0 ? props.sentences : DEFAULT_SENTENCES;
  const wanted = 6 + Math.floor(Math.random() * 3); // 6–8
  const count = Math.min(wanted, space);
  const reduced = isReduced.value;
  const next: Bubble[] = [];
  const createdIds: number[] = [];

  for (let i = 0; i < count; i += 1) {
    const id = ++bubbleSeq;
    const spread = count > 1 ? i / (count - 1) : 0.5;
    const ox = -42 + spread * 84 + (Math.random() * 8 - 4);
    const oy = 4 + Math.random() * 46;
    const size = 36 + Math.round(Math.random() * 9);
    const dx = -26 + Math.random() * 52;
    const dy = 56 + Math.random() * 34;
    const dur = 3300 + Math.round(Math.random() * 1100);
    const delay = i * 55;
    const text = pool[Math.floor(Math.random() * pool.length)] ?? '同频';
    next.push({
      id,
      text,
      ox: Math.max(-44, Math.min(44, Math.round(ox))),
      oy: Math.round(oy),
      size,
      dx: Math.round(dx),
      dy: Math.round(dy),
      dur,
      delay,
      static: reduced,
    });
    createdIds.push(id);
  }

  bubbles.value = [...bubbles.value, ...next];
  for (const bubble of next) {
    const timer = setTimeout(() => {
      bubbleTimers.delete(bubble.id);
      bubbles.value = bubbles.value.filter((item) => item.id !== bubble.id);
    }, bubble.dur + bubble.delay + 120);
    bubbleTimers.set(bubble.id, timer);
  }
}

/** 戳破单个泡泡：立即移除并冒一个小圆环（减少动态时无圆环）。 */
function pop(id: number): void {
  const target = bubbles.value.find((bubble) => bubble.id === id);
  if (!target) return;
  removeBubble(id);
  if (isReduced.value) return;
  const ringId = ++ringSeq;
  rings.value = [...rings.value, { id: ringId, ox: target.ox, oy: target.oy, size: target.size }];
  const timer = setTimeout(() => {
    ringTimers.delete(ringId);
    rings.value = rings.value.filter((ring) => ring.id !== ringId);
  }, 300);
  ringTimers.set(ringId, timer);
}

onBeforeUnmount(() => {
  for (const timer of bubbleTimers.values()) clearTimeout(timer);
  for (const timer of ringTimers.values()) clearTimeout(timer);
  bubbleTimers.clear();
  ringTimers.clear();
});
</script>

<template>
  <div class="bubble-machine" :class="{ 'reduce-motion': isReduced }">
    <div class="bubble-machine__sky">
      <span class="bubble-machine__label">{{ title }}</span>
      <button
        v-for="bubble in bubbles"
        :key="bubble.id"
        type="button"
        class="bubble-machine__bubble"
        :class="{ 'bubble-machine__bubble--static': bubble.static }"
        :style="bubbleStyle(bubble)"
        :aria-label="`戳破泡泡「${bubble.text}」`"
        @click="pop(bubble.id)"
      >
        {{ bubble.text }}
      </button>
      <span
        v-for="ring in rings"
        :key="`ring-${ring.id}`"
        class="bubble-machine__pop"
        :style="ringStyle(ring)"
        aria-hidden="true"
      />
    </div>
    <div class="bubble-machine__controls">
      <span class="bubble-machine__hint">{{ hint }}</span>
      <button type="button" class="bubble-machine__btn" aria-label="吹泡泡" @click="blow">
        <Bubbles :size="16" aria-hidden="true" />
        <span>吹泡泡</span>
      </button>
    </div>
  </div>
</template>
