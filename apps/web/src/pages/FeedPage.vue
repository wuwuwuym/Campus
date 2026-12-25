<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { BookOpen, Globe, Image as ImageIcon, RefreshCw, TriangleAlert, Video } from 'lucide-vue-next';
import type { PostView } from '@meet/shared';
import PageHeader from '@/components/common/PageHeader.vue';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import FeedRightRail from '@/components/feed/FeedRightRail.vue';
import FeedSkeleton from '@/components/feed/FeedSkeleton.vue';
import PostCard from '@/components/feed/PostCard.vue';
import PostComposer from '@/components/feed/PostComposer.vue';
import PostDetailModal from '@/components/feed/PostDetailModal.vue';
import type { FeedScope } from '@/api/posts';
import { useAuthStore } from '@/stores/auth';
import { useFeedStore } from '@/stores/feed';
import { useSocialStore } from '@/stores/social';
import { useToastStore } from '@/stores/toast';

/**
 * 校园圈 /feed：
 * - 范围切换（同校圈 / 全站广场）与 ?scope 同步；范围变化即清空列表并重新分页加载
 * - 发布入口（卡片式「分享此刻…」+ 图片 / 视频图标）→ PostComposer 弹层；发布成功插入列表（scope 不匹配时刷新）
 * - 信息流：骨架 / 错误重试 / 空态 / 列表 / 加载更多与到底提示 / 刷新（下架与禁用作者的移除在刷新后生效）
 * - 右栏：FeedRightRail（名片、成就进度、泡泡机、小贴士）
 * - 详情：?post=ID 深链（打开加载、关闭移除 query、监听路由变化）；详情内点赞/评论/删除/转发同步列表
 * - 评论 / 引用转发 / 举报 / 删除确认均在 PostCard 与 PostDetailModal 内聚
 */
const route = useRoute();
const router = useRouter();
const feedStore = useFeedStore();
const socialStore = useSocialStore();
const auth = useAuthStore();
const toast = useToastStore();

/* ---------- 范围与路由 query ---------- */
function parseScope(raw: unknown): FeedScope {
  return raw === 'all' ? 'all' : 'school';
}

function parsePostId(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
}

const scope = computed<FeedScope>(() => parseScope(route.query.scope));
const detailPostId = computed<number | null>(() => parsePostId(route.query.post));
const detailOpen = computed(() => detailPostId.value !== null);

const pageSubtitle = computed(() =>
  scope.value === 'all'
    ? '全站同学的动态都在这里，跨校也能遇见同频的人。'
    : '看看同校同学正在分享什么，也把你的此刻留在这里。',
);

const creatorAvatar = computed(() => ({
  id: auth.user?.id ?? null,
  nickname: auth.profile?.nickname ?? '新同学',
  avatarUrl: auth.profile?.avatarUrl ?? null,
}));

const composerOpen = ref(false);
const detailFocusComment = ref(false);

watch(
  scope,
  (next) => {
    void feedStore.loadScope(next);
  },
  { immediate: true },
);

function setScope(next: FeedScope): void {
  if (next === scope.value) return;
  void router.replace({ query: { ...route.query, scope: next } });
}

/* ---------- 详情弹层：?post=ID 深链 ---------- */
function openDetail(postId: number, focusComment = false): void {
  if (!Number.isSafeInteger(postId) || postId <= 0) return;
  if (focusComment) detailFocusComment.value = true;
  if (detailPostId.value === postId) return;
  void router.replace({ query: { ...route.query, post: String(postId) } });
}

function handleOpenQuote(postId: number): void {
  openDetail(postId, false);
}

function closeDetail(): void {
  detailFocusComment.value = false;
  if (detailPostId.value === null) return;
  const nextQuery = { ...route.query };
  delete nextQuery.post;
  void router.replace({ query: nextQuery });
}

function onDetailOpenChange(value: boolean): void {
  if (!value) closeDetail();
}

function handleFocusComment(): void {
  detailFocusComment.value = true;
}

function handleFocusConsumed(): void {
  detailFocusComment.value = false;
}

function handleOpenProfile(userId: number): void {
  if (auth.userId === userId) {
    void router.push('/me');
    return;
  }
  void router.push('/profile/' + userId);
}

/* ---------- 发布 / 删除 / 转发后的列表同步 ---------- */
function handlePublished(_post: PostView): void {
  // 新动态属于当前用户学校：同校圈与全站广场都应包含；仅当 store 当前范围与路由不一致时兜底刷新
  if (feedStore.scope !== scope.value) {
    toast.info('动态已发布，正在为你刷新当前列表');
    void feedStore.loadScope(scope.value, { force: true });
    return;
  }
  // 之前加载失败过（列表里残留错误提示）：发布成功后顺手拉一次最新列表清理错误态
  if (feedStore.error) void feedStore.refresh();
}

function handleReposted(_post: PostView): void {
  if (feedStore.scope !== scope.value) {
    toast.info('已转发，正在为你刷新当前列表');
    void feedStore.loadScope(scope.value, { force: true });
    return;
  }
  if (feedStore.error) void feedStore.refresh();
}

function handleDeleted(postId: number): void {
  // 列表卡片删除：store 已移除；若正在看这条动态的详情则一并关闭
  if (detailPostId.value === postId) closeDetail();
}

/* ---------- 加载 / 刷新 / 加载更多 ---------- */
async function handleRefresh(): Promise<void> {
  if (feedStore.loading) return;
  await feedStore.refresh();
  if (feedStore.error) {
    if (feedStore.posts.length > 0) toast.error('刷新失败：' + feedStore.error.message);
  } else {
    toast.success('信息流已刷新');
  }
}

function handleRetry(): void {
  void feedStore.loadScope(scope.value, { force: true });
}

function handleLoadMore(): void {
  void feedStore.loadMore();
}

function openComposer(): void {
  composerOpen.value = true;
}

/* ---------- 展示状态 ---------- */
const showSkeleton = computed(() => feedStore.posts.length === 0 && feedStore.loading);
const showInitialError = computed(
  () => feedStore.posts.length === 0 && !feedStore.loading && feedStore.error !== null,
);
const showEmpty = computed(
  () => feedStore.posts.length === 0 && !feedStore.loading && feedStore.error === null && feedStore.loaded,
);
const showList = computed(() => feedStore.posts.length > 0);
const emptyDescription = computed(() =>
  scope.value === 'all'
    ? '全站广场还很安静，来发第一条动态，让同频的人看见你。'
    : '同校圈还很安静，来发第一条动态，让同频的人看见你。',
);

onMounted(() => {
  // 互关态（关注三态 / 发消息按钮）与右栏成就进度；失败不阻塞信息流
  void socialStore.loadFriends();
  void socialStore.loadAchievements();
  // 正常流程 auth 已带 profile；兜底拉取一次本人资料（失败忽略）
  if (auth.onboardingCompleted && !auth.profile) {
    void auth.refreshOverview().catch(() => undefined);
  }
});
</script>

<template>
  <div class="page feed-page">
    <PageHeader title="校园圈" :subtitle="pageSubtitle">
      <template #actions>
        <div class="tabs feed-scope" role="group" aria-label="信息流范围">
          <button
            type="button"
            class="tab feed-scope__btn"
            :class="{ 'is-active': scope === 'school' }"
            :aria-pressed="scope === 'school'"
            @click="setScope('school')"
          >
            <BookOpen :size="14" aria-hidden="true" />
            <span>同校圈</span>
          </button>
          <button
            type="button"
            class="tab feed-scope__btn"
            :class="{ 'is-active': scope === 'all' }"
            :aria-pressed="scope === 'all'"
            @click="setScope('all')"
          >
            <Globe :size="14" aria-hidden="true" />
            <span>全站广场</span>
          </button>
        </div>
        <button
          type="button"
          class="btn btn--ghost btn--icon feed-refresh"
          :class="{ 'is-spinning': feedStore.loading }"
          :disabled="feedStore.loading"
          aria-label="刷新信息流"
          title="刷新信息流"
          @click="handleRefresh"
        >
          <RefreshCw :size="18" aria-hidden="true" />
        </button>
      </template>
    </PageHeader>

    <div class="feed-layout">
      <div class="feed-main">
        <!-- 发布入口：卡片式「分享此刻…」+ 图片 / 视频图标 -->
        <section class="card feed-composer-entry" aria-label="发布动态入口">
          <AvatarBubble :user="creatorAvatar" size="md" decorative />
          <button type="button" class="feed-composer-entry__trigger" @click="openComposer">
            <span class="feed-composer-entry__placeholder">分享此刻…</span>
            <span class="feed-composer-entry__hint">记录一件小事，遇见同频的人</span>
          </button>
          <div class="feed-composer-entry__tools">
            <button
              type="button"
              class="feed-composer-entry__tool feed-composer-entry__tool--image"
              aria-label="发布带图片的动态"
              title="添加图片"
              @click="openComposer"
            >
              <ImageIcon :size="18" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="feed-composer-entry__tool feed-composer-entry__tool--video"
              aria-label="发布带视频的动态"
              title="添加视频"
              @click="openComposer"
            >
              <Video :size="18" aria-hidden="true" />
            </button>
          </div>
        </section>

        <!-- 初始骨架 -->
        <FeedSkeleton v-if="showSkeleton" :count="3" />

        <!-- 初始加载失败 -->
        <ErrorState
          v-else-if="showInitialError"
          title="信息流没能加载出来"
          :message="feedStore.error?.message || '内容暂时没能加载出来，再试一次吧。'"
          retry-text="再试一次"
          :retrying="feedStore.loading"
          @retry="handleRetry"
        />

        <!-- 空状态 -->
        <EmptyState
          v-else-if="showEmpty"
          art="feed"
          title="这里还没有动态"
          :description="emptyDescription"
          action-text="去发第一条动态"
          @action="openComposer"
        />

        <!-- 列表 -->
        <template v-else-if="showList">
          <div v-if="feedStore.error" class="inline-alert inline-alert--danger feed-refresh-error" role="alert">
            <TriangleAlert :size="15" aria-hidden="true" />
            <span class="grow">刷新失败：{{ feedStore.error.message }}。先看看之前的内容吧。</span>
            <MeetButton variant="outline" size="sm" :loading="feedStore.loading" @click="handleRefresh">
              重试
            </MeetButton>
          </div>

          <section class="feed-list" aria-label="动态列表">
            <PostCard
              v-for="(post, index) in feedStore.posts"
              :key="post.id"
              :post="post"
              :index="index"
              @open-detail="openDetail"
              @open-profile="handleOpenProfile"
              @open-quote="handleOpenQuote"
              @deleted="handleDeleted"
              @reposted="handleReposted"
            />
          </section>

          <div class="load-more feed-load-more">
            <div
              v-if="feedStore.loadMoreError"
              class="inline-alert inline-alert--danger feed-load-more__error"
              role="alert"
            >
              <TriangleAlert :size="15" aria-hidden="true" />
              <span class="grow">加载更多失败：{{ feedStore.loadMoreError.message }}</span>
              <MeetButton variant="outline" size="sm" :loading="feedStore.loadingMore" @click="handleLoadMore">
                重试
              </MeetButton>
            </div>
            <MeetButton
              v-else-if="feedStore.hasMore"
              variant="outline"
              :loading="feedStore.loadingMore"
              @click="handleLoadMore"
            >
              {{ feedStore.loadingMore ? '加载中…' : '加载更多' }}
            </MeetButton>
            <p v-else class="feed-end">— 已经看到底啦，去发一条新动态吧 —</p>
          </div>
        </template>
      </div>

      <FeedRightRail />
    </div>

    <!-- 发布弹层 -->
    <PostComposer v-model:open="composerOpen" @published="handlePublished" />

    <!-- 动态详情弹层（?post=ID） -->
    <PostDetailModal
      :open="detailOpen"
      :post-id="detailPostId"
      :focus-comment="detailFocusComment"
      @update:open="onDetailOpenChange"
      @open-profile="handleOpenProfile"
      @open-quote="handleOpenQuote"
      @reposted="handleReposted"
      @focus-comment="handleFocusComment"
      @focus-consumed="handleFocusConsumed"
    />
  </div>
</template>
