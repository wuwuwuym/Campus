<script setup lang="ts">
import type { Component } from 'vue';

/** 概览统计卡：主数值 + 明细 chips（通过默认插槽传入）。 */
withDefaults(
  defineProps<{
    label: string;
    value: number | string;
    stat?: string;
    icon?: Component;
    tone?: 'coral' | 'mint' | 'butter' | 'lilac' | 'bubble' | 'ink';
    hint?: string;
    highlight?: boolean;
  }>(),
  { stat: undefined, icon: undefined, tone: 'ink', hint: '', highlight: false },
);
</script>

<template>
  <article
    class="admin-stat"
    :class="[`admin-stat--${tone}`, { 'admin-stat--highlight': highlight }]"
    :data-stat="stat"
  >
    <div class="admin-stat__top">
      <span class="admin-stat__label">{{ label }}</span>
      <span v-if="icon" class="admin-stat__icon" aria-hidden="true">
        <component :is="icon" :size="17" />
      </span>
    </div>
    <p class="admin-stat__value">{{ value }}</p>
    <div class="admin-stat__meta">
      <slot>
        <span v-if="hint" class="admin-stat__hint">{{ hint }}</span>
      </slot>
    </div>
  </article>
</template>
