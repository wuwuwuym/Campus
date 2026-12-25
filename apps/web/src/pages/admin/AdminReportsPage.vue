<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  CircleAlert,
  CircleSlash,
  EyeOff,
  FileText,
  Flag,
  Info,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
} from 'lucide-vue-next';
import { NPagination } from 'naive-ui';
import type { AdminReportItem, ReportAction } from '@meet/shared';
import { REPORT_REASON_LABELS } from '@meet/shared';
import {
  ADMIN_REPORT_PAGE_SIZE,
  adminErrorText,
  fetchAdminReports,
  resolveAdminReport,
} from '@/api/admin';
import type { AdminReportFilter } from '@/api/admin';
import { errorCode } from '@/api/errors';
import PageHeader from '@/components/common/PageHeader.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import Pill from '@/components/common/Pill.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import SkeletonBlock from '@/components/common/SkeletonBlock.vue';
import ReportResolveDialog from '@/components/admin/ReportResolveDialog.vue';
import { useAdminList } from '@/components/admin/useAdminList';
import { useAdminFeedback } from '@/components/admin/useAdminFeedback';
import { useAdminStore } from '@/stores/admin';
import { formatDateTime } from '@/utils/time';

/**
 * 举报处理：状态页签（待处理默认 / 已处理 / 全部）+ 分页卡片列表；
 * 卡片展示举报人、原因、补充说明、目标快照（类型 / 作者 / 内容 / 状态 / 媒体数）与处理结果；
 * 待处理可「下架内容」或「驳回举报」：弹窗填写处理备注（≤200）并说明后果，确认即二次确认；
 * 处理后刷新列表、标记概览数据变化并提示；重复处理 409 REPORT_ALREADY_HANDLED 自动刷新；
 * 不提供撤销。支持 ?status= 与 ?focus=ID（从概览待处理快捷入口高亮定位）。
 */
const admin = useAdminStore();
const feedback = useAdminFeedback();
const route = useRoute();
const router = useRouter();

const TABS: { value: AdminReportFilter; label: string }[] = [
  { value: 'PENDING', label: '待处理' },
  { value: 'RESOLVED', label: '已处理' },
  { value: 'ALL', label: '全部' },
];

function parseStatus(raw: unknown): AdminReportFilter {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === 'RESOLVED' || value === 'ALL' || value === 'PENDING') return value;
  return 'PENDING';
}

function parseFocus(raw: unknown): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

const status = ref<AdminReportFilter>(parseStatus(route.query.status));
const focusId = ref<number | null>(parseFocus(route.query.focus));
const highlightedId = ref<number | null>(null);

const {
  items,
  total,
  page,
  pageSize,
  loading,
  loaded,
  error,
  load,
  changePage,
  resetAndLoad,
  reloadAfterMutation,
} = useAdminList<AdminReportItem>(
  (nextPage, nextPageSize) =>
    fetchAdminReports({ status: status.value, page: nextPage, pageSize: nextPageSize }),
  { pageSize: ADMIN_REPORT_PAGE_SIZE },
);

const refreshing = ref(false);
const tabEls = ref<HTMLButtonElement[]>([]);

const resolveState = ref<{ report: AdminReportItem; action: ReportAction } | null>(null);
const resolving = ref(false);
const resolveError = ref('');

const resolveOpen = computed(() => resolveState.value !== null);
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / Math.max(1, pageSize.value))));
const emptyCopy = computed(() => {
  if (status.value === 'PENDING') {
    return {
      art: 'bell' as const,
      title: '暂无待处理举报',
      description: '校园圈暂时很清爽；有新举报时会出现在这里。',
      action: '查看全部举报',
    };
  }
  if (status.value === 'RESOLVED') {
    return {
      art: 'capsule' as const,
      title: '还没有已处理的举报',
      description: '处理过的举报会保留在这里，包含处理结果、备注与处理时间。',
      action: '查看待处理',
    };
  }
  return {
    art: 'capsule' as const,
    title: '还没有举报记录',
    description: '用户举报动态或评论后会出现在这里；待处理与已处理都可以在这里查看。',
    action: '',
  };
});

function reporterName(report: AdminReportItem): string {
  return report.reporter.nickname?.trim() || `用户 #${report.reporter.id}`;
}

function targetKindLabel(report: AdminReportItem): string {
  return report.targetType === 'COMMENT' ? '评论' : '动态';
}

function reasonLabel(report: AdminReportItem): string {
  return REPORT_REASON_LABELS[report.reason] ?? report.reason;
}

function actionLabel(report: AdminReportItem): string {
  if (report.action === 'REMOVE_CONTENT') return '已下架内容';
  if (report.action === 'DISMISS') return '已驳回举报';
  return '—';
}

function targetAuthor(report: AdminReportItem): string {
  const author = report.target?.author;
  if (!author) return '作者不可用';
  return author.nickname?.trim() || `用户 #${author.id}`;
}

function targetBadges(report: AdminReportItem): { label: string; tone: 'mint' | 'danger' }[] {
  const target = report.target;
  if (!target) return [];
  const badges: { label: string; tone: 'mint' | 'danger' }[] = [];
  if (target.kind === 'COMMENT') {
    badges.push({
      label: `评论${target.status === 'ACTIVE' ? '活跃' : '已下架'}`,
      tone: target.status === 'ACTIVE' ? 'mint' : 'danger',
    });
    if (target.postStatus) {
      badges.push({
        label: `所属动态${target.postStatus === 'ACTIVE' ? '活跃' : '已下架'}`,
        tone: target.postStatus === 'ACTIVE' ? 'mint' : 'danger',
      });
    }
  } else {
    badges.push({
      label: `动态${target.status === 'ACTIVE' ? '活跃' : '已下架'}`,
      tone: target.status === 'ACTIVE' ? 'mint' : 'danger',
    });
  }
  return badges;
}

async function refresh(): Promise<void> {
  if (refreshing.value) return;
  refreshing.value = true;
  try {
    await load();
  } finally {
    refreshing.value = false;
  }
}

function selectStatus(next: AdminReportFilter): void {
  if (next === status.value) return;
  status.value = next;
  focusId.value = null;
  highlightedId.value = null;
  void resetAndLoad();
  const query: Record<string, string> = {};
  if (next !== 'PENDING') query.status = next;
  void router.replace({ path: '/admin/reports', query });
}

function onPageChange(next: number): void {
  void changePage(next);
}

function onEmptyAction(): void {
  if (status.value === 'PENDING') selectStatus('ALL');
  else if (status.value === 'RESOLVED') selectStatus('PENDING');
}

function onTabKeydown(event: KeyboardEvent, index: number): void {
  const count = TABS.length;
  let next = index;
  if (event.key === 'ArrowRight') next = (index + 1) % count;
  else if (event.key === 'ArrowLeft') next = (index - 1 + count) % count;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = count - 1;
  else return;
  event.preventDefault();
  selectStatus(TABS[next].value);
  void nextTick(() => tabEls.value[next]?.focus());
}

async function applyFocus(): Promise<void> {
  const target = focusId.value;
  if (target === null) {
    highlightedId.value = null;
    return;
  }
  if (!items.value.some((item) => item.id === target)) {
    highlightedId.value = null;
    return;
  }
  highlightedId.value = target;
  await nextTick();
  if (typeof document === 'undefined') return;
  const el = document.getElementById(`admin-report-${target}`);
  if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' });
}

watch([loaded, items], () => {
  if (!loaded.value) return;
  void applyFocus();
});

function askResolve(report: AdminReportItem, action: ReportAction): void {
  if (resolving.value) return;
  resolveError.value = '';
  resolveState.value = { report, action };
}

function onResolveOpen(value: boolean): void {
  if (!value && resolving.value) return;
  if (!value) {
    resolveState.value = null;
    resolveError.value = '';
  }
}

async function onResolveConfirm(note: string): Promise<void> {
  const state = resolveState.value;
  if (!state || resolving.value) return;
  const { report, action } = state;
  resolving.value = true;
  resolveError.value = '';
  try {
    await resolveAdminReport(report.id, { action, note: note || undefined });
    resolveState.value = null;
    feedback.success(
      action === 'REMOVE_CONTENT' ? '已下架被举报内容，并通知举报人' : '已驳回举报，并通知举报人',
    );
    admin.markDataChanged();
    await reloadAfterMutation();
  } catch (err) {
    if (errorCode(err) === 'REPORT_ALREADY_HANDLED') {
      // 已被其他管理员 / 另一标签页处理：关闭弹窗、提示并刷新到最新状态
      resolveState.value = null;
      feedback.error(adminErrorText(err));
      admin.markDataChanged();
      await reloadAfterMutation();
    } else {
      resolveError.value = adminErrorText(err);
    }
  } finally {
    resolving.value = false;
  }
}

onMounted(() => {
  void load();
});
</script>

<template>
  <div class="page admin-page admin-reports-page">
    <PageHeader
      eyebrow="管理后台"
      title="举报处理"
      subtitle="审核用户举报：下架违规内容或驳回举报；两种操作都会通知举报人，且不可撤销。"
    >
      <template #actions>
        <MeetButton
          variant="outline"
          :loading="refreshing"
          data-testid="reports-refresh"
          @click="refresh"
        >
          <RefreshCw :size="15" aria-hidden="true" />
          刷新
        </MeetButton>
      </template>
    </PageHeader>

    <section class="card admin-reports" aria-labelledby="admin-reports-title">
      <div class="admin-reports__bar">
        <h2 id="admin-reports-title" class="sr-only">举报列表</h2>
        <div class="admin-reports__tabs" role="tablist" aria-label="举报状态筛选">
          <button
            v-for="(tab, index) in TABS"
            :key="tab.value"
            ref="tabEls"
            type="button"
            role="tab"
            class="tab admin-reports__tab"
            :class="{ 'is-active': status === tab.value }"
            :aria-selected="status === tab.value ? 'true' : 'false'"
            :tabindex="status === tab.value ? 0 : -1"
            @click="selectStatus(tab.value)"
            @keydown="onTabKeydown($event, index)"
          >
            {{ tab.label }}
          </button>
        </div>
        <span class="admin-reports__total" data-testid="reports-total">
          {{ status === 'PENDING' ? '待处理' : status === 'RESOLVED' ? '已处理' : '全部' }} {{ total }} 条
        </span>
      </div>
      <p class="admin-reports__hint">
        <Info :size="14" aria-hidden="true" />
        待处理举报按时间倒序；<b>下架</b>会让目标内容在用户端不可见（引用显示占位），<b>驳回</b>不改动内容。处理结果会通知举报人；不提供撤销。
      </p>

      <ErrorState
        v-if="error && !loaded"
        title="举报列表加载失败"
        :message="error"
        retry-text="重新加载"
        :retrying="loading"
        @retry="load"
      />

      <div
        v-else-if="!loaded"
        class="admin-report-skeletons"
        data-testid="reports-skeleton"
        aria-hidden="true"
      >
        <div v-for="n in 3" :key="n" class="admin-report-skeleton">
          <div class="admin-report-skeleton__row">
            <SkeletonBlock width="28%" height="18px" />
            <SkeletonBlock width="22%" height="12px" />
          </div>
          <SkeletonBlock width="64%" height="12px" />
          <SkeletonBlock width="100%" height="64px" radius="14px" />
          <div class="admin-report-skeleton__row">
            <SkeletonBlock width="38%" height="12px" />
            <SkeletonBlock width="30%" height="34px" radius="12px" />
          </div>
        </div>
      </div>

      <template v-else>
        <p v-if="error" class="inline-alert inline-alert--danger admin-inline-error" role="alert">
          <CircleAlert :size="16" aria-hidden="true" />
          <span class="grow">{{ error }}（显示的是上次加载的数据）</span>
          <button type="button" class="btn-link" @click="load">重试</button>
        </p>

        <EmptyState
          v-if="items.length === 0"
          :art="emptyCopy.art"
          :title="emptyCopy.title"
          :description="emptyCopy.description"
          :action-text="emptyCopy.action"
          :art-width="150"
          compact
          @action="onEmptyAction"
        />

        <template v-else>
          <div class="admin-report-list" role="tabpanel" aria-label="举报列表">
            <article
              v-for="report in items"
              :id="`admin-report-${report.id}`"
              :key="report.id"
              class="admin-report"
              :class="{
                'admin-report--resolved': report.status === 'RESOLVED',
                'admin-report--focus': highlightedId === report.id,
              }"
              :aria-labelledby="`admin-report-title-${report.id}`"
            >
              <header class="admin-report__head">
                <div class="admin-report__head-main">
                  <span class="admin-report__id admin-mono">举报 #{{ report.id }}</span>
                  <span
                    class="admin-report__type"
                    :class="
                      report.targetType === 'COMMENT'
                        ? 'admin-report__type--comment'
                        : 'admin-report__type--post'
                    "
                  >
                    <component
                      :is="report.targetType === 'COMMENT' ? MessageSquare : FileText"
                      :size="13"
                      aria-hidden="true"
                    />
                    被举报{{ targetKindLabel(report) }}
                  </span>
                  <Pill :tone="report.status === 'PENDING' ? 'butter' : 'success'" size="sm">
                    {{ report.status === 'PENDING' ? '待处理' : '已处理' }}
                  </Pill>
                  <Pill
                    v-if="report.status === 'RESOLVED'"
                    :tone="report.action === 'REMOVE_CONTENT' ? 'coral' : 'ghost'"
                    size="sm"
                  >
                    {{ actionLabel(report) }}
                  </Pill>
                </div>
                <time class="admin-report__time" :datetime="report.createdAt">
                  {{ formatDateTime(report.createdAt) || '—' }}
                </time>
              </header>

              <h3 :id="`admin-report-title-${report.id}`" class="sr-only">
                举报 #{{ report.id }}：{{ reporterName(report) }} 举报{{ targetKindLabel(report) }}（{{ reasonLabel(report) }}）
              </h3>

              <div class="admin-report__meta">
                <span class="admin-report__meta-item">
                  <b>举报人</b>{{ reporterName(report) }}
                </span>
                <span class="admin-report__meta-item">
                  <b>原因</b>{{ reasonLabel(report) }}
                </span>
                <span v-if="report.detail" class="admin-report__meta-item admin-report__meta-item--detail">
                  <b>补充说明</b>{{ report.detail }}
                </span>
              </div>

              <div class="admin-report__target">
                <div class="admin-report__target-head">
                  <span class="admin-report__target-label">
                    <Flag :size="14" aria-hidden="true" />
                    目标快照
                  </span>
                  <span class="admin-report__target-id admin-mono">
                    {{ targetKindLabel(report) }} #{{ report.targetId }}
                  </span>
                  <div class="admin-pills">
                    <Pill v-for="badge in targetBadges(report)" :key="badge.label" :tone="badge.tone" size="sm">
                      {{ badge.label }}
                    </Pill>
                  </div>
                </div>

                <template v-if="report.target">
                  <p class="admin-report__target-meta">
                    作者：{{ targetAuthor(report) }}
                    <span v-if="report.target.mediaCount > 0"> · 含 {{ report.target.mediaCount }} 个媒体</span>
                  </p>
                  <blockquote class="admin-report__content">
                    {{ report.target.content || '（无文字内容）' }}
                  </blockquote>
                </template>
                <p v-else class="admin-report__gone">
                  <CircleAlert :size="15" aria-hidden="true" />
                  目标内容已不存在或不可用（可能已被删除或下架）；仍可处理该举报并记录结果。
                </p>
              </div>

              <div v-if="report.status === 'RESOLVED'" class="admin-report__resolution">
                <div class="admin-report__resolution-head">
                  <span class="admin-report__resolution-title">
                    <ShieldCheck :size="15" aria-hidden="true" />
                    处理结果
                  </span>
                  <Pill
                    :tone="report.action === 'REMOVE_CONTENT' ? 'coral' : 'ghost'"
                    size="sm"
                  >
                    {{ actionLabel(report) }}
                  </Pill>
                  <span class="admin-report__meta-item">
                    <b>处理时间</b>{{ formatDateTime(report.handledAt) || '—' }}
                  </span>
                  <span v-if="report.handledByAdminId" class="admin-report__meta-item">
                    <b>处理人</b>管理员 #{{ report.handledByAdminId }}
                  </span>
                </div>
                <p class="admin-report__resolution-note">
                  <b>处理备注：</b>{{ report.resolutionNote || '（未填写备注）' }}
                </p>
                <p class="admin-report__notify-note">
                  <Info :size="14" aria-hidden="true" />
                  系统已向举报人发送站内处理结果通知（若举报人账号仍存在）；该操作不可撤销。
                </p>
              </div>

              <footer v-if="report.status === 'PENDING'" class="admin-report__actions">
                <p class="admin-report__actions-hint">
                  请先核对目标内容再处理；两种操作都会通知举报人，且不可撤销。
                </p>
                <div class="admin-report__actions-btns">
                  <MeetButton
                    variant="outline"
                    size="sm"
                    :disabled="resolving"
                    data-testid="report-dismiss"
                    @click="askResolve(report, 'DISMISS')"
                  >
                    <CircleSlash :size="14" aria-hidden="true" />
                    驳回举报
                  </MeetButton>
                  <MeetButton
                    variant="danger"
                    size="sm"
                    :disabled="resolving"
                    data-testid="report-remove"
                    @click="askResolve(report, 'REMOVE_CONTENT')"
                  >
                    <EyeOff :size="14" aria-hidden="true" />
                    下架内容
                  </MeetButton>
                </div>
              </footer>
            </article>
          </div>

          <div class="admin-table-foot">
            <span class="admin-table-foot__total">
              共 {{ total }} 条 · 第 {{ page }} / {{ totalPages }} 页
            </span>
            <NPagination
              :page="page"
              :page-size="pageSize"
              :item-count="total"
              @update:page="onPageChange"
            />
          </div>
          <p class="admin-table-note">
            已处理的举报会保留处理结果、备注与时间；不提供撤销或重新处理。举报人已禁用时通知记录仍保留，恢复后可见。
          </p>
        </template>
      </template>
    </section>

    <ReportResolveDialog
      :open="resolveOpen"
      :report="resolveState?.report ?? null"
      :action="resolveState?.action ?? null"
      :busy="resolving"
      :error="resolveError"
      @update:open="onResolveOpen"
      @confirm="onResolveConfirm"
    />
  </div>
</template>
