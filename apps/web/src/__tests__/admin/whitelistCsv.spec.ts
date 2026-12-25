import { describe, expect, it } from 'vitest';
import {
  WHITELIST_CSV_HEADER,
  buildSampleWhitelistCsv,
  parseCsvRecords,
  previewWhitelistCsv,
} from '@/components/admin/whitelistCsv';

const SCHOOLS = ['QH', 'LJ'];

describe('whitelistCsv · CSV 解析（与后端口径一致）', () => {
  it('解析表头、空行、引号内逗号 / 转义 / 换行并保留物理行号', () => {
    const records = parseCsvRecords(
      '\ufeffschoolCode,studentNo,note\r\n' +
        '\r\n' +
        'QH,20239901,"含,逗号与""引号"""\r\n' +
        'LJ,20239902,"第一行\n第二行"\r\n' +
        'QH,20239903,普通备注\r\n',
    );
    expect(records.map((r) => r.line)).toEqual([1, 3, 4, 6]);
    expect(records[0].fields).toEqual(['schoolCode', 'studentNo', 'note']);
    expect(records[1].fields).toEqual(['QH', '20239901', '含,逗号与"引号"']);
    expect(records[2].fields).toEqual(['LJ', '20239902', '第一行\n第二行']);
    expect(records[3].fields).toEqual(['QH', '20239903', '普通备注']);
  });

  it('空文本 / 纯空白返回空数组', () => {
    expect(parseCsvRecords('')).toEqual([]);
    expect(parseCsvRecords('   \n\r\n  ')).toEqual([]);
  });
});

describe('whitelistCsv · 客户端预览', () => {
  it('识别表头：数据行数不含表头，可导入行正确；学号 / 编码自动大写去空格', () => {
    const csv = [
      'schoolCode,studentNo,note',
      ' qh , 2023 9901 , 大一 ',
      'LJ,20239902,',
      '',
    ].join('\n');
    const preview = previewWhitelistCsv(csv, { schoolCodes: SCHOOLS });
    expect(preview.headerDetected).toBe(true);
    expect(preview.totalDataRows).toBe(2);
    expect(preview.importableRows).toBe(2);
    expect(preview.invalidRows).toBe(0);
    expect(preview.duplicateRows).toBe(0);
    expect(preview.errors).toEqual([]);
    expect(preview.canSubmit).toBe(true);
    expect(preview.rows[0]).toMatchObject({
      line: 2,
      schoolCode: 'QH',
      studentNo: '20239901',
      note: '大一',
      status: 'ok',
    });
    expect(preview.rows[1]).toMatchObject({ line: 3, schoolCode: 'LJ', studentNo: '20239902', note: '' });
  });

  it('无表头也按数据行解析；行号含前面空行（与后端 errors.line 对齐）', () => {
    const csv = '\nQH,20239901,ok\nQH,,bad\nLJ,20239902,ok\n';
    const preview = previewWhitelistCsv(csv, { schoolCodes: SCHOOLS });
    expect(preview.headerDetected).toBe(false);
    expect(preview.totalDataRows).toBe(3);
    expect(preview.importableRows).toBe(2);
    expect(preview.invalidRows).toBe(1);
    expect(preview.errors).toEqual([
      { line: 3, studentNo: undefined, message: '学号应为 4–20 位字母或数字' },
    ]);
    expect(preview.rows.map((r) => r.line)).toEqual([2, 3, 4]);
    expect(preview.rows[1]).toMatchObject({ status: 'error', line: 3, studentNo: '' });
    expect(preview.rows[1].message).toBe('学号应为 4–20 位字母或数字');
  });

  it('列数不正确、学校编码非法 / 不存在、备注超长分别报错（不阻断可导入行）', () => {
    const longNote = '备'.repeat(51);
    const csv = [
      'QH', // 列数不足
      'QH,20239901,ok,extra', // 列数过多
      'q,20239902,ok', // 编码过短
      'ZZ,20239903,ok', // 学校不存在（schoolCodes=QH/LJ）
      'QH,123,ok', // 学号过短
      'QH,20239901,' + longNote, // 备注超 50 码点
      'QH,20239904,ok', // 合法
    ].join('\n');
    const preview = previewWhitelistCsv(csv, { schoolCodes: SCHOOLS });
    expect(preview.totalDataRows).toBe(7);
    expect(preview.importableRows).toBe(1);
    expect(preview.invalidRows).toBe(6);
    expect(preview.errors.map((e) => [e.line, e.message])).toEqual([
      [1, '列数不正确，应为 schoolCode,studentNo,note 三列'],
      [2, '列数不正确，应为 schoolCode,studentNo,note 三列'],
      [3, '学校编码应为 2–6 位字母或数字'],
      [4, '学校编码不存在：ZZ'],
      [5, '学号应为 4–20 位字母或数字'],
      [6, '备注最多 50 个字符'],
    ]);
    // 有错误行时仍可提交：后端导入有效行并逐行返回错误
    expect(preview.canSubmit).toBe(true);
    expect(preview.rows[6]).toMatchObject({ status: 'ok', line: 7 });
  });

  it('不传 schoolCodes 时跳过学校存在性检查', () => {
    const preview = previewWhitelistCsv('ZZ,20239901,ok\nZZ,20239902,ok');
    expect(preview.importableRows).toBe(2);
    expect(preview.invalidRows).toBe(0);
  });

  it('文件内重复行（同校同学号）标记为将跳过，不计入错误', () => {
    const csv = 'QH,20239901,第一次\nQH,20239901,第二次\n qh , 2023 9901 ,第三次';
    const preview = previewWhitelistCsv(csv, { schoolCodes: SCHOOLS });
    expect(preview.totalDataRows).toBe(3);
    expect(preview.importableRows).toBe(1);
    expect(preview.duplicateRows).toBe(2);
    expect(preview.invalidRows).toBe(0);
    expect(preview.errors).toEqual([]);
    expect(preview.rows.map((r) => r.status)).toEqual(['ok', 'duplicate', 'duplicate']);
    expect(preview.rows[1].message).toContain('跳过');
    expect(preview.canSubmit).toBe(true);
  });

  it('仅表头 / 空内容 → totalDataRows=0、不可提交', () => {
    const headerOnly = previewWhitelistCsv('schoolCode,studentNo,note\n\n', { schoolCodes: SCHOOLS });
    expect(headerOnly.headerDetected).toBe(true);
    expect(headerOnly.totalDataRows).toBe(0);
    expect(headerOnly.canSubmit).toBe(false);
    expect(previewWhitelistCsv('   ').canSubmit).toBe(false);
  });

  it('超过 1000 行数据 → tooManyRows、不可提交；恰好 1000 行可提交', () => {
    const build = (count: number): string => {
      const rows = [WHITELIST_CSV_HEADER];
      for (let i = 1; i <= count; i += 1) rows.push('QH,S' + String(i).padStart(5, '0') + ',');
      return rows.join('\n');
    };
    const ok = previewWhitelistCsv(build(1000), { schoolCodes: SCHOOLS });
    expect(ok.totalDataRows).toBe(1000);
    expect(ok.tooManyRows).toBe(false);
    expect(ok.canSubmit).toBe(true);
    expect(ok.importableRows).toBe(1000);

    const over = previewWhitelistCsv(build(1001), { schoolCodes: SCHOOLS });
    expect(over.totalDataRows).toBe(1001);
    expect(over.tooManyRows).toBe(true);
    expect(over.canSubmit).toBe(false);
  });

  it('文本超过 900KB 上限 → tooLarge、不可提交', () => {
    const huge = 'QH,20239901,' + 'x'.repeat(900 * 1024);
    const preview = previewWhitelistCsv(huge, { schoolCodes: SCHOOLS });
    expect(preview.totalDataRows).toBe(1);
    expect(preview.tooLarge).toBe(true);
    expect(preview.canSubmit).toBe(false);
  });

  it('真实样例 CSV 可解析：表头 + 2 行可导入，含引号备注', () => {
    const sample = 'schoolCode,studentNo,note\nQH,20239001,"演示白名单：含,逗号,与""引号"""\nLJ,20239002,CSV 导入示例\n';
    const preview = previewWhitelistCsv(sample, { schoolCodes: ['QH', 'LJ'] });
    expect(preview.headerDetected).toBe(true);
    expect(preview.totalDataRows).toBe(2);
    expect(preview.importableRows).toBe(2);
    expect(preview.invalidRows).toBe(0);
    expect(preview.errors).toEqual([]);
    expect(preview.rows[0].note).toBe('演示白名单：含,逗号,与"引号"');
  });
});

describe('whitelistCsv · 示例生成', () => {
  it('buildSampleWhitelistCsv：使用传入学校编码生成表头 + 2 行可导入数据', () => {
    const sample = buildSampleWhitelistCsv(['XY', 'YL']);
    expect(sample.startsWith('schoolCode,studentNo,note\n')).toBe(true);
    expect(sample).toContain('XY,20239901');
    expect(sample).toContain('YL,20239902');
    const preview = previewWhitelistCsv(sample, { schoolCodes: ['XY', 'YL'] });
    expect(preview.totalDataRows).toBe(2);
    expect(preview.importableRows).toBe(2);
    expect(preview.errors).toEqual([]);
  });

  it('无学校 / 仅一所学校时回退到 QH 且两行学号不同（不构成文件内重复）', () => {
    const sample = buildSampleWhitelistCsv([]);
    expect(sample).toContain('QH,20239901');
    expect(sample).toContain('QH,20239902');
    const preview = previewWhitelistCsv(sample, { schoolCodes: ['QH'] });
    expect(preview.importableRows).toBe(2);
    expect(preview.duplicateRows).toBe(0);
    expect(preview.errors).toEqual([]);
  });
});
