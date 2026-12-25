<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { CircleAlert, ClipboardList, Plus, RefreshCw, School, Search, Upload } from 'lucide-vue-next';
import { NDataTable, NPagination } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import type { AdminSchool, AdminWhitelistImportResult, AdminWhitelistItem } from '@meet/shared';
import {
  adminErrorText,
  deleteAdminWhitelist,
  fetchAdminSchools,
  fetchAdminWhitelist,
} from '@/api/admin';
import type { WhitelistUsageFilter } from '@/api/admin';
import PageHeader from '@/components/common/PageHeader.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ErrorState from '@/components/common/ErrorState.vue';
import SkeletonBlock from '@/components/common/SkeletonBlock.vue';
import AdminSchoolDialog from '@/components/admin/AdminSchoolDialog.vue';
import WhitelistAddDialog from '@/components/admin/WhitelistAddDialog.vue';
import WhitelistImportDialog from '@/components/admin/WhitelistImportDialog.vue';
import { useAdminList } from '@/components/admin/useAdminList';
import { useAdminFeedback } from '@/components/admin/useAdminFeedback';
import { useAdminStore } from '@/stores/admin';
import { formatDateTime } from '@/utils/time';

/**
 * 学校与白名单：
 * - 学校卡片列表（code / name / 白名单数 / 已使用数）+ 新增学校弹窗；
 * - 白名单筛选（学校 / 使用状态 / 学号或备注关键字）+ 分页表格 + 单条新增 + CSV 导入；
 * - 删除仅限未使用（已使用按钮禁用并提示）、二次确认；任何变更后刷新列表与学校计数并标记概览待刷新。
 */
const admin = useAdminStore();
const feedback = useAdminFeedback();

const filterSchoolId = ref<number | 'all'>('all');
const filterUsage = ref<WhitelistUsageFilter>('all');
const queryInput = ref('');
const appliedQuery = ref('');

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
} = useAdminList<AdminWhitelistItem>(
  (nextPage, nextPageSize) =>
    fetchAdminWhitelist({
      schoolId: filterSchoolId.value === 'all' ? undefined : filterSchoolId.value,
      usage: filterUsage.value,
      query: appliedQuery.value,
      page: nextPage,
      pageSize: nextPageSize,
    }),
  { pageSize: 20 },
);

const schools = ref<AdminSchool[]>([]);
const schoolsLoading = ref(false);
const schoolsLoaded = ref(false);
const schoolsError = ref<string | null>(null);
let schoolsSeq = 0;

const refreshing = ref(false);
const schoolDialogOpen = ref(false);
const addDialogOpen = ref(false);
const importDialogOpen = ref(false);
const deleteTarget = ref<AdminWhitelistItem | null>(null);
const deleting = ref(false);

const schoolCodes = computed(() => schools.value.map((school) => school.code));
const defaultSchoolForAdd = computed(() => (filterSchoolId.value === 'all' ? null : filterSchoolId.value));
const hasActiveFilters = computed(
  () => filterSchoolId.value !== 'all' || filterUsage.value !== 'all' || appliedQuery.value !== '',
);
const hasAnyFilterInput = computed(
  () => filterSchoolId.value !== 'all' || filterUsage.value !== 'all' || queryInput.value.trim() !== '',
);
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / Math.max(1, pageSize.value))));
const deleteOpen = computed(() => deleteTarget.value !== null);

const rowKey = (row: AdminWhitelistItem): number => row.id;

const columns = computed<DataTableColumns<AdminWhitelistItem>>(() => [
  {
    title: '学校',
    key: 'school',
    width: 150,
    render: (row) =>
      h('div', { class: 'admin-cell' }, [
        h('span', { class: 'admin-cell__strong' }, row.school.name),
        h('span', { class: 'admin-cell__sub admin-mono' }, row.school.code),
      ]),
  },
  {
    title: '学号',
    key: 'studentNo',
    width: 128,
    render: (row) => h('span', { class: 'admin-mono admin-student-no' }, row.studentNo),
  },
  {
    title: '备注',
    key: 'note',
    width: 168,
    render: (row) =>
      row.note
        ? h('span', { class: 'admin-cell__note' }, row.note)
        : h('span', { class: 'admin-cell__empty' }, '—'),
  },
  {
    title: '状态',
    key: 'used',
    width: 164,
    render: (row) =>
      row.used
        ? h('div', { class: 'admin-cell' }, [
            h('span', { class: 'admin-status admin-status--used' }, [
              h('span', { class: 'admin-status__dot', 'aria-hidden': 'true' }),
              '已使用',
            ]),
            h(
              'span',
              { class: 'admin-cell__sub' },
              row.usedBy
                ? `使用人：${row.usedBy.nickname?.trim() || `用户 #${row.usedBy.id}`}`
                : '已绑定用户',
            ),
          ])
        : h('span', { class: 'admin-status admin-status--unused' }, [
            h('span', { class: 'admin-status__dot', 'aria-hidden': 'true' }),
            '未使用',
          ]),
  },
  {
    title: '创建时间',
    key: 'createdAt',
    width: 146,
    render: (row) => h('span', { class: 'admin-cell__time' }, formatDateTime(row.createdAt) || '—'),
  },
  {
    title: '操作',
    key: 'actions',
    width: 96,
    render: (row) =>
      row.used
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn btn--sm admin-row-btn',
              disabled: true,
              title: '该学号已绑定用户，不能删除；如需移除用户请前往用户管理禁用账号',
              'aria-label': `删除白名单 ${row.studentNo}（已使用，不可删除）`,
            },
            '删除',
          )
        : h(
            'button',
            {
              type: 'button',
              class: 'btn btn--sm btn--danger admin-row-btn',
              'aria-label': `删除白名单 ${row.studentNo}`,
              onClick: () => askDelete(row),
            },
            '删除',
          ),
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
    schoolsLoaded.value = true;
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
  appliedQuery.value = queryInput.value.trim();
  return resetAndLoad();
}

function onFilterSchoolChange(event: Event): void {
  const raw = (event.target as HTMLSelectElement).value;
  filterSchoolId.value = raw === 'all' ? 'all' : Number(raw);
  void applyFilters();
}

function onFilterUsageChange(event: Event): void {
  filterUsage.value = (event.target as HTMLSelectElement).value as WhitelistUsageFilter;
  void applyFilters();
}

function onQuerySubmit(): void {
  void applyFilters();
}

function resetFilters(): void {
  filterSchoolId.value = 'all';
  filterUsage.value = 'all';
  queryInput.value = '';
  appliedQuery.value = '';
  void resetAndLoad();
}

function onPageChange(next: number): void {
  void changePage(next);
}

function usedPercent(school: AdminSchool): string {
  if (!school.whitelistCount) return '0%';
  return Math.min(100, Math.round((school.usedCount / school.whitelistCount) * 100)) + '%';
}

function askDelete(item: AdminWhitelistItem): void {
  if (item.used || deleting.value) return;
  deleteTarget.value = item;
}

function onDeleteOpen(value: boolean): void {
  if (!value && deleting.value) return;
  if (!value) deleteTarget.value = null;
}

async function confirmDelete(): Promise<void> {
  const target = deleteTarget.value;
  if (!target || deleting.value) return;
  deleting.value = true;
  try {
    await deleteAdminWhitelist(target.id);
    feedback.success(`已删除白名单：${target.school.name} · ${target.studentNo}`);
    deleteTarget.value = null;
    admin.markDataChanged();
    await Promise.all([reloadAfterMutation(), loadSchools()]);
  } catch (err) {
    deleteTarget.value = null;
    feedback.error(adminErrorText(err));
    admin.markDataChanged();
    await Promise.all([reloadAfterMutation(), loadSchools()]);
  } finally {
    deleting.value = false;
  }
}

async function onSchoolCreated(): Promise<void> {
  admin.markDataChanged();
  await loadSchools();
}

async function onWhitelistCreated(): Promise<void> {
  admin.markDataChanged();
  await Promise.all([resetAndLoad(), loadSchools()]);
}

async function onCsvImported(_result: AdminWhitelistImportResult): Promise<void> {
  admin.markDataChanged();
  await Promise.all([resetAndLoad(), loadSchools()]);
}

onMounted(() => {
  void Promise.all([loadSchools(), load()]);
});
</script>

<template>
  <div class="page admin-page admin-schools-page">
    <PageHeader
      eyebrow="管理后台"
      title="学校与白名单"
      subtitle="维护合作学校与可注册学号名单；白名单只决定「谁可以注册」，已注册用户请前往用户管理。"
    >
      <template #actions>
        <MeetButton
          variant="outline"
          :loading="refreshing"
          data-testid="schools-refresh"
          @click="refreshAll"
        >
          <RefreshCw :size="15" aria-hidden="true" />
          刷新
        </MeetButton>
      </template>
    </PageHeader>

    <!-- 学校 -->
    <section class="card admin-section admin-schools" aria-labelledby="admin-schools-title">
      <div class="admin-section__head">
        <div class="admin-section__head-text">
          <h2 id="admin-schools-title" class="admin-section__title">
            <School :size="18" aria-hidden="true" />
            学校
            <span class="pill pill--sm pill--ghost">{{ schools.length }} 所</span>
          </h2>
          <p class="admin-section__sub">
            编码 2–6 位大写字母数字，名称 2–20 字符；编码与名称唯一，新增后不提供修改或删除。
          </p>
        </div>
        <MeetButton
          variant="primary"
          size="sm"
          data-testid="open-school-dialog"
          @click="schoolDialogOpen = true"
        >
          <Plus :size="15" aria-hidden="true" />
          新增学校
        </MeetButton>
      </div>

      <div
        v-if="schoolsLoading && !schoolsLoaded && !schoolsError"
        class="admin-school-grid"
        data-testid="schools-skeleton"
        aria-hidden="true"
      >
        <div v-for="n in 4" :key="n" class="admin-school-card admin-school-card--skeleton">
          <SkeletonBlock width="34%" height="22px" radius="999px" />
          <SkeletonBlock width="62%" height="18px" />
          <SkeletonBlock width="86%" height="12px" />
        </div>
      </div>

      <ErrorState
        v-else-if="schoolsError && !schoolsLoaded"
        compact
        title="学校列表加载失败"
        :message="schoolsError"
        retry-text="重新加载"
        :retrying="schoolsLoading"
        @retry="loadSchools"
      />

      <template v-else>
        <p
          v-if="schoolsError"
          class="inline-alert inline-alert--danger admin-inline-error"
          role="alert"
        >
          <CircleAlert :size="16" aria-hidden="true" />
          <span class="grow">{{ schoolsError }}</span>
          <button type="button" class="btn-link" @click="loadSchools">重试</button>
        </p>

        <EmptyState
          v-if="schoolsLoaded && schools.length === 0"
          art="planet"
          title="还没有学校"
          description="先新增一所学校，再为它添加白名单学号；注册页会立即出现新学校。"
          :art-width="140"
          compact
        >
          <template #actions>
            <MeetButton variant="primary" @click="schoolDialogOpen = true">
              <Plus :size="15" aria-hidden="true" />
              新增学校
            </MeetButton>
          </template>
        </EmptyState>

        <div v-else class="admin-school-grid" data-testid="schools-list">
          <article v-for="school in schools" :key="school.id" class="admin-school-card">
            <div class="admin-school-card__head">
              <span class="admin-school-card__code admin-mono">{{ school.code }}</span>
              <span class="pill pill--sm pill--mint">白名单 {{ school.whitelistCount }}</span>
            </div>
            <h3 class="admin-school-card__name">{{ school.name }}</h3>
            <div class="admin-school-card__meta">
              <span>已使用 <b>{{ school.usedCount }}</b></span>
              <span>未使用 <b>{{ school.whitelistCount - school.usedCount }}</b></span>
            </div>
            <div
              class="admin-school-card__bar"
              role="img"
              :aria-label="`${school.name} 白名单已使用 ${school.usedCount} / ${school.whitelistCount}`"
            >
              <span :style="{ width: usedPercent(school) }"></span>
            </div>
          </article>
        </div>
      </template>
    </section>

    <!-- 白名单 -->
    <section class="card admin-section admin-whitelist" aria-labelledby="admin-whitelist-title">
      <div class="admin-section__head">
        <div class="admin-section__head-text">
          <h2 id="admin-whitelist-title" class="admin-section__title">
            <ClipboardList :size="18" aria-hidden="true" />
            学号白名单
            <span class="pill pill--sm pill--ghost" data-testid="whitelist-total">共 {{ total }} 条</span>
          </h2>
          <p class="admin-section__sub">
            仅白名单内的「学校 + 学号」可以注册；已使用的白名单不可删除，未使用的可删除（需二次确认）。
          </p>
        </div>
        <div class="admin-section__actions">
          <MeetButton
            variant="outline"
            size="sm"
            :disabled="schools.length === 0"
            data-testid="open-add-whitelist"
            @click="addDialogOpen = true"
          >
            <Plus :size="15" aria-hidden="true" />
            新增白名单
          </MeetButton>
          <MeetButton
            variant="outline"
            size="sm"
            data-testid="open-csv-import"
            @click="importDialogOpen = true"
          >
            <Upload :size="15" aria-hidden="true" />
            CSV 导入
          </MeetButton>
        </div>
      </div>

      <form
        class="admin-filters"
        role="search"
        aria-label="筛选白名单"
        @submit.prevent="onQuerySubmit"
      >
        <div class="field admin-filters__field">
          <label class="field__label" for="whitelist-filter-school">学校</label>
          <select
            id="whitelist-filter-school"
            class="select select--sm"
            :value="filterSchoolId === 'all' ? 'all' : String(filterSchoolId)"
            @change="onFilterSchoolChange"
          >
            <option value="all">全部学校</option>
            <option v-for="school in schools" :key="school.id" :value="String(school.id)">
              {{ school.name }}（{{ school.code }}）
            </option>
          </select>
        </div>
        <div class="field admin-filters__field">
          <label class="field__label" for="whitelist-filter-usage">使用状态</label>
          <select
            id="whitelist-filter-usage"
            class="select select--sm"
            :value="filterUsage"
            @change="onFilterUsageChange"
          >
            <option value="all">全部状态</option>
            <option value="unused">未使用</option>
            <option value="used">已使用</option>
          </select>
        </div>
        <div class="field admin-filters__field admin-filters__field--grow">
          <label class="field__label" for="whitelist-filter-query">关键字</label>
          <input
            id="whitelist-filter-query"
            v-model="queryInput"
            class="input input--sm"
            type="search"
            placeholder="学号包含 / 备注包含"
            autocomplete="off"
          />
        </div>
        <div class="admin-filters__actions">
          <MeetButton variant="primary" size="sm" type="submit" data-testid="whitelist-search">
            <Search :size="14" aria-hidden="true" />
            查询
          </MeetButton>
          <MeetButton
            variant="ghost"
            size="sm"
            :disabled="!hasAnyFilterInput"
            data-testid="whitelist-reset"
            @click="resetFilters"
          >
            重置
          </MeetButton>
        </div>
      </form>

      <!-- 错误（未加载过） -->
      <ErrorState
        v-if="error && !loaded"
        title="白名单加载失败"
        :message="error"
        retry-text="重新加载"
        :retrying="loading"
        @retry="load"
      />

      <!-- 首屏骨架 -->
      <div
        v-else-if="!loaded"
        class="admin-table-skeleton"
        data-testid="whitelist-skeleton"
        aria-hidden="true"
      >
        <div class="admin-table-skeleton__head">
          <SkeletonBlock v-for="n in 5" :key="n" width="12%" height="12px" />
        </div>
        <div v-for="n in 5" :key="n" class="admin-table-skeleton__row">
          <SkeletonBlock width="14%" height="14px" />
          <SkeletonBlock width="12%" height="14px" />
          <SkeletonBlock width="18%" height="14px" />
          <SkeletonBlock width="14%" height="14px" />
          <SkeletonBlock width="16%" height="14px" />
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
          :art="hasActiveFilters ? 'search' : 'capsule'"
          :title="hasActiveFilters ? '没有符合筛选条件的白名单' : '还没有白名单'"
          :description="
            hasActiveFilters
              ? '试试更换关键词、学校或使用状态，或清空筛选重新查看。'
              : '先新增学校，再逐条添加学号，或用 CSV 批量导入白名单。'
          "
          :art-width="150"
          compact
        >
          <template #actions>
            <template v-if="hasActiveFilters">
              <MeetButton variant="primary" @click="resetFilters">清空筛选</MeetButton>
            </template>
            <template v-else-if="schools.length === 0">
              <MeetButton variant="primary" @click="schoolDialogOpen = true">
                <Plus :size="15" aria-hidden="true" />
                新增学校
              </MeetButton>
            </template>
            <template v-else>
              <MeetButton variant="primary" @click="addDialogOpen = true">
                <Plus :size="15" aria-hidden="true" />
                新增白名单
              </MeetButton>
              <MeetButton variant="outline" @click="importDialogOpen = true">
                <Upload :size="15" aria-hidden="true" />
                CSV 导入
              </MeetButton>
            </template>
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
              :scroll-x="870"
              size="small"
              class="admin-table"
              data-testid="whitelist-table"
            />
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
            已使用的白名单会保留且不可删除；如需移除对应用户，请前往「用户管理」禁用账号（历史内容与关系保留，可恢复）。
          </p>
        </template>
      </template>
    </section>

    <AdminSchoolDialog v-model:open="schoolDialogOpen" @created="onSchoolCreated" />
    <WhitelistAddDialog
      v-model:open="addDialogOpen"
      :schools="schools"
      :default-school-id="defaultSchoolForAdd"
      @created="onWhitelistCreated"
    />
    <WhitelistImportDialog
      v-model:open="importDialogOpen"
      :school-codes="schoolCodes"
      @imported="onCsvImported"
    />
    <ConfirmDialog
      :open="deleteOpen"
      :title="deleteTarget ? `删除白名单「${deleteTarget.studentNo}」？` : '删除白名单？'"
      :message="
        deleteTarget
          ? `将删除 ${deleteTarget.school.name} · ${deleteTarget.studentNo}${deleteTarget.note ? `（${deleteTarget.note}）` : ''}。删除后该学号不能再用于注册；已注册用户与资料不受影响。`
          : ''
      "
      description="删除后如需恢复，只能重新添加该学号。此操作不可撤销。"
      confirm-text="确认删除"
      cancel-text="再想想"
      tone="danger"
      icon="trash"
      :loading="deleting"
      @update:open="onDeleteOpen"
      @confirm="confirmDelete"
    />
  </div>
</template>
