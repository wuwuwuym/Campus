<script setup lang="ts">
import { computed, useSlots } from 'vue';

const props = withDefaults(
  defineProps<{
    variant?: 'default' | 'primary' | 'ink' | 'mint' | 'butter' | 'lilac' | 'danger' | 'ghost' | 'outline';
    size?: 'md' | 'sm' | 'lg';
    loading?: boolean;
    disabled?: boolean;
    block?: boolean;
    iconOnly?: boolean;
    type?: 'button' | 'submit' | 'reset';
    ariaLabel?: string;
  }>(),
  {
    variant: 'outline',
    size: 'md',
    loading: false,
    disabled: false,
    block: false,
    iconOnly: false,
    type: 'button',
    ariaLabel: undefined,
  },
);

const emit = defineEmits<{ (e: 'click', event: MouseEvent): void }>();

const classes = computed(() => [
  'btn',
  props.variant !== 'default' ? `btn--${props.variant}` : '',
  props.size !== 'md' ? `btn--${props.size}` : '',
  { 'btn--block': props.block, 'btn--icon': props.iconOnly, 'is-loading': props.loading },
]);

const slots = useSlots();
const isDisabled = computed(() => props.disabled || props.loading);

function onClick(event: MouseEvent): void {
  if (isDisabled.value) return;
  emit('click', event);
}
</script>

<template>
  <button
    :type="type"
    :class="classes"
    :disabled="isDisabled"
    :aria-busy="loading ? 'true' : undefined"
    :aria-label="ariaLabel"
    @click="onClick"
  >
    <span v-if="loading" class="btn__spinner" aria-hidden="true"></span>
    <slot v-if="!loading || slots.default" />
  </button>
</template>
