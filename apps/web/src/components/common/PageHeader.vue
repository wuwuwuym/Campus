<script setup lang="ts">
withDefaults(
  defineProps<{
    title?: string;
    subtitle?: string;
    eyebrow?: string;
  }>(),
  { title: '', subtitle: '', eyebrow: '' },
);
</script>

<template>
  <header class="page-head">
    <div class="page-head__main">
      <div v-if="eyebrow || $slots.eyebrow" class="eyebrow page-head__eyebrow">
        <slot name="eyebrow">{{ eyebrow }}</slot>
      </div>
      <h1 class="page-head__title" data-page-heading tabindex="-1">
        <slot name="title">{{ title }}</slot>
      </h1>
      <p v-if="subtitle || $slots.subtitle" class="page-head__sub">
        <slot name="subtitle">{{ subtitle }}</slot>
      </p>
    </div>
    <div v-if="$slots.actions" class="page-head__actions">
      <slot name="actions" />
    </div>
  </header>
</template>
