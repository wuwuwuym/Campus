import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount } from '@vue/test-utils';
import type { AdminWhitelistItem } from '@meet/shared';
import { ApiError } from '@/api/errors';
import * as adminApi from '@/api/admin';
import AdminSchoolsPage from '@/pages/admin/AdminSchoolsPage.vue';
import { useAdminStore } from '@/stores/admin';
import { useToastStore } from '@/stores/toast';
import {
  findButtonByText,
  makeWhitelistItem,
  modalPanel,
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
    createAdminSchool: vi.fn(),
    createAdminWhitelist: vi.fn(),
    deleteAdminWhitelist: vi.fn(),
    importAdminWhitelist: vi.fn(),
  };
});

const fetchSchools = vi.mocked(adminApi.fetchAdminSchools);
const fetchWhitelist = vi.mocked(adminApi.fetchAdminWhitelist);
const createSchool = vi.mocked(adminApi.createAdminSchool);
const createWhitelist = vi.mocked(adminApi.createAdminWhitelist);

const EXISTING: AdminWhitelistItem[] = [
  makeWhitelistItem({ id: 1, school: schoolQh, studentNo: '20239901', note: '大一 计算机', used: false }),
  makeWhitelistItem({ id: 2, school: schoolLj, studentNo: '20239902', note: null, used: false }),
];

function wlPage(items: AdminWhitelistItem[] = EXISTING) {
  return { items, total: items.length, page: 1, pageSize: 20 };
}

function normalizedText(root: ParentNode): string {
  return (root.textContent ?? '').replace(/\s+/g, ' ');
}

enableAutoUnmount(afterEach);

describe('AdminSchoolsPage · 新增学校弹窗', () => {
  beforeEach(() => {
    fetchSchools.mockReset();
    fetchWhitelist.mockReset();
    createSchool.mockReset();
    createWhitelist.mockReset();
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

  it('校验与自动转大写：空提交 → 两字段错误；名称过短 → 仅名称错误并聚焦；成功后新增、刷新学校与概览并提示', async () => {
    const createdSchool = { id: 9, code: 'AB', name: '测试大学', whitelistCount: 0, usedCount: 0 };
    fetchSchools
      .mockResolvedValueOnce({ items: schoolsFixture })
      .mockResolvedValueOnce({ items: [...schoolsFixture, createdSchool] });
    createSchool.mockResolvedValueOnce(createdSchool);

    const { wrapper } = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
    await settle();
    await wrapper.find('[data-testid="open-school-dialog"]').trigger('click');
    await settle();

    let panel = modalPanel();
    const modalText = normalizedText(panel);
    expect(modalText).toContain('新增学校');
    expect(modalText).toContain('学校编码与名称均不可重复');
    expect(modalText).toContain('新增后不提供修改或删除');
    expect(document.activeElement?.id).toBe('admin-school-code');

    // 空提交：两项必填错误
    await submitForm(panel.querySelector('form'));
    panel = modalPanel();
    let text = normalizedText(panel);
    expect(text).toContain('学校编码需为 2–6 位大写字母或数字');
    expect(text).toContain('学校名称需为 2–20 个字符');
    expect(createSchool).not.toHaveBeenCalled();
    expect(document.activeElement?.id).toBe('admin-school-code');

    // 编码自动转大写去空格；名称 1 个字 → 仅名称错误并聚焦名称
    const codeInput = panel.querySelector<HTMLInputElement>('#admin-school-code')!;
    await typeInto(codeInput, ' a b ');
    expect(codeInput.value).toBe('AB');
    const nameInput = panel.querySelector<HTMLInputElement>('#admin-school-name')!;
    await typeInto(nameInput, 'A');
    await submitForm(panel.querySelector('form'));
    panel = modalPanel();
    text = normalizedText(panel);
    expect(text).not.toContain('学校编码需为 2–6 位大写字母或数字');
    expect(text).toContain('学校名称需为 2–20 个字符');
    expect(createSchool).not.toHaveBeenCalled();
    expect(document.activeElement?.id).toBe('admin-school-name');

    // 合法提交
    await typeInto(nameInput, ' 测试大学 ');
    await submitForm(panel.querySelector('form'));
    await settle();

    expect(createSchool).toHaveBeenCalledWith({ code: 'AB', name: '测试大学' });
    expect(fetchSchools).toHaveBeenCalledTimes(2);
    expect(useAdminStore().dataRevision).toBe(1);
    expect(useToastStore().items.some((item) => item.kind === 'success' && item.message.includes('已新增学校「测试大学」（AB）'))).toBe(true);
    const cards = wrapper.findAll('.admin-school-card');
    expect(cards).toHaveLength(3);
    expect(normalizedText(cards[2].element)).toContain('测试大学');
  });

  it('弹窗可访问性：role=dialog / aria-modal / aria-label 且 ESC 可关闭（焦点圈定由 NModal 提供）', async () => {
    const { wrapper } = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
    await settle();
    await wrapper.find('[data-testid="open-school-dialog"]').trigger('click');
    await settle();
    const panel = modalPanel();
    expect(panel.getAttribute('role')).toBe('dialog');
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect(panel.getAttribute('aria-label')).toBe('新增学校');
    expect(panel.querySelector('.admin-modal__close')?.getAttribute('aria-label')).toBe('关闭弹窗');

    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
    );
    await vi.waitFor(() => {
      expect(document.querySelector('.admin-modal__panel')).toBeNull();
    });
    expect(createSchool).not.toHaveBeenCalled();
  });

  it('409 SCHOOL_DUPLICATE：服务端文案在弹窗内提示（编码 / 名称），不刷新列表；编辑后错误清除；取消不调用接口', async () => {
    createSchool
      .mockRejectedValueOnce(new ApiError('SCHOOL_DUPLICATE', '学校编码已存在，请更换', 409))
      .mockRejectedValueOnce(new ApiError('SCHOOL_DUPLICATE', '学校名称已存在，请更换', 409));

    const { wrapper } = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
    await settle();
    await wrapper.find('[data-testid="open-school-dialog"]').trigger('click');
    await settle();
    let panel = modalPanel();
    await typeInto(panel.querySelector<HTMLInputElement>('#admin-school-code')!, 'QH');
    await typeInto(panel.querySelector<HTMLInputElement>('#admin-school-name')!, '青禾大学');
    await submitForm(panel.querySelector('form'));

    expect(createSchool).toHaveBeenCalledWith({ code: 'QH', name: '青禾大学' });
    panel = modalPanel();
    let alert = panel.querySelector('.form-alert');
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(alert?.textContent).toContain('学校编码已存在，请更换');
    expect(fetchSchools).toHaveBeenCalledTimes(1);
    expect(useAdminStore().dataRevision).toBe(0);

    // 修改输入后错误清除
    await typeInto(panel.querySelector<HTMLInputElement>('#admin-school-code')!, 'XX');
    expect(modalPanel().querySelector('.form-alert')).toBeNull();

    // 名称重复：服务端文案原样提示
    await typeInto(panel.querySelector<HTMLInputElement>('#admin-school-name')!, '青禾大学');
    await submitForm(panel.querySelector('form'));
    expect(createSchool).toHaveBeenCalledTimes(2);
    panel = modalPanel();
    alert = panel.querySelector('.form-alert');
    expect(alert?.textContent).toContain('学校名称已存在，请更换');
    expect(fetchSchools).toHaveBeenCalledTimes(1);

    // 取消：不新增、不刷新
    await findButtonByText('取消', panel).click();
    await settle();
    expect(createSchool).toHaveBeenCalledTimes(2);
    expect(useAdminStore().dataRevision).toBe(0);
  });
});

describe('AdminSchoolsPage · 新增白名单弹窗', () => {
  beforeEach(() => {
    fetchSchools.mockReset();
    fetchWhitelist.mockReset();
    createSchool.mockReset();
    createWhitelist.mockReset();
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

  it('校验学号（自动大写去空格 4–20 位）与备注（≤50），成功后 POST、刷新列表/学校/概览并提示', async () => {
    const created: AdminWhitelistItem = makeWhitelistItem({
      id: 20,
      school: schoolQh,
      studentNo: '20239909',
      note: '大一 计算机',
      used: false,
    });
    createWhitelist.mockResolvedValueOnce(created);
    fetchWhitelist
      .mockResolvedValueOnce(wlPage())
      .mockResolvedValueOnce(wlPage([created, ...EXISTING]));

    const { wrapper } = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
    await settle();
    await wrapper.find('[data-testid="open-add-whitelist"]').trigger('click');
    await settle();

    let panel = modalPanel();
    expect(normalizedText(panel)).toContain('新增白名单');
    expect(normalizedText(panel)).toContain('仅白名单内的学号可注册');
    expect(panel.querySelector<HTMLSelectElement>('#admin-whitelist-school')!.value).toBe('1');
    // 打开时焦点落在第一个表单字段（学校下拉）；校验失败后再聚焦出错字段
    expect(document.activeElement?.id).toBe('admin-whitelist-school');

    // 空学号 → 学号错误
    await submitForm(panel.querySelector('form'));
    panel = modalPanel();
    expect(normalizedText(panel)).toContain('学号需为 4–20 位字母或数字');
    expect(createWhitelist).not.toHaveBeenCalled();
    expect(document.activeElement?.id).toBe('admin-whitelist-student-no');

    // 学号 3 位仍不合法
    await typeInto(panel.querySelector<HTMLInputElement>('#admin-whitelist-student-no')!, 'abc');
    expect(panel.querySelector<HTMLInputElement>('#admin-whitelist-student-no')!.value).toBe('ABC');
    await submitForm(panel.querySelector('form'));
    panel = modalPanel();
    expect(normalizedText(panel)).toContain('学号需为 4–20 位字母或数字');
    expect(createWhitelist).not.toHaveBeenCalled();

    // 合法学号（自动大写去空格）
    const studentInput = panel.querySelector<HTMLInputElement>('#admin-whitelist-student-no')!;
    await typeInto(studentInput, ' 2023 9909 ');
    expect(studentInput.value).toBe('20239909');
    expect(modalPanel().querySelector('.form-alert')).toBeNull();

    // 备注 51 字 → 备注错误
    const noteInput = panel.querySelector<HTMLInputElement>('#admin-whitelist-note')!;
    await typeInto(noteInput, '备'.repeat(51));
    await submitForm(panel.querySelector('form'));
    panel = modalPanel();
    expect(normalizedText(panel)).toContain('备注最多 50 个字符');
    expect(panel.querySelector('.char-count')?.classList.contains('is-over')).toBe(true);
    expect(createWhitelist).not.toHaveBeenCalled();
    expect(document.activeElement?.id).toBe('admin-whitelist-note');

    // 修正备注后提交成功
    await typeInto(noteInput, ' 大一 计算机 ');
    await submitForm(panel.querySelector('form'));
    await settle();

    expect(createWhitelist).toHaveBeenCalledWith({
      schoolId: 1,
      studentNo: '20239909',
      note: '大一 计算机',
    });
    expect(fetchWhitelist).toHaveBeenCalledTimes(2);
    expect(fetchWhitelist).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
    expect(fetchSchools).toHaveBeenCalledTimes(2);
    expect(useAdminStore().dataRevision).toBe(1);
    expect(useToastStore().items.some((item) => item.message.includes('已新增白名单：青禾大学 · 20239909'))).toBe(true);
    expect(wrapper.findAll('button.admin-row-btn')).toHaveLength(3);
    expect(normalizedText(wrapper.find('.admin-table').element)).toContain('20239909');
  });

  it('409 WHITELIST_DUPLICATE：弹窗内提示且不刷新；备注留空提交时 note 为 undefined', async () => {
    createWhitelist
      .mockRejectedValueOnce(new ApiError('WHITELIST_DUPLICATE', '该学号已在该校白名单中', 409))
      .mockResolvedValueOnce(
        makeWhitelistItem({ id: 21, school: schoolQh, studentNo: '20239910', note: null, used: false }),
      );
    const { wrapper } = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
    await settle();
    await wrapper.find('[data-testid="open-add-whitelist"]').trigger('click');
    await settle();
    let panel = modalPanel();
    await typeInto(panel.querySelector<HTMLInputElement>('#admin-whitelist-student-no')!, '20239901');
    await submitForm(panel.querySelector('form'));
    panel = modalPanel();
    const alert = panel.querySelector('.form-alert');
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(alert?.textContent).toContain('该学号已在该校白名单中，无需重复添加');
    expect(fetchWhitelist).toHaveBeenCalledTimes(1);
    expect(useAdminStore().dataRevision).toBe(0);

    // 换学号、备注留空 → 成功后 note 不传
    await typeInto(panel.querySelector<HTMLInputElement>('#admin-whitelist-student-no')!, '20239910');
    await submitForm(panel.querySelector('form'));
    await settle();
    expect(createWhitelist).toHaveBeenLastCalledWith({
      schoolId: 1,
      studentNo: '20239910',
      note: undefined,
    });
    expect(fetchWhitelist).toHaveBeenCalledTimes(2);
    expect(useAdminStore().dataRevision).toBe(1);
  });

  it('默认学校跟随当前学校筛选，可手动切换；提交使用所选学校', async () => {
    createWhitelist.mockResolvedValueOnce(
      makeWhitelistItem({ id: 22, school: schoolQh, studentNo: '20239911', note: null, used: false }),
    );
    const { wrapper } = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
    await settle();
    await selectOption(wrapper.find('#whitelist-filter-school').element as HTMLSelectElement, '2');
    await settle();
    await wrapper.find('[data-testid="open-add-whitelist"]').trigger('click');
    await settle();
    let panel = modalPanel();
    const select = panel.querySelector<HTMLSelectElement>('#admin-whitelist-school')!;
    expect(select.value).toBe('2');
    expect(normalizedText(select)).toContain('青禾大学');
    expect(normalizedText(select)).toContain('临江大学');

    // 切回青禾大学
    await selectOption(select, '1');
    await typeInto(panel.querySelector<HTMLInputElement>('#admin-whitelist-student-no')!, '20239911');
    await submitForm(panel.querySelector('form'));
    await settle();
    expect(createWhitelist).toHaveBeenCalledWith({ schoolId: 1, studentNo: '20239911', note: undefined });
  });
});
