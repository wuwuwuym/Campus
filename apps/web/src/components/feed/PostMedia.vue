<script setup lang="ts">
import { computed, ref } from 'vue';
import { ImageOff } from 'lucide-vue-next';
import type { PostMediaView } from '@meet/shared';
import ImageLightbox from '@/components/common/ImageLightbox.vue';
import type { LightboxImage } from '@/components/common/ImageLightbox.vue';

/**
 * 动态媒体：视频（controls / preload=metadata）与图片网格（1 张单列 / 2–4 张两列 / 5–9 张三列）。
 * 图片懒加载、失败兜底，点击打开灯箱（ImageLightbox 复用 common 组件）。
 */
const props = withDefaults(
  defineProps<{
    media: PostMediaView[];
    authorName?: string;
  }>(),
  { authorName: '' },
);

const images = computed(() => (props.media ?? []).filter((item) => item.type === 'IMAGE' && item.url));
const videos = computed(() => (props.media ?? []).filter((item) => item.type === 'VIDEO' && item.url));

const gridClass = computed(() => {
  const count = images.value.length;
  if (count <= 1) return 'post-media__grid--single';
  if (count <= 4) return 'post-media__grid--quad';
  return 'post-media__grid--nine';
});

const lightboxOpen = ref(false);
const lightboxIndex = ref(0);
const broken = ref<Record<string, boolean>>({});

const lightboxImages = computed<LightboxImage[]>(() =>
  images.value.map((item, index) => ({
    url: item.url,
    alt: (props.authorName || '同学') + ' 的动态图片 ' + (index + 1),
  })),
);

function markBroken(url: string): void {
  broken.value = { ...broken.value, [url]: true };
}

function openImage(index: number): void {
  const target = images.value[index];
  if (!target || broken.value[target.url]) return;
  lightboxIndex.value = Math.max(0, Math.min(images.value.length - 1, index));
  lightboxOpen.value = true;
}
</script>

<template>
  <div v-if="images.length || videos.length" class="post-media">
    <div
      v-for="(video, index) in videos"
      :key="'video-' + index + '-' + video.url"
      class="post-media__video-wrap"
    >
      <video
        class="post-media__video"
        :src="video.url"
        controls
        preload="metadata"
        playsinline
        :aria-label="(authorName || '同学') + ' 的动态视频' + (videos.length > 1 ? ' ' + (index + 1) : '')"
      ></video>
    </div>

    <div
      v-if="images.length"
      class="post-media__grid"
      :class="gridClass"
      role="group"
      :aria-label="(authorName || '同学') + ' 的动态图片，共 ' + images.length + ' 张'"
    >
      <button
        v-for="(item, index) in images"
        :key="item.url + '-' + index"
        type="button"
        class="post-media__cell"
        :class="{ 'post-media__cell--failed': broken[item.url] }"
        :disabled="Boolean(broken[item.url])"
        :aria-label="broken[item.url] ? '第 ' + (index + 1) + ' 张图片加载失败' : '查看第 ' + (index + 1) + ' 张图片大图'"
        @click="openImage(index)"
      >
        <img
          v-if="!broken[item.url]"
          class="post-media__img"
          :src="item.url"
          :alt="(authorName || '同学') + ' 的动态图片 ' + (index + 1)"
          loading="lazy"
          decoding="async"
          @error="markBroken(item.url)"
        />
        <span v-else class="post-media__failed">
          <ImageOff :size="22" aria-hidden="true" />
          <span>图片加载失败</span>
        </span>
      </button>
    </div>

    <ImageLightbox
      v-model:open="lightboxOpen"
      v-model:index="lightboxIndex"
      :images="lightboxImages"
      :label="(authorName || '同学') + ' 的动态图片'"
    />
  </div>
</template>
