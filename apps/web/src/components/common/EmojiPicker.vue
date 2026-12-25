<script setup lang="ts">
const EMOJI_LIST = [
  '😀', '😄', '😊', '😉', '😍', '🤗', '😎', '🥳',
  '😴', '🤔', '🥺', '😅', '😭', '😤', '😇', '🙌',
  '👏', '🤝', '💪', '🌟', '✨', '🍀', '🌈', '☕',
  '🍜', '🎧', '📚', '⚽', '🏀', '🎬', '🐱', '🐶',
  '💌', '❤️', '💛', '💚', '💙', '💜', '🫧', '🥚',
] as const;

withDefaults(
  defineProps<{
    label?: string;
  }>(),
  { label: '表情面板' },
);

const emit = defineEmits<{ (e: 'select', emoji: string): void }>();
</script>

<template>
  <div class="emoji-panel" role="group" :aria-label="label">
    <button
      v-for="emoji in EMOJI_LIST"
      :key="emoji"
      type="button"
      class="emoji-panel__btn"
      :aria-label="`插入表情 ${emoji}`"
      @click="emit('select', emoji)"
    >
      {{ emoji }}
    </button>
  </div>
</template>
