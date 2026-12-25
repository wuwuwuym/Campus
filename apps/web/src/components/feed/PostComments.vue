<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue';
import { MessageCircle, Send, Trash2, TriangleAlert } from 'lucide-vue-next';
import { LIMITS } from '@meet/shared';
import type { CommentView } from '@meet/shared';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import SkeletonBlock from '@/components/common/SkeletonBlock.vue';
import ReportDialog from './ReportDialog.vue';
import { createComment, deleteComment, fetchComments } from '@/api/posts';
import { errorMessage, normalizeApiError } from '@/api/errors';
import type { ApiError } from '@/api/errors';
import { useToastStore } from '@/stores/toast';
import { codePointLength } from '@/utils/text';
import { formatDateTime, formatRelativeTime } from '@/utils/time';

/**
 * 动态详情评论区（扁平评论，最新优先）：
 * - 首屏加载 / 空态 / 错误重试 / 加载更多（cursor）
 * - 发布评论：1–300 字（码点计数），成功后插入列表顶部并通知父级更新计数
 * - 删除评论：canDelete 时显示，二次确认；成功后移除并通知父级
 * - 举报评论：复用 ReportDialog（targetType=COMMENT）
 * - autofocus：从「评论」按钮打开详情时聚焦输入框（聚焦后 emit focus-consumed）
 */
const props = withDefaults(
  defineProps<{
    postId: number;
    autofocus?: boolean;
  }>(),
  { autofocus: false },
);

const emit = defineEmits<{
  (e: 'created', comment: CommentView): void;
  (e: 'deleted', comment: CommentView): void;
  (e: 'open-profile', userId: number): void;
  (e: 'focus-consumed'): void;
}>();

const toast = useToastStore();
const inputId = useId();
const inputRef = ref<HTMLTextAreaElement | null>(null);

const comments = ref<CommentView[]>([]);
const total = ref(0);
const nextCursor = ref<string | null>(null);
const loading = ref(false);
const loadingMore = ref(false);
const error = ref<ApiError | null>(null);
const loadMoreError = ref<ApiError | null>(null);
let seq = 0;

const maxLength = LIMITS.commentMax;
const text = ref('');
const length = computed(() => codePointLength(text.value));
const overLimit = computed(() => length.value > maxLength);
const submitting = ref(false);
const composerError = ref('');
const canSubmit = computed(() => !submitting.value && !overLimit.value && text.value.trim().length > 0);

const deleteOpen = ref(false);
const deleting = ref(false);
const deleteTarget = ref<CommentView | null>(null);

const reportOpen = ref(false);
const reportTargetId = ref(0);

/* ---------- 加载 ---------- */
async function loadFirst(): Promise<void> {
  const run = ++seq;
  loading.value = true;
  loadingMore.value = false;
  error.value = null;
  loadMoreError.value = null;
  comments.value = [];
  total.value = 0;
  nextCursor.value = null;
  try {
    const res = await fetchComments(props.postId, { limit: LIMITS.commentsDefaultLimit });
    if (run !== seq) return;
    comments.value = res.items ?? [];
    total.value = typeof res.total === 'number' ? res.total : comments.value.length;
    nextCursor.value = res.nextCursor ?? null;
  } catch (e) {
    if (run !== seq) return;
    error.value = normalizeApiError(e);
  } finally {
    if (run === seq) loading.value = false;
  }
}

async function loadMore(): Promise<void> {
  if (loading.value || loadingMore.value || !nextCursor.value) return;
  const run = seq;
  loadingMore.value = true;
  loadMoreError.value = null;
  try {
    const res = await fetchComments(props.postId, {
      cursor: nextCursor.value,
      limit: LIMITS.commentsDefaultLimit,
    });
    if (run !== seq) return;
    const seen = new Set(comments.value.map((item) => item.id));
    const incoming = (res.items ?? []).filter((item) => !seen.has(item.id));
    comments.value = [...comments.value, ...incoming];
    nextCursor.value = res.nextCursor ?? null;
    if (typeof res.total === 'number') total.value = res.total;
  } catch (e) {
    if (run !== seq) return;
    loadMoreError.value = normalizeApiError(e);
  } finally {
    if (run === seq) loadingMore.value = false;
  }
}

watch(
  () => props.postId,
  () => {
    composerError.value = '';
    text.value = '';
    void loadFirst();
  },
  { immediate: true },
);

/* ---------- 输入框聚焦 ---------- */
function focusComposer(): void {
  const el = inputRef.value;
  if (!el) return;
  try {
    el.focus({ preventScroll: false });
  } catch {
    el.focus();
  }
}

watch(
  () => props.autofocus,
  (value) => {
    if (!value) return;
    void nextTick(() => {
      focusComposer();
      emit('focus-consumed');
    });
  },
  { immediate: true },
);

function clearComposerError(): void {
  if (composerError.value) composerError.value = '';
}

/* ---------- 发布评论 ---------- */
async function submitComment(): Promise<void> {
  if (submitting.value) return;
  if (overLimit.value) {
    composerError.value = '评论最多 ' + maxLength + ' 字，请精简后再发布';
    return;
  }
  const trimmed = text.value.trim();
  if (!trimmed) {
    composerError.value = '写点什么再发布吧';
    return;
  }
  submitting.value = true;
  composerError.value = '';
  const run = seq;
  try {
    const created = await createComment(props.postId, { content: trimmed });
    if (run !== seq) return;
    comments.value = [created, ...comments.value.filter((item) => item.id !== created.id)];
    total.value = total.value + 1;
    error.value = null;
    text.value = '';
    toast.success('评论已发布');
    emit('created', created);
    void nextTick(() => inputRef.value?.focus({ preventScroll: true }));
  } catch (e) {
    if (run === seq) composerError.value = errorMessage(e);
  } finally {
    submitting.value = false;
  }
}

/* ---------- 删除评论 ---------- */
function askDelete(comment: CommentView): void {
  if (deleting.value) return;
  deleteTarget.value = comment;
  deleteOpen.value = true;
}

async function confirmDelete(): Promise<void> {
  const target = deleteTarget.value;
  if (!target || deleting.value) return;
  deleting.value = true;
  try {
    await deleteComment(target.id);
    comments.value = comments.value.filter((item) => item.id !== target.id);
    total.value = Math.max(0, total.value - 1);
    deleteOpen.value = false;
    deleteTarget.value = null;
    toast.success('评论已删除');
    emit('deleted', target);
  } catch (e) {
    deleteOpen.value = false;
    toast.error(errorMessage(e));
  } finally {
    deleting.value = false;
  }
}

function onDeleteDialogOpen(value: boolean): void {
  deleteOpen.value = value;
  if (!value && !deleting.value) deleteTarget.value = null;
}

/* ---------- 举报评论 ---------- */
function openReport(comment: CommentView): void {
  reportTargetId.value = comment.id;
  reportOpen.value = true;
}

function openAuthor(comment: CommentView): void {
  emit('open-profile', comment.author.id);
}
</script>

<template>
  <section class="post-comments" :aria-label="'评论区，共 ' + total + ' 条评论'">
    <div class="post-comments__head">
      <h3 class="post-comments__title">
        <MessageCircle :size="17" aria-hidden="true" />
        <span>评论</span>
        <span class="post-comments__count" aria-hidden="true">{{ total }}</span>
      </h3>
      <span class="post-comments__order">最新优先</span>
    </div>

    <form class="post-comments__composer" novalidate @submit.prevent="submitComment">
      <label class="sr-only" :for="inputId">写下你的评论</label>
      <textarea
        :id="inputId"
        ref="inputRef"
        v-model="text"
        class="textarea post-comments__input"
        rows="2"
        placeholder="说点什么，给 TA 一点回应…"
        :aria-invalid="overLimit ? 'true' : undefined"
        :data-autofocus="autofocus ? '' : undefined"
        :disabled="submitting"
        @input="clearComposerError"
        @keydown.ctrl.enter.prevent="submitComment"
        @keydown.meta.enter.prevent="submitComment"
      ></textarea>
      <div class="post-comments__composer-row">
        <span
          class="post-comments__composer-hint"
          :class="{ 'post-comments__composer-hint--over': overLimit }"
        >
          {{ overLimit ? '评论最多 ' + maxLength + ' 字，请精简后再发布' : 'Ctrl / ⌘ + Enter 也可以发布' }}
        </span>
        <span class="char-count" :class="{ 'is-over': overLimit }" aria-live="polite">
          {{ length }}/{{ maxLength }}
        </span>
        <MeetButton
          variant="primary"
          size="sm"
          type="button"
          :loading="submitting"
          :disabled="!canSubmit"
          @click="submitComment"
        >
          <Send :size="14" aria-hidden="true" />
          {{ submitting ? '发布中…' : '发布评论' }}
        </MeetButton>
      </div>
      <div v-if="composerError" class="form-alert post-comments__error" role="alert">
        <TriangleAlert :size="15" aria-hidden="true" />
        <span>{{ composerError }}</span>
      </div>
    </form>

    <div v-if="loading" class="post-comments__skeleton" role="status" aria-live="polite">
      <span class="sr-only">正在加载评论…</span>
      <div v-for="n in 2" :key="n" class="post-comments__skeleton-row" aria-hidden="true">
        <SkeletonBlock circle width="32px" height="32px" />
        <div class="post-comments__skeleton-text">
          <SkeletonBlock width="96px" height="12px" />
          <SkeletonBlock width="86%" height="12px" />
          <SkeletonBlock width="58%" height="12px" />
        </div>
      </div>
    </div>

    <ErrorState
      v-else-if="error"
      compact
      title="评论没能加载出来"
      :message="error.message"
      retry-text="重新加载"
      :retrying="loading"
      @retry="loadFirst"
    />

    <template v-else>
      <p v-if="comments.length === 0" class="post-comments__empty">
        还没有评论，来说第一句吧。
      </p>

      <ul v-else class="post-comments__list">
        <li v-for="comment in comments" :key="comment.id" class="post-comments__item">
          <article class="post-comment" :data-comment-id="comment.id">
            <AvatarBubble :user="comment.author" size="sm" decorative />
            <div class="post-comment__main">
              <div class="post-comment__head">
                <button
                  type="button"
                  class="post-comment__author"
                  :aria-label="comment.isOwn ? '查看我的主页' : '查看 ' + comment.author.nickname + ' 的主页'"
                  @click="openAuthor(comment)"
                >
                  <span class="post-comment__nickname">{{ comment.author.nickname }}</span>
                  <span v-if="comment.isOwn" class="post-comment__self">我</span>
                </button>
                <span class="post-comment__meta">
                  <span v-if="comment.author.school?.name" class="post-comment__school">{{ comment.author.school.name }}</span>
                  <span v-if="comment.author.school?.name" aria-hidden="true">·</span>
                  <time
                    class="post-comment__time"
                    :datetime="comment.createdAt"
                    :title="formatDateTime(comment.createdAt)"
                  >{{ formatRelativeTime(comment.createdAt) }}</time>
                </span>
              </div>
              <p class="post-comment__text pre-wrap">{{ comment.content }}</p>
              <div class="post-comment__actions">
                <button
                  v-if="comment.canDelete"
                  type="button"
                  class="post-comment__action post-comment__action--danger"
                  :aria-label="'删除 ' + comment.author.nickname + ' 的评论'"
                  @click="askDelete(comment)"
                >
                  <Trash2 :size="13" aria-hidden="true" />
                  <span>删除</span>
                </button>
                <button
                  type="button"
                  class="post-comment__action"
                  :aria-label="'举报 ' + comment.author.nickname + ' 的评论'"
                  @click="openReport(comment)"
                >
                  <TriangleAlert :size="13" aria-hidden="true" />
                  <span>举报</span>
                </button>
              </div>
            </div>
          </article>
        </li>
      </ul>

      <div v-if="loadMoreError" class="inline-alert inline-alert--danger post-comments__more-error" role="alert">
        <TriangleAlert :size="15" aria-hidden="true" />
        <span class="grow">加载更多评论失败：{{ loadMoreError.message }}</span>
        <MeetButton variant="outline" size="sm" @click="loadMore">重试</MeetButton>
      </div>
      <div v-else-if="nextCursor" class="post-comments__more">
        <MeetButton variant="outline" size="sm" :loading="loadingMore" @click="loadMore">
          {{ loadingMore ? '加载中…' : '加载更多评论' }}
        </MeetButton>
      </div>
      <p v-else-if="comments.length > 0" class="post-comments__end">— 已经到底啦 —</p>
    </template>

    <ConfirmDialog
      :open="deleteOpen"
      title="删除这条评论？"
      message="删除后这条评论将不再可见，也无法恢复。"
      confirm-text="删除评论"
      cancel-text="再想想"
      tone="danger"
      icon="trash"
      :loading="deleting"
      @update:open="onDeleteDialogOpen"
      @confirm="confirmDelete"
    />
    <ReportDialog v-model:open="reportOpen" target-type="COMMENT" :target-id="reportTargetId" />
  </section>
</template>
