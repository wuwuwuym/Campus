<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue';
import {
  CircleAlert,
  Image as ImageIcon,
  RotateCcw,
  TriangleAlert,
  Video,
  X,
} from 'lucide-vue-next';
import { LIMITS } from '@meet/shared';
import type { CreatePostInput, PostMediaInput, PostView } from '@meet/shared';
import BaseModal from '@/components/common/BaseModal.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import { errorMessage } from '@/api/errors';
import { uploadFile } from '@/api/upload';
import { useFeedStore } from '@/stores/feed';
import { useToastStore } from '@/stores/toast';
import { codePointLength } from '@/utils/text';
import {
  readVideoDuration,
  validatePostImageFile,
  validatePostVideoFile,
  validateVideoDuration,
} from '@/utils/upload';

/**
 * 发布动态弹层：
 * - 正文 ≤ 1000 字（按码点计数，保留换行；提交前后端还会做敏感词校验）
 * - 图片最多 9 张：本地预览、逐张上传（每张进度）、失败可重试 / 移除；按限额计数
 * - 视频 1 条：类型 / ≤ 50MB / 本地时长 ≤ 60s 预检；上传进度、失败可重试 / 移除
 * - 图片与视频互斥：选一类后另一类禁用；移除全部后可切换
 * - 文本与媒体不能同时为空；上传中 / 有失败媒体 / 超字数时禁用提交
 * - 提交 POST /posts（经 feedStore.publishPost 成功后插入列表）；错误（敏感词等）在弹层内显示并保留输入
 * - 关闭 / 取消 / ESC / 遮罩：有未发布内容时二次确认；提交中阻止关闭
 */
interface ImageDraft {
  key: number;
  file: File;
  previewUrl: string;
  url: string | null;
  progress: number;
  status: 'uploading' | 'done' | 'failed';
  error: string;
}
interface VideoDraft {
  key: number;
  file: File;
  previewUrl: string;
  url: string | null;
  progress: number;
  status: 'uploading' | 'done' | 'failed';
  error: string;
}

const props = withDefaults(defineProps<{ open: boolean }>(), { open: false });
const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'published', post: PostView): void;
}>();

const feedStore = useFeedStore();
const toast = useToastStore();
const textId = useId();

const content = ref('');
const images = ref<ImageDraft[]>([]);
const video = ref<VideoDraft | null>(null);
const mediaError = ref('');
const submitError = ref('');
const submitting = ref(false);
const discardOpen = ref(false);
const videoBusy = ref(false);
const imageInput = ref<HTMLInputElement | null>(null);
const videoInput = ref<HTMLInputElement | null>(null);

let keySeq = 0;
let seq = 0;

const maxContent = LIMITS.postContentMax;
const maxImages = LIMITS.postImagesMax;

const contentLength = computed(() => codePointLength(content.value));
const overLimit = computed(() => contentLength.value > maxContent);
const hasContent = computed(() => content.value.trim().length > 0);

const uploadingAny = computed(
  () =>
    images.value.some((item) => item.status === 'uploading') ||
    video.value?.status === 'uploading' ||
    videoBusy.value,
);
const hasFailed = computed(
  () => images.value.some((item) => item.status === 'failed') || video.value?.status === 'failed',
);
const readyMediaCount = computed(
  () =>
    images.value.filter((item) => item.status === 'done' && item.url).length +
    (video.value?.status === 'done' && video.value.url ? 1 : 0),
);

const canAddImages = computed(
  () =>
    !video.value &&
    !uploadingAny.value &&
    !submitting.value &&
    images.value.length < maxImages,
);
const canAddVideo = computed(
  () => images.value.length === 0 && !video.value && !uploadingAny.value && !submitting.value,
);

const canSubmit = computed(
  () =>
    !submitting.value &&
    !uploadingAny.value &&
    !hasFailed.value &&
    !overLimit.value &&
    (hasContent.value || readyMediaCount.value > 0),
);

const isDirty = computed(() => content.value.length > 0 || images.value.length > 0 || video.value !== null);

const submitBlockReason = computed(() => {
  if (submitting.value) return '';
  if (uploadingAny.value) return '媒体还在上传，稍等一下就能发布啦。';
  if (hasFailed.value) return '有媒体上传失败，请重试或移除后再发布。';
  if (overLimit.value) return '正文最多 ' + maxContent + ' 字，精简一下再发布吧。';
  if (!hasContent.value && images.value.length === 0 && !video.value) {
    return '写点什么，或添加图片 / 视频再发布。';
  }
  if (!hasContent.value && readyMediaCount.value === 0) return '图片或视频还没准备好，稍等一下。';
  return '';
});

const imageModeNotice = computed(() => {
  if (images.value.length > 0) return '已选图片：视频先放一放；移除全部图片后可切换为视频。';
  if (video.value) return '已选视频：图片先放一放；移除视频后可切换为图片。';
  return '';
});

/* ---------- 本地预览 / 释放 ---------- */
function createPreview(file: File): string {
  try {
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      return URL.createObjectURL(file);
    }
  } catch {
    /* 环境不支持时退化为无预览（图标占位） */
  }
  return '';
}

function revokePreview(url: string): void {
  if (!url || !url.startsWith('blob:')) return;
  try {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
  } catch {
    /* noop */
  }
}

function resetForm(): void {
  seq += 1;
  for (const item of images.value) revokePreview(item.previewUrl);
  if (video.value) revokePreview(video.value.previewUrl);
  content.value = '';
  images.value = [];
  video.value = null;
  mediaError.value = '';
  submitError.value = '';
  discardOpen.value = false;
  submitting.value = false;
  videoBusy.value = false;
}

watch(
  () => props.open,
  () => {
    resetForm();
  },
);

// 组件卸载（例如离开 /feed）时释放本地预览并让在途上传结果失效
onBeforeUnmount(() => {
  seq += 1;
  for (const item of images.value) revokePreview(item.previewUrl);
  if (video.value) revokePreview(video.value.previewUrl);
});

/* ---------- 图片：选择 / 校验 / 逐张上传 / 重试 / 移除 ---------- */
function pickImages(): void {
  if (!canAddImages.value) return;
  imageInput.value?.click();
}

async function uploadImageItem(item: ImageDraft, token: number): Promise<void> {
  if (token !== seq) return;
  item.status = 'uploading';
  item.progress = 0;
  item.error = '';
  try {
    const res = await uploadFile(item.file, 'post-image', {
      onProgress: (percent) => {
        if (token === seq) item.progress = Math.max(0, Math.min(100, Math.round(percent)));
      },
    });
    if (token !== seq) return;
    item.url = res.url;
    item.progress = 100;
    item.status = 'done';
    item.error = '';
  } catch (e) {
    if (token !== seq) return;
    item.status = 'failed';
    item.error = errorMessage(e);
  }
}

async function uploadImageKeys(keys: number[], token: number): Promise<void> {
  for (const key of keys) {
    if (token !== seq) return;
    const item = images.value.find((entry) => entry.key === key);
    if (!item) continue;
    await uploadImageItem(item, token);
  }
}

async function onImageChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement | null;
  const files = Array.from(input?.files ?? []);
  if (input) input.value = '';
  if (files.length === 0 || submitting.value) return;
  if (video.value) {
    mediaError.value = '图片和视频不能同时发布，请先移除视频再添加图片。';
    return;
  }
  if (uploadingAny.value) return;

  mediaError.value = '';
  submitError.value = '';

  const errors: string[] = [];
  const accepted: File[] = [];
  let dropped = 0;
  const remaining = Math.max(0, maxImages - images.value.length);
  for (const file of files) {
    if (accepted.length >= remaining) {
      dropped += 1;
      continue;
    }
    const invalid = validatePostImageFile(file);
    if (invalid) {
      errors.push(invalid);
      continue;
    }
    accepted.push(file);
  }
  if (dropped > 0) errors.push('最多上传 ' + maxImages + ' 张图片，超出的 ' + dropped + ' 张没有添加。');
  if (errors.length > 0) mediaError.value = Array.from(new Set(errors)).join(' ');
  if (accepted.length === 0) return;

  const token = seq;
  const drafts: ImageDraft[] = accepted.map((file) => ({
    key: ++keySeq,
    file,
    previewUrl: createPreview(file),
    url: null,
    progress: 0,
    status: 'uploading',
    error: '',
  }));
  images.value = [...images.value, ...drafts];
  await uploadImageKeys(
    drafts.map((item) => item.key),
    token,
  );
}

function retryImage(item: ImageDraft): void {
  if (submitting.value || uploadingAny.value) return;
  mediaError.value = '';
  submitError.value = '';
  void uploadImageItem(item, seq);
}

function removeImage(item: ImageDraft): void {
  if (submitting.value) return;
  images.value = images.value.filter((entry) => entry.key !== item.key);
  revokePreview(item.previewUrl);
  mediaError.value = '';
  submitError.value = '';
}

/* ---------- 视频：选择 / 类型与大小预检 / 时长校验 / 上传 / 重试 / 移除 ---------- */
function pickVideo(): void {
  if (!canAddVideo.value) return;
  videoInput.value?.click();
}

async function uploadVideo(token: number): Promise<void> {
  const item = video.value;
  if (!item || token !== seq) return;
  item.status = 'uploading';
  item.progress = 0;
  item.error = '';
  try {
    const res = await uploadFile(item.file, 'post-video', {
      onProgress: (percent) => {
        if (token === seq) item.progress = Math.max(0, Math.min(100, Math.round(percent)));
      },
    });
    if (token !== seq || video.value?.key !== item.key) return;
    item.url = res.url;
    item.progress = 100;
    item.status = 'done';
    item.error = '';
  } catch (e) {
    if (token !== seq || video.value?.key !== item.key) return;
    item.status = 'failed';
    item.error = errorMessage(e);
  }
}

async function onVideoChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0] ?? null;
  if (input) input.value = '';
  if (!file || submitting.value) return;
  if (images.value.length > 0) {
    mediaError.value = '图片和视频不能同时发布，请先移除全部图片再添加视频。';
    return;
  }
  if (video.value || uploadingAny.value) return;

  mediaError.value = '';
  submitError.value = '';

  const invalid = validatePostVideoFile(file);
  if (invalid) {
    mediaError.value = invalid;
    return;
  }

  videoBusy.value = true;
  const token = seq;
  try {
    let duration = 0;
    try {
      duration = await readVideoDuration(file);
    } catch {
      if (token === seq) mediaError.value = '无法读取视频时长，请换一个视频再试';
      return;
    }
    if (token !== seq || !props.open) return;
    const durationError = validateVideoDuration(duration);
    if (durationError) {
      mediaError.value = durationError;
      return;
    }
    if (video.value || images.value.length > 0) return;
    video.value = {
      key: ++keySeq,
      file,
      previewUrl: createPreview(file),
      url: null,
      progress: 0,
      status: 'uploading',
      error: '',
    };
    await uploadVideo(token);
  } finally {
    if (token === seq) videoBusy.value = false;
  }
}

function retryVideo(): void {
  if (submitting.value || uploadingAny.value || !video.value) return;
  mediaError.value = '';
  submitError.value = '';
  void uploadVideo(seq);
}

function removeVideo(): void {
  if (submitting.value) return;
  if (video.value) {
    revokePreview(video.value.previewUrl);
    video.value = null;
  }
  mediaError.value = '';
  submitError.value = '';
}

/* ---------- 提交 / 关闭确认 ---------- */
async function handleSubmit(): Promise<void> {
  if (submitting.value) return;
  if (uploadingAny.value) return;
  if (hasFailed.value) {
    submitError.value = '有媒体上传失败，请重试或移除后再发布。';
    return;
  }
  if (overLimit.value) {
    submitError.value = '正文最多 ' + maxContent + ' 字，请精简后再发布';
    return;
  }
  const trimmed = content.value.trim();
  const media: PostMediaInput[] = [];
  for (const item of images.value) {
    if (item.status === 'done' && item.url) media.push({ type: 'IMAGE', url: item.url });
  }
  if (video.value?.status === 'done' && video.value.url) {
    media.push({ type: 'VIDEO', url: video.value.url });
  }
  if (!trimmed && media.length === 0) {
    submitError.value = '写点什么，或添加图片 / 视频再发布';
    return;
  }

  submitError.value = '';
  submitting.value = true;
  try {
    const input: CreatePostInput = { content: trimmed };
    if (media.length > 0) input.media = media;
    const created = await feedStore.publishPost(input);
    resetForm();
    toast.success('动态已发布，去校园圈看看谁在回应你');
    emit('published', created);
    emit('update:open', false);
  } catch (e) {
    submitting.value = false;
    submitError.value = errorMessage(e);
  }
}

function handleCloseRequest(): void {
  if (submitting.value) return;
  if (isDirty.value) {
    discardOpen.value = true;
    return;
  }
  emit('update:open', false);
}

function confirmDiscard(): void {
  discardOpen.value = false;
  resetForm();
  emit('update:open', false);
}

function closeDialog(): void {
  if (submitting.value) return;
  emit('update:open', false);
}
</script>

<template>
  <BaseModal
    :open="open"
    size="md"
    title="发布动态"
    subtitle="分享此刻的小事，让同频的人看见你。"
    :persistent="submitting"
    :close-on-backdrop="!submitting"
    @close="handleCloseRequest"
  >
    <form class="post-composer" novalidate @submit.prevent="handleSubmit">
      <div class="field post-composer__text-field">
        <label class="sr-only" :for="textId">动态正文</label>
        <textarea
          :id="textId"
          v-model="content"
          class="textarea post-composer__textarea"
          rows="5"
          placeholder="分享此刻… 今天发生了什么？"
          :aria-invalid="overLimit ? 'true' : undefined"
          :disabled="submitting"
          data-autofocus
          @input="submitError = ''"
          @keydown.ctrl.enter.prevent="handleSubmit"
          @keydown.meta.enter.prevent="handleSubmit"
        ></textarea>
        <div class="field__row">
          <span class="field__hint">保留换行；长文也可以，配张图更容易被看见</span>
          <span class="char-count" :class="{ 'is-over': overLimit }" aria-live="polite">
            {{ contentLength }}/{{ maxContent }}
          </span>
        </div>
      </div>

      <div class="post-composer__media">
        <div class="post-composer__media-head">
          <span class="field__label">
            图片 / 视频 <span class="optional">二选一</span>
          </span>
          <div class="post-composer__add-row">
            <MeetButton
              variant="outline"
              size="sm"
              :disabled="!canAddImages"
              aria-label="添加图片"
              @click="pickImages"
            >
              <ImageIcon :size="15" aria-hidden="true" />
              <span>{{ images.length ? '继续添加图片' : '添加图片' }}</span>
            </MeetButton>
            <MeetButton
              variant="outline"
              size="sm"
              :disabled="!canAddVideo"
              aria-label="添加视频"
              @click="pickVideo"
            >
              <Video :size="15" aria-hidden="true" />
              <span>添加视频</span>
            </MeetButton>
          </div>
        </div>
        <p class="field__hint">
          最多 {{ maxImages }} 张图片（单张 ≤ 5MB，JPG / PNG / GIF / WebP）或 1 段视频（≤ 50MB、≤ 60 秒，MP4 / WebM）；图片与视频不能同时添加。
        </p>

        <input
          ref="imageInput"
          class="post-composer__file post-composer__file--image"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          hidden
          @change="onImageChange"
        />
        <input
          ref="videoInput"
          class="post-composer__file post-composer__file--video"
          type="file"
          accept="video/mp4,video/webm"
          hidden
          @change="onVideoChange"
        />

        <div
          v-if="images.length"
          class="post-composer__grid"
          role="group"
          :aria-label="'已选 ' + images.length + ' 张图片'"
        >
          <div
            v-for="(item, index) in images"
            :key="item.key"
            class="post-composer__thumb"
            :class="'is-' + item.status"
            :data-image-index="index + 1"
          >
            <img
              v-if="item.previewUrl"
              class="post-composer__thumb-img"
              :src="item.previewUrl"
              :alt="'图片预览 ' + (index + 1)"
            />
            <span v-else class="post-composer__thumb-fallback" aria-hidden="true">
              <ImageIcon :size="20" />
            </span>

            <div v-if="item.status === 'uploading'" class="post-composer__thumb-mask" role="status">
              <span class="spinner spinner--sm" aria-hidden="true"></span>
              <span>上传中 {{ item.progress }}%</span>
            </div>
            <div
              v-else-if="item.status === 'failed'"
              class="post-composer__thumb-mask post-composer__thumb-mask--failed"
              role="alert"
            >
              <CircleAlert :size="15" aria-hidden="true" />
              <span>上传失败</span>
              <button
                type="button"
                class="post-composer__thumb-retry"
                :aria-label="'重试上传第 ' + (index + 1) + ' 张图片'"
                :disabled="submitting || uploadingAny"
                @click="retryImage(item)"
              >
                <RotateCcw :size="12" aria-hidden="true" />
                <span>重试</span>
              </button>
            </div>

            <button
              type="button"
              class="post-composer__thumb-remove"
              :aria-label="'移除第 ' + (index + 1) + ' 张图片'"
              :disabled="submitting"
              @click="removeImage(item)"
            >
              <X :size="12" aria-hidden="true" />
            </button>
          </div>

          <button
            v-if="canAddImages"
            type="button"
            class="post-composer__add-tile"
            aria-label="继续添加图片"
            @click="pickImages"
          >
            <ImageIcon :size="18" aria-hidden="true" />
            <span>{{ images.length }}/{{ maxImages }}</span>
          </button>
        </div>

        <div v-if="video" class="post-composer__video" :class="'is-' + video.status">
          <video
            v-if="video.previewUrl"
            class="post-composer__video-preview"
            :src="video.previewUrl"
            controls
            preload="metadata"
            aria-label="已选视频预览"
          ></video>
          <div v-else class="post-composer__video-fallback" aria-hidden="true">
            <Video :size="26" />
            <span>已选视频</span>
          </div>

          <div v-if="video.status === 'uploading'" class="post-composer__video-mask" role="status">
            <span class="spinner spinner--sm" aria-hidden="true"></span>
            <span>视频上传中 {{ video.progress }}%</span>
          </div>
          <div
            v-else-if="video.status === 'failed'"
            class="post-composer__video-mask post-composer__video-mask--failed"
            role="alert"
          >
            <CircleAlert :size="16" aria-hidden="true" />
            <span>视频上传失败{{ video.error ? '：' + video.error : '' }}</span>
            <button
              type="button"
              class="post-composer__video-retry"
              aria-label="重试上传视频"
              :disabled="submitting || uploadingAny"
              @click="retryVideo"
            >
              <RotateCcw :size="12" aria-hidden="true" />
              <span>重试</span>
            </button>
          </div>

          <button
            type="button"
            class="post-composer__video-remove"
            aria-label="移除视频"
            :disabled="submitting"
            @click="removeVideo"
          >
            <X :size="13" aria-hidden="true" />
          </button>
        </div>

        <p v-if="imageModeNotice" class="field__hint post-composer__mode-hint">{{ imageModeNotice }}</p>
      </div>

      <div v-if="mediaError" class="form-alert post-composer__media-error" role="alert">
        <TriangleAlert :size="15" aria-hidden="true" />
        <span>{{ mediaError }}</span>
      </div>
      <div v-if="submitError" class="form-alert post-composer__error" role="alert">
        <TriangleAlert :size="15" aria-hidden="true" />
        <span>{{ submitError }}</span>
      </div>

      <div class="modal__foot post-composer__foot">
        <p v-if="submitBlockReason" class="post-composer__note" role="status">{{ submitBlockReason }}</p>
        <div class="post-composer__foot-actions">
          <MeetButton variant="outline" :disabled="submitting" @click="handleCloseRequest">取消</MeetButton>
          <MeetButton
            variant="primary"
            type="button"
            :loading="submitting"
            :disabled="!canSubmit"
            @click="handleSubmit"
          >
            {{ submitting ? '发布中…' : '发布动态' }}
          </MeetButton>
        </div>
      </div>
    </form>

    <ConfirmDialog
      :open="discardOpen"
      title="放弃这次编辑吗？"
      message="写好的内容和添加的媒体还没有发布，关闭后就不会保留啦。"
      confirm-text="放弃编辑"
      cancel-text="继续编辑"
      tone="danger"
      icon="warning"
      @update:open="discardOpen = $event"
      @confirm="confirmDiscard"
      @cancel="discardOpen = false"
    />
  </BaseModal>
</template>
