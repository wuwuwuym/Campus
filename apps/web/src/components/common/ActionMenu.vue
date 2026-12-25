<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import type { Component } from 'vue';
import { Ellipsis } from 'lucide-vue-next';

export interface ActionMenuItem {
  key: string;
  label: string;
  icon?: Component;
  danger?: boolean;
  disabled?: boolean;
}

const props = withDefaults(
  defineProps<{
    items: ActionMenuItem[];
    label?: string;
    menuLabel?: string;
    align?: 'left' | 'right';
    triggerClass?: string;
    triggerText?: string;
  }>(),
  {
    label: '更多操作',
    menuLabel: '操作菜单',
    align: 'right',
    triggerClass: 'btn btn--ghost btn--icon btn--sm',
    triggerText: '',
  },
);

const emit = defineEmits<{ (e: 'select', key: string): void }>();

const open = ref(false);
const rootRef = ref<HTMLElement | null>(null);

function close(): void {
  open.value = false;
}

function toggle(): void {
  open.value = !open.value;
}

function select(key: string, disabled?: boolean): void {
  if (disabled) return;
  close();
  emit('select', key);
}

function onDocumentPointer(event: Event): void {
  if (!open.value) return;
  const target = event.target as Node | null;
  if (rootRef.value && target && rootRef.value.contains(target)) return;
  close();
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!open.value) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
    const trigger = rootRef.value?.querySelector<HTMLElement>('[aria-haspopup="menu"]');
    trigger?.focus({ preventScroll: true });
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointer, true);
  document.addEventListener('keydown', onDocumentKeydown, true);
});

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointer, true);
  document.removeEventListener('keydown', onDocumentKeydown, true);
});
</script>

<template>
  <span ref="rootRef" class="menu-anchor">
    <button
      type="button"
      :class="triggerClass"
      :aria-label="label"
      aria-haspopup="menu"
      :aria-expanded="open"
      @click="toggle"
    >
      <slot>
        <Ellipsis :size="17" aria-hidden="true" />
        <span v-if="triggerText">{{ triggerText }}</span>
      </slot>
    </button>
    <div
      v-if="open"
      class="menu"
      :class="align === 'left' ? 'menu--left' : 'menu--right'"
      role="menu"
      :aria-label="menuLabel"
    >
      <button
        v-for="item in items"
        :key="item.key"
        type="button"
        class="menu__item"
        :class="{ 'menu__item--danger': item.danger }"
        role="menuitem"
        :disabled="item.disabled"
        @click="select(item.key, item.disabled)"
      >
        <component :is="item.icon" v-if="item.icon" :size="15" aria-hidden="true" />
        <span>{{ item.label }}</span>
      </button>
    </div>
  </span>
</template>
