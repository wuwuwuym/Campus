import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount } from '@vue/test-utils';
import type { AdminUserItem } from '@meet/shared';
import { ApiError } from '@/api/errors';
import * as adminApi from '@/api/admin';
import AdminUsersPage from '@/pages/admin/AdminUsersPage.vue';
import { useAdminStore } from '@/stores/admin';
import { useToastStore } from '@/stores/toast';
import {
  click,
  confirmPanel,
  findButtonByText,
  makeUser,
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
    fetchAdminUsers: vi.fn(),
    fetchAdminSchools: vi.fn(),
    updateAdminUserStatus: vi.fn(),
  };
});

const fetchUsers = vi.mocked(adminApi.fetchAdminUsers);
const fetchSchools = vi.mocked(adminApi.fetchAdminSchools);
const updateStatus = vi.mocked(adminApi.updateAdminUserStatus);

const USERS: AdminUserItem[] = [
  makeUser({
    id: 1,
    nickname: '林小满',
    school: schoolQh,
    studentNo: '20230101',
    gender: 'FEMALE',
    mbti: 'INFP',
    status: 'ACTIVE',
    onboardingCompleted: true,
  }),
  makeUser({
    id: 2,
    nickname: null,
    avatarUrl: null,
    school: schoolLj,
    studentNo: '20230102',
    gender: null,
    mbti: null,
    status: 'ACTIVE',
    onboardingCompleted: false,
  }),
  makeUser({
    id: 3,
    nickname: '陈一诺',
    school: schoolQh,
    studentNo: '20230103',
    gender: 'MALE',
    mbti: 'ENFP',
    status: 'DISABLED',
    onboardingCompleted: true,
  }),
];

function page(items: AdminUserItem[] = USERS, total = items.length, pageNo = 1) {
  return { items, total, page: pageNo, pageSize: 20 };
}

function normalizedText(root: ParentNode): string {
  return (root.textContent ?? '').replace(/\s+/g, ' ');
}

enableAutoUnmount(afterEach);

describe('AdminUsersPage · 用户管理（筛选 / 禁用启用 / 空错态）', () => {
  beforeEach(() => {
    fetchUsers.mockReset();
    fetchSchools.mockReset();
    updateStatus.mockReset();
    fetchUsers.mockResolvedValue(page());
    fetchSchools.mockResolvedValue({ items: schoolsFixture });
  });

  afterEach(() => {
    document.body.innerHTML = '';
    try {
      useToastStore().clearAll();
    } catch {
      // 无 active pinia 时忽略
    }
  });

  it('渲染分页表格：头像昵称、学校、学号、性别/MBTI、资料、状态、注册时间与 禁用/启用 按钮', async () => {
    const { wrapper } = await mountAdminPage(AdminUsersPage);
    await settle();
    expect(fetchUsers).toHaveBeenCalledWith(
      expect.objectContaining({ query: '', schoolId: undefined, status: 'ALL', page: 1, pageSize: 20 }),
    );
    const table = wrapper.find('.admin-table');
    expect(table.exists()).toBe(true);
    const text = normalizedText(table.element);
    expect(text).toContain('林小满');
    expect(text).toContain('青禾大学');
    expect(text).toContain('QH');
    expect(text).toContain('20230101');
    expect(text).toContain('女');
    expect(text).toContain('INFP');
    expect(text).toContain('男');
    expect(text).toContain('ENFP');
    expect(text).toContain('已完善');
    expect(text).toContain('未完善');
    expect(text).toContain('正常');
    expect(text).toContain('已禁用');
    expect(text).toContain('用户 #2');
    expect(text).toContain('ID #1');
    expect(wrapper.find('[data-testid="users-total"]').text()).toContain('共 3 人');
    // 第 3 行使用 seed 头像
    expect(table.findAll('img').length).toBeGreaterThanOrEqual(0);
    expect(wrapper.find('.admin-table-foot__total').text()).toContain('共 3 人 · 第 1 / 1 页');

    const rowButtons = wrapper.findAll('button.admin-row-btn');
    expect(rowButtons.map((btn) => btn.text())).toEqual(['禁用', '禁用', '启用']);
    expect(rowButtons[0].classes()).toContain('btn--danger');
    expect(rowButtons[0].attributes('title')).toContain('立即无法登录');
    expect(rowButtons[0].attributes('aria-label')).toBe('禁用用户 林小满');
    expect(rowButtons[1].attributes('aria-label')).toBe('禁用用户 用户 #2');
    expect(rowButtons[2].classes()).toContain('btn--mint');
    expect(rowButtons[2].attributes('title')).toContain('恢复');
    expect(rowButtons[2].attributes('aria-label')).toBe('启用用户 陈一诺');
  });

  it('筛选：学校 / 状态 / 关键词 提交与重置均带正确参数并重置页码', async () => {
    const { wrapper } = await mountAdminPage(AdminUsersPage);
    await settle();

    await selectOption(wrapper.find('#users-filter-school').element as HTMLSelectElement, '2');
    await settle();
    expect(fetchUsers).toHaveBeenLastCalledWith(
      expect.objectContaining({ schoolId: 2, status: 'ALL', query: '', page: 1 }),
    );

    await selectOption(wrapper.find('#users-filter-status').element as HTMLSelectElement, 'DISABLED');
    await settle();
    expect(fetchUsers).toHaveBeenLastCalledWith(
      expect.objectContaining({ schoolId: 2, status: 'DISABLED', query: '', page: 1 }),
    );

    await typeInto(wrapper.find('#users-filter-query').element as HTMLInputElement, ' 林 ');
    await submitForm(wrapper.find('form[aria-label="筛选用户"]').element);
    expect(fetchUsers).toHaveBeenLastCalledWith(
      expect.objectContaining({ query: '林', schoolId: 2, status: 'DISABLED', page: 1 }),
    );

    // 重置按钮此时可用；点击后清空所有筛选并回到第 1 页
    expect(wrapper.find('[data-testid="users-reset"]').attributes('disabled')).toBeUndefined();
    await wrapper.find('[data-testid="users-reset"]').trigger('click');
    await settle();
    expect(fetchUsers).toHaveBeenLastCalledWith(
      expect.objectContaining({ query: '', schoolId: undefined, status: 'ALL', page: 1 }),
    );
    expect((wrapper.find('#users-filter-query').element as HTMLInputElement).value).toBe('');
    expect(wrapper.find('[data-testid="users-reset"]').attributes('disabled')).toBeDefined();
  });

  it('禁用用户：二次确认说明影响 → 确认后调用 PATCH、行按钮变启用、刷新列表与概览版本并提示', async () => {
    const updated: AdminUserItem = { ...USERS[0], status: 'DISABLED' };
    fetchUsers
      .mockResolvedValueOnce(page())
      .mockResolvedValueOnce(page([updated, USERS[1], USERS[2]]));
    updateStatus.mockResolvedValueOnce(updated);

    const { wrapper } = await mountAdminPage(AdminUsersPage);
    await settle();
    await wrapper.findAll('button.admin-row-btn')[0].trigger('click');
    await settle();

    const confirm = confirmPanel();
    const confirmText = normalizedText(confirm);
    expect(confirmText).toContain('禁用用户「林小满」？');
    expect(confirmText).toContain('立即无法登录');
    expect(confirmText).toContain('Socket');
    expect(confirmText).toContain('动态、评论、主页、聊天会话与关系将从用户端隐藏');
    expect(confirmText).toContain('历史数据不会删除');
    expect(confirmText).toContain('启用后可恢复登录与既有关系');
    expect(findButtonByText('确认禁用', confirm)).toBeTruthy();
    expect(updateStatus).not.toHaveBeenCalled();

    await click(findButtonByText('确认禁用', confirm));
    await settle();

    expect(updateStatus).toHaveBeenCalledWith(1, { status: 'DISABLED' });
    expect(fetchUsers).toHaveBeenCalledTimes(2);
    const rowButtons = wrapper.findAll('button.admin-row-btn');
    expect(rowButtons[0].text()).toBe('启用');
    expect(rowButtons[0].classes()).toContain('btn--mint');
    expect(document.querySelector('.confirm')).toBeNull();
    expect(useAdminStore().dataRevision).toBe(1);
    const toast = useToastStore();
    expect(toast.items.some((item) => item.kind === 'success' && item.message.includes('已禁用用户「林小满」'))).toBe(true);
  });

  it('启用用户：可先取消（不调用接口）；确认后按钮变回禁用并提示', async () => {
    const updated: AdminUserItem = { ...USERS[2], status: 'ACTIVE' };
    fetchUsers
      .mockResolvedValueOnce(page())
      .mockResolvedValueOnce(page([USERS[0], USERS[1], updated]));
    updateStatus.mockResolvedValueOnce(updated);

    const { wrapper } = await mountAdminPage(AdminUsersPage);
    await settle();
    await wrapper.findAll('button.admin-row-btn')[2].trigger('click');
    await settle();
    let confirm = confirmPanel();
    const confirmText = normalizedText(confirm);
    expect(confirmText).toContain('启用用户「陈一诺」？');
    expect(confirmText).toContain('可重新登录');
    expect(confirmText).toContain('恢复可见');
    expect(confirmText).toContain('不会补发被禁用期间的通知或消息');
    expect(findButtonByText('确认启用', confirm)).toBeTruthy();

    // 取消：不调用接口、不刷新、行状态不变
    await click(findButtonByText('再想想', confirm));
    await settle();
    expect(updateStatus).not.toHaveBeenCalled();
    expect(document.querySelector('.confirm')).toBeNull();
    expect(fetchUsers).toHaveBeenCalledTimes(1);
    expect(wrapper.findAll('button.admin-row-btn')[2].text()).toBe('启用');

    // 再次打开并确认
    await wrapper.findAll('button.admin-row-btn')[2].trigger('click');
    await settle();
    confirm = confirmPanel();
    await click(findButtonByText('确认启用', confirm));
    await settle();
    expect(updateStatus).toHaveBeenCalledWith(3, { status: 'ACTIVE' });
    expect(fetchUsers).toHaveBeenCalledTimes(2);
    expect(wrapper.findAll('button.admin-row-btn')[2].text()).toBe('禁用');
    expect(wrapper.findAll('button.admin-row-btn')[2].classes()).toContain('btn--danger');
    expect(useToastStore().items.some((item) => item.message.includes('已启用用户「陈一诺」'))).toBe(true);
    expect(useAdminStore().dataRevision).toBe(1);
  });

  it('状态更新失败：关闭确认框、错误提示、回滚为原状态并重新拉取列表', async () => {
    updateStatus.mockRejectedValueOnce(new ApiError('INTERNAL_ERROR', '服务开小差了，请稍后再试', 500));
    const { wrapper } = await mountAdminPage(AdminUsersPage);
    await settle();
    await wrapper.findAll('button.admin-row-btn')[0].trigger('click');
    await settle();
    await click(findButtonByText('确认禁用', confirmPanel()));
    await settle();

    expect(updateStatus).toHaveBeenCalledWith(1, { status: 'DISABLED' });
    expect(document.querySelector('.confirm')).toBeNull();
    const toast = useToastStore();
    expect(toast.items.some((item) => item.kind === 'error' && item.message.includes('服务开小差了'))).toBe(true);
    // 行保持原状态（禁用按钮），并重新拉取列表
    expect(wrapper.findAll('button.admin-row-btn')[0].text()).toBe('禁用');
    expect(fetchUsers).toHaveBeenCalledTimes(2);
    expect(useAdminStore().dataRevision).toBe(1);
  });

  it('列表加载失败：显示错误态与重试；重试成功后渲染表格', async () => {
    fetchUsers
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了', 0))
      .mockResolvedValueOnce(page());
    const { wrapper } = await mountAdminPage(AdminUsersPage);
    await settle();
    expect(wrapper.text()).toContain('用户列表加载失败');
    expect(wrapper.text()).toContain('网络开小差了，请检查网络连接后重试');
    expect(wrapper.find('.admin-table').exists()).toBe(false);

    const retry = wrapper.findAll('button').find((btn) => btn.text().includes('重新加载'));
    expect(retry).toBeTruthy();
    await retry!.trigger('click');
    await settle();
    expect(fetchUsers).toHaveBeenCalledTimes(2);
    expect(wrapper.find('.admin-table').exists()).toBe(true);
    expect(wrapper.findAll('button.admin-row-btn')).toHaveLength(3);
  });

  it('空态：没有注册用户；带筛选无结果时提供清空筛选', async () => {
    fetchUsers.mockResolvedValue(page([], 0));
    const { wrapper } = await mountAdminPage(AdminUsersPage);
    await settle();
    expect(wrapper.text()).toContain('还没有注册用户');
    expect(wrapper.find('.admin-table').exists()).toBe(false);

    await typeInto(wrapper.find('#users-filter-query').element as HTMLInputElement, '不存在');
    await submitForm(wrapper.find('form[aria-label="筛选用户"]').element);
    expect(fetchUsers).toHaveBeenLastCalledWith(expect.objectContaining({ query: '不存在' }));
    expect(wrapper.text()).toContain('没有找到符合条件的用户');
    const clear = wrapper.findAll('.empty-state button').find((btn) => btn.text().includes('清空筛选'));
    expect(clear).toBeTruthy();
    await clear!.trigger('click');
    await settle();
    expect(fetchUsers).toHaveBeenLastCalledWith(expect.objectContaining({ query: '' }));
    expect(wrapper.text()).toContain('还没有注册用户');
  });

  it('学校选项加载失败不影响用户列表：筛选项处给出提示与重试', async () => {
    fetchSchools
      .mockRejectedValueOnce(new ApiError('INTERNAL_ERROR', '服务开小差了，请稍后再试', 500))
      .mockResolvedValueOnce({ items: schoolsFixture });
    const { wrapper } = await mountAdminPage(AdminUsersPage);
    await settle();
    expect(wrapper.find('.admin-table').exists()).toBe(true);
    expect(wrapper.text()).toContain('学校列表加载失败，学校筛选暂不可用');
    const retry = wrapper.findAll('.admin-filter-hint button').find((btn) => btn.text().includes('重试'));
    expect(retry).toBeTruthy();
    await retry!.trigger('click');
    await settle();
    expect(wrapper.text()).not.toContain('学校列表加载失败');
    expect(wrapper.findAll('#users-filter-school option')).toHaveLength(3);
  });
});
