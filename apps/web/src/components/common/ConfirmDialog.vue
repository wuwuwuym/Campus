<script setup lang="ts">
import { computed } from 'vue';
import { HeartCrack, LogOut, Trash2, TriangleAlert } from 'lucide-vue-next';
import BaseModal from './BaseModal.vue';
import MeetButton from './MeetButton.vue';

const props = withDefaults(
  defineProps<{
    open: boolean;
    title?: string;
    message?: string;
    description?: string;
    confirmText?: string;
    cancelText?: string;
    tone?: 'default' | 'danger';
    icon?: 'warning' | 'trash' | 'unfollow' | 'logout';
    loading?: boolean;
  }>(),
  {
    title: '确认操作',
    message: '',
    description: '',
    confirmText: '确认',
    cancelText: '再想想',
    tone: 'default',
    icon: 'warning',
    loading: false,
  },
);

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'confirm'): void;
  (e: 'cancel'): void;
}>();

const iconMap = { warning: TriangleAlert, trash: Trash2, unfollow: HeartCrack, logout: LogOut } as const;
const iconComponent = computed(() => iconMap[props.icon]);
const danger = computed(() => props.tone === 'danger');

function cancel(): void {
  if (props.loading) return;
  emit('update:open', false);
  emit('cancel');
}

function confirm(): void {
  if (props.loading) return;
  emit('confirm');
}
</script>

<template>
  <BaseModal
    :open="open"
    size="sm"
    :title="title"
    :persistent="loading"
    :hide-header="true"
    aria-label="确认操作"
    @update:open="emit('update:open', $event)"
    @close="emit('cancel')"
  >
    <div class="confirm">
      <div class="confirm__icon" :class="{ 'confirm__icon--danger': danger }" aria-hidden="true">
        <component :is="iconComponent" :size="22" />
      </div>
      <h2 class="confirm__title">{{ title }}</h2>
      <p v-if="message" class="confirm__message">{{ message }}</p>
      <p v-if="description" class="confirm__desc">{{ description }}</p>
      <div class="confirm__actions">
        <MeetButton variant="outline" data-autofocus :disabled="loading" @click="cancel">{{ cancelText }}</MeetButton>
        <MeetButton :variant="danger ? 'danger' : 'primary'" :loading="loading" @click="confirm">
          {{ confirmText }}
        </MeetButton>
      </div>
    </div>
  </BaseModal>
</template>
