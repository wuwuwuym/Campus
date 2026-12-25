<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';
import { X } from 'lucide-vue-next';
import {
  focusInto,
  getFocusable,
  isTopOverlay,
  popOverlay,
  pushOverlay,
} from '@/composables/overlay';

const props = withDefaults(
  defineProps<{
    open: boolean;
    title?: string;
    subtitle?: string;
    size?: 'sm' | 'md' | 'lg' | 'xl';
    /** 无纸面卡片（自定义浮层内容，如解锁庆祝层） */
    plain?: boolean;
    /** 卡片无内边距（图片 / 列表型弹层） */
    flush?: boolean;
    /** 禁止 ESC / 点击遮罩 / 关闭按钮（危险操作进行中） */
    persistent?: boolean;
    hideClose?: boolean;
    hideHeader?: boolean;
    closeOnBackdrop?: boolean;
    backdropClass?: string;
    ariaLabel?: string;
  }>(),
  {
    title: '',
    subtitle: '',
    size: 'md',
    plain: false,
    flush: false,
    persistent: false,
    hideClose: false,
    hideHeader: false,
    closeOnBackdrop: true,
    backdropClass: '',
    ariaLabel: undefined,
  },
);

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'close'): void;
  (e: 'opened'): void;
}>();

const titleId = useId();
const wrapRef = ref<HTMLElement | null>(null);
let overlayId: symbol | null = null;

function requestClose(): void {
  if (props.persistent) return;
  emit('update:open', false);
  emit('close');
}

function onBackdrop(event: MouseEvent): void {
  if (props.persistent || !props.closeOnBackdrop) return;
  if (event.target === event.currentTarget) requestClose();
}

function onKeydown(event: KeyboardEvent): void {
  if (!props.open || !overlayId || !isTopOverlay(overlayId)) return;
  if (event.key === 'Escape') {
    if (props.persistent) return;
    event.preventDefault();
    event.stopPropagation();
    requestClose();
    return;
  }
  if (event.key === 'Tab') {
    const container = wrapRef.value;
    if (!container) return;
    const focusable = getFocusable(container);
    if (focusable.length === 0) {
      event.preventDefault();
      container.focus({ preventScroll: true });
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement as HTMLElement | null;
    const inside = Boolean(active && container.contains(active));
    if (event.shiftKey) {
      if (!inside || active === first) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      }
    } else if (!inside || active === last) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    }
  }
}

function attach(): void {
  if (overlayId) return;
  overlayId = Symbol('modal');
  pushOverlay(overlayId);
  document.addEventListener('keydown', onKeydown, true);
  void nextTick(() => {
    focusInto(wrapRef.value);
    emit('opened');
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
    if (open) attach();
    else detach();
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  detach();
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="modal-backdrop"
      :class="[backdropClass, { 'modal-backdrop--center': plain }]"
      @mousedown="onBackdrop"
    >
      <div
        ref="wrapRef"
        class="modal-wrap"
        :class="[`modal-wrap--${size}`, { 'modal-wrap--plain': plain }]"
        role="dialog"
        aria-modal="true"
        :aria-label="!title ? (ariaLabel ?? '弹层') : undefined"
        :aria-labelledby="title ? titleId : undefined"
        tabindex="-1"
      >
        <div class="modal" :class="{ 'modal--plain': plain, 'modal--flush': flush }">
          <header v-if="!hideHeader" class="modal__head">
            <div class="modal__head-text">
              <h2 :id="titleId" class="modal__title">
                <slot name="title">{{ title }}</slot>
              </h2>
              <p v-if="subtitle || $slots.subtitle" class="modal__sub">
                <slot name="subtitle">{{ subtitle }}</slot>
              </p>
            </div>
            <button
              v-if="!hideClose"
              type="button"
              class="modal__close"
              aria-label="关闭弹层"
              @click="requestClose"
            >
              <X :size="18" aria-hidden="true" />
            </button>
          </header>
          <slot />
        </div>
      </div>
    </div>
  </Teleport>
</template>
