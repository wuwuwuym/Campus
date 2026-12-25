import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount } from '@vue/test-utils';
import type { AdminReportItem, AdminReportTargetSnapshot } from '@meet/shared';
import { ApiError } from '@/api/errors';
import * as adminApi from '@/api/admin';
import AdminReportsPage from '@/pages/admin/AdminReportsPage.vue';
import { useAdminStore } from '@/stores/admin';
import { useToastStore } from '@/stores/toast';
import {
  click,
  findButtonByText,
  makeReport,
  makeTarget,
  modalPanel,
  mountAdminPage,
  settle,
  submitForm,
  typeInto,
} from './helpers';

vi.mock('@/api/admin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/admin')>();
  return { ...actual, fetchAdminReports: vi.fn(), resolveAdminReport: vi.fn() };
});

const fetchReports = vi.mocked(adminApi.fetchAdminReports);
const resolveReport = vi.mocked(adminApi.resolveAdminReport);

function target(overrides: Partial<AdminReportTargetSnapshot> = {}): AdminReportTargetSnapshot {
  return makeTarget(overrides);
}

const pendingPost: AdminReportItem = makeReport({
  id: 11,
  reporter: { id: 1, nickname: '林小满' },
  targetType: 'POST',
  targetId: 501,
  reason: 'SPAM',
  detail: '这条动态像广告',
  target: target({
    id: 501,
    postId: 501,
    content: '周末一起去图书馆复习吗？顺便喝杯咖啡。',
    author: { id: 7, nickname: '陈一诺' },
    mediaCount: 2,
  }),
});

const pendingComment: AdminReportItem = makeReport({
  id: 12,
  reporter: { id: 2, nickname: null },
  targetType: 'COMMENT',
  targetId: 601,
  reason: 'HARASSMENT',
  detail: null,
  target: target({
    kind: 'COMMENT',
    id: 601,
    postId: 502,
    content: '你根本不懂这个专业',
    author: { id: 8, nickname: '周予安' },
    status: 'ACTIVE',
    postStatus: 'ACTIVE',
    mediaCount: 0,
  }),
});

const resolved: AdminReportItem = makeReport({
  id: 13,
  reporter: { id: 3, nickname: '陈一诺' },
  targetType: 'POST',
  targetId: 503,
  reason: 'FAKE',
  detail: '虚假信息',
  status: 'RESOLVED',
  action: 'REMOVE_CONTENT',
  resolutionNote: '已核实为虚假信息',
  handledByAdminId: 1,
  handledAt: '2026-12-24T12:00:00.000Z',
  target: target({
    id: 503,
    postId: 503,
    content: '原动态内容',
    status: 'REMOVED',
    postStatus: 'REMOVED',
    mediaCount: 0,
  }),
});

let pendingItems: AdminReportItem[] = [];

function listResponse(items: AdminReportItem[]) {
  return { items, total: items.length, page: 1, pageSize: 10 };
}

function normalizedText(root: ParentNode): string {
  return (root.textContent ?? '').replace(/\s+/g, ' ');
}

function resolvedResult(id: number, action: 'REMOVE_CONTENT' | 'DISMISS'): AdminReportItem {
  return makeReport({
    id,
    status: 'RESOLVED',
    action,
    resolutionNote: '测试处理',
    handledByAdminId: 1,
    handledAt: '2026-12-25T02:00:00.000Z',
  });
}

async function openResolve(
  wrapper: Awaited<ReturnType<typeof mountAdminPage>>['wrapper'],
  action: 'remove' | 'dismiss',
  index = 0,
): Promise<void> {
  const selector = action === 'remove' ? '[data-testid="report-remove"]' : '[data-testid="report-dismiss"]';
  await wrapper.findAll(selector)[index].trigger('click');
  await settle();
}

enableAutoUnmount(afterEach);

describe('AdminReportsPage · 举报处理（筛选 / 目标快照 / 下架驳回 / 409 / 空错态）', () => {
  beforeEach(() => {
    pendingItems = [pendingPost, pendingComment];
    fetchReports.mockReset();
    resolveReport.mockReset();
    fetchReports.mockImplementation(async (query) => {
      const status = query?.status ?? 'PENDING';
      if (status === 'RESOLVED') return listResponse([resolved]);
      if (status === 'ALL') return listResponse([...pendingItems, resolved]);
      return listResponse(pendingItems);
    });
  });

  afterEach(() => {
    document.body.innerHTML = '';
    try {
      useToastStore().clearAll();
    } catch {
      // 无 active pinia 时忽略
    }
  });

  it('默认待处理：请求 PENDING + 分页 10；卡片展示举报人、原因、补充说明、目标快照与待处理操作', async () => {
    const { wrapper } = await mountAdminPage(AdminReportsPage, { path: '/admin/reports' });
    await settle();
    expect(fetchReports).toHaveBeenCalledWith({ status: 'PENDING', page: 1, pageSize: 10 });
    expect(wrapper.find('[data-testid="reports-total"]').text()).toMatch(/待处理\s*2\s*条/);
    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(['待处理', '已处理', '全部']);
    expect(wrapper.find('[role="tab"][aria-selected="true"]').text()).toBe('待处理');

    const cards = wrapper.findAll('.admin-report');
    expect(cards).toHaveLength(2);
    const first = normalizedText(cards[0].element);
    expect(first).toContain('举报 #11');
    expect(first).toContain('被举报动态');
    expect(first).toContain('待处理');
    expect(first).toContain('举报人林小满');
    expect(first).toContain('原因垃圾广告');
    expect(first).toContain('补充说明这条动态像广告');
    expect(first).toContain('目标快照');
    expect(first).toContain('动态 #501');
    expect(first).toContain('动态活跃');
    expect(first).toContain('作者：陈一诺');
    expect(first).toContain('含 2 个媒体');
    expect(first).toContain('周末一起去图书馆复习吗？顺便喝杯咖啡。');
    expect(cards[0].find('[data-testid="report-remove"]').text()).toContain('下架内容');
    expect(cards[0].find('[data-testid="report-dismiss"]').text()).toContain('驳回举报');

    const second = normalizedText(cards[1].element);
    expect(second).toContain('举报 #12');
    expect(second).toContain('被举报评论');
    expect(second).toContain('举报人用户 #2');
    expect(second).toContain('原因骚扰攻击');
    expect(second).not.toContain('补充说明');
    expect(second).toContain('评论 #601');
    expect(second).toContain('评论活跃');
    expect(second).toContain('所属动态活跃');
    expect(second).toContain('作者：周予安');
    expect(second).toContain('你根本不懂这个专业');
    expect(second).not.toContain('含 0 个媒体');
  });

  it('状态页签：点击 / 键盘方向键切换请求 RESOLVED / ALL / PENDING，并同步 URL；已处理卡片展示处理结果且无操作按钮', async () => {
    const { wrapper, router } = await mountAdminPage(AdminReportsPage, { path: '/admin/reports' });
    await settle();
    expect(fetchReports).toHaveBeenCalledTimes(1);

    // 键盘 ArrowRight：待处理 → 已处理，并聚焦下一个页签
    await wrapper.findAll('[role="tab"]')[0].trigger('keydown', { key: 'ArrowRight' });
    await settle();
    expect(fetchReports).toHaveBeenLastCalledWith({ status: 'RESOLVED', page: 1, pageSize: 10 });
    expect(wrapper.find('[role="tab"][aria-selected="true"]').text()).toBe('已处理');
    expect(router.currentRoute.value.query.status).toBe('RESOLVED');
    expect(document.activeElement?.textContent?.trim()).toBe('已处理');
    expect(wrapper.find('[data-testid="reports-total"]').text()).toMatch(/已处理\s*1\s*条/);

    const resolvedCards = wrapper.findAll('.admin-report');
    expect(resolvedCards).toHaveLength(1);
    const text = normalizedText(resolvedCards[0].element);
    expect(text).toContain('已处理');
    expect(text).toContain('已下架内容');
    expect(text).toContain('处理结果');
    expect(text).toContain('已核实为虚假信息');
    expect(text).toContain('处理人管理员 #1');
    expect(text).toContain('动态已下架');
    expect(text).toContain('系统已向举报人发送站内处理结果通知');
    expect(resolvedCards[0].findAll('button')).toHaveLength(0);
    expect(resolvedCards[0].find('[data-testid="report-remove"]').exists()).toBe(false);

    // 全部
    await wrapper.findAll('[role="tab"]')[2].trigger('click');
    await settle();
    expect(fetchReports).toHaveBeenLastCalledWith({ status: 'ALL', page: 1, pageSize: 10 });
    expect(router.currentRoute.value.query.status).toBe('ALL');
    expect(wrapper.find('[data-testid="reports-total"]').text()).toMatch(/全部\s*3\s*条/);
    expect(wrapper.findAll('.admin-report')).toHaveLength(3);
    expect(wrapper.findAll('[data-testid="report-remove"]')).toHaveLength(2);
    expect(wrapper.findAll('[data-testid="report-dismiss"]')).toHaveLength(2);

    // 回到待处理：URL 清除 status
    await wrapper.findAll('[role="tab"]')[0].trigger('click');
    await settle();
    expect(fetchReports).toHaveBeenLastCalledWith({ status: 'PENDING', page: 1, pageSize: 10 });
    expect(router.currentRoute.value.query.status).toBeUndefined();
    expect(wrapper.findAll('.admin-report')).toHaveLength(2);
  });

  it('下架内容：弹窗展示目标与后果；填备注确认后调用 REMOVE_CONTENT、刷新列表/概览并提示', async () => {
    resolveReport.mockResolvedValueOnce(resolvedResult(11, 'REMOVE_CONTENT'));
    const { wrapper } = await mountAdminPage(AdminReportsPage, { path: '/admin/reports' });
    await settle();

    await openResolve(wrapper, 'remove');
    const panel = modalPanel();
    const modalText = normalizedText(panel);
    expect(modalText).toContain('下架被举报内容');
    expect(modalText).toContain('举报 #11 · 被举报动态 · 垃圾广告');
    expect(modalText).toContain('被举报动态');
    expect(modalText).toContain('举报人：林小满');
    expect(modalText).toContain('周末一起去图书馆复习吗');
    expect(modalText).toContain('下架后，这条动态将从信息流、详情与作者主页消失');
    expect(modalText).toContain('引用它的转发会显示「原动态不可用」占位');
    expect(modalText).toContain('操作不可撤销');
    expect(modalText).toContain('你的举报已处理，相关内容已下架');
    expect(modalText).toContain('处理备注');
    expect(findButtonByText('确认下架', panel)).toBeTruthy();
    expect(resolveReport).not.toHaveBeenCalled();

    await typeInto(
      document.querySelector<HTMLTextAreaElement>('#admin-resolve-note')!,
      '  已核实为垃圾广告，予以下架  ',
    );
    pendingItems = [pendingComment];
    await submitForm(document.querySelector('.admin-modal__panel form'));

    expect(resolveReport).toHaveBeenCalledWith(11, {
      action: 'REMOVE_CONTENT',
      note: '已核实为垃圾广告，予以下架',
    });
    expect(fetchReports).toHaveBeenCalledTimes(2);
    expect(wrapper.findAll('.admin-report')).toHaveLength(1);
    expect(wrapper.find('#admin-report-11').exists()).toBe(false);
    expect(wrapper.find('#admin-report-12').exists()).toBe(true);
    expect(useAdminStore().dataRevision).toBe(1);
    const toast = useToastStore();
    expect(toast.items.some((item) => item.kind === 'success' && item.message.includes('已下架被举报内容'))).toBe(true);
  });

  it('驳回举报：弹窗说明不改动内容并通知举报人；不填备注确认后调用 DISMISS、刷新并提示', async () => {
    pendingItems = [pendingPost];
    resolveReport.mockResolvedValueOnce(resolvedResult(11, 'DISMISS'));
    const { wrapper } = await mountAdminPage(AdminReportsPage, { path: '/admin/reports' });
    await settle();
    expect(wrapper.findAll('.admin-report')).toHaveLength(1);

    await openResolve(wrapper, 'dismiss');
    const panel = modalPanel();
    const modalText = normalizedText(panel);
    expect(modalText).toContain('驳回举报');
    expect(modalText).toContain('驳回后不会改动被举报内容，它会继续在用户端展示');
    expect(modalText).toContain('操作不可撤销，之后不能再次处理同一条举报');
    expect(modalText).toContain('你的举报已审核，暂未发现违规');
    expect(findButtonByText('确认驳回', panel)).toBeTruthy();

    pendingItems = [];
    await submitForm(document.querySelector('.admin-modal__panel form'));
    expect(resolveReport).toHaveBeenCalledWith(11, { action: 'DISMISS', note: undefined });
    expect(fetchReports).toHaveBeenCalledTimes(2);
    expect(wrapper.findAll('.admin-report')).toHaveLength(0);
    expect(wrapper.text()).toContain('暂无待处理举报');
    expect(useAdminStore().dataRevision).toBe(1);
    expect(useToastStore().items.some((item) => item.message.includes('已驳回举报，并通知举报人'))).toBe(true);
  });

  it('评论举报下架：弹窗文案针对评论（所属动态评论数 / 清理评论通知）', async () => {
    pendingItems = [pendingComment];
    const { wrapper } = await mountAdminPage(AdminReportsPage, { path: '/admin/reports' });
    await settle();
    await openResolve(wrapper, 'remove');
    const modalText = normalizedText(modalPanel());
    expect(modalText).toContain('举报 #12 · 被举报评论 · 骚扰攻击');
    expect(modalText).toContain('下架后，这条评论将在用户端不可见');
    expect(modalText).toContain('所属动态的评论数会同步减少');
    expect(modalText).toContain('未读评论通知会被清理');
    expect(modalText).toContain('你的举报已处理，相关内容已下架');
    expect(findButtonByText('确认下架', modalPanel())).toBeTruthy();
  });

  it('重复处理 409 REPORT_ALREADY_HANDLED：关闭弹窗、提示并自动刷新到最新状态', async () => {
    resolveReport.mockRejectedValueOnce(new ApiError('REPORT_ALREADY_HANDLED', '该举报已处理，请刷新列表', 409));
    const { wrapper } = await mountAdminPage(AdminReportsPage, { path: '/admin/reports' });
    await settle();
    await openResolve(wrapper, 'remove');
    resolveReport.mockClear();
    resolveReport.mockRejectedValueOnce(new ApiError('REPORT_ALREADY_HANDLED', '该举报已处理，请刷新列表', 409));

    pendingItems = [pendingComment];
    await submitForm(document.querySelector('.admin-modal__panel form'));
    await settle();

    expect(resolveReport).toHaveBeenCalledWith(11, { action: 'REMOVE_CONTENT', note: undefined });
    expect(fetchReports).toHaveBeenCalledTimes(2);
    expect(wrapper.findAll('.admin-report')).toHaveLength(1);
    expect(wrapper.find('#admin-report-11').exists()).toBe(false);
    expect(useAdminStore().dataRevision).toBe(1);
    const toast = useToastStore();
    expect(
      toast.items.some((item) => item.kind === 'error' && item.message.includes('这条举报已经被处理过了')),
    ).toBe(true);
  });

  it('其他错误：弹窗保持打开并显示错误提示（不刷新、不丢失备注）', async () => {
    resolveReport.mockRejectedValueOnce(new ApiError('INTERNAL_ERROR', '服务开小差了，请稍后再试', 500));
    const { wrapper } = await mountAdminPage(AdminReportsPage, { path: '/admin/reports' });
    await settle();
    await openResolve(wrapper, 'remove');
    await typeInto(document.querySelector<HTMLTextAreaElement>('#admin-resolve-note')!, '已核实');
    await submitForm(document.querySelector('.admin-modal__panel form'));

    expect(resolveReport).toHaveBeenCalledWith(11, { action: 'REMOVE_CONTENT', note: '已核实' });
    expect(fetchReports).toHaveBeenCalledTimes(1);
    const alert = document.querySelector('.admin-modal__panel .form-alert');
    expect(alert?.textContent).toContain('服务开小差了，请稍后再试');
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(document.querySelector('[data-testid="admin-resolve-confirm"]')).toBeTruthy();
    expect(document.querySelector<HTMLTextAreaElement>('#admin-resolve-note')!.value).toBe('已核实');
    expect(wrapper.findAll('.admin-report')).toHaveLength(2);
  });

  it('处理备注超过 200 字：阻止提交并提示；不调用接口', async () => {
    const { wrapper } = await mountAdminPage(AdminReportsPage, { path: '/admin/reports' });
    await settle();
    await openResolve(wrapper, 'remove');
    await typeInto(document.querySelector<HTMLTextAreaElement>('#admin-resolve-note')!, '字'.repeat(201));
    await submitForm(document.querySelector('.admin-modal__panel form'));

    expect(resolveReport).not.toHaveBeenCalled();
    expect(normalizedText(modalPanel())).toContain('处理备注最多 200 个字符');
    expect(document.querySelector('[data-testid="admin-resolve-confirm"]')).toBeTruthy();
    expect(document.querySelector('.admin-modal__panel .char-count')?.classList.contains('is-over')).toBe(true);
  });

  it('?focus=ID 高亮并定位对应举报；目标已不存在时显示占位并可继续处理', async () => {
    const scrollSpy = vi.spyOn(Element.prototype, 'scrollIntoView');
    pendingItems = [pendingPost, pendingComment];
    const { wrapper } = await mountAdminPage(AdminReportsPage, {
      path: '/admin/reports',
      query: { focus: '12' },
    });
    await settle();
    expect(wrapper.find('#admin-report-12').classes()).toContain('admin-report--focus');
    expect(wrapper.find('#admin-report-11').classes()).not.toContain('admin-report--focus');
    expect(scrollSpy).toHaveBeenCalled();

    pendingItems = [
      makeReport({
        id: 14,
        reporter: { id: 9, nickname: '测试员' },
        target: null,
        reason: 'OTHER',
      }),
    ];
    const second = await mountAdminPage(AdminReportsPage, { path: '/admin/reports' });
    await settle();
    const orphan = normalizedText(second.wrapper.find('.admin-report').element);
    expect(orphan).toContain('目标内容已不存在或不可用');
    expect(orphan).toContain('仍可处理该举报并记录结果');
    expect(orphan).toContain('其他');
    expect(second.wrapper.findAll('.admin-report button')).toHaveLength(2);
  });

  it('空态：待处理 / 已处理 / 全部 各有对应文案与下一步', async () => {
    pendingItems = [];
    fetchReports.mockImplementation(async (query) => {
      const status = query?.status ?? 'PENDING';
      if (status === 'ALL') return listResponse([]);
      return listResponse([]);
    });
    const { wrapper } = await mountAdminPage(AdminReportsPage, { path: '/admin/reports' });
    await settle();
    expect(wrapper.text()).toContain('暂无待处理举报');
    const toAll = wrapper.findAll('.empty-state button').find((btn) => btn.text().includes('查看全部举报'));
    expect(toAll).toBeTruthy();
    await toAll!.trigger('click');
    await settle();
    expect(fetchReports).toHaveBeenLastCalledWith({ status: 'ALL', page: 1, pageSize: 10 });
    expect(wrapper.text()).toContain('还没有举报记录');
    expect(wrapper.findAll('.empty-state button')).toHaveLength(0);

    await wrapper.findAll('[role="tab"]')[1].trigger('click');
    await settle();
    expect(wrapper.text()).toContain('还没有已处理的举报');
    const toPending = wrapper.findAll('.empty-state button').find((btn) => btn.text().includes('查看待处理'));
    expect(toPending).toBeTruthy();
    await toPending!.trigger('click');
    await settle();
    expect(wrapper.text()).toContain('暂无待处理举报');
  });

  it('列表加载失败：错误态 + 重试；重试成功后渲染列表', async () => {
    fetchReports
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了', 0))
      .mockImplementationOnce(async () => listResponse(pendingItems));
    const { wrapper } = await mountAdminPage(AdminReportsPage, { path: '/admin/reports' });
    await settle();
    expect(wrapper.text()).toContain('举报列表加载失败');
    expect(wrapper.text()).toContain('网络开小差了，请检查网络连接后重试');
    expect(wrapper.findAll('.admin-report')).toHaveLength(0);

    const retry = wrapper.findAll('button').find((btn) => btn.text().includes('重新加载'));
    expect(retry).toBeTruthy();
    await retry!.trigger('click');
    await settle();
    expect(fetchReports).toHaveBeenCalledTimes(2);
    expect(wrapper.findAll('.admin-report')).toHaveLength(2);
  });
});
