<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { avatarTone, initialsOf } from '@/utils/text';

export interface AvatarUser {
  id?: number | null;
  nickname?: string | null;
  avatarUrl?: string | null;
}

const props = withDefaults(
  defineProps<{
    user?: AvatarUser | null;
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
    ring?: boolean;
    tone?: 'coral' | 'mint' | 'butter' | 'lilac' | 'bubble';
    /** 纯装饰（如与昵称文字并排）：对读屏隐藏 */
    decorative?: boolean;
    alt?: string;
  }>(),
  { user: null, size: 'md', ring: false, tone: undefined, decorative: false, alt: '' },
);

const failedUrl = ref<string | null>(null);
const src = computed(() => {
  const url = props.user?.avatarUrl?.trim() ?? '';
  if (!url) return '';
  if (failedUrl.value === url) return '';
  return url;
});
const name = computed(() => props.user?.nickname?.trim() ?? '');
const initials = computed(() => initialsOf(name.value));
const resolvedTone = computed(() => props.tone ?? avatarTone(props.user?.id ?? name.value));
const imgAlt = computed(() => {
  if (props.decorative) return '';
  if (props.alt) return props.alt;
  return name.value ? name.value + ' 的头像' : '用户头像';
});

watch(
  () => props.user?.avatarUrl,
  () => {
    failedUrl.value = null;
  },
);
</script>

<template>
  <span
    class="avatar"
    :class="[`avatar--${size}`, `avatar--${resolvedTone}`, { 'avatar--ring': ring }]"
    :aria-hidden="decorative ? 'true' : undefined"
    :title="name || undefined"
  >
    <img v-if="src" :src="src" :alt="imgAlt" loading="lazy" @error="failedUrl = src" />
    <span v-else class="avatar-fallback" :aria-hidden="decorative ? 'true' : undefined">{{ initials }}</span>
  </span>
</template>
