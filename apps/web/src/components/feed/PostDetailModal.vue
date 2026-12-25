<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { PostView } from '@meet/shared';
import BaseModal from '@/components/common/BaseModal.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import SkeletonBlock from '@/components/common/SkeletonBlock.vue';
import PostCard from './PostCard.vue';
import PostComments from './PostComments.vue';
import { fetchPost } from '@/api/posts';
import { normalizeApiError } from '@/api/errors';
import type { ApiError } from '@/api/errors';
import { useFeedStore } from '@/stores/feed';

/**
 * 动态详情弹层（/feed?post=ID 深链由 FeedPage 解析并传入 postId）：
 * - 打开时 GET /posts/:id；不可用（404 等）展示错误态，404 时同时把该动态从列表移除
 * - 详情模式渲染 PostCard（不折叠、无评论摘要）+ PostComments（最新优先 / 加载更多 / 发布 / 删除 / 举报）
 * - 点赞 / 评论 / 删除 / 转发在详情与列表同步（feedStore.toggleLike / adjustCommentCount / deletePost / patchPost）
 * - 点击引用卡 → emit open-quote，由 FeedPage 切换 ?post= 到原动态；关闭由 FeedPage 移除 query
 */
const props = withDefaults(
  defineProps<{
    open: boolean;
    postId: number | null;
    /** 本次打开是否聚焦评论输入框（由「评论」按钮触发） */
    focusComment?: boolean;
  }>(),
  { focusComment: false },
);

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'open-profile', userId: number): void;
  (e: 'open-quote', postId: number): void;
  (e: 'reposted', post: PostView): void;
  (e: 'focus-comment'): void;
  (e: 'focus-consumed'): void;
}>();

const feedStore = useFeedStore();
const post = ref<PostView | null>(null);
const loading = ref(false);
const error = ref<ApiError | null>(null);
let seq = 0;

async function load(): Promise<void> {
  const id = props.postId;
  if (!props.open || id === null) return;
  const run = ++seq;
  loading.value = true;
  error.value = null;
  post.value = null;
  try {
    const data = await fetchPost(id);
    if (run !== seq) return;
    post.value = data;
  } catch (e) {
    if (run !== seq) return;
    const apiError = normalizeApiError(e);
    error.value = apiError;
    if (apiError.code === 'NOT_FOUND') feedStore.removePostLocal(id);
  } finally {
    if (run === seq) loading.value = false;
  }
}

watch(
  () => [props.open, props.postId] as const,
  ([open, id]) => {
    if (!open || id === null) {
      seq += 1;
      loading.value = false;
      error.value = null;
      post.value = null;
      return;
    }
    void load();
  },
  { immediate: true },
);

const errorMessage = computed(() => {
  if (error.value?.code === 'NOT_FOUND') return '原动态可能已被删除或不可用，去看看别的动态吧。';
  return error.value?.message || '内容暂时没能加载出来，再试一次吧。';
});

onBeforeUnmount(() => {
  // 卸载后丢弃在途详情请求结果
  seq += 1;
});

function close(): void {
  emit('update:open', false);
}

function onCardOpenDetail(_postId: number, focusComment?: boolean): void {
  if (focusComment) emit('focus-comment');
}

function onCardDeleted(): void {
  // 删除已由 PostCard 完成（store 移除列表项）；这里关闭详情，FeedPage 移除 ?post
  emit('update:open', false);
}

function onCommentCreated(): void {
  const current = post.value;
  if (!current) return;
  current.commentCount = Math.max(0, current.commentCount) + 1;
  feedStore.adjustCommentCount(current.id, 1);
}

function onCommentDeleted(): void {
  const current = post.value;
  if (!current) return;
  current.commentCount = Math.max(0, current.commentCount) - 1;
  feedStore.adjustCommentCount(current.id, -1);
}
</script>

<template>
  <BaseModal :open="open" size="lg" title="动态详情" @close="close">
    <div class="feed-detail">
      <div v-if="loading" class="feed-detail__loading" role="status" aria-live="polite">
        <span class="sr-only">正在加载动态…</span>
        <div class="feed-detail__skeleton-head" aria-hidden="true">
          <SkeletonBlock circle width="42px" height="42px" />
          <div class="feed-detail__skeleton-lines">
            <SkeletonBlock width="140px" height="14px" />
            <SkeletonBlock width="200px" height="11px" />
          </div>
        </div>
        <div class="feed-detail__skeleton-body" aria-hidden="true">
          <SkeletonBlock width="100%" height="14px" />
          <SkeletonBlock width="88%" height="14px" />
          <SkeletonBlock width="70%" height="14px" />
          <SkeletonBlock width="100%" height="180px" radius="16px" />
        </div>
        <div class="feed-detail__skeleton-actions" aria-hidden="true">
          <SkeletonBlock width="68px" height="28px" radius="999px" />
          <SkeletonBlock width="68px" height="28px" radius="999px" />
          <SkeletonBlock width="68px" height="28px" radius="999px" />
        </div>
      </div>

      <ErrorState
        v-else-if="error"
        compact
        title="这条动态暂时看不了"
        :message="errorMessage"
        retry-text="再试一次"
        :retrying="loading"
        secondary-text="关闭"
        @retry="load"
        @secondary="close"
      />

      <template v-else-if="post">
        <PostCard
          :post="post"
          detail
          :show-comment-summary="false"
          @open-detail="onCardOpenDetail"
          @open-profile="emit('open-profile', $event)"
          @open-quote="emit('open-quote', $event)"
          @deleted="onCardDeleted"
          @reposted="emit('reposted', $event)"
        />
        <PostComments
          :post-id="post.id"
          :autofocus="focusComment"
          @created="onCommentCreated"
          @deleted="onCommentDeleted"
          @open-profile="emit('open-profile', $event)"
          @focus-consumed="emit('focus-consumed')"
        />
      </template>

      <div v-else class="feed-detail__idle" aria-hidden="true"></div>
    </div>
  </BaseModal>
</template>
