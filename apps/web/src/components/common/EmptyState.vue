<script setup lang="ts">
import EmptyArt from '@/components/brand/EmptyArt.vue';
import type { EmptyArtVariant } from '@/components/brand/EmptyArt.vue';
import MeetButton from './MeetButton.vue';

withDefaults(
  defineProps<{
    art?: EmptyArtVariant;
    title?: string;
    description?: string;
    actionText?: string;
    secondaryText?: string;
    compact?: boolean;
    artWidth?: number;
  }>(),
  {
    art: 'capsule',
    title: '这里还空空的',
    description: '',
    actionText: '',
    secondaryText: '',
    compact: false,
    artWidth: 168,
  },
);

const emit = defineEmits<{ (e: 'action'): void; (e: 'secondary'): void }>();
</script>

<template>
  <div class="empty-state" :class="{ 'empty-state--compact': compact }">
    <EmptyArt :variant="art" :width="artWidth" class="empty-state__art" />
    <p class="empty-state__title">{{ title }}</p>
    <p v-if="description" class="empty-state__desc">{{ description }}</p>
    <div v-if="actionText || secondaryText || $slots.actions" class="empty-state__actions">
      <slot name="actions">
        <MeetButton v-if="actionText" variant="primary" @click="emit('action')">{{ actionText }}</MeetButton>
        <MeetButton v-if="secondaryText" variant="outline" @click="emit('secondary')">{{ secondaryText }}</MeetButton>
      </slot>
    </div>
  </div>
</template>
