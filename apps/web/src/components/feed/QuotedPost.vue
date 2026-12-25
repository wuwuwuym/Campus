<script setup lang="ts">
import { computed } from 'vue';
import { ArrowUpRight, Play, TriangleAlert } from 'lucide-vue-next';
import type { PostView } from '@meet/shared';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import { excerpt } from '@/utils/text';
import { formatDateTime, formatRelativeTime } from '@/utils/time';

/**
 * 引用转发卡 / 不可用占位。
 * - quoted 存在：整卡为按钮，点击打开原动态详情（emit open(原动态 id)）
 * - quoted 为空且原动态已删除 / 不可用（quotedUnavailable 或引用转发但无快照）：显示占位条
 */
const props = defineProps<{ post: PostView }>();
const emit = defineEmits<{ (e: 'open', postId: number): void }>();

const quoted = computed(() => props.post.quoted);
const unavailable = computed(
  () => !props.post.quoted && (props.post.quotedUnavailable || props.post.repostOfId !== null),
);

const quotedImages = computed(() =>
  (quoted.value?.media ?? []).filter((item) => item.type === 'IMAGE' && item.url),
);
const hasVideo = computed(() => (quoted.value?.media ?? []).some((item) => item.type === 'VIDEO' && item.url));
const thumbs = computed(() => quotedImages.value.slice(0, 3));
const extraImages = computed(() => Math.max(0, quotedImages.value.length - thumbs.value.length));

const authorName = computed(() => quoted.value?.author?.nickname?.trim() || '同学');
const schoolName = computed(() => quoted.value?.author?.school?.name?.trim() || '');

const summary = computed(() => {
  const raw = (quoted.value?.content ?? '').trim();
  if (raw) return excerpt(raw, 140);
  if (hasVideo.value) return '分享了一段视频';
  if (quotedImages.value.length > 0) return '分享了 ' + quotedImages.value.length + ' 张图片';
  return '分享了一条动态';
});

const relativeTime = computed(() => (quoted.value ? formatRelativeTime(quoted.value.createdAt) : ''));
const absoluteTime = computed(() => (quoted.value ? formatDateTime(quoted.value.createdAt) : ''));

function open(): void {
  if (quoted.value) emit('open', quoted.value.id);
}
</script>

<template>
  <button
    v-if="quoted"
    type="button"
    class="post-quote"
    :aria-label="'查看原动态：' + authorName + ' 的动态'"
    @click="open"
  >
    <span class="post-quote__head">
      <AvatarBubble :user="quoted.author" size="xs" decorative />
      <span class="post-quote__author">{{ authorName }}</span>
      <span v-if="schoolName" class="post-quote__school">{{ schoolName }}</span>
      <time class="post-quote__time" :datetime="quoted.createdAt" :title="absoluteTime">{{ relativeTime }}</time>
      <span class="post-quote__hint" aria-hidden="true"><ArrowUpRight :size="13" /></span>
    </span>
    <span class="post-quote__text">{{ summary }}</span>
    <span v-if="thumbs.length || hasVideo" class="post-quote__media">
      <span v-for="(item, index) in thumbs" :key="item.url + '-' + index" class="post-quote__thumb">
        <img :src="item.url" alt="" loading="lazy" decoding="async" />
      </span>
      <span v-if="extraImages > 0" class="post-quote__more">+{{ extraImages }}</span>
      <span v-if="hasVideo" class="post-quote__video"><Play :size="12" aria-hidden="true" />视频</span>
    </span>
  </button>

  <div v-else-if="unavailable" class="post-quote post-quote--unavailable" role="note">
    <TriangleAlert :size="16" aria-hidden="true" />
    <span>原动态已被删除或不可用</span>
  </div>
</template>
