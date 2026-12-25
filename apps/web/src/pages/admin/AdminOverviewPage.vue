<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  ArrowRight,
  BadgeCheck,
  CheckCheck,
  CircleAlert,
  ClipboardList,
  FileText,
  Flag,
  MessageSquare,
  RefreshCw,
  School,
  Sparkles,
  Users,
} from 'lucide-vue-next';
import type { AdminReportItem, AdminStats } from '@meet/shared';
import { REPORT_REASON_LABELS } from '@meet/shared';
import { adminErrorText, fetchAdminReports, fetchAdminStats } from '@/api/admin';
import PageHeader from '@/components/common/PageHeader.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import SkeletonBlock from '@/components/common/SkeletonBlock.vue';
import AdminStatCard from '@/components/admin/AdminStatCard.vue';
import { useAdminStore } from '@/stores/admin';
import { excerpt } from '@/utils/text';
import { formatRelativeTime } from '@/utils/time';

/**
 * 管理概览：统计卡网格（用户 / 学校 / 白名单 / 动态 / 评论 / 举报 / 扭蛋 / 打卡 / 成就）
 * + 待处理举报快捷列表（前 5 条，点击带 focus 进入 /admin/reports）。
 * 加载骨架 / 错误重试 / 刷新；管理数据变更（admin.dataRevision）时自动重取。
 */
const admin = useAdminStore();
const router = useRouter();

const stats = ref<AdminStats | null>(null);
const statsLoading = ref(false);
const statsError = ref<string | null>(null);
let statsSeq = 0;

const pending = ref<AdminReportItem[]>([]);
const pendingTotal = ref(0);
const pendingLoading = ref(false);
const pendingLoaded = ref(false);
const pendingError = ref<string | null>(null);
let pendingSeq = 0;

const refreshing = ref(false);

async function loadStats(): Promise<void> {
  const mySeq = ++statsSeq;
  statsLoading.value = true;
  statsError.value = null;
  try {
    const res = await fetchAdminStats();
    if (mySeq !== statsSeq) return;
    stats.value = res;
  } catch (error) {
    if (mySeq !== statsSeq) return;
    statsError.value = adminErrorText(error);
  } finally {
    if (mySeq === statsSeq) statsLoading.value = false;
  }
}

async function loadPending(): Promise<void> {
  const mySeq = ++pendingSeq;
  pendingLoading.value = true;
  pendingError.value = null;
  try {
    const res = await fetchAdminReports({ status: 'PENDING', page: 1, pageSize: 5 });
    if (mySeq !== pendingSeq) return;
    pending.value = Array.isArray(res?.items) ? res.items : [];
    pendingTotal.value = Math.max(0, Number(res?.total) || 0);
    pendingLoaded.value = true;
  } catch (error) {
    if (mySeq !== pendingSeq) return;
    pendingError.value = adminErrorText(error);
  } finally {
    if (mySeq === pendingSeq) pendingLoading.value = false;
  }
}

async function refresh(): Promise<void> {
  if (refreshing.value) return;
  refreshing.value = true;
  try {
    await Promise.all([loadStats(), loadPending()]);
  } finally {
    refreshing.value = false;
  }
}

function openReports(focusId?: number): void {
  if (focusId === undefined) {
    void router.push({ path: '/admin/reports' });
    return;
  }
  void router.push({ path: '/admin/reports', query: { focus: String(focusId) } });
}

function reporterName(item: AdminReportItem): string {
  return item.reporter.nickname?.trim() || `用户 #${item.reporter.id}`;
}

function reasonLabel(item: AdminReportItem): string {
  return REPORT_REASON_LABELS[item.reason] ?? item.reason;
}

function targetExcerpt(item: AdminReportItem): string {
  if (!item.target) return '目标内容已不存在或不可用';
  return excerpt(item.target.content, 60) || '（无文字内容）';
}

onMounted(() => {
  void refresh();
});

watch(
  () => admin.dataRevision,
  () => {
    void refresh();
  },
);
</script>

<template>
  <div class="page admin-page admin-overview">
    <PageHeader eyebrow="管理后台" title="概览" subtitle="一眼了解校园的活跃与安全状况。">
      <template #actions>
        <MeetButton
          variant="outline"
          :loading="refreshing"
          data-testid="overview-refresh"
          @click="refresh"
        >
          <RefreshCw :size="15" aria-hidden="true" />
          刷新数据
        </MeetButton>
      </template>
    </PageHeader>

    <section class="admin-overview__stats" aria-label="站点统计" :aria-busy="refreshing ? 'true' : undefined">
      <div v-if="!stats && statsError" class="card admin-overview__error">
        <ErrorState
          title="概览数据加载失败"
          :message="statsError"
          retry-text="重新加载"
          :retrying="statsLoading"
          @retry="loadStats"
        />
      </div>

      <div v-else-if="!stats" class="admin-stat-grid" data-testid="overview-stats-skeleton" aria-hidden="true">
        <div v-for="n in 9" :key="n" class="admin-stat admin-stat--skeleton">
          <SkeletonBlock width="42%" height="12px" />
          <SkeletonBlock width="34%" height="30px" radius="10px" />
          <SkeletonBlock width="72%" height="12px" />
        </div>
      </div>

      <template v-else>
        <p v-if="statsError" class="inline-alert inline-alert--danger admin-overview__inline-error" role="alert">
          <CircleAlert :size="16" aria-hidden="true" />
          <span class="grow">{{ statsError }}（显示的是上次加载的数据）</span>
          <button type="button" class="btn-link" @click="loadStats">重试</button>
        </p>
        <div class="admin-stat-grid" data-testid="overview-stats">
          <AdminStatCard stat="users" label="用户" :value="stats.users.total" :icon="Users" tone="coral">
            <span class="admin-stat__chip">活跃 <b>{{ stats.users.active }}</b></span>
            <span class="admin-stat__chip" :class="{ 'admin-stat__chip--danger': stats.users.disabled > 0 }">
              已禁用 <b>{{ stats.users.disabled }}</b>
            </span>
            <span class="admin-stat__chip">已完善资料 <b>{{ stats.users.onboarded }}</b></span>
          </AdminStatCard>

          <AdminStatCard stat="schools" label="学校" :value="stats.schools" :icon="School" tone="butter">
            <span class="admin-stat__chip">合作校园 <b>{{ stats.schools }}</b> 所</span>
          </AdminStatCard>

          <AdminStatCard
            stat="whitelist"
            label="白名单"
            :value="stats.whitelist.total"
            :icon="ClipboardList"
            tone="mint"
          >
            <span class="admin-stat__chip">已使用 <b>{{ stats.whitelist.used }}</b></span>
            <span class="admin-stat__chip">未使用 <b>{{ stats.whitelist.unused }}</b></span>
          </AdminStatCard>

          <AdminStatCard stat="posts" label="动态" :value="stats.posts.total" :icon="FileText" tone="lilac">
            <span class="admin-stat__chip">活跃 <b>{{ stats.posts.active }}</b></span>
            <span class="admin-stat__chip">已下架 <b>{{ stats.posts.removed }}</b></span>
          </AdminStatCard>

          <AdminStatCard
            stat="comments"
            label="评论"
            :value="stats.comments.total"
            :icon="MessageSquare"
            tone="bubble"
          >
            <span class="admin-stat__chip">活跃 <b>{{ stats.comments.active }}</b></span>
            <span class="admin-stat__chip">已下架 <b>{{ stats.comments.removed }}</b></span>
          </AdminStatCard>

          <AdminStatCard
            stat="reports"
            label="待处理举报"
            :value="stats.reports.pending"
            :icon="Flag"
            tone="coral"
            :highlight="stats.reports.pending > 0"
          >
            <span class="admin-stat__chip">已处理 <b>{{ stats.reports.resolved }}</b></span>
            <button
              v-if="stats.reports.pending > 0"
              type="button"
              class="btn-link admin-stat__link"
              @click="openReports()"
            >
              去处理 <ArrowRight :size="13" aria-hidden="true" />
            </button>
            <span v-else class="admin-stat__chip admin-stat__chip--ok">暂无待处理</span>
          </AdminStatCard>

          <AdminStatCard stat="matches" label="扭蛋记录" :value="stats.matches" :icon="Sparkles" tone="lilac">
            <span class="admin-stat__chip">累计抽取次数</span>
          </AdminStatCard>

          <AdminStatCard stat="checkins" label="打卡" :value="stats.checkins" :icon="CheckCheck" tone="mint">
            <span class="admin-stat__chip">好友累计打卡</span>
          </AdminStatCard>

          <AdminStatCard
            stat="achievements"
            label="成就解锁"
            :value="stats.achievements"
            :icon="BadgeCheck"
            tone="butter"
          >
            <span class="admin-stat__chip">已解锁成就记录</span>
          </AdminStatCard>
        </div>
      </template>
    </section>

    <section class="admin-pending card" aria-labelledby="admin-pending-title">
      <div class="admin-pending__head">
        <div class="admin-pending__head-text">
          <h2 id="admin-pending-title" class="admin-pending__title">
            <Flag :size="17" aria-hidden="true" />
            待处理举报
            <span v-if="pendingLoaded" class="pill pill--sm pill--coral" data-testid="overview-pending-count">
              待处理 {{ pendingTotal }}
            </span>
          </h2>
          <p class="admin-pending__sub">最新 5 条待处理举报；点击任一条进入「举报处理」继续审核。</p>
        </div>
        <MeetButton variant="outline" size="sm" data-testid="overview-all-reports" @click="openReports()">
          全部举报
          <ArrowRight :size="14" aria-hidden="true" />
        </MeetButton>
      </div>

      <div v-if="pendingError" class="inline-alert inline-alert--danger admin-pending__inline-error" role="alert">
        <CircleAlert :size="16" aria-hidden="true" />
        <span class="grow">{{ pendingError }}</span>
        <button type="button" class="btn-link" @click="loadPending">重试</button>
      </div>

      <div
        v-if="!pendingLoaded && !pendingError"
        class="admin-pending__skeleton"
        data-testid="overview-pending-skeleton"
        aria-hidden="true"
      >
        <div v-for="n in 3" :key="n" class="admin-pending__skeleton-row">
          <SkeletonBlock width="34px" height="34px" circle />
          <div class="grow admin-pending__skeleton-lines">
            <SkeletonBlock width="42%" height="13px" />
            <SkeletonBlock width="76%" height="12px" />
          </div>
        </div>
      </div>

      <EmptyState
        v-else-if="pendingLoaded && pending.length === 0 && !pendingError"
        art="bell"
        title="当前没有待处理的举报"
        description="校园圈暂时很清爽；有新举报时会出现在这里。"
        :art-width="120"
        compact
      />

      <ul v-else-if="pending.length > 0" class="admin-pending__list" data-testid="overview-pending-list">
        <li v-for="item in pending" :key="item.id">
          <button type="button" class="admin-pending__item" @click="openReports(item.id)">
            <span class="admin-pending__badge" aria-hidden="true"><Flag :size="15" /></span>
            <span class="admin-pending__body">
              <span class="admin-pending__line">
                <b class="admin-pending__reporter">{{ reporterName(item) }}</b>
                <span class="muted">举报{{ item.targetType === 'COMMENT' ? '评论' : '动态' }} · {{ reasonLabel(item) }}</span>
                <span class="admin-pending__time">{{ formatRelativeTime(item.createdAt) }}</span>
              </span>
              <span class="admin-pending__excerpt">{{ targetExcerpt(item) }}</span>
            </span>
            <ArrowRight class="admin-pending__arrow" :size="16" aria-hidden="true" />
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>
