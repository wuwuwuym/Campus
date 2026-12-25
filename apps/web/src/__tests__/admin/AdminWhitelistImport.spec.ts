import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount } from '@vue/test-utils';
import type { AdminWhitelistImportResult } from '@meet/shared';
import { ApiError } from '@/api/errors';
import * as adminApi from '@/api/admin';
import AdminSchoolsPage from '@/pages/admin/AdminSchoolsPage.vue';
import { useAdminStore } from '@/stores/admin';
import { useToastStore } from '@/stores/toast';
import {
  findButtonByText,
  modalPanel,
  mountAdminPage,
  schoolsFixture,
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
    importAdminWhitelist: vi.fn(),
    createAdminSchool: vi.fn(),
    createAdminWhitelist: vi.fn(),
    deleteAdminWhitelist: vi.fn(),
  };
});

const fetchSchools = vi.mocked(adminApi.fetchAdminSchools);
const fetchWhitelist = vi.mocked(adminApi.fetchAdminWhitelist);
const importWhitelist = vi.mocked(adminApi.importAdminWhitelist);

const EMPTY_WL = { items: [], total: 0, page: 1, pageSize: 20 };

function normalizedText(root: ParentNode): string {
  return (root.textContent ?? '').replace(/\s+/g, ' ');
}

async function openImport(): Promise<Awaited<ReturnType<typeof mountAdminPage>>> {
  const mounted = await mountAdminPage(AdminSchoolsPage, { path: '/admin/schools' });
  await settle();
  await mounted.wrapper.find('[data-testid="open-csv-import"]').trigger('click');
  await settle();
  return mounted;
}

function modal(): HTMLElement {
  return modalPanel();
}

function resultStats(): string[] {
  return Array.from(document.querySelectorAll('.admin-csv-result__stat-value')).map((el) => (el.textContent ?? '').trim());
}

enableAutoUnmount(afterEach);

describe('AdminSchoolsPage · CSV 导入白名单（预览 / 结果展示 / 错误）', () => {
  beforeEach(() => {
    fetchSchools.mockReset();
    fetchWhitelist.mockReset();
    importWhitelist.mockReset();
    fetchSchools.mockResolvedValue({ items: schoolsFixture });
    fetchWhitelist.mockResolvedValue(EMPTY_WL);
  });

  afterEach(() => {
    document.body.innerHTML = '';
    try {
      useToastStore().clearAll();
    } catch {
      // 无 active pinia 时忽略
    }
  });

  it('空内容提交：提示先选择或粘贴，不调用导入接口', async () => {
    await openImport();
    const panel = modal();
    expect(normalizedText(panel)).toContain('CSV 导入白名单');
    expect(normalizedText(panel)).toContain('每行 2–3 列：schoolCode,studentNo,note');
    expect(normalizedText(panel)).toContain('最多 1000 行数据');
    expect(panel.querySelector('[data-testid="csv-preview"]')).toBeNull();
    await submitForm(panel.querySelector('form'));
    expect(normalizedText(modal())).toContain('请先选择 CSV 文件或粘贴 CSV 文本，也可以点击「填入示例」');
    expect(importWhitelist).not.toHaveBeenCalled();
  });

  it('填入示例 → 预览行数/表头 → 提交 → 展示成功/跳过/错误行（行号+原因）并刷新列表、学校与概览', async () => {
    const result: AdminWhitelistImportResult = {
      imported: 2,
      skipped: 1,
      errors: [{ line: 4, studentNo: 'BAD', message: '学号应为 4–20 位字母或数字' }],
      totalDataRows: 4,
    };
    importWhitelist.mockResolvedValueOnce(result);

    const { wrapper } = await openImport();
    await findButtonByText('填入示例', modal()).click();
    await settle();

    const preview = modal().querySelector<HTMLElement>('[data-testid="csv-preview"]')!;
    expect(preview).toBeTruthy();
    const previewText = normalizedText(preview);
    expect(previewText).toContain('共 2 行数据');
    expect(previewText).toContain('可导入 2 行');
    expect(previewText).toContain('已识别表头行');
    expect(previewText).not.toContain('格式有误');
    const rows = preview.querySelectorAll('.admin-csv-table tbody tr');
    expect(rows).toHaveLength(2);
    expect(normalizedText(rows[0])).toContain('QH');
    expect(normalizedText(rows[0])).toContain('20239901');
    expect(normalizedText(rows[0])).toContain('可导入');
    expect(normalizedText(rows[1])).toContain('LJ');
    expect(normalizedText(rows[1])).toContain('20239902');
    expect(modal().querySelector<HTMLTextAreaElement>('#admin-csv-text')!.value).toContain('schoolCode,studentNo,note');

    await submitForm(modal().querySelector('form'));
    await settle();

    const csv = (importWhitelist.mock.calls[0][0] as { csv: string }).csv;
    expect(csv.startsWith('schoolCode,studentNo,note')).toBe(true);
    expect(csv).toContain('QH,20239901');

    const resultEl = document.querySelector<HTMLElement>('[data-testid="csv-result"]')!;
    expect(resultEl).toBeTruthy();
    const resultText = normalizedText(resultEl);
    expect(resultText).toContain('部分导入：成功新增 2 条，跳过 1 条重复，1 行有误未导入');
    expect(resultStats()).toEqual(['2', '1', '1', '4']);
    expect(resultText).toContain('成功导入');
    expect(resultText).toContain('跳过（已存在）');
    expect(resultText).toContain('错误行（行号与原因）');
    const errorItems = resultEl.querySelectorAll('.admin-csv-result__error-list li');
    expect(errorItems).toHaveLength(1);
    expect(normalizedText(errorItems[0])).toContain('第 4 行');
    expect(normalizedText(errorItems[0])).toContain('（BAD）');
    expect(normalizedText(errorItems[0])).toContain('学号应为 4–20 位字母或数字');
    expect(findButtonByText('继续导入', resultEl)).toBeTruthy();
    expect(findButtonByText('完成', resultEl)).toBeTruthy();

    // 刷新列表 / 学校计数 / 概览版本 + 成功提示
    expect(fetchWhitelist).toHaveBeenCalledTimes(2);
    expect(fetchWhitelist).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
    expect(fetchSchools).toHaveBeenCalledTimes(2);
    expect(useAdminStore().dataRevision).toBe(1);
    const toast = useToastStore();
    expect(toast.items.some((item) => item.kind === 'success' && item.message.includes('导入完成：新增 2 条，跳过 1 条重复'))).toBe(true);
    expect(wrapper.find('.admin-whitelist').exists()).toBe(true);

    // 继续导入：回到输入态并清空
    await findButtonByText('继续导入', resultEl).click();
    await settle();
    expect(document.querySelector('.admin-csv-result')).toBeNull();
    expect(document.querySelector<HTMLTextAreaElement>('#admin-csv-text')!.value).toBe('');
    expect(document.querySelector('[data-testid="csv-preview"]')).toBeNull();
  });

  it('粘贴文本预览：格式错误行 / 文件内重复 / 学校不存在；导入结果逐行展示服务端错误', async () => {
    importWhitelist.mockResolvedValueOnce({
      imported: 1,
      skipped: 1,
      errors: [
        { line: 2, message: '学号应为 4–20 位字母或数字' },
        { line: 3, studentNo: '20239902', message: '学校编码不存在：ZZ' },
      ],
      totalDataRows: 4,
    });
    await openImport();
    await typeInto(
      modal().querySelector<HTMLTextAreaElement>('#admin-csv-text')!,
      'QH,20239901,ok\nQH,,bad\nZZ,20239902,unknown\nQH,20239901,dup',
    );
    const preview = modal().querySelector<HTMLElement>('[data-testid="csv-preview"]')!;
    const previewText = normalizedText(preview);
    expect(previewText).toContain('共 4 行数据');
    expect(previewText).toContain('可导入 1 行');
    expect(previewText).toContain('格式有误 2 行');
    expect(previewText).toContain('文件内重复 1 行（将跳过）');
    expect(previewText).toContain('有错误行时仍可提交');
    const issueText = normalizedText(preview.querySelector('.admin-csv-errors')!);
    expect(issueText).toContain('第 2 行');
    expect(issueText).toContain('学号应为 4–20 位字母或数字');
    expect(issueText).toContain('第 3 行');
    expect(issueText).toContain('（20239902）');
    expect(issueText).toContain('学校编码不存在：ZZ');
    const statuses = Array.from(preview.querySelectorAll('.admin-csv-status')).map((el) => (el.textContent ?? '').trim());
    expect(statuses).toEqual(['可导入', '格式有误', '格式有误', '重复跳过']);

    await submitForm(modal().querySelector('form'));
    await settle();
    const resultEl = document.querySelector<HTMLElement>('[data-testid="csv-result"]')!;
    expect(resultEl).toBeTruthy();
    expect(normalizedText(resultEl)).toContain('部分导入：成功新增 1 条，跳过 1 条重复，2 行有误未导入');
    expect(resultStats()).toEqual(['1', '1', '2', '4']);
    const errorItems = resultEl.querySelectorAll('.admin-csv-result__error-list li');
    expect(errorItems).toHaveLength(2);
    expect(normalizedText(errorItems[0])).toContain('第 2 行');
    expect(normalizedText(errorItems[1])).toContain('第 3 行');
    expect(normalizedText(errorItems[1])).toContain('学校编码不存在：ZZ');
    expect(useToastStore().items.some((item) => item.message.includes('导入完成：新增 1 条，跳过 1 条重复'))).toBe(true);
  });

  it('全部跳过：提示没有新增并展示跳过数量；全部错误：错误提示与错误行', async () => {
    importWhitelist
      .mockResolvedValueOnce({ imported: 0, skipped: 2, errors: [], totalDataRows: 2 })
      .mockResolvedValueOnce({
        imported: 0,
        skipped: 0,
        errors: [{ line: 2, studentNo: '', message: '学号应为 4–20 位字母或数字' }],
        totalDataRows: 1,
      });

    await openImport();
    await typeInto(modal().querySelector<HTMLTextAreaElement>('#admin-csv-text')!, 'QH,20239901,a\nQH,20239902,b');
    await submitForm(modal().querySelector('form'));
    await settle();
    let resultEl = document.querySelector<HTMLElement>('[data-testid="csv-result"]')!;
    expect(normalizedText(resultEl)).toContain('没有新增白名单：2 条学号已存在，全部跳过。');
    expect(resultStats()).toEqual(['0', '2', '0', '2']);
    expect(resultEl.querySelector('.admin-csv-result__errors')).toBeNull();
    expect(useToastStore().items.some((item) => item.kind === 'info' && item.message.includes('没有新增：2 条学号已存在，已跳过'))).toBe(true);

    // 继续导入 → 粘贴只有错误行的内容 → 全部错误
    await findButtonByText('继续导入', resultEl).click();
    await settle();
    await typeInto(modal().querySelector<HTMLTextAreaElement>('#admin-csv-text')!, 'QH,123,bad');
    await submitForm(modal().querySelector('form'));
    await settle();
    resultEl = document.querySelector<HTMLElement>('[data-testid="csv-result"]')!;
    const text = normalizedText(resultEl);
    expect(text).toContain('没有新增白名单：1 行有误，跳过 0 条重复');
    expect(resultStats()).toEqual(['0', '0', '1', '1']);
    expect(normalizedText(resultEl.querySelector('.admin-csv-result__error-list')!)).toContain('第 2 行');
    expect(useToastStore().items.some((item) => item.kind === 'error' && item.message.includes('没有新增白名单：1 行有误'))).toBe(true);
  });

  it('超过 1000 行：预览警告并阻止提交（不调用接口）', async () => {
    await openImport();
    const rows = ['schoolCode,studentNo,note'];
    for (let i = 1; i <= 1001; i += 1) rows.push('QH,S' + String(i).padStart(5, '0') + ',');
    await typeInto(modal().querySelector<HTMLTextAreaElement>('#admin-csv-text')!, rows.join('\n'));
    const previewText = normalizedText(modal().querySelector('[data-testid="csv-preview"]')!);
    expect(previewText).toContain('共 1001 行数据');
    expect(previewText).toContain('数据行超过 1000 行上限');
    await submitForm(modal().querySelector('form'));
    expect(normalizedText(modal())).toContain('数据行超过 1000 行上限，请分批导入');
    expect(importWhitelist).not.toHaveBeenCalled();
  });

  it('导入接口失败：错误提示显示在表单内，不出现结果面板；可重试', async () => {
    importWhitelist
      .mockRejectedValueOnce(new ApiError('VALIDATION_ERROR', 'CSV 内容过大，请分批导入', 400))
      .mockResolvedValueOnce({ imported: 1, skipped: 0, errors: [], totalDataRows: 1 });
    await openImport();
    await typeInto(modal().querySelector<HTMLTextAreaElement>('#admin-csv-text')!, 'QH,20239901,ok');
    await submitForm(modal().querySelector('form'));
    expect(document.querySelector('[data-testid="csv-result"]')).toBeNull();
    expect(normalizedText(modal())).toContain('CSV 内容过大，请分批导入');
    expect(modal().querySelector('.form-alert')?.getAttribute('role')).toBe('alert');
    expect(useAdminStore().dataRevision).toBe(0);

    await submitForm(modal().querySelector('form'));
    await settle();
    expect(importWhitelist).toHaveBeenCalledTimes(2);
    expect(document.querySelector('[data-testid="csv-result"]')).toBeTruthy();
    expect(normalizedText(document.querySelector('[data-testid="csv-result"]')!)).toContain('成功新增 1 条');
    expect(useAdminStore().dataRevision).toBe(1);
  });

  it('选择 .csv 文件：读取文本并预览；非 .csv / 超过 1MB 给出文件错误', async () => {
    await openImport();
    const input = modal().querySelector<HTMLInputElement>('#admin-csv-file')!;

    // 非 .csv
    const txt = new File(['hello'], 'list.txt', { type: 'text/plain' });
    Object.defineProperty(input, 'files', { value: [txt], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(normalizedText(modal())).toContain('请选择 .csv 文件（或直接粘贴 CSV 文本）');
    expect(modal().querySelector('[data-testid="csv-preview"]')).toBeNull();

    // 超过 1MB
    const big = new File(['x'.repeat(1024 * 1024 + 1)], 'big.csv', { type: 'text/csv' });
    Object.defineProperty(input, 'files', { value: [big], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(normalizedText(modal())).toContain('CSV 文件不能超过 1MB，请拆分后分批导入');

    // 合法 CSV：FileReader 读取并进入预览
    const csvFile = new File(['schoolCode,studentNo,note\nQH,20239903,文件读取'], 'whitelist.csv', { type: 'text/csv' });
    Object.defineProperty(input, 'files', { value: [csvFile], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => {
      expect(document.querySelector('[data-testid="csv-preview"]')).toBeTruthy();
    });
    const previewText = normalizedText(modal().querySelector('[data-testid="csv-preview"]')!);
    expect(previewText).toContain('共 1 行数据');
    expect(previewText).toContain('可导入 1 行');
    expect(normalizedText(modal())).toContain('已读取：whitelist.csv');
    expect(modal().querySelector<HTMLTextAreaElement>('#admin-csv-text')!.value).toContain('QH,20239903,文件读取');
  });

  it('下载示例 CSV：生成 Blob 并触发下载，提示已生成示例', async () => {
    // jsdom 不支持真实下载：拦截 createObjectURL / revokeObjectURL / anchor.click
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const createSpy = vi.fn((_blob: Blob) => 'blob:demo');
    const revokeSpy = vi.fn();
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: createSpy });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: revokeSpy });
    try {
      await openImport();
      await findButtonByText('下载示例 CSV', modal()).click();
      await settle();
      expect(createSpy).toHaveBeenCalledTimes(1);
      const blob = createSpy.mock.calls[0][0];
      expect(blob.type).toContain('text/csv');
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeSpy).toHaveBeenCalledWith('blob:demo');
      expect(useToastStore().items.some((item) => item.kind === 'info' && item.message.includes('已生成示例 CSV'))).toBe(true);
    } finally {
      Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: originalCreate });
      Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: originalRevoke });
      clickSpy.mockRestore();
    }
  });
});
