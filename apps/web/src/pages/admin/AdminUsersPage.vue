<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { CircleAlert, RefreshCw, Search } from 'lucide-vue-next';
import { NDataTable, NPagination } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import type { AdminSchool, AdminUserItem, UserStatus } from '@meet/shared';
import {
  adminErrorText,
  fetchAdminSchools,
  fetchAdminUsers,
  updateAdminUserStatus,
} from '@/api/admin';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import Pill from '@/components/common/Pill.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import SkeletonBlock from '@/components/common/SkeletonBlock.vue';
import { useAdminList } from '@/components/admin/useAdminList';
import { useAdminFeedback } from '@/components/admin/useAdminFeedback';
import { useAdminStore } from '@/stores/admin';
import { formatDateTime } from '@/utils/time';

/**
 * 用户管理：关键词（昵称 / 学号 / 学校名）/ 学校 / 状态筛选 + 分页表格；
 * 禁用 / 启用二次确认并说明影响（禁用立即失效登录与 Socket、隐藏内容与关系；启用恢复）；
 * 操作后更新行并刷新列表与概览。
 */
const admin = useAdminStore();
const feedback = useAdminFeedback();

const keywordInput = ref('');
const appliedKeyword = ref('');
const filterSchoolId = ref<number | 'all'>('all');
const filterStatus = ref<UserStatus | 'ALL'>('ALL');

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
} = useAdminList<AdminUserItem>(
  (nextPage, nextPageSize) =>
    fetchAdminUsers({
      query: appliedKeyword.value,
      schoolId: filterSchoolId.value === 'all' ? undefined : filterSchoolId.value,
      status: filterStatus.value,
      page: nextPage,
      pageSize: nextPageSize,
    }),
  { pageSize: 20 },
);

const schools = ref<AdminSchool[]>([]);
const schoolsLoading = ref(false);
const schoolsError = ref<string | null>(null);
let schoolsSeq = 0;

const refreshing = ref(false);
const actionTarget = ref<{ user: AdminUserItem; nextStatus: UserStatus } | null>(null);
const acting = ref(false);

const actionOpen = computed(() => actionTarget.value !== null);
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / Math.max(1, pageSize.value))));
const hasActiveFilters = computed(
  () => filterSchoolId.value !== 'all' || filterStatus.value !== 'ALL' || appliedKeyword.value !== '',
);
const hasAnyFilterInput = computed(
  () => filterSchoolId.value !== 'all' || filterStatus.value !== 'ALL' || keywordInput.value.trim() !== '',
);

const actionTitle = computed(() => {
  const target = actionTarget.value;
  if (!target) return '确认操作';
  return `${target.nextStatus === 'DISABLED' ? '禁用' : '启用'}用户「${displayName(target.user)}」？`;
});
const actionMessage = computed(() => {
  const target = actionTarget.value;
  if (!target) return '';
  if (target.nextStatus === 'DISABLED') {
    return '禁用后该用户将立即无法登录，已有会话与 Socket 连接失效；其动态、评论、主页、聊天会话与关系将从用户端隐藏，也不再出现在匹配池中。';
  }
  return '启用后该用户可重新登录，原有动态、评论、关注 / 搭子关系与聊天会按原记录恢复可见。';
});
const actionDescription = computed(() => {
  const target = actionTarget.value;
  if (!target) return '';
  return target.nextStatus === 'DISABLED'
    ? '历史数据不会删除；启用后可恢复登录与既有关系（互关与聊天记录按原记录恢复）。'
    : '启用不会补发被禁用期间的通知或消息；已下架 / 已删除的内容不会恢复。';
});
const actionConfirmText = computed(() =>
  actionTarget.value?.nextStatus === 'DISABLED' ? '确认禁用' : '确认启用',
);
const actionTone = computed<'danger' | 'default'>(() =>
  actionTarget.value?.nextStatus === 'DISABLED' ? 'danger' : 'default',
);

const rowKey = (row: AdminUserItem): number => row.id;

function displayName(user: AdminUserItem): string {
  return user.nickname?.trim() || `用户 #${user.id}`;
}

function genderLabel(gender: AdminUserItem['gender']): string {
  if (gender === 'MALE') return '男';
  if (gender === 'FEMALE') return '女';
  return '';
}

const columns = computed<DataTableColumns<AdminUserItem>>(() => [
  {
    title: '用户',
    key: 'user',
    width: 186,
    render: (row) =>
      h('div', { class: 'admin-user-cell' }, [
        h(AvatarBubble, {
          user: { id: row.id, nickname: row.nickname, avatarUrl: row.avatarUrl },
          size: 'sm',
          decorative: true,
        }),
        h('div', { class: 'admin-cell' }, [
          h('span', { class: 'admin-cell__strong' }, displayName(row)),
          h('span', { class: 'admin-cell__sub admin-mono' }, `ID #${row.id}`),
        ]),
      ]),
  },
  {
    title: '学校',
    key: 'school',
    width: 140,
    render: (row) =>
      h('div', { class: 'admin-cell' }, [
        h('span', { class: 'admin-cell__strong' }, row.school.name),
        h('span', { class: 'admin-cell__sub admin-mono' }, row.school.code),
      ]),
  },
  {
    title: '学号',
    key: 'studentNo',
    width: 124,
    render: (row) => h('span', { class: 'admin-mono admin-student-no' }, row.studentNo),
  },
  {
    title: '性别 / MBTI',
    key: 'profile',
    width: 128,
    render: (row) => {
      const gender = genderLabel(row.gender);
      const tags = [];
      if (gender) tags.push(h(Pill, { tone: 'bubble', size: 'sm' }, () => gender));
      if (row.mbti) tags.push(h(Pill, { tone: 'lilac', size: 'sm' }, () => row.mbti as string));
      if (tags.length === 0) return h('span', { class: 'admin-cell__empty' }, '—');
      return h('div', { class: 'admin-pills' }, tags);
    },
  },
  {
    title: '资料',
    key: 'onboardingCompleted',
    width: 86,
    render: (row) =>
      h(
        Pill,
        { tone: row.onboardingCompleted ? 'success' : 'ghost', size: 'sm' },
        () => (row.onboardingCompleted ? '已完善' : '未完善'),
      ),
  },
  {
    title: '状态',
    key: 'status',
    width: 84,
    render: (row) =>
      h(
        Pill,
        { tone: row.status === 'ACTIVE' ? 'success' : 'danger', size: 'sm' },
        () => (row.status === 'ACTIVE' ? '正常' : '已禁用'),
      ),
  },
  {
    title: '注册时间',
    key: 'createdAt',
    width: 146,
    render: (row) => h('span', { class: 'admin-cell__time' }, formatDateTime(row.createdAt) || '—'),
  },
  {
    title: '操作',
    key: 'actions',
    width: 90,
    render: (row) => {
      const active = row.status === 'ACTIVE';
      return h(
        'button',
        {
          type: 'button',
          class: `btn btn--sm ${active ? 'btn--danger' : 'btn--mint'} admin-row-btn`,
          title: active ? '禁用后立即无法登录，内容与关系隐藏' : '启用后恢复登录与既有关系',
          'aria-label': `${active ? '禁用' : '启用'}用户 ${displayName(row)}`,
          onClick: () => askToggle(row),
        },
        active ? '禁用' : '启用',
      );
    },
  },
]);

async function loadSchools(): Promise<void> {
  const mySeq = ++schoolsSeq;
  schoolsLoading.value = true;
  schoolsError.value = null;
  try {
    const res = await fetchAdminSchools();
    if (mySeq !== schoolsSeq) return;
    schools.value = Array.isArray(res?.items) ? res.items : [];
  } catch (err) {
    if (mySeq !== schoolsSeq) return;
    schoolsError.value = adminErrorText(err);
  } finally {
    if (mySeq === schoolsSeq) schoolsLoading.value = false;
  }
}

async function refreshAll(): Promise<void> {
  if (refreshing.value) return;
  refreshing.value = true;
  try {
    await Promise.all([loadSchools(), load()]);
  } finally {
    refreshing.value = false;
  }
}

function applyFilters(): Promise<void> {
  appliedKeyword.value = keywordInput.value.trim();
  return resetAndLoad();
}

function onQuerySubmit(): void {
  void applyFilters();
}

function onFilterSchoolChange(event: Event): void {
  const raw = (event.target as HTMLSelectElement).value;
  filterSchoolId.value = raw === 'all' ? 'all' : Number(raw);
  void applyFilters();
}

function onFilterStatusChange(event: Event): void {
  const raw = (event.target as HTMLSelectElement).value;
  filterStatus.value = raw === 'ACTIVE' || raw === 'DISABLED' ? raw : 'ALL';
  void applyFilters();
}

function resetFilters(): void {
  keywordInput.value = '';
  appliedKeyword.value = '';
  filterSchoolId.value = 'all';
  filterStatus.value = 'ALL';
  void resetAndLoad();
}

function onPageChange(next: number): void {
  void changePage(next);
}

function askToggle(user: AdminUserItem): void {
  if (acting.value) return;
  const nextStatus: UserStatus = user.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
  actionTarget.value = { user, nextStatus };
}

function onActionOpen(value: boolean): void {
  if (!value && acting.value) return;
  if (!value) actionTarget.value = null;
}

async function confirmToggle(): Promise<void> {
  const target = actionTarget.value;
  if (!target || acting.value) return;
  acting.value = true;
  const name = displayName(target.user);
  try {
    const updated = await updateAdminUserStatus(target.user.id, { status: target.nextStatus });
    // 立即更新当前行（即使后续刷新稍慢，按钮也已切换为启用 / 禁用）
    items.value = items.value.map((item) => (item.id === target.user.id ? updated : item));
    actionTarget.value = null;
    feedback.success(
      target.nextStatus === 'DISABLED'
        ? `已禁用用户「${name}」，其登录与内容已即时失效`
        : `已启用用户「${name}」，登录与既有关系已恢复`,
    );
    admin.markDataChanged();
    await reloadAfterMutation();
  } catch (err) {
    actionTarget.value = null;
    feedback.error(adminErrorText(err));
    admin.markDataChanged();
    await reloadAfterMutation();
  } finally {
    acting.value = false;
  }
}

onMounted(() => {
  void Promise.all([loadSchools(), load()]);
});
</script>

<template>
  <div class="page admin-page admin-users-page">
    <PageHeader
      eyebrow="管理后台"
      title="用户管理"
      subtitle="搜索并查看注册用户；禁用后立即失效登录、会话与内容可见性，启用后按原记录恢复。"
    >
      <template #actions>
        <MeetButton
          variant="outline"
          :loading="refreshing"
          data-testid="users-refresh"
          @click="refreshAll"
        >
          <RefreshCw :size="15" aria-hidden="true" />
          刷新
        </MeetButton>
      </template>
    </PageHeader>

    <section class="card admin-section admin-users" aria-labelledby="admin-users-title">
      <div class="admin-section__head">
        <div class="admin-section__head-text">
          <h2 id="admin-users-title" class="admin-section__title">
            注册用户
            <span class="pill pill--sm pill--ghost" data-testid="users-total">共 {{ total }} 人</span>
          </h2>
          <p class="admin-section__sub">
            关键词匹配昵称、学号、学校名称 / 编码；禁用与启用均需二次确认，历史数据保留。
          </p>
        </div>
      </div>

      <form class="admin-filters" role="search" aria-label="筛选用户" @submit.prevent="onQuerySubmit">
        <div class="field admin-filters__field admin-filters__field--grow">
          <label class="field__label" for="users-filter-query">搜索</label>
          <input
            id="users-filter-query"
            v-model="keywordInput"
            class="input input--sm"
            type="search"
            placeholder="昵称 / 学号 / 学校名"
            autocomplete="off"
          />
        </div>
        <div class="field admin-filters__field">
          <label class="field__label" for="users-filter-school">学校</label>
          <select
            id="users-filter-school"
            class="select select--sm"
            :value="filterSchoolId === 'all' ? 'all' : String(filterSchoolId)"
            :disabled="schoolsLoading"
            @change="onFilterSchoolChange"
          >
            <option value="all">全部学校</option>
            <option v-for="school in schools" :key="school.id" :value="String(school.id)">
              {{ school.name }}（{{ school.code }}）
            </option>
          </select>
        </div>
        <div class="field admin-filters__field">
          <label class="field__label" for="users-filter-status">状态</label>
          <select
            id="users-filter-status"
            class="select select--sm"
            :value="filterStatus"
            @change="onFilterStatusChange"
          >
            <option value="ALL">全部状态</option>
            <option value="ACTIVE">正常</option>
            <option value="DISABLED">已禁用</option>
          </select>
        </div>
        <div class="admin-filters__actions">
          <MeetButton variant="primary" size="sm" type="submit" data-testid="users-search">
            <Search :size="14" aria-hidden="true" />
            查询
          </MeetButton>
          <MeetButton
            variant="ghost"
            size="sm"
            :disabled="!hasAnyFilterInput"
            data-testid="users-reset"
            @click="resetFilters"
          >
            重置
          </MeetButton>
        </div>
      </form>

      <p v-if="schoolsError" class="inline-alert inline-alert--coral admin-filter-hint" role="status">
        <CircleAlert :size="15" aria-hidden="true" />
        <span class="grow">学校列表加载失败，学校筛选暂不可用：{{ schoolsError }}</span>
        <button type="button" class="btn-link" @click="loadSchools">重试</button>
      </p>

      <ErrorState
        v-if="error && !loaded"
        title="用户列表加载失败"
        :message="error"
        retry-text="重新加载"
        :retrying="loading"
        @retry="load"
      />

      <div
        v-else-if="!loaded"
        class="admin-table-skeleton"
        data-testid="users-skeleton"
        aria-hidden="true"
      >
        <div class="admin-table-skeleton__head">
          <SkeletonBlock v-for="n in 6" :key="n" width="12%" height="12px" />
        </div>
        <div v-for="n in 5" :key="n" class="admin-table-skeleton__row">
          <SkeletonBlock width="16%" height="16px" />
          <SkeletonBlock width="12%" height="14px" />
          <SkeletonBlock width="11%" height="14px" />
          <SkeletonBlock width="14%" height="14px" />
          <SkeletonBlock width="10%" height="14px" />
          <SkeletonBlock width="12%" height="14px" />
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
          :art="hasActiveFilters ? 'search' : 'planet'"
          :title="hasActiveFilters ? '没有找到符合条件的用户' : '还没有注册用户'"
          :description="
            hasActiveFilters
              ? '试试更换关键词或清空筛选；学号需为完整学号（如 20230101）。'
              : '把学校与白名单配置好，同学们就可以用「学校 + 学号 + 密码」注册了。'
          "
          :art-width="150"
          compact
        >
          <template #actions>
            <MeetButton v-if="hasActiveFilters" variant="primary" @click="resetFilters">清空筛选</MeetButton>
          </template>
        </EmptyState>

        <template v-else>
          <div class="admin-table-wrap">
            <NDataTable
              :columns="columns"
              :data="items"
              :loading="loading"
              :bordered="false"
              :bottom-bordered="false"
              :row-key="rowKey"
              :scroll-x="1010"
              size="small"
              class="admin-table"
              data-testid="users-table"
            />
          </div>
          <div class="admin-table-foot">
            <span class="admin-table-foot__total">
              共 {{ total }} 人 · 第 {{ page }} / {{ totalPages }} 页
            </span>
            <NPagination
              :page="page"
              :page-size="pageSize"
              :item-count="total"
              @update:page="onPageChange"
            />
          </div>
          <p class="admin-table-note">
            禁用不会删除数据：动态、评论、关注与聊天记录保留在库中，启用后按原记录恢复（可能保持互关与聊天）；被禁用用户的会话与 Socket 会立即失效。
          </p>
        </template>
      </template>
    </section>

    <ConfirmDialog
      :open="actionOpen"
      :title="actionTitle"
      :message="actionMessage"
      :description="actionDescription"
      :confirm-text="actionConfirmText"
      cancel-text="再想想"
      :tone="actionTone"
      icon="warning"
      :loading="acting"
      @update:open="onActionOpen"
      @confirm="confirmToggle"
    />
  </div>
</template>
