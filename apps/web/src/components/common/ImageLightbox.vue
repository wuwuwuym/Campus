<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-vue-next';
import { isTopOverlay, popOverlay, pushOverlay } from '@/composables/overlay';

export interface LightboxImage {
  url: string;
  alt?: string;
}

const props = withDefaults(
  defineProps<{
    open: boolean;
    images: LightboxImage[];
    index?: number;
    label?: string;
  }>(),
  { index: 0, label: '图片预览' },
);

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'update:index', value: number): void;
}>();

const rootRef = ref<HTMLElement | null>(null);
const current = ref(0);
const failed = ref(false);
let overlayId: symbol | null = null;

const safeImages = computed(() => (props.images ?? []).filter((img) => Boolean(img && img.url)));
const total = computed(() => safeImages.value.length);
const active = computed(() => safeImages.value[current.value] ?? null);
const hasMultiple = computed(() => total.value > 1);

function clampIndex(value: number): number {
  if (total.value === 0) return 0;
  return Math.min(total.value - 1, Math.max(0, value));
}

function close(): void {
  emit('update:open', false);
}

function go(delta: number): void {
  if (!hasMultiple.value) return;
  current.value = (current.value + delta + total.value) % total.value;
  failed.value = false;
  emit('update:index', current.value);
}

function goTo(value: number): void {
  current.value = clampIndex(value);
  failed.value = false;
}

function onKeydown(event: KeyboardEvent): void {
  if (!props.open || !overlayId || !isTopOverlay(overlayId)) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    close();
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    go(-1);
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    go(1);
  }
}

function attach(): void {
  if (overlayId) return;
  overlayId = Symbol('lightbox');
  pushOverlay(overlayId);
  document.addEventListener('keydown', onKeydown, true);
  void nextTick(() => {
    const root = rootRef.value;
    root?.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
  });
}

function detach(): void {
  if (!overlayId) return;
  document.removeEventListener('keydown', onKeydown, true);
  popOverlay(overlayId);
  overlayId = null;
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      current.value = clampIndex(props.index);
      failed.value = false;
      attach();
    } else {
      detach();
    }
  },
  { immediate: true },
);

watch(
  () => props.index,
  (value) => {
    if (props.open) goTo(value);
  },
);

watch(
  () => props.images,
  () => {
    if (props.open) current.value = clampIndex(current.value);
  },
);

onBeforeUnmount(() => detach());
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && active"
      ref="rootRef"
      class="lightbox"
      role="dialog"
      aria-modal="true"
      :aria-label="label"
      @click.self="close"
    >
      <button type="button" class="lightbox__close" aria-label="关闭图片预览" data-autofocus @click="close">
        <X :size="20" aria-hidden="true" />
      </button>
      <template v-if="hasMultiple">
        <button type="button" class="lightbox__nav lightbox__nav--prev" aria-label="上一张图片" @click="go(-1)">
          <ChevronLeft :size="22" aria-hidden="true" />
        </button>
        <button type="button" class="lightbox__nav lightbox__nav--next" aria-label="下一张图片" @click="go(1)">
          <ChevronRight :size="22" aria-hidden="true" />
        </button>
      </template>
      <div v-if="failed" class="lightbox__fallback" role="status">
        <ImageOff :size="36" aria-hidden="true" />
        <span>图片加载失败，可能已被移除</span>
      </div>
      <img
        v-else
        :key="active.url"
        class="lightbox__img"
        :src="active.url"
        :alt="active.alt || `图片预览 ${current + 1} / ${total}`"
        @error="failed = true"
      />
      <div v-if="hasMultiple" class="lightbox__caption">{{ current + 1 }} / {{ total }}</div>
    </div>
  </Teleport>
</template>
