<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CircleAlert,
  ExternalLink,
  HeartHandshake,
  MessageCircle,
  RefreshCw,
  UserMinus,
  UserPlus,
} from 'lucide-vue-next';
import { ZODIAC_LABELS } from '@meet/shared';
import type { PostView, PublicProfile } from '@meet/shared';
import PageHeader from '@/components/common/PageHeader.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import SkeletonBlock from '@/components/common/SkeletonBlock.vue';
import EmptyArt from '@/components/brand/EmptyArt.vue';
import PostCard from '@/components/feed/PostCard.vue';
import ProfileCover from '@/components/profile/ProfileCover.vue';
import { ApiError, normalizeApiError } from '@/api/errors';
import { fetchPublicProfile, fetchUserPosts } from '@/api/users';
import { useAuthStore } from '@/stores/auth';
import { useSocialStore } from '@/stores/social';
import { useToastStore } from '@/stores/toast';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const social = useSocialStore();
const toast = useToastStore();

function parseId(raw: unknown): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === undefined || value === null || value === '') return null;
  if (!/^\d+$/.test(String(value))) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

const targetId = computed(() => parseId(route.params.id));
const isSelf = computed(() => targetId.value !== null && targetId.value === auth.user?.id);

const profile = ref<PublicProfile | null>(null);
const profileLoading = ref(true);
const profileError = ref<ApiError | null>(null);

const posts = ref<PostView[]>([]);
const nextCursor = ref<string | null>(null);
const postsLoading = ref(true);
const loadingMore = ref(false);
const postsError = ref<ApiError | null>(null);
const loadMoreError = ref<ApiError | null>(null);

const followBusy = ref(false);
const unfollowBusy = ref(false);
const confirmOpen = ref(false);

let seq = 0;
let postsSeq = 0;

const relationship = computed(() => profile.value?.relationship ?? null);
const isMutual = computed(() => Boolean(relationship.value?.isMutual));
const isFollowing = computed(() => Boolean(relationship.value?.isFollowing));
const isFollowedBy = computed(() => Boolean(relationship.value?.isFollowedBy));

const notFound = computed(
  () =>
    Boolean(profileError.value) &&
    (profileError.value?.status === 404 || profileError.value?.code === 'NOT_FOUND'),
);

const subtitle = computed(() =>
  profile.value
    ? profile.value.school.name +
      ' · ' +
      profile.value.mbti +
      ' · ' +
      ZODIAC_LABELS[profile.value.zodiac] +
      ' · 学号与生日不会公开'
    : '查看同频同学的公开资料与动态；学号与生日不会公开',
);

const postsEmptyAction = computed(() => (isMutual.value ? '发消息' : '去校园圈逛逛'));

function resetState(): void {
  profile.value = null;
  profileError.value = null;
  posts.value = [];
  nextCursor.value = null;
  postsError.value = null;
  loadMoreError.value = null;
  profileLoading.value = true;
  postsLoading.value = true;
  loadingMore.value = false;
  followBusy.value = false;
  unfollowBusy.value = false;
  confirmOpen.value = false;
}

async function loadProfileAndPosts(id: number): Promise<void> {
  resetState();
  const run = ++seq;
  postsSeq += 1;
  const postRun = postsSeq;
  try {
    const result = await fetchPublicProfile(id);
    if (run !== seq) return;
    profile.value = result;
  } catch (e) {
    if (run !== seq) return;
    profile.value = null;
    profileError.value = normalizeApiError(e);
    profileLoading.value = false;
    postsLoading.value = false;
    return;
  }
  profileLoading.value = false;

  try {
    const res = await fetchUserPosts(id, { cursor: null, limit: 10 });
    if (run !== seq || postRun !== postsSeq) return;
    posts.value = res.items ?? [];
    nextCursor.value = res.nextCursor ?? null;
  } catch (e) {
    if (run !== seq || postRun !== postsSeq) return;
    postsError.value = normalizeApiError(e);
  } finally {
    if (run === seq) postsLoading.value = false;
  }
}

async function refreshProfile(): Promise<void> {
  const id = targetId.value;
  if (id === null || isSelf.value) return;
  try {
    const latest = await fetchPublicProfile(id);
    if (targetId.value !== id || isSelf.value) return;
    if (profile.value) profile.value = latest;
  } catch {
    // 保留现有资料；关系已按接口响应同步
  }
}

async function loadMore(): Promise<void> {
  const id = targetId.value;
  if (id === null || loadingMore.value || nextCursor.value === null) return;
  const run = seq;
  loadingMore.value = true;
  loadMoreError.value = null;
  try {
    const res = await fetchUserPosts(id, { cursor: nextCursor.value, limit: 10 });
    if (run !== seq) return;
    const seen = new Set(posts.value.map((post) => post.id));
    posts.value = [...posts.value, ...(res.items ?? []).filter((post) => !seen.has(post.id))];
    nextCursor.value = res.nextCursor ?? null;
  } catch (e) {
    if (run === seq) loadMoreError.value = normalizeApiError(e);
  } finally {
    if (run === seq) loadingMore.value = false;
  }
}

function retryLoad(): void {
  const id = targetId.value;
  if (id !== null && !isSelf.value) void loadProfileAndPosts(id);
}

watch(
  [targetId, isSelf],
  ([id, self]) => {
    seq += 1;
    postsSeq += 1;
    profile.value = null;
    posts.value = [];
    nextCursor.value = null;
    profileError.value = null;
    postsError.value = null;
    loadMoreError.value = null;
    loadingMore.value = false;
    confirmOpen.value = false;
    if (id === null) {
      profileError.value = new ApiError('NOT_FOUND', '这位同学的主页不存在或链接有误。', 404);
      profileLoading.value = false;
      postsLoading.value = false;
      return;
    }
    if (self) {
      void router.replace('/me');
      return;
    }
    void loadProfileAndPosts(id);
  },
  { immediate: true },
);

/* ---------- 关注 / 取关 / 发消息 ---------- */
async function onFollow(): Promise<void> {
  const id = targetId.value;
  if (id === null || followBusy.value || unfollowBusy.value) return;
  followBusy.value = true;
  try {
    const rel = await social.follow(id);
    if (profile.value) {
      profile.value.relationship = {
        isSelf: false,
        isFollowing: rel.isFollowing,
        isFollowedBy: rel.isFollowedBy,
        isMutual: rel.isMutual,
      };
    }
    void refreshProfile();
    if (rel.isMutual) toast.success('你们互关了，去聊聊吧');
    else if (rel.isFollowedBy) toast.success('已回关，你们成为搭子啦');
    else toast.success('已关注 TA，等待对方回关');
  } catch (e) {
    toast.error(normalizeApiError(e).message || '关注没有成功，请稍后再试');
  } finally {
    followBusy.value = false;
  }
}

function askUnfollow(): void {
  if (unfollowBusy.value || followBusy.value) return;
  confirmOpen.value = true;
}

async function doUnfollow(): Promise<void> {
  const id = targetId.value;
  if (id === null || unfollowBusy.value) return;
  unfollowBusy.value = true;
  try {
    const rel = await social.unfollow(id);
    if (profile.value) {
      profile.value.relationship = {
        isSelf: false,
        isFollowing: rel.isFollowing,
        isFollowedBy: rel.isFollowedBy,
        isMutual: rel.isMutual,
      };
    }
    void refreshProfile();
    confirmOpen.value = false;
    toast.success('已取消关注，聊天历史将变为只读');
  } catch (e) {
    toast.error(normalizeApiError(e).message || '取关没有成功，请稍后再试');
  } finally {
    unfollowBusy.value = false;
  }
}

function sendMessage(): void {
  const id = targetId.value;
  if (id === null) return;
  void router.push('/messages/' + id);
}

function goPost(postId: number): void {
  void router.push({ path: '/feed', query: { post: String(postId) } });
}

function goAuthor(userId: number): void {
  if (userId === targetId.value) return;
  if (userId === auth.user?.id) {
    void router.push('/me');
    return;
  }
  void router.push('/profile/' + userId);
}

function goBack(): void {
  void router.back();
}

function onDeleted(postId: number): void {
  posts.value = posts.value.filter((post) => post.id !== postId);
}

function onReposted(post: PostView): void {
  if (!post) return;
  posts.value = [post, ...posts.value.filter((item) => item.id !== post.id)];
}

function onPostsEmptyAction(): void {
  if (isMutual.value) sendMessage();
  else void router.push('/feed');
}

onBeforeUnmount(() => {
  seq += 1;
  postsSeq += 1;
});
</script>

<template>
  <div class="page profile-page">
    <div v-if="isSelf" class="root-splash" role="status" aria-live="polite">
      <span class="spinner" aria-hidden="true"></span>
      <span>正在打开你的主页…</span>
    </div>

    <template v-else>
      <PageHeader title="同学主页" eyebrow="校园手账 · 公开资料" :subtitle="subtitle">
        <template #actions>
          <MeetButton variant="outline" size="sm" aria-label="返回上一页" @click="goBack">
            <ArrowLeft :size="15" aria-hidden="true" /> 返回
          </MeetButton>
        </template>
      </PageHeader>

      <!-- 资料骨架 -->
      <div v-if="profileLoading && !profile" class="card profile-cover-skeleton" aria-hidden="true">
        <div class="row">
          <SkeletonBlock circle width="88px" height="88px" />
          <div class="grow stack stack--sm">
            <SkeletonBlock width="34%" height="22px" />
            <SkeletonBlock width="52%" height="12px" />
            <SkeletonBlock width="42%" height="12px" />
          </div>
        </div>
        <SkeletonBlock width="100%" height="56px" radius="14px" />
        <div class="row">
          <SkeletonBlock width="140px" height="34px" radius="12px" />
          <SkeletonBlock width="120px" height="34px" radius="12px" />
        </div>
      </div>

      <!-- 不可见 / 已禁用 / 不存在 -->
      <section v-else-if="notFound" class="card profile-missing" role="status">
        <EmptyArt variant="search" :width="150" />
        <h2 class="profile-missing__title">这位同学暂时不可见</h2>
        <p class="profile-missing__desc">
          可能对方已被禁用、资料未完善，或者链接写错了。去校园圈看看其他同频同学吧。
        </p>
        <div class="profile-missing__actions">
          <MeetButton variant="primary" @click="router.push('/feed')">去校园圈</MeetButton>
          <MeetButton variant="outline" @click="router.push('/me')">回到我的主页</MeetButton>
          <MeetButton variant="ghost" @click="goBack">返回上一页</MeetButton>
        </div>
      </section>

      <ErrorState
        v-else-if="profileError && !profile"
        title="主页没能加载出来"
        :message="profileError.message || '请稍后再试一次。'"
        :retrying="profileLoading"
        @retry="retryLoad"
      />

      <template v-else-if="profile">
        <ProfileCover :profile="profile">
          <template #actions>
            <template v-if="isMutual">
              <MeetButton variant="primary" @click="sendMessage">
                <MessageCircle :size="16" aria-hidden="true" /> 发消息
              </MeetButton>
              <span class="pill pill--ink profile-relation-pill">
                <HeartHandshake :size="13" aria-hidden="true" /> 互关
              </span>
              <MeetButton variant="outline" :loading="unfollowBusy" @click="askUnfollow">
                <UserMinus v-if="!unfollowBusy" :size="15" aria-hidden="true" /> 取关
              </MeetButton>
              <span class="profile-relation-note">你们已经互关，可以聊天与每日打卡。</span>
            </template>
            <template v-else>
              <span v-if="isFollowing" class="pill pill--mint profile-relation-pill">
                <Check :size="13" aria-hidden="true" /> 已关注
              </span>
              <MeetButton
                v-if="!isFollowing"
                variant="primary"
                :loading="followBusy"
                :disabled="followBusy"
                @click="onFollow"
              >
                <UserPlus v-if="!followBusy" :size="16" aria-hidden="true" />
                {{ isFollowedBy ? '回关 TA' : '关注 TA' }}
              </MeetButton>
              <MeetButton v-else variant="outline" :loading="unfollowBusy" @click="askUnfollow">
                <UserMinus v-if="!unfollowBusy" :size="15" aria-hidden="true" /> 取关
              </MeetButton>
              <span class="profile-relation-note">
                {{
                  isFollowing
                    ? '已关注 TA；等对方回关后就能聊天与打卡。'
                    : isFollowedBy
                      ? 'TA 关注了你，回关后你们就成为搭子啦。'
                      : '关注后会提醒对方；互相关注后才能聊天与打卡。'
                }}
              </span>
            </template>
          </template>
        </ProfileCover>

        <section class="profile-posts" aria-labelledby="profile-posts-title">
          <div class="section-head">
            <h2 id="profile-posts-title" class="section-head__title">
              <BookOpen :size="17" aria-hidden="true" /> TA 的动态
              <span class="profile-posts__count">{{ posts.length }}</span>
            </h2>
            <MeetButton variant="outline" size="sm" :loading="postsLoading" @click="retryLoad">
              <RefreshCw v-if="!postsLoading" :size="14" aria-hidden="true" /> 刷新
            </MeetButton>
          </div>

          <div v-if="postsLoading && posts.length === 0" class="stack" aria-hidden="true">
            <div v-for="index in 2" :key="index" class="card post-skeleton">
              <div class="row">
                <SkeletonBlock circle width="42px" height="42px" />
                <div class="grow stack stack--sm">
                  <SkeletonBlock width="30%" height="13px" />
                  <SkeletonBlock width="22%" height="10px" />
                </div>
              </div>
              <SkeletonBlock width="92%" height="12px" />
              <SkeletonBlock width="76%" height="12px" />
            </div>
          </div>

          <ErrorState
            v-else-if="postsError && posts.length === 0"
            title="动态没能加载出来"
            :message="postsError.message || '请稍后再试一次。'"
            :retrying="postsLoading"
            @retry="retryLoad"
          />

          <template v-else>
            <div v-if="postsError" class="inline-alert inline-alert--danger posts-inline-error" role="alert">
              <CircleAlert :size="14" aria-hidden="true" />
              <span class="grow">刷新失败：{{ postsError.message }}</span>
              <button type="button" class="btn-link" @click="retryLoad">重试</button>
            </div>

            <EmptyState
              v-if="posts.length === 0"
              art="feed"
              title="TA 还没有发布动态"
              description="等 TA 在校园圈记下第一条日常吧——也可以先去打个招呼，认识一下。"
              :action-text="postsEmptyAction"
              @action="onPostsEmptyAction"
            />

            <template v-else>
              <div class="profile-post-list">
                <PostCard
                  v-for="post in posts"
                  :key="post.id"
                  :post="post"
                  hide-follow
                  @open-detail="goPost"
                  @open-quote="goPost"
                  @open-profile="goAuthor"
                  @deleted="onDeleted"
                  @reposted="onReposted"
                />
              </div>
              <div class="load-more profile-posts__more">
                <div v-if="loadMoreError" class="inline-alert inline-alert--danger posts-inline-error" role="alert">
                  <CircleAlert :size="14" aria-hidden="true" />
                  <span class="grow">加载更多失败：{{ loadMoreError.message }}</span>
                  <button type="button" class="btn-link" @click="loadMore">重试</button>
                </div>
                <MeetButton
                  v-else-if="nextCursor"
                  variant="outline"
                  :loading="loadingMore"
                  @click="loadMore"
                >
                  加载更多动态
                </MeetButton>
                <p v-else class="profile-posts__end">已经到底啦，共 {{ posts.length }} 条动态</p>
              </div>
            </template>
          </template>
        </section>
      </template>
    </template>

    <ConfirmDialog
      :open="confirmOpen"
      :title="profile ? '取消关注 ' + profile.nickname + '？' : '取消关注？'"
      message="取关后，你们将不再是搭子：不能继续发送消息或登记打卡，但可以继续查看历史消息。"
      description="重新互关后可以恢复聊天与打卡；已获得的成就卡会保留。"
      confirm-text="取消关注"
      cancel-text="再想想"
      tone="danger"
      icon="unfollow"
      :loading="unfollowBusy"
      @update:open="(value) => { if (!value) confirmOpen = false; }"
      @confirm="doUnfollow"
      @cancel="confirmOpen = false"
    />
  </div>
</template>
