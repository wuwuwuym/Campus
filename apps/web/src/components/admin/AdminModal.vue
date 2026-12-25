<script setup lang="ts">
import { X } from 'lucide-vue-next';
import { NModal } from 'naive-ui';

/**
 * 管理后台弹窗：NModal 负责 Portal / 焦点圈定 / ESC / 遮罩关闭 / 滚动锁定；
 * 面板本身使用品牌纸面卡片样式（admin.css：.admin-modal__panel）。
 * NModal 会把 role / aria-* / class 合并到默认插槽的根元素上，因此面板即 dialog。
 * 关闭按钮在 DOM 中置于表单之后（视觉上绝对定位到右上角），使 autoFocus 落在第一个输入控件；
 * 弹窗打开时由 NModal 的聚焦陷阱接管焦点（Tab 循环、ESC 关闭）。
 */
const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    subtitle?: string;
    size?: 'sm' | 'md' | 'lg';
    /** 提交中：禁止 ESC / 遮罩 / 关闭按钮关闭，避免误触丢失进行中的操作 */
    busy?: boolean;
    closeOnBackdrop?: boolean;
  }>(),
  { subtitle: '', size: 'md', busy: false, closeOnBackdrop: true },
);

const emit = defineEmits<{ (e: 'update:open', value: boolean): void }>();

function requestClose(): void {
  if (props.busy) return;
  emit('update:open', false);
}

function onUpdateShow(value: boolean): void {
  if (value) {
    emit('update:open', true);
    return;
  }
  requestClose();
}
</script>

<template>
  <NModal
    :show="open"
    :mask-closable="!busy && closeOnBackdrop"
    :close-on-esc="!busy"
    :trap-focus="true"
    :auto-focus="true"
    :block-scroll="true"
    transform-origin="center"
    class="admin-modal"
    :class="[`admin-modal--${size}`]"
    @update:show="onUpdateShow"
  >
    <div
      class="admin-modal__panel"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
    >
      <header class="admin-modal__head">
        <div class="admin-modal__head-text">
          <h2 class="admin-modal__title">{{ title }}</h2>
          <p v-if="subtitle" class="admin-modal__sub">{{ subtitle }}</p>
        </div>
      </header>
      <div class="admin-modal__body">
        <slot />
      </div>
      <!-- 关闭按钮在 DOM 中位于表单之后（绝对定位到右上角）：NModal autoFocus 会先聚焦第一个表单字段 -->
      <button
        type="button"
        class="admin-modal__close"
        aria-label="关闭弹窗"
        :disabled="busy"
        @click="requestClose"
      >
        <X :size="18" aria-hidden="true" />
      </button>
    </div>
  </NModal>
</template>
