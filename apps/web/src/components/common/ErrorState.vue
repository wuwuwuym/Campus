<script setup lang="ts">
import EmptyArt from '@/components/brand/EmptyArt.vue';
import MeetButton from './MeetButton.vue';

withDefaults(
  defineProps<{
    title?: string;
    message?: string;
    retryText?: string;
    retrying?: boolean;
    secondaryText?: string;
    compact?: boolean;
  }>(),
  {
    title: '出了点小状况',
    message: '内容暂时没能加载出来，再试一次吧。',
    retryText: '再试一次',
    retrying: false,
    secondaryText: '',
    compact: false,
  },
);

const emit = defineEmits<{ (e: 'retry'): void; (e: 'secondary'): void }>();
</script>

<template>
  <div class="error-state" :class="{ 'error-state--compact': compact }" role="alert">
    <EmptyArt variant="error" :width="compact ? 112 : 150" class="error-state__art" />
    <p class="error-state__title">{{ title }}</p>
    <p class="error-state__desc">{{ message }}</p>
    <div class="error-state__actions">
      <MeetButton variant="primary" :loading="retrying" @click="emit('retry')">{{ retryText }}</MeetButton>
      <MeetButton v-if="secondaryText" variant="outline" @click="emit('secondary')">{{ secondaryText }}</MeetButton>
    </div>
  </div>
</template>
