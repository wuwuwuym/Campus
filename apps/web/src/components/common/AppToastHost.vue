<script setup lang="ts">
import { CircleAlert, CircleCheck, Info, X } from 'lucide-vue-next';
import { useToastStore } from '@/stores/toast';

const toast = useToastStore();

const ICONS = {
  success: CircleCheck,
  error: CircleAlert,
  info: Info,
} as const;
</script>

<template>
  <Teleport to="body">
    <div class="toast-host" aria-live="polite" aria-atomic="false">
      <div
        v-for="item in toast.items"
        :key="item.id"
        class="toast"
        :class="`toast--${item.kind}`"
        :role="item.kind === 'error' ? 'alert' : 'status'"
      >
        <span class="toast__icon" aria-hidden="true">
          <component :is="ICONS[item.kind]" :size="16" />
        </span>
        <span class="toast__text">{{ item.message }}</span>
        <button type="button" class="toast__close" aria-label="关闭提示" @click="toast.dismiss(item.id)">
          <X :size="13" aria-hidden="true" />
        </button>
      </div>
    </div>
  </Teleport>
</template>
