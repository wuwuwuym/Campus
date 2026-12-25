import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { enableAutoUnmount } from '@vue/test-utils';
import type { AdminReportItem, AdminStats } from '@meet/shared';
import { ApiError } from '@/api/errors';
import * as adminApi from '@/api/admin';
import AdminOverviewPage from '@/pages/admin/AdminOverviewPage.vue';
import { useAdminStore } from '@/stores/admin';
import { useToastStore } from '@/stores/toast';
import { makeReport, makeStats, makeTarget, mountAdminPage, settle } from './helpers';

vi.mock('@/api/admin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/admin')>();
  return { ...actual, fetchAdminStats: vi.fn(), fetchAdminReports: vi.fn() };
});

const fetchStats = vi.mocked(adminApi.fetchAdminStats);
const fetchReports = vi.mocked(adminApi.fetchAdminReports);

const PENDING: AdminReportItem[] = [1, 2, 3, 4, 5].map((n) =>
  makeReport({
    id: 100 + n,
    reporter: { id: 20 + n, nickname: n === 2 ? null : `举报人${n}` },
    detail: n === 1 ? '这条动态像广告' : null,
    target: makeTarget({ id: 500 + n, postId: 500 + n, content: `被举报内容 ${n}` }),
  }),
);

function pendingResponse(items: AdminReportItem[] = PENDING, total = 7) {
  return { items, total, page: 1, pageSize: 5 };
}

function normalizedText(root: ParentNode): string {
  return (root.textContent ?? '').replace(/\s+/g, ' ');
}

function statValue(wrapper: { find: (selector: string) => { find: (s: string) => { text: () => string } } }, key: string): string {
  return wrapper.find(`[data-stat="${key}"]`).find('.admin-stat__value').text();
}

enableAutoUnmount(afterEach);

describe('AdminOverviewPage · 概览统计与待处理举报', () => {
  beforeEach(() => {
    fetchStats.mockReset();
    fetchReports.mockReset();
    fetchStats.mockResolvedValue(makeStats());
    fetchReports.mockResolvedValue(pendingResponse());
  });

  afterEach(() => {
    document.body.innerHTML = '';
    try {
      useToastStore().clearAll();
    } catch {
      // 无 active pinia 时忽略
    }
  });

  it('首屏显示统计与待处理列表骨架；加载完成后渲染全部统计卡明细与 5 条待处理举报', async () => {
    let resolveStats!: (value: AdminStats) => void;
    let resolveReports!: (value: ReturnType<typeof pendingResponse>) => void;
    fetchStats.mockReturnValueOnce(new Promise<AdminStats>((res) => { resolveStats = res; }));
    fetchReports.mockReturnValueOnce(new Promise<ReturnType<typeof pendingResponse>>((res) => { resolveReports = res; }));

    const { wrapper } = await mountAdminPage(AdminOverviewPage);
    await nextTick();
    expect(wrapper.find('[data-testid="overview-stats-skeleton"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="overview-pending-skeleton"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="overview-stats"]').exists()).toBe(false);

    resolveStats(makeStats());
    resolveReports(pendingResponse());
    await settle();

    expect(wrapper.find('[data-testid="overview-stats-skeleton"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="overview-stats"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="overview-pending-skeleton"]').exists()).toBe(false);

    // 统计卡：total 主数值 + 分项明细
    expect(statValue(wrapper, 'users')).toBe('32');
    expect(normalizedText(wrapper.find('[data-stat="users"]').element)).toContain('活跃 28');
    expect(normalizedText(wrapper.find('[data-stat="users"]').element)).toContain('已禁用 4');
    expect(normalizedText(wrapper.find('[data-stat="users"]').element)).toContain('已完善资料 30');
    expect(statValue(wrapper, 'schools')).toBe('4');
    expect(normalizedText(wrapper.find('[data-stat="schools"]').element)).toContain('合作校园 4 所');
    expect(statValue(wrapper, 'whitelist')).toBe('44');
    expect(normalizedText(wrapper.find('[data-stat="whitelist"]').element)).toContain('已使用 32');
    expect(normalizedText(wrapper.find('[data-stat="whitelist"]').element)).toContain('未使用 12');
    expect(statValue(wrapper, 'posts')).toBe('19');
    expect(normalizedText(wrapper.find('[data-stat="posts"]').element)).toContain('活跃 15');
    expect(normalizedText(wrapper.find('[data-stat="posts"]').element)).toContain('已下架 4');
    expect(statValue(wrapper, 'comments')).toBe('40');
    expect(normalizedText(wrapper.find('[data-stat="comments"]').element)).toContain('活跃 36');
    expect(normalizedText(wrapper.find('[data-stat="comments"]').element)).toContain('已下架 4');
    expect(statValue(wrapper, 'reports')).toBe('2');
    expect(normalizedText(wrapper.find('[data-stat="reports"]').element)).toContain('已处理 3');
    expect(normalizedText(wrapper.find('[data-stat="reports"]').element)).toContain('去处理');
    expect(wrapper.find('[data-stat="reports"]').classes()).toContain('admin-stat--highlight');
    expect(statValue(wrapper, 'matches')).toBe('57');
    expect(statValue(wrapper, 'checkins')).toBe('18');
    expect(statValue(wrapper, 'achievements')).toBe('6');

    // 请求参数：stats + 待处理前 5 条（默认 PENDING）
    expect(fetchStats).toHaveBeenCalledTimes(1);
    expect(fetchReports).toHaveBeenCalledWith({ status: 'PENDING', page: 1, pageSize: 5 });

    // 待处理举报快捷列表
    expect(wrapper.find('[data-testid="overview-pending-count"]').text()).toContain('待处理 7');
    const items = wrapper.findAll('[data-testid="overview-pending-list"] li');
    expect(items).toHaveLength(5);
    const first = normalizedText(items[0].element);
    expect(first).toContain('举报人1');
    expect(first).toContain('垃圾广告');
    expect(first).toContain('被举报内容 1');
    expect(normalizedText(items[1].element)).toContain('用户 #22');
    expect(normalizedText(items[1].element)).toContain('被举报内容 2');
  });

  it('点击待处理举报条目 → /admin/reports?focus=ID；点击「全部举报」→ /admin/reports', async () => {
    const { wrapper, router } = await mountAdminPage(AdminOverviewPage);
    await settle();
    await wrapper.find('[data-testid="overview-pending-list"] li button').trigger('click');
    await settle();
    expect(router.currentRoute.value.path).toBe('/admin/reports');
    expect(router.currentRoute.value.query.focus).toBe('101');
    expect(router.currentRoute.value.query.status).toBeUndefined();
  });

  it('点击「全部举报」与统计卡「去处理」→ /admin/reports（无 focus）', async () => {
    const { wrapper, router } = await mountAdminPage(AdminOverviewPage);
    await settle();
    await wrapper.find('[data-testid="overview-all-reports"]').trigger('click');
    await settle();
    expect(router.currentRoute.value.path).toBe('/admin/reports');
    expect(router.currentRoute.value.query).toEqual({});
  });

  it('统计加载失败：显示错误态与文案；点击重试后恢复并渲染统计', async () => {
    fetchStats
      .mockRejectedValueOnce(new ApiError('INTERNAL_ERROR', '服务开小差了，请稍后再试', 500))
      .mockResolvedValueOnce(makeStats());
    const { wrapper } = await mountAdminPage(AdminOverviewPage);
    await settle();
    expect(wrapper.text()).toContain('概览数据加载失败');
    expect(wrapper.text()).toContain('服务开小差了，请稍后再试');
    expect(wrapper.find('[data-testid="overview-stats"]').exists()).toBe(false);
    expect(fetchStats).toHaveBeenCalledTimes(1);
    // 待处理列表独立加载不受影响
    expect(wrapper.findAll('[data-testid="overview-pending-list"] li')).toHaveLength(5);

    const retry = wrapper.findAll('button').find((btn) => btn.text().includes('重新加载'));
    expect(retry).toBeTruthy();
    await retry!.trigger('click');
    await settle();
    expect(wrapper.find('[data-testid="overview-stats"]').exists()).toBe(true);
    expect(statValue(wrapper, 'users')).toBe('32');
    expect(fetchStats).toHaveBeenCalledTimes(2);
  });

  it('待处理列表失败：统计仍展示，列表内联错误 + 重试；重试后显示列表', async () => {
    fetchReports
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了', 0))
      .mockResolvedValueOnce(pendingResponse(PENDING, 5));
    const { wrapper } = await mountAdminPage(AdminOverviewPage);
    await settle();
    expect(wrapper.find('[data-testid="overview-stats"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('网络开小差了，请检查网络连接后重试');
    expect(wrapper.find('[data-testid="overview-pending-list"]').exists()).toBe(false);

    const retry = wrapper.findAll('.admin-pending button.btn-link').find((btn) => btn.text().includes('重试'));
    expect(retry).toBeTruthy();
    await retry!.trigger('click');
    await settle();
    expect(wrapper.findAll('[data-testid="overview-pending-list"] li')).toHaveLength(5);
    expect(fetchReports).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).not.toContain('网络开小差了');
  });

  it('没有待处理举报：显示空状态与「暂无待处理」，不渲染列表', async () => {
    fetchStats.mockResolvedValue(makeStats({ reports: { pending: 0, resolved: 5 } }));
    fetchReports.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 5 });
    const { wrapper } = await mountAdminPage(AdminOverviewPage);
    await settle();
    expect(wrapper.text()).toContain('当前没有待处理的举报');
    expect(wrapper.find('[data-testid="overview-pending-list"]').exists()).toBe(false);
    expect(wrapper.find('[data-stat="reports"]').find('.admin-stat__value').text()).toBe('0');
    const reportsCard = normalizedText(wrapper.find('[data-stat="reports"]').element);
    expect(reportsCard).toContain('暂无待处理');
    expect(reportsCard).not.toContain('去处理');
    expect(wrapper.find('[data-testid="overview-pending-count"]').text()).toContain('待处理 0');
  });

  it('刷新：点击刷新按钮与 admin.markDataChanged() 都会重新拉取统计与待处理列表', async () => {
    const { wrapper } = await mountAdminPage(AdminOverviewPage);
    await settle();
    expect(fetchStats).toHaveBeenCalledTimes(1);
    expect(fetchReports).toHaveBeenCalledTimes(1);

    await wrapper.find('[data-testid="overview-refresh"]').trigger('click');
    await settle();
    expect(fetchStats).toHaveBeenCalledTimes(2);
    expect(fetchReports).toHaveBeenCalledTimes(2);

    const admin = useAdminStore();
    admin.markDataChanged();
    await settle();
    expect(fetchStats).toHaveBeenCalledTimes(3);
    expect(fetchReports).toHaveBeenCalledTimes(3);
  });
});
