<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Flag,
  Heart,
  HeartHandshake,
  MessageCircle,
  Repeat2,
  Trash2,
  UserPlus,
} from 'lucide-vue-next';
import type { PostView } from '@meet/shared';
import ActionMenu from '@/components/common/ActionMenu.vue';
import type { ActionMenuItem } from '@/components/common/ActionMenu.vue';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import PostMedia from './PostMedia.vue';
import QuotedPost from './QuotedPost.vue';
import ReportDialog from './ReportDialog.vue';
import RepostDialog from './RepostDialog.vue';
import { errorMessage } from '@/api/errors';
import { useFeedStore } from '@/stores/feed';
import { useSocialStore } from '@/stores/social';
import { useToastStore } from '@/stores/toast';
import { codePointLength, countLines } from '@/utils/text';
import { formatDateTime, formatRelativeTime } from '@/utils/time';

/**
 * 校园圈动态卡（/feed、/me、/profile/:id 复用）：
 * - 作者行：头像 / 昵称 / 学校 / 时间；关注三态（关注 / 已关注 / 互关 + 发消息）；更多菜单（举报 / 删除自己的动态）
 * - 正文保留换行、长文折叠展开（详情模式不折叠）
 * - 媒体：PostMedia（网格 / 视频 / 灯箱）；引用转发：QuotedPost
 * - 操作栏：点赞（乐观更新 + 失败回滚 + 泡泡粒子）、评论（打开详情并聚焦输入）、转发（仅原创，引用转发弹层）、举报
 * - 评论区不在卡片内渲染（由 FeedPage 的详情弹层负责），仅显示摘要入口
 * - 整卡不绑定点击，避免劫持内部按钮
 */
const props = withDefaults(
  defineProps<{
    post: PostView;
    hideFollow?: boolean;
    detail?: boolean;
    showCommentSummary?: boolean;
    /** 列表错峰入场序号（0 起，父级可封顶） */
    index?: number;
  }>(),
  { hideFollow: false, detail: false, showCommentSummary: true, index: 0 },
);

const emit = defineEmits<{
  (e: 'open-detail', postId: number, focusComment?: boolean): void;
  (e: 'open-profile', userId: number): void;
  (e: 'open-quote', postId: number): void;
  (e: 'deleted', postId: number): void;
  (e: 'reposted', post: PostView): void;
}>();

const router = useRouter();
const feedStore = useFeedStore();
const socialStore = useSocialStore();
const toast = useToastStore();

const FOLD_LINES = 6;
const FOLD_CHARS = 210;

const rootRef = ref<HTMLElement | null>(null);
const expanded = ref(false);
const inView = ref(false);
let observer: IntersectionObserver | null = null;

const likeBusy = ref(false);
const followBusy = ref(false);
const burstActive = ref(false);
const burstKey = ref(0);
let burstTimer: ReturnType<typeof setTimeout> | null = null;

const reportOpen = ref(false);
const repostOpen = ref(false);
const deleteOpen = ref(false);
const deleting = ref(false);

const nickname = computed(() => props.post.author?.nickname?.trim() || '同学');
const schoolName = computed(() => props.post.author?.school?.name?.trim() || '');
const relativeTime = computed(() => formatRelativeTime(props.post.createdAt));
const absoluteTime = computed(() => formatDateTime(props.post.createdAt));

/** 是否展示关注 / 发消息：非本人且未被父级隐藏（/profile 自行处理关注时传 hideFollow）。 */
const showFollow = computed(() => !props.post.isOwn && !props.hideFollow);
const isMutual = computed(() => (showFollow.value ? socialStore.isMutualWith(props.post.author.id) : false));
const followState = computed<'none' | 'following' | 'mutual'>(() => {
  if (!props.post.followedByMe) return 'none';
  return isMutual.value ? 'mutual' : 'following';
});
const showMessage = computed(() => showFollow.value && followState.value === 'mutual');

const contentText = computed(() => props.post.content ?? '');
const isLong = computed(
  () => countLines(contentText.value) > FOLD_LINES || codePointLength(contentText.value) > FOLD_CHARS,
);
const folded = computed(() => !props.detail && !expanded.value && isLong.value);

/** 仅原创（非引用转发）可被引用转发；引用转发的转发按钮不显示。 */
const canRepost = computed(
  () => props.post.repostOfId === null && !props.post.quoted && !props.post.quotedUnavailable,
);

const menuItems = computed<ActionMenuItem[]>(() => {
  const items: ActionMenuItem[] = [{ key: 'report', label: '举报', icon: Flag }];
  if (props.post.isOwn) items.push({ key: 'delete', label: '删除动态', icon: Trash2, danger: true });
  return items;
});

/* ---------- 关注 / 发消息 ---------- */
async function handleFollow(): Promise<void> {
  if (followBusy.value) return;
  followBusy.value = true;
  try {
    const relationship = await feedStore.followAuthor(props.post);
    if (relationship.isMutual) toast.success('你们已互相关注，可以聊天啦');
    else toast.success('已关注 ' + nickname.value);
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    followBusy.value = false;
  }
}

function goMessage(): void {
  void router.push('/messages/' + props.post.author.id);
}

function openAuthor(): void {
  emit('open-profile', props.post.author.id);
}

/* ---------- 点赞：乐观更新（store）+ 粒子 + 失败回滚撤销粒子 ---------- */
const BURST_COLORS = ['var(--coral)', 'var(--butter)', 'var(--mint)', 'var(--lilac)', 'var(--bubble)', '#FF9382'];
const BURST_DRIFTS = [-26, -16, -6, 8, 18, 28];

function burstStyle(n: number): Record<string, string> {
  const index = Math.max(0, n - 1);
  return {
    '--s': (n % 2 === 0 ? 15 : 12) + 'px',
    '--c': BURST_COLORS[index % BURST_COLORS.length],
    '--d': index * 35 + 'ms',
    '--hx': BURST_DRIFTS[index % BURST_DRIFTS.length] + 'px',
  };
}

function triggerBurst(): void {
  burstKey.value += 1;
  burstActive.value = true;
  if (burstTimer) clearTimeout(burstTimer);
  burstTimer = setTimeout(() => {
    burstActive.value = false;
    burstTimer = null;
  }, 760);
}

function stopBurst(): void {
  if (burstTimer) {
    clearTimeout(burstTimer);
    burstTimer = null;
  }
  burstActive.value = false;
}

async function handleLike(): Promise<void> {
  if (likeBusy.value) return;
  likeBusy.value = true;
  const wasLiked = props.post.likedByMe;
  try {
    // toggleLike 在首个 await 之前完成乐观更新；失败时回滚并抛出 ApiError
    const pending = feedStore.toggleLike(props.post);
    if (!wasLiked && props.post.likedByMe) triggerBurst();
    try {
      await pending;
    } catch (e) {
      // 失败回滚：撤销粒子与提示
      stopBurst();
      toast.error(errorMessage(e));
    }
  } finally {
    likeBusy.value = false;
  }
}

/* ---------- 评论 / 转发 / 举报 / 删除 ---------- */
function openComment(): void {
  emit('open-detail', props.post.id, true);
}

function viewComments(): void {
  emit('open-detail', props.post.id, false);
}

function openQuote(postId: number): void {
  emit('open-quote', postId);
}

function onMenuSelect(key: string): void {
  if (key === 'report') {
    reportOpen.value = true;
  } else if (key === 'delete') {
    askDelete();
  }
}

function askDelete(): void {
  if (deleting.value) return;
  deleteOpen.value = true;
}

async function confirmDelete(): Promise<void> {
  if (deleting.value) return;
  deleting.value = true;
  try {
    await feedStore.deletePost(props.post.id);
    deleteOpen.value = false;
    toast.success('动态已删除');
    emit('deleted', props.post.id);
  } catch (e) {
    deleteOpen.value = false;
    toast.error(errorMessage(e));
  } finally {
    deleting.value = false;
  }
}

function onReposted(created: PostView): void {
  emit('reposted', created);
}

/* ---------- 滚动进入动效（IntersectionObserver；减少动态偏好下由 CSS 直接可见） ---------- */
onMounted(() => {
  if (props.detail || typeof IntersectionObserver === 'undefined' || !rootRef.value) {
    inView.value = true;
    return;
  }
  try {
    observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          inView.value = true;
          observer?.disconnect();
          observer = null;
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.04 },
    );
    observer.observe(rootRef.value);
  } catch {
    inView.value = true;
  }
});

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
  stopBurst();
});

watch(
  () => props.post.id,
  () => {
    expanded.value = false;
    stopBurst();
    likeBusy.value = false;
    followBusy.value = false;
    deleting.value = false;
    deleteOpen.value = false;
    reportOpen.value = false;
    repostOpen.value = false;
  },
);
</script>

<template>
  <article
    ref="rootRef"
    class="post-card card"
    :class="{
      'post-card--detail': detail,
      'post-card--inview': inView,
      'post-card--own': post.isOwn,
    }"
    :style="{ '--feed-index': Math.min(Math.max(index, 0), 8) }"
    :aria-label="(post.isOwn ? '我的动态' : nickname + ' 的动态')"
    :data-post-id="post.id"
  >
    <header class="post-card__head">
      <button
        type="button"
        class="post-card__author"
        :aria-label="post.isOwn ? '查看我的主页' : '查看 ' + nickname + ' 的主页'"
        @click="openAuthor"
      >
        <AvatarBubble :user="post.author" size="md" decorative />
        <span class="post-card__author-text">
          <span class="post-card__author-line">
            <span class="post-card__nickname">{{ nickname }}</span>
            <span v-if="post.isOwn" class="post-card__self-tag">我</span>
          </span>
          <span class="post-card__meta">
            <span v-if="schoolName" class="post-card__school">{{ schoolName }}</span>
            <span v-if="schoolName" class="post-card__dot" aria-hidden="true">·</span>
            <time class="post-card__time" :datetime="post.createdAt" :title="absoluteTime">{{ relativeTime }}</time>
          </span>
        </span>
      </button>

      <div class="post-card__head-actions">
        <template v-if="showFollow">
          <MeetButton
            v-if="followState === 'none'"
            variant="primary"
            size="sm"
            class="post-card__follow"
            :loading="followBusy"
            :aria-label="'关注 ' + nickname"
            @click="handleFollow"
          >
            <UserPlus :size="15" aria-hidden="true" />
            <span>关注</span>
          </MeetButton>
          <MeetButton
            v-else-if="followState === 'mutual'"
            variant="mint"
            size="sm"
            class="post-card__follow"
            :aria-label="'与 ' + nickname + ' 互关，查看主页'"
            @click="openAuthor"
          >
            <HeartHandshake :size="15" aria-hidden="true" />
            <span>互关</span>
          </MeetButton>
          <MeetButton
            v-else
            variant="outline"
            size="sm"
            class="post-card__follow"
            :aria-label="'已关注 ' + nickname + '，查看主页'"
            @click="openAuthor"
          >
            <Check :size="15" aria-hidden="true" />
            <span>已关注</span>
          </MeetButton>
          <button
            v-if="showMessage"
            type="button"
            class="post-card__icon-btn"
            :aria-label="'给 ' + nickname + ' 发消息'"
            title="发消息"
            @click="goMessage"
          >
            <MessageCircle :size="17" aria-hidden="true" />
          </button>
        </template>

        <ActionMenu
          :items="menuItems"
          label="更多操作"
          menu-label="动态更多操作"
          trigger-class="post-card__icon-btn post-card__more-btn"
          @select="onMenuSelect"
        />
      </div>
    </header>

    <div v-if="contentText" class="post-card__body">
      <p class="post-card__text pre-wrap" :class="{ 'post-card__text--folded': folded }">{{ contentText }}</p>
      <button
        v-if="isLong && !detail"
        type="button"
        class="post-card__fold-btn"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        <component :is="expanded ? ChevronUp : ChevronDown" :size="14" aria-hidden="true" />
        <span>{{ expanded ? '收起' : '展开全文' }}</span>
      </button>
    </div>

    <QuotedPost :post="post" @open="openQuote" />

    <PostMedia v-if="(post.media ?? []).length" :media="post.media" :author-name="nickname" />

    <div class="post-card__actions" role="group" aria-label="动态互动">
      <span class="post-card__like-wrap">
        <button
          type="button"
          class="post-card__action post-card__action--like"
          :class="{ 'is-liked': post.likedByMe }"
          :aria-pressed="post.likedByMe"
          :aria-label="post.likedByMe ? '取消点赞，当前 ' + post.likeCount + ' 个赞' : '点赞，当前 ' + post.likeCount + ' 个赞'"
          :disabled="likeBusy"
          @click="handleLike"
        >
          <Heart :size="18" :fill="post.likedByMe ? 'currentColor' : 'none'" aria-hidden="true" />
          <span class="post-card__count">{{ post.likeCount }}</span>
        </button>
        <span
          v-if="burstActive"
          :key="burstKey"
          class="like-burst like-particles post-card__like-burst"
          aria-hidden="true"
        >
          <span v-for="n in 6" :key="n" :style="burstStyle(n)">{{ n % 2 === 0 ? '♥' : '' }}</span>
        </span>
      </span>

      <button
        type="button"
        class="post-card__action post-card__action--comment"
        :aria-label="'评论，共 ' + post.commentCount + ' 条'"
        @click="openComment"
      >
        <MessageCircle :size="18" aria-hidden="true" />
        <span class="post-card__count">{{ post.commentCount }}</span>
      </button>

      <button
        v-if="canRepost"
        type="button"
        class="post-card__action post-card__action--repost"
        :aria-label="'引用转发，已转发 ' + post.repostCount + ' 次'"
        @click="repostOpen = true"
      >
        <Repeat2 :size="18" aria-hidden="true" />
        <span class="post-card__count">{{ post.repostCount }}</span>
      </button>

      <button
        type="button"
        class="post-card__action post-card__action--report"
        aria-label="举报这条动态"
        @click="reportOpen = true"
      >
        <Flag :size="15" aria-hidden="true" />
        <span>举报</span>
      </button>
    </div>

    <div v-if="showCommentSummary && !detail" class="post-card__comment-summary">
      <button
        v-if="post.commentCount > 0"
        type="button"
        class="post-card__comment-link"
        @click="viewComments"
      >
        <MessageCircle :size="14" aria-hidden="true" />
        <span>查看全部 {{ post.commentCount }} 条评论</span>
        <ArrowRight :size="14" aria-hidden="true" />
      </button>
      <button
        v-else
        type="button"
        class="post-card__comment-link post-card__comment-link--empty"
        @click="openComment"
      >
        <MessageCircle :size="14" aria-hidden="true" />
        <span>还没有评论，来说两句</span>
        <ArrowRight :size="14" aria-hidden="true" />
      </button>
    </div>

    <ReportDialog v-model:open="reportOpen" target-type="POST" :target-id="post.id" />
    <RepostDialog v-model:open="repostOpen" :post="post" @reposted="onReposted" />
    <ConfirmDialog
      :open="deleteOpen"
      title="删除这条动态？"
      message="删除后，这条动态和它的评论将不再可见，也无法恢复。"
      confirm-text="删除动态"
      cancel-text="再想想"
      tone="danger"
      icon="trash"
      :loading="deleting"
      @update:open="deleteOpen = $event"
      @confirm="confirmDelete"
    />
  </article>
</template>
