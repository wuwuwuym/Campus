import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount } from '@vue/test-utils';
import { NPagination } from 'naive-ui';
import type { AdminWhitelistItem } from '@meet/shared';
import { ApiError } from '@/api/errors';
import * as adminApi from '@/api/admin';
import AdminSchoolsPage from '@/pages/admin/AdminSchoolsPage.vue';
import { useAdminStore } from '@/stores/admin';
import { useToastStore } from '@/stores/toast';
import {
  click,
  confirmPanel,
  findButtonByText,
  makeWhitelistItem,
  mountAdminPage,
  schoolLj,
  schoolQh,
  schoolsFixture,
  selectOption,
  settle,
  submitForm,
  typeInto,
} from './helpers';

vi.mock('@/api/admin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/admin')>();
  return {
    ...actual,
    fetchAdminSchools: vi.fn(),
    fetchAdminWhitelist: vi.fn(),
    deleteAdminWhitelist: vi.fn(),
    createAdminSchool: vi.fn(),
    createAdminWhitelist: vi.fn(),
    importAdminWhitelist: vi.fn(),
  };
});

const fetchSchools = vi.mocked(adminApi.fetchAdminSchools);
const fetchWhitelist = vi.mocked(adminApi.fetchAdminWhitelist);
const deleteWhitelist = vi.mocked(adminApi.deleteAdminWhitelist);

const USED: AdminWhitelistItem = makeWhitelistItem({
  id: 2,
  school: schoolQh,
  studentNo: '20230101',
  note: null,
  used: true,
  usedBy: { id: 5, nickname: '林小满' },
});
const UNUSED_QH: AdminWhitelistItem = makeWhitelistItem({
  id: 1,
  school: schoolQh,
  studentNo: '20239901',
  note: '大一 计算机',
  used: false,
  usedBy: null,
});
const UNUSED_LJ: AdminWhitelistItem = makeWhitelistItem({
  id: 3,
  school: schoolLj,
  studentNo: '20239902',
  note: null,
  used: false,
  usedBy: null,
});
const WHITELIST = [USED, UNUSED_QH, UNUSED_LJ];

function wlPage(items: AdminWhitelistItem[] = WHITELIST, total = items.length, pageNo = 1) {
  return { items, total, page: pageNo, pageSize: 20 };
}

function normalizedText(root: ParentNode): string {
  return (root.textContent ?? '').replace(/\s+/g, ' ');
}

enableAutoUnmount(afterEach);

describe('AdminSchoolsPage · 学校与白名单（列表 / 筛选 / 删除 / 分页 / 空错态）', () => {
  beforeEach(() => {
    fetchSchools.mockReset();
    fetchWhitelist.mockReset();
    deleteWhitelist.mockReset();
    fetchSchools.mockResolvedValue({ items: schoolsFixture });
    fetchWhitelist.mockResolvedValue(wlPage());
  });

  afterEach(() => {
    document.body.innerHTML = '';
    try {
      useToastStore().clearAll();
    } catch {
      // 无 active pinia 时忽略
    }
  });

  it('渲染学校卡片（编码/名称/白名单数/已使用数/进度）与白名单表格（学号/备注/状态与使用人/禁用删除提示）', async () => {
    const { wrapper } = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
    await settle();
    expect(fetchSchools).toHaveBeenCalledTimes(1);
    expect(fetchWhitelist).toHaveBeenCalledWith(
      expect.objectContaining({ schoolId: undefined, usage: 'all', query: '', page: 1, pageSize: 20 }),
    );

    const cards = wrapper.findAll('.admin-school-card');
    expect(cards).toHaveLength(2);
    const qhText = normalizedText(cards[0].element);
    expect(qhText).toContain('QH');
    expect(qhText).toContain('青禾大学');
    expect(qhText).toContain('白名单 10');
    expect(qhText).toContain('已使用 6');
    expect(qhText).toContain('未使用 4');
    expect(cards[0].find('.admin-school-card__bar').attributes('role')).toBe('img');
    expect(cards[0].find('.admin-school-card__bar').attributes('aria-label')).toBe('青禾大学 白名单已使用 6 / 10');
    expect(cards[0].find('.admin-school-card__bar span').attributes('style')).toContain('width: 60%');
    expect(normalizedText(cards[1].element)).toContain('临江大学');
    expect(normalizedText(cards[1].element)).toContain('白名单 8');

    expect(wrapper.find('[data-testid="whitelist-total"]').text()).toContain('共 3 条');
    const table = normalizedText(wrapper.find('.admin-table').element);
    expect(table).toContain('青禾大学');
    expect(table).toContain('20230101');
    expect(table).toContain('使用人：林小满');
    expect(table).toContain('已使用');
    expect(table).toContain('20239901');
    expect(table).toContain('大一 计算机');
    expect(table).toContain('未使用');
    expect(table).toContain('临江大学');
    expect(table).toContain('20239902');
    expect(wrapper.find('.admin-table-foot__total').text()).toContain('共 3 条 · 第 1 / 1 页');
    expect(wrapper.find('.admin-table-note').text()).toContain('已使用的白名单会保留且不可删除');

    const buttons = wrapper.findAll('button.admin-row-btn');
    expect(buttons).toHaveLength(3);
    expect(buttons[0].attributes('disabled')).toBeDefined();
    expect(buttons[0].attributes('title')).toContain('已绑定用户');
    expect(buttons[0].attributes('aria-label')).toBe('删除白名单 20230101（已使用，不可删除）');
    expect(buttons[1].attributes('disabled')).toBeUndefined();
    expect(buttons[1].attributes('aria-label')).toBe('删除白名单 20239901');
    expect(buttons[2].attributes('aria-label')).toBe('删除白名单 20239902');

    // 已使用行的删除按钮不可点：不会弹出确认框
    await buttons[0].trigger('click');
    await settle();
    expect(document.querySelector('.confirm')).toBeNull();
    expect(deleteWhitelist).not.toHaveBeenCalled();
  });

  it('筛选：学校 / 使用状态 / 关键字（trim）联动并重置到第 1 页；重置清空全部筛选', async () => {
    const { wrapper } = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
    await settle();
    expect(wrapper.find('[data-testid="whitelist-reset"]').attributes('disabled')).toBeDefined();

    await selectOption(wrapper.find('#whitelist-filter-school').element as HTMLSelectElement, '2');
    await settle();
    expect(fetchWhitelist).toHaveBeenLastCalledWith(
      expect.objectContaining({ schoolId: 2, usage: 'all', query: '', page: 1 }),
    );

    await selectOption(wrapper.find('#whitelist-filter-usage').element as HTMLSelectElement, 'used');
    await settle();
    expect(fetchWhitelist).toHaveBeenLastCalledWith(
      expect.objectContaining({ schoolId: 2, usage: 'used', query: '', page: 1 }),
    );
    expect(wrapper.find('[data-testid="whitelist-reset"]').attributes('disabled')).toBeUndefined();

    await typeInto(wrapper.find('#whitelist-filter-query').element as HTMLInputElement, '  2023  ');
    await submitForm(wrapper.find('form[aria-label="筛选白名单"]').element);
    expect(fetchWhitelist).toHaveBeenLastCalledWith(
      expect.objectContaining({ schoolId: 2, usage: 'used', query: '2023', page: 1 }),
    );

    await wrapper.find('[data-testid="whitelist-reset"]').trigger('click');
    await settle();
    expect(fetchWhitelist).toHaveBeenLastCalledWith(
      expect.objectContaining({ schoolId: undefined, usage: 'all', query: '', page: 1 }),
    );
    expect((wrapper.find('#whitelist-filter-query').element as HTMLInputElement).value).toBe('');
    expect((wrapper.find('#whitelist-filter-school').element as HTMLSelectElement).value).toBe('all');
    expect(wrapper.find('[data-testid="whitelist-reset"]').attributes('disabled')).toBeDefined();
  });

  it('删除未使用白名单：二次确认说明影响；确认后调用 DELETE、刷新白名单与学校计数、标记概览并提示', async () => {
    deleteWhitelist.mockResolvedValueOnce({ removed: true });
    fetchWhitelist
      .mockResolvedValueOnce(wlPage())
      .mockResolvedValueOnce(wlPage([USED, UNUSED_LJ], 2));
    fetchSchools
      .mockResolvedValueOnce({ items: schoolsFixture })
      .mockResolvedValueOnce({ items: [{ ...schoolQh, whitelistCount: 9 }, schoolLj] });

    const { wrapper } = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
    await settle();
    await wrapper.findAll('button.admin-row-btn')[1].trigger('click');
    await settle();

    const confirm = confirmPanel();
    const text = normalizedText(confirm);
    expect(text).toContain('删除白名单「20239901」？');
    expect(text).toContain('将删除 青禾大学 · 20239901（大一 计算机）');
    expect(text).toContain('删除后该学号不能再用于注册');
    expect(text).toContain('已注册用户与资料不受影响');
    expect(text).toContain('此操作不可撤销');
    expect(findButtonByText('确认删除', confirm)).toBeTruthy();
    expect(deleteWhitelist).not.toHaveBeenCalled();

    await click(findButtonByText('确认删除', confirm));
    await settle();

    expect(deleteWhitelist).toHaveBeenCalledWith(1);
    expect(fetchWhitelist).toHaveBeenCalledTimes(2);
    expect(fetchSchools).toHaveBeenCalledTimes(2);
    expect(document.querySelector('.confirm')).toBeNull();
    expect(useAdminStore().dataRevision).toBe(1);
    expect(useToastStore().items.some((item) => item.kind === 'success' && item.message.includes('已删除白名单：青禾大学 · 20239901'))).toBe(true);
    expect(wrapper.findAll('button.admin-row-btn')).toHaveLength(2);
    expect(normalizedText(wrapper.findAll('.admin-school-card')[0].element)).toContain('白名单 9');
  });

  it('删除失败 409 WHITELIST_IN_USE：关闭确认框、错误提示并重新拉取列表', async () => {
    deleteWhitelist.mockRejectedValueOnce(new ApiError('WHITELIST_IN_USE', '该学号已绑定用户，不能删除', 409));
    const { wrapper } = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
    await settle();
    await wrapper.findAll('button.admin-row-btn')[1].trigger('click');
    await settle();
    await click(findButtonByText('确认删除', confirmPanel()));
    await settle();

    expect(deleteWhitelist).toHaveBeenCalledWith(1);
    expect(document.querySelector('.confirm')).toBeNull();
    const toast = useToastStore();
    expect(toast.items.some((item) => item.kind === 'error' && item.message.includes('该学号已绑定用户，不能删除'))).toBe(true);
    expect(fetchWhitelist).toHaveBeenCalledTimes(2);
    expect(fetchSchools).toHaveBeenCalledTimes(2);
    expect(useAdminStore().dataRevision).toBe(1);
    expect(wrapper.findAll('button.admin-row-btn')).toHaveLength(3);
  });

  it('分页：切换页码重新请求对应页；删除当前页最后一条后自动回退上一页再取一次', async () => {
    const onlyOnPage2: AdminWhitelistItem[] = [
      makeWhitelistItem({ id: 9, school: schoolQh, studentNo: '20239999', note: null, used: false }),
    ];
    let deleted = false;
    fetchWhitelist.mockImplementation(async (query) => {
      const pageNo = query?.page ?? 1;
      if (pageNo === 2) {
        return { items: deleted ? [] : onlyOnPage2, total: deleted ? 20 : 21, page: 2, pageSize: 20 };
      }
      return { items: WHITELIST, total: 20, page: 1, pageSize: 20 };
    });
    deleteWhitelist.mockImplementation(async () => {
      deleted = true;
      return { removed: true };
    });

    const { wrapper } = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
    await settle();
    expect(wrapper.find('.admin-table-foot__total').text()).toContain('共 20 条 · 第 1 / 1 页');

    // 通过 Naive Pagination 切换页码
    wrapper.findComponent(NPagination).vm.$emit('update:page', 2);
    await settle();
    expect(fetchWhitelist).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
    expect(wrapper.find('.admin-table-foot__total').text()).toContain('共 21 条 · 第 2 / 2 页');
    expect(wrapper.findAll('button.admin-row-btn')).toHaveLength(1);

    await wrapper.findAll('button.admin-row-btn')[0].trigger('click');
    await settle();
    await click(findButtonByText('确认删除', confirmPanel()));
    await settle();

    // 第 2 页清空 → 自动回到第 1 页重新请求
    const pages = fetchWhitelist.mock.calls.map((call) => call[0]?.page);
    expect(pages.slice(-3)).toEqual([2, 2, 1]);
    expect(wrapper.find('.admin-table-foot__total').text()).toContain('共 20 条 · 第 1 / 1 页');
    expect(wrapper.findAll('button.admin-row-btn')).toHaveLength(3);
  });

  it('学校列表加载失败不阻塞白名单：学校区错误态可重试，白名单正常渲染', async () => {
    fetchSchools
      .mockRejectedValueOnce(new ApiError('INTERNAL_ERROR', '服务开小差了，请稍后再试', 500))
      .mockResolvedValueOnce({ items: schoolsFixture });
    const { wrapper } = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
    await settle();
    const schoolSection = wrapper.find('.admin-schools');
    expect(schoolSection.text()).toContain('学校列表加载失败');
    expect(schoolSection.text()).toContain('服务开小差了，请稍后再试');
    expect(wrapper.findAll('button.admin-row-btn')).toHaveLength(3);

    const retry = schoolSection.findAll('button').find((btn) => btn.text().includes('重新加载'));
    expect(retry).toBeTruthy();
    await retry!.trigger('click');
    await settle();
    expect(fetchSchools).toHaveBeenCalledTimes(2);
    expect(wrapper.findAll('.admin-school-card')).toHaveLength(2);
    expect(schoolSection.text()).not.toContain('学校列表加载失败');
  });

  it('白名单加载失败：错误态与重试；学校区独立正常；重试后渲染表格', async () => {
    fetchWhitelist
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了', 0))
      .mockResolvedValueOnce(wlPage());
    const { wrapper } = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
    await settle();
    expect(wrapper.findAll('.admin-school-card')).toHaveLength(2);
    const listSection = wrapper.find('.admin-whitelist');
    expect(listSection.text()).toContain('白名单加载失败');
    expect(listSection.text()).toContain('网络开小差了，请检查网络连接后重试');
    expect(wrapper.find('.admin-table').exists()).toBe(false);

    const retry = listSection.findAll('button').find((btn) => btn.text().includes('重新加载'));
    expect(retry).toBeTruthy();
    await retry!.trigger('click');
    await settle();
    expect(fetchWhitelist).toHaveBeenCalledTimes(2);
    expect(wrapper.find('.admin-table').exists()).toBe(true);
    expect(wrapper.findAll('button.admin-row-btn')).toHaveLength(3);
  });

  it('空态：没有白名单时可从空状态打开新增 / CSV 导入；带筛选无结果时可清空筛选', async () => {
    fetchWhitelist.mockResolvedValue(wlPage([], 0));
    const { wrapper } = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
    await settle();
    expect(wrapper.find('.admin-table').exists()).toBe(false);
    expect(wrapper.find('.admin-whitelist').text()).toContain('还没有白名单');
    const emptyButtons = wrapper.findAll('.empty-state button');
    expect(emptyButtons.map((btn) => btn.text())).toEqual(['新增白名单', 'CSV 导入']);

    await emptyButtons[0].trigger('click');
    await settle();
    expect(normalizedText(document.querySelector('.admin-modal__panel')!)).toContain('新增白名单');

    // 关闭弹窗后带筛选查询 → 空态提示清空筛选
    const close = document.querySelector<HTMLButtonElement>('.admin-modal__close');
    close?.click();
    await settle();
    await typeInto(wrapper.find('#whitelist-filter-query').element as HTMLInputElement, 'zzz');
    await submitForm(wrapper.find('form[aria-label="筛选白名单"]').element);
    expect(wrapper.find('.admin-whitelist').text()).toContain('没有符合筛选条件的白名单');
    const clear = wrapper.findAll('.empty-state button').find((btn) => btn.text().includes('清空筛选'));
    expect(clear).toBeTruthy();
    await clear!.trigger('click');
    await settle();
    expect(fetchWhitelist).toHaveBeenLastCalledWith(expect.objectContaining({ query: '' }));
    expect(wrapper.find('.admin-whitelist').text()).toContain('还没有白名单');
  });

  it('没有任何学校：学校区空态引导新增；白名单的新增按钮禁用，空态引导先建学校', async () => {
    fetchSchools.mockResolvedValue({ items: [] });
    fetchWhitelist.mockResolvedValue(wlPage([], 0));
    const { wrapper } = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
    await settle();
    expect(wrapper.find('.admin-schools').text()).toContain('还没有学校');
    expect(wrapper.find('[data-testid="open-add-whitelist"]').attributes('disabled')).toBeDefined();
    expect(wrapper.find('.admin-whitelist').text()).toContain('还没有白名单');
    // 学校区空态 + 白名单空态都引导先新增学校
    const emptyButtons = wrapper.findAll('.empty-state button');
    expect(emptyButtons.map((btn) => btn.text())).toEqual(['新增学校', '新增学校']);
    expect(wrapper.find('.admin-whitelist').text()).toContain('先新增学校，再逐条添加学号');
    await emptyButtons[0].trigger('click');
    await settle();
    expect(normalizedText(document.querySelector('.admin-modal__panel')!)).toContain('学校编码与名称均不可重复');
  });
});
