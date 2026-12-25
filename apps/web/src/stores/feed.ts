import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { CreatePostInput, PostView, Relationship } from '@meet/shared';
import * as postsApi from '@/api/posts';
import type { FeedScope } from '@/api/posts';
import { normalizeApiError } from '@/api/errors';
import type { ApiError } from '@/api/errors';
import { useSocialStore } from './social';

const PAGE_LIMIT = 10;

function cloneLikeState(count: number): number {
  return Math.max(0, count);
}

/**
 * 校园圈信息流 store（由 FeedPage / PostCard / 详情弹层共用）：
 * - scope: school（同校圈）| all（全站广场）
 * - posts / nextCursor / loading / error / loadMoreError
 * - publishPost / publishRepost 成功后 prepend
 * - toggleLike：乐观更新 + 失败回滚（同时镜像到列表内同 id 帖子）
 * - followAuthor：关注作者并同步列表内该作者所有帖子的 followedByMe
 * - 评论 / 删除 等局部变更：patchPost / syncPost / adjustCommentCount / removePostLocal
 * 测试可 mock '@/api/posts' 与 '@/api/follows'。
 */
export const useFeedStore = defineStore('feed', () => {
  const scope = ref<FeedScope>('school');
  const posts = ref<PostView[]>([]);
  const nextCursor = ref<string | null>(null);
  const loading = ref(false);
  const loadingMore = ref(false);
  const loaded = ref(false);
  const error = ref<ApiError | null>(null);
  const loadMoreError = ref<ApiError | null>(null);

  let seq = 0;
  const pendingLikeIds = new Set<number>();
  const pendingFollowIds = new Set<number>();
  const pendingDeleteIds = new Set<number>();

  const hasMore = computed(() => nextCursor.value !== null);
  const isEmpty = computed(() => loaded.value && posts.value.length === 0);

  function resetLocal(): void {
    seq += 1;
    scope.value = 'school';
    posts.value = [];
    nextCursor.value = null;
    loading.value = false;
    loadingMore.value = false;
    loaded.value = false;
    error.value = null;
    loadMoreError.value = null;
    pendingLikeIds.clear();
    pendingFollowIds.clear();
    pendingDeleteIds.clear();
  }

  async function fetchPosts(reset: boolean): Promise<void> {
    if (!reset) {
      if (loading.value || loadingMore.value || !nextCursor.value) return;
      const run = seq;
      loadingMore.value = true;
      loadMoreError.value = null;
      try {
        const res = await postsApi.fetchFeed({
          scope: scope.value,
          cursor: nextCursor.value,
          limit: PAGE_LIMIT,
        });
        if (run !== seq) return;
        const seen = new Set(posts.value.map((post) => post.id));
        const incoming = (res.items ?? []).filter((post) => !seen.has(post.id));
        posts.value = [...posts.value, ...incoming];
        nextCursor.value = res.nextCursor ?? null;
      } catch (e) {
        if (run === seq) loadMoreError.value = normalizeApiError(e);
      } finally {
        if (run === seq) loadingMore.value = false;
      }
      return;
    }
    const run = ++seq;
    loading.value = true;
    error.value = null;
    loadMoreError.value = null;
    try {
      const res = await postsApi.fetchFeed({ scope: scope.value, cursor: null, limit: PAGE_LIMIT });
      if (run !== seq) return;
      posts.value = res.items ?? [];
      nextCursor.value = res.nextCursor ?? null;
      loaded.value = true;
    } catch (e) {
      if (run !== seq) return;
      error.value = normalizeApiError(e);
    } finally {
      if (run === seq) loading.value = false;
    }
  }

  /**
   * 加载指定范围：范围变化时清空列表并重新拉取；同一范围已加载则不重复请求（除非 force）。
   * 错误后重试 / 手动刷新传 { force: true }。
   */
  async function loadScope(next: FeedScope, options: { force?: boolean } = {}): Promise<void> {
    const changed = next !== scope.value;
    if (changed) {
      scope.value = next;
      posts.value = [];
      nextCursor.value = null;
      loaded.value = false;
    }
    if (!changed && loaded.value && !error.value && !options.force) return;
    await fetchPosts(true);
  }

  /** 重新拉取当前范围第一页（重试 / 刷新，不清空旧列表直到返回）。 */
  async function refresh(): Promise<void> {
    await fetchPosts(true);
  }

  async function loadMore(): Promise<void> {
    await fetchPosts(false);
  }

  /** 插入新动态到列表顶部（发布 / 转发成功后）。 */
  function prependPost(post: PostView): void {
    if (!post || typeof post.id !== 'number') return;
    posts.value = [post, ...posts.value.filter((item) => item.id !== post.id)];
    loaded.value = true;
  }

  /** 用最新 PostView 覆盖列表中的同 id 项（保留原数组位置）。 */
  function syncPost(post: PostView | null | undefined): void {
    if (!post) return;
    const index = posts.value.findIndex((item) => item.id === post.id);
    if (index >= 0) posts.value[index] = post;
  }

  /** 局部更新列表内某条动态。 */
  function patchPost(postId: number, patch: Partial<PostView>): void {
    const item = posts.value.find((entry) => entry.id === postId);
    if (item) Object.assign(item, patch);
  }

  function removePostLocal(postId: number): void {
    posts.value = posts.value.filter((post) => post.id !== postId);
  }

  /** 评论数增减（发评论 +1 / 删评论 -1），同步列表内同 id 项。 */
  function adjustCommentCount(postId: number, delta: number): void {
    const item = posts.value.find((entry) => entry.id === postId);
    if (item) item.commentCount = Math.max(0, item.commentCount + delta);
  }

  /** 发布原创：成功后插入列表并返回新动态。失败抛出 ApiError。 */
  async function publishPost(input: CreatePostInput): Promise<PostView> {
    const post = await postsApi.createPost(input);
    prependPost(post);
    return post;
  }

  /** 引用转发：成功后插入列表并返回新动态。失败抛出 ApiError。 */
  async function publishRepost(postId: number, content?: string): Promise<PostView> {
    const post = await postsApi.repostPost(postId, { content });
    prependPost(post);
    return post;
  }

  /** 删除动态：成功后从列表移除；失败抛出 ApiError（保留列表项）。 */
  async function deletePost(postId: number): Promise<void> {
    if (pendingDeleteIds.has(postId)) return;
    pendingDeleteIds.add(postId);
    try {
      await postsApi.deletePost(postId);
      removePostLocal(postId);
    } finally {
      pendingDeleteIds.delete(postId);
    }
  }

  /**
   * 点赞 / 取消点赞（乐观更新 + 失败回滚）。
   * - 立即切换入参 post 的 likedByMe / likeCount，并镜像到列表同 id 项
   * - 请求成功以服务端 { liked, likeCount } 为准
   * - 失败回滚到原值并抛出 ApiError（调用方提示并撤销粒子）
   * - 返回最终 liked 状态
   */
  async function toggleLike(post: PostView): Promise<boolean> {
    if (!post || typeof post.id !== 'number') return false;
    if (pendingLikeIds.has(post.id)) return post.likedByMe;
    pendingLikeIds.add(post.id);
    const postId = post.id;
    const previousLiked = post.likedByMe;
    const previousCount = post.likeCount;
    const nextLiked = !previousLiked;
    const apply = (liked: boolean, count: number): void => {
      post.likedByMe = liked;
      post.likeCount = cloneLikeState(count);
      const item = posts.value.find((entry) => entry.id === postId);
      if (item && item !== post) {
        item.likedByMe = liked;
        item.likeCount = cloneLikeState(count);
      }
    };
    apply(nextLiked, previousCount + (nextLiked ? 1 : -1));
    try {
      const res = nextLiked ? await postsApi.likePost(postId) : await postsApi.unlikePost(postId);
      const liked = typeof res?.liked === 'boolean' ? res.liked : nextLiked;
      const count = typeof res?.likeCount === 'number' ? res.likeCount : previousCount + (liked ? 1 : 0) - (previousLiked ? 1 : 0);
      // 计数兜底：若服务端只返回最终状态，优先服务端数值
      apply(liked, typeof res?.likeCount === 'number' ? res.likeCount : count);
      return liked;
    } catch (e) {
      apply(previousLiked, previousCount);
      throw normalizeApiError(e);
    } finally {
      pendingLikeIds.delete(postId);
    }
  }

  /** 将某作者的关系同步到列表内其所有动态（关注 / 互关状态）。 */
  function applyFollowToAuthor(authorId: number, relationship: Relationship): void {
    for (const item of posts.value) {
      if (item.author.id === authorId) {
        item.followedByMe = Boolean(relationship.isFollowing);
      }
    }
  }

  /**
   * 关注动态作者（仅用于尚未关注的作者）：调用关注接口并同步列表内同作者动态。
   * 互关状态由 social store 的 isMutualWith 推导（关注成功后已写入提示）。
   * 失败抛出 ApiError（按钮状态保持未关注）。
   */
  async function followAuthor(post: PostView): Promise<Relationship> {
    if (!post || post.isOwn) {
      return {
        isFollowing: post?.followedByMe ?? false,
        isFollowedBy: false,
        isMutual: false,
      };
    }
    const authorId = post.author.id;
    if (pendingFollowIds.has(authorId)) {
      const social = useSocialStore();
      return {
        isFollowing: post.followedByMe,
        isFollowedBy: false,
        isMutual: social.isMutualWith(authorId),
      };
    }
    pendingFollowIds.add(authorId);
    try {
      const social = useSocialStore();
      const relationship = await social.follow(authorId);
      post.followedByMe = Boolean(relationship.isFollowing);
      applyFollowToAuthor(authorId, relationship);
      return relationship;
    } finally {
      pendingFollowIds.delete(authorId);
    }
  }

  return {
    scope,
    posts,
    nextCursor,
    loading,
    loadingMore,
    loaded,
    error,
    loadMoreError,
    hasMore,
    isEmpty,
    resetLocal,
    loadScope,
    refresh,
    loadMore,
    prependPost,
    syncPost,
    patchPost,
    removePostLocal,
    adjustCommentCount,
    publishPost,
    publishRepost,
    deletePost,
    toggleLike,
    followAuthor,
    applyFollowToAuthor,
  };
});
