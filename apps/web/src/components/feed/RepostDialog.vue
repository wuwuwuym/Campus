<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue';
import { Repeat2, TriangleAlert } from 'lucide-vue-next';
import { LIMITS } from '@meet/shared';
import type { PostView } from '@meet/shared';
import BaseModal from '@/components/common/BaseModal.vue';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import { errorMessage } from '@/api/errors';
import { useFeedStore } from '@/stores/feed';
import { useToastStore } from '@/stores/toast';
import { codePointLength, excerpt } from '@/utils/text';

/**
 * 引用转发弹层：原动态摘要 + 转发语（0–300，可空）+ 提交。
 * 成功后：新转发动态插入当前列表（store.publishRepost），原动态 repostCount +1 并同步列表。
 * 防重复提交（submitting 期间按钮 loading / 禁用），错误在弹层内展示。
 */
const props = withDefaults(
  defineProps<{
    open: boolean;
    post: PostView | null;
  }>(),
  { post: null },
);

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'reposted', post: PostView): void;
}>();

const feedStore = useFeedStore();
const toast = useToastStore();
const textareaId = useId();
const textareaRef = ref<HTMLTextAreaElement | null>(null);

const content = ref('');
const submitting = ref(false);
const error = ref('');

const maxLength = LIMITS.repostContentMax;
const length = computed(() => codePointLength(content.value));
const overLimit = computed(() => length.value > maxLength);
const canSubmit = computed(() => !submitting.value && props.post !== null && !overLimit.value);

const authorName = computed(() => props.post?.author?.nickname?.trim() || '同学');
const schoolName = computed(() => props.post?.author?.school?.name?.trim() || '');
const originalSummary = computed(() => {
  const target = props.post;
  if (!target) return '';
  const raw = (target.content ?? '').trim();
  if (raw) return excerpt(raw, 96);
  const images = (target.media ?? []).filter((item) => item.type === 'IMAGE').length;
  const hasVideo = (target.media ?? []).some((item) => item.type === 'VIDEO');
  if (hasVideo) return '分享了一段视频';
  if (images > 0) return '分享了 ' + images + ' 张图片';
  return '分享了一条动态';
});

watch(
  () => props.open,
  (open) => {
    if (open) {
      content.value = '';
      error.value = '';
      submitting.value = false;
      void nextTick(() => textareaRef.value?.focus({ preventScroll: true }));
    }
  },
);

function clearError(): void {
  if (error.value) error.value = '';
}

async function submit(): Promise<void> {
  if (submitting.value) return;
  const target = props.post;
  if (!target) {
    error.value = '原动态已不可用，无法转发';
    return;
  }
  if (overLimit.value) {
    error.value = '转发语最多 ' + maxLength + ' 字，请精简后再发布';
    return;
  }
  submitting.value = true;
  error.value = '';
  try {
    const created = await feedStore.publishRepost(target.id, content.value.trim() || undefined);
    target.repostCount = Math.max(0, target.repostCount) + 1;
    feedStore.patchPost(target.id, { repostCount: target.repostCount });
    toast.success('已转发到校园圈');
    emit('reposted', created);
    emit('update:open', false);
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    submitting.value = false;
  }
}

function close(): void {
  if (submitting.value) return;
  emit('update:open', false);
}
</script>

<template>
  <BaseModal
    :open="open"
    size="md"
    title="引用转发"
    :subtitle="'把这条动态分享给同频的人，转发语最多 ' + maxLength + ' 字，留空也可以直接转发。'"
    :persistent="submitting"
    :close-on-backdrop="!submitting"
    @close="close"
  >
    <form class="feed-repost" novalidate @submit.prevent="submit">
      <div v-if="post" class="feed-repost__original">
        <AvatarBubble :user="post.author" size="sm" decorative />
        <div class="feed-repost__original-text">
          <p class="feed-repost__original-author">
            {{ authorName }}
            <span v-if="schoolName" class="feed-repost__original-school">{{ schoolName }}</span>
          </p>
          <p class="feed-repost__original-excerpt">{{ originalSummary }}</p>
        </div>
      </div>

      <div class="field">
        <label class="field__label" :for="textareaId">
          转发语 <span class="optional">选填</span>
        </label>
        <textarea
          :id="textareaId"
          ref="textareaRef"
          v-model="content"
          class="textarea feed-repost__textarea"
          rows="4"
          placeholder="说点什么，比如「这条也太有共鸣了」…"
          :aria-invalid="overLimit ? 'true' : undefined"
          :disabled="submitting"
          data-autofocus
          @input="clearError"
        ></textarea>
        <div class="field__row">
          <span class="field__hint" :class="{ 'feed-repost__hint--over': overLimit }">
            {{ overLimit ? '转发语最多 ' + maxLength + ' 字，请精简后再发布' : '转发后，新动态会出现在你的校园圈里' }}
          </span>
          <span class="char-count" :class="{ 'is-over': overLimit }" aria-live="polite">
            {{ length }}/{{ maxLength }}
          </span>
        </div>
      </div>

      <div v-if="error" class="form-alert feed-repost__error" role="alert">
        <TriangleAlert :size="15" aria-hidden="true" />
        <span>{{ error }}</span>
      </div>

      <div class="modal__foot">
        <MeetButton variant="outline" :disabled="submitting" @click="close">取消</MeetButton>
        <MeetButton
          variant="primary"
          type="button"
          :loading="submitting"
          :disabled="!canSubmit"
          @click="submit"
        >
          <Repeat2 :size="16" aria-hidden="true" />
          {{ submitting ? '转发中…' : '转发动态' }}
        </MeetButton>
      </div>
    </form>
  </BaseModal>
</template>
