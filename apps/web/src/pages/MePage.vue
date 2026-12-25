<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { BookOpen, CircleAlert, LogOut, Pencil, RefreshCw, Sparkles } from 'lucide-vue-next';
import type { PostView, PublicProfile } from '@meet/shared';
import PageHeader from '@/components/common/PageHeader.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import SkeletonBlock from '@/components/common/SkeletonBlock.vue';
import PostCard from '@/components/feed/PostCard.vue';
import ProfileCover from '@/components/profile/ProfileCover.vue';
import type { ProfileStatKey } from '@/components/profile/ProfileCover.vue';
import { normalizeApiError } from '@/api/errors';
import type { ApiError } from '@/api/errors';
import { fetchPublicProfile, fetchUserPosts } from '@/api/users';
import { useAuthStore } from '@/stores/auth';
import { useToastStore } from '@/stores/toast';

const router = useRouter();
const auth = useAuthStore();
const toast = useToastStore();

const myId = computed(() => auth.user?.id ?? null);

const profile = ref<PublicProfile | null>(null);
const profileLoading = ref(true);
const profileError = ref<ApiError | null>(null);

const posts = ref<PostView[]>([]);
const nextCursor = ref<string | null>(null);
const postsLoading = ref(true);
const loadingMore = ref(false);
const postsError = ref<ApiError | null>(null);
const loadMoreError = ref<ApiError | null>(null);
let postsSeq = 0;

const logoutOpen = ref(false);
const loggingOut = ref(false);

async function loadProfile(): Promise<void> {
  const id = myId.value;
  if (id === null) {
    profileLoading.value = false;
    profileError.value = null;
    return;
  }
  profileLoading.value = true;
  profileError.value = null;
  try {
    profile.value = await fetchPublicProfile(id);
  } catch (e) {
    profileError.value = normalizeApiError(e);
  } finally {
    profileLoading.value = false;
  }
}

async function loadPosts(reset = true): Promise<void> {
  const id = myId.value;
  if (id === null) {
    postsLoading.value = false;
    return;
  }
  if (!reset && (loadingMore.value || nextCursor.value === null)) return;
  const run = reset ? ++postsSeq : postsSeq;
  if (reset) {
    postsLoading.value = true;
    postsError.value = null;
    loadMoreError.value = null;
  } else {
    loadingMore.value = true;
    loadMoreError.value = null;
  }
  try {
    const res = await fetchUserPosts(id, { cursor: reset ? null : nextCursor.value, limit: 10 });
    if (run !== postsSeq) return;
    if (reset) {
      posts.value = res.items ?? [];
    } else {
      const seen = new Set(posts.value.map((post) => post.id));
      posts.value = [...posts.value, ...(res.items ?? []).filter((post) => !seen.has(post.id))];
    }
    nextCursor.value = res.nextCursor ?? null;
  } catch (e) {
    if (run !== postsSeq) return;
    const apiError = normalizeApiError(e);
    if (reset) postsError.value = apiError;
    else loadMoreError.value = apiError;
  } finally {
    if (run === postsSeq) {
      postsLoading.value = false;
      loadingMore.value = false;
    }
  }
}

function loadAll(): void {
  void loadProfile();
  void loadPosts(true);
}

function onStat(key: ProfileStatKey): void {
  if (key === 'following') void router.push({ path: '/friends', query: { tab: 'following' } });
  else if (key === 'followers') void router.push({ path: '/friends', query: { tab: 'followers' } });
  else void router.push({ path: '/friends', query: { tab: 'friends' } });
}

function goEdit(): void {
  void router.push('/settings/profile');
}

function goAchievements(): void {
  void router.push({ path: '/friends', query: { tab: 'achievements' } });
}

function goPost(postId: number): void {
  void router.push({ path: '/feed', query: { post: String(postId) } });
}

function goAuthor(userId: number): void {
  if (userId === myId.value) return;
  void router.push('/profile/' + userId);
}

function onDeleted(postId: number): void {
  posts.value = posts.value.filter((post) => post.id !== postId);
}

function onReposted(post: PostView): void {
  if (!post) return;
  posts.value = [post, ...posts.value.filter((item) => item.id !== post.id)];
}

async function confirmLogout(): Promise<void> {
  if (loggingOut.value) return;
  loggingOut.value = true;
  try {
    await auth.logout();
    logoutOpen.value = false;
    toast.success('已退出登录，期待下次再见');
    await router.replace('/login');
  } finally {
    loggingOut.value = false;
  }
}

onMounted(() => {
  loadAll();
});
</script>

<template>
  <div class="page me-page">
    <PageHeader
      title="我的主页"
      eyebrow="我的校园手账"
      subtitle="学号、生日与期望性别不会在主页展示；可在「编辑资料」中查看与修改"
    />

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
        <SkeletonBlock width="120px" height="34px" radius="12px" />
        <SkeletonBlock width="112px" height="34px" radius="12px" />
      </div>
    </div>

    <ErrorState
      v-else-if="profileError && !profile"
      title="个人主页没能加载出来"
      :message="profileError.message || '请稍后再试一次。'"
      :retrying="profileLoading"
      @retry="loadProfile"
    />

    <ProfileCover v-else-if="profile" :profile="profile" interactive-stats @stat="onStat">
      <template #actions>
        <MeetButton variant="primary" @click="goEdit">
          <Pencil :size="15" aria-hidden="true" /> 编辑资料
        </MeetButton>
        <MeetButton variant="butter" @click="goAchievements">
          <Sparkles :size="15" aria-hidden="true" /> 查看成就
        </MeetButton>
        <MeetButton variant="ghost" class="profile-logout-btn" @click="logoutOpen = true">
          <LogOut :size="15" aria-hidden="true" /> 退出登录
        </MeetButton>
      </template>
    </ProfileCover>

    <section class="profile-posts" aria-labelledby="me-posts-title">
      <div class="section-head">
        <h2 id="me-posts-title" class="section-head__title">
          <BookOpen :size="17" aria-hidden="true" /> 我的动态
          <span class="profile-posts__count">{{ posts.length }}</span>
        </h2>
        <MeetButton variant="outline" size="sm" :loading="postsLoading" @click="loadPosts(true)">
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
          <SkeletonBlock width="100%" height="120px" radius="16px" />
        </div>
      </div>

      <ErrorState
        v-else-if="postsError && posts.length === 0"
        title="动态没能加载出来"
        :message="postsError.message || '请稍后再试一次。'"
        :retrying="postsLoading"
        @retry="loadPosts(true)"
      />

      <template v-else>
        <div v-if="postsError" class="inline-alert inline-alert--danger posts-inline-error" role="alert">
          <CircleAlert :size="14" aria-hidden="true" />
          <span class="grow">刷新失败：{{ postsError.message }}</span>
          <button type="button" class="btn-link" @click="loadPosts(true)">重试</button>
        </div>

        <EmptyState
          v-if="posts.length === 0"
          art="feed"
          title="还没有发布动态"
          description="把今天的心情、校园角落或搭子日常记下来，同频的人会看见。"
          action-text="去校园圈发布"
          secondary-text="去缘分扭蛋"
          @action="router.push('/feed')"
          @secondary="router.push('/match')"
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
              <button type="button" class="btn-link" @click="loadPosts(false)">重试</button>
            </div>
            <MeetButton
              v-else-if="nextCursor"
              variant="outline"
              :loading="loadingMore"
              @click="loadPosts(false)"
            >
              加载更多动态
            </MeetButton>
            <p v-else class="profile-posts__end">已经到底啦，共 {{ posts.length }} 条动态</p>
          </div>
        </template>
      </template>
    </section>

    <ConfirmDialog
      :open="logoutOpen"
      title="退出登录？"
      message="退出后需要重新输入学号和密码登录；未发送的草稿不会保留。"
      description="下次登录仍可继续看到你的资料、动态、搭子与成就卡。"
      confirm-text="退出登录"
      cancel-text="再想想"
      tone="danger"
      icon="logout"
      :loading="loggingOut"
      @update:open="logoutOpen = $event"
      @confirm="confirmLogout"
      @cancel="logoutOpen = false"
    />
  </div>
</template>
