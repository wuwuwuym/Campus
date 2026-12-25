<script setup lang="ts">
export interface ChoiceOption {
  value: string;
  label: string;
  hint?: string;
}

const props = withDefaults(
  defineProps<{
    modelValue: string;
    options: ChoiceOption[];
    label: string;
    name: string;
    hint?: string;
    optional?: boolean;
    error?: string;
    columns?: number;
    disabled?: boolean;
    idPrefix?: string;
  }>(),
  { hint: '', optional: false, error: '', columns: 0, disabled: false, idPrefix: 'choice' },
);

const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>();

const errorId = `${props.idPrefix}-${props.name}-error`;

function onChange(value: string): void {
  if (props.disabled) return;
  emit('update:modelValue', value);
}

function styleFor(): Record<string, string> {
  if (props.columns > 0) return { '--choice-cols': String(props.columns) };
  return { '--choice-cols': String(Math.min(3, Math.max(2, props.options.length))) };
}
</script>

<template>
  <fieldset class="choice-group" :aria-describedby="error ? errorId : hint ? `${idPrefix}-${name}-hint` : undefined">
    <legend class="choice-group__legend">
      <span>{{ label }}</span>
      <span v-if="optional" class="optional">选填</span>
    </legend>
    <div class="choice-cards" :style="styleFor()">
      <label
        v-for="option in options"
        :key="option.value"
        class="choice-card"
        :class="{ 'is-selected': modelValue === option.value, 'is-disabled': disabled }"
      >
        <input
          :id="`${idPrefix}-${name}-${option.value || 'none'}`"
          class="choice-card__input sr-only"
          type="radio"
          :name="name"
          :value="option.value"
          :checked="modelValue === option.value"
          :disabled="disabled"
          :aria-describedby="error ? errorId : undefined"
          :aria-invalid="error ? 'true' : undefined"
          @change="onChange(option.value)"
        />
        <span class="choice-card__label">
          <span class="choice-card__dot" aria-hidden="true" />
          {{ option.label }}
        </span>
        <span v-if="option.hint" class="choice-card__hint">{{ option.hint }}</span>
      </label>
    </div>
    <p v-if="hint && !error" :id="`${idPrefix}-${name}-hint`" class="field__hint">{{ hint }}</p>
    <p v-if="error" :id="errorId" class="field__error" role="alert">{{ error }}</p>
  </fieldset>
</template>
