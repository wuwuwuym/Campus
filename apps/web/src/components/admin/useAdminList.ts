import { ref } from 'vue';
import type { Ref } from 'vue';
import type { AdminPaginatedResponse } from '@meet/shared';
import { adminErrorText } from '@/api/admin';

export interface UseAdminListOptions {
  pageSize?: number;
  /** 错误文案格式化（默认 adminErrorText）；便于测试或特殊页面覆盖。 */
  formatError?: (error: unknown) => string;
}

export interface UseAdminListResult<T> {
  items: Ref<T[]>;
  total: Ref<number>;
  page: Ref<number>;
  pageSize: Ref<number>;
  loading: Ref<boolean>;
  /** 至少成功加载过一次（用于区分首屏骨架与刷新态） */
  loaded: Ref<boolean>;
  error: Ref<string | null>;
  load: () => Promise<void>;
  changePage: (next: number) => Promise<void>;
  /** 清空（筛选变化 / 页签切换）并从第 1 页重新加载 */
  resetAndLoad: () => Promise<void>;
  reset: () => void;
  /** 变更（禁用用户 / 删除白名单 / 处理举报）后刷新；当前页被清空时自动回到最后一页再取一次 */
  reloadAfterMutation: () => Promise<void>;
}

/**
 * 管理端分页列表通用逻辑：加载 / 错误 / 分页 / 竞态保护 / 变更后页修正。
 * 不做自动请求；由页面在 onMounted 与筛选变化时显式调用 load / resetAndLoad。
 */
export function useAdminList<T>(
  fetcher: (page: number, pageSize: number) => Promise<AdminPaginatedResponse<T>>,
  options: UseAdminListOptions = {},
): UseAdminListResult<T> {
  const items = ref<T[]>([]) as Ref<T[]>;
  const total = ref(0);
  const page = ref(1);
  const pageSize = ref(options.pageSize ?? 20);
  const loading = ref(false);
  const loaded = ref(false);
  const error = ref<string | null>(null);
  const formatError = options.formatError ?? adminErrorText;
  let seq = 0;

  async function load(): Promise<void> {
    const mySeq = ++seq;
    loading.value = true;
    error.value = null;
    try {
      const res = await fetcher(page.value, pageSize.value);
      if (mySeq !== seq) return;
      items.value = Array.isArray(res?.items) ? res.items : [];
      total.value = Math.max(0, Number(res?.total) || 0);
      if (typeof res?.page === 'number' && res.page >= 1) page.value = res.page;
      if (typeof res?.pageSize === 'number' && res.pageSize >= 1) pageSize.value = res.pageSize;
      loaded.value = true;
    } catch (err) {
      if (mySeq !== seq) return;
      error.value = formatError(err);
    } finally {
      if (mySeq === seq) loading.value = false;
    }
  }

  function reset(): void {
    seq += 1;
    page.value = 1;
    total.value = 0;
    items.value = [];
    loaded.value = false;
    error.value = null;
    loading.value = false;
  }

  async function resetAndLoad(): Promise<void> {
    reset();
    await load();
  }

  async function changePage(next: number): Promise<void> {
    const target = Math.max(1, Math.trunc(Number(next)) || 1);
    if (target === page.value && loaded.value) return;
    page.value = target;
    await load();
  }

  async function reloadAfterMutation(): Promise<void> {
    await load();
    if (error.value) return;
    if (items.value.length === 0 && page.value > 1) {
      const lastPage = Math.max(1, Math.ceil(total.value / pageSize.value));
      if (lastPage < page.value) {
        page.value = lastPage;
        await load();
      }
    }
  }

  return {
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
    reset,
    reloadAfterMutation,
  };
}
