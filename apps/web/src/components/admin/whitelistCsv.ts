import { codePointLength } from '@/utils/text';

export interface CsvRecord {
  /** 该记录起始的物理行号（1 基，含表头与空行） */
  line: number;
  fields: string[];
}

/**
 * 轻量 CSV 解析（与后端 apps/api/src/modules/admin/csv.ts 行为保持一致，仅用于导入前预览）：
 * 逗号分隔；支持双引号包裹、双引号转义（""）、引号内换行与 \r\n；跳过完全空白行；
 * 返回每条记录及其起始物理行号，便于与后端错误行号对齐。
 */
export function parseCsvRecords(text: string): CsvRecord[] {
  const input = (text ?? '').replace(/^\ufeff/, '');
  const records: CsvRecord[] = [];
  let i = 0;
  let line = 1;
  let recordLine = 1;
  let field = '';
  let fields: string[] = [];
  let inQuotes = false;
  let touched = false;

  const finishRecord = (): void => {
    fields.push(field);
    field = '';
    if (fields.some((value) => value.trim().length > 0)) {
      records.push({ line: recordLine, fields });
    }
    fields = [];
    touched = false;
  };

  while (i < input.length) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      if (ch === '\n') line += 1;
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && field.length === 0) {
      inQuotes = true;
      touched = true;
      i += 1;
      continue;
    }
    if (ch === ',') {
      fields.push(field);
      field = '';
      touched = true;
      i += 1;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && input[i + 1] === '\n') i += 2;
      else i += 1;
      finishRecord();
      line += 1;
      recordLine = line;
      continue;
    }
    field += ch;
    touched = true;
    i += 1;
  }
  if (touched || field.length > 0 || fields.length > 0) finishRecord();
  return records;
}

export const WHITELIST_CSV_HEADER = 'schoolCode,studentNo,note';
export const WHITELIST_CSV_MAX_DATA_ROWS = 1000;
export const WHITELIST_NOTE_MAX = 50;
export const WHITELIST_CSV_MAX_TEXT_LENGTH = 900 * 1024;

export const WHITELIST_CSV_FORMAT_HINT =
  '每行 2–3 列：schoolCode,studentNo,note（学校编码、学号、备注可选）。可带表头；含逗号或引号的备注请用双引号包裹（引号内双引号写作 ""）；空行自动跳过；学校编码 2–6 位字母数字，学号 4–20 位字母数字，备注最多 50 字；单次最多 1000 行数据。';

export interface WhitelistCsvPreviewRow {
  line: number;
  schoolCode: string;
  studentNo: string;
  note: string;
  status: 'ok' | 'duplicate' | 'error';
  message: string | null;
}

export interface WhitelistCsvPreviewIssue {
  line: number;
  studentNo?: string;
  message: string;
}

export interface WhitelistCsvPreview {
  /** 是否识别到首行表头（schoolCode,studentNo,...） */
  headerDetected: boolean;
  /** 数据行数（不含表头与空行） */
  totalDataRows: number;
  /** 校验通过、可提交导入的行数（含文件内重复行，实际重复行将由服务端跳过） */
  importableRows: number;
  /** 文件内重复（同校同学号），提交后服务端会跳过 */
  duplicateRows: number;
  /** 校验不通过的行数 */
  invalidRows: number;
  tooManyRows: boolean;
  tooLarge: boolean;
  rows: WhitelistCsvPreviewRow[];
  errors: WhitelistCsvPreviewIssue[];
  /** 是否允许提交（有数据行且未超过行数 / 体积上限） */
  canSubmit: boolean;
}

export interface WhitelistCsvPreviewOptions {
  /** 当前学校编码集合（用于提示「学校编码不存在」）；不传则跳过存在性检查 */
  schoolCodes?: Iterable<string>;
}

const SCHOOL_CODE_RE = /^[A-Z0-9]{2,6}$/;
const STUDENT_NO_RE = /^[A-Z0-9]{4,20}$/;

/**
 * 客户端 CSV 预览（镜像后端行级校验；不替代服务端校验）：
 * 与服务端相同顺序检查列数 → 学校编码格式 → 学校存在 → 学号格式 → 备注长度 → 文件内重复；
 * 行号为物理行号，与后端 errors[].line 对齐。
 */
export function previewWhitelistCsv(
  text: string,
  options: WhitelistCsvPreviewOptions = {},
): WhitelistCsvPreview {
  const records = parseCsvRecords(text);
  let headerDetected = false;
  if (records.length > 0) {
    const first = records[0].fields.map((value) => value.trim().toLowerCase());
    headerDetected = first.length >= 2 && first[0] === 'schoolcode' && first[1] === 'studentno';
  }
  const dataRecords = headerDetected ? records.slice(1) : records;
  const knownSchools =
    options.schoolCodes === undefined
      ? null
      : new Set(Array.from(options.schoolCodes).map((code) => String(code).trim().toUpperCase()));

  const rows: WhitelistCsvPreviewRow[] = [];
  const errors: WhitelistCsvPreviewIssue[] = [];
  const seenKeys = new Set<string>();
  let importableRows = 0;
  let duplicateRows = 0;
  let invalidRows = 0;

  for (const record of dataRecords) {
    const fields = record.fields;
    const schoolCode = (fields[0] ?? '').trim().replace(/\s+/g, '').toUpperCase();
    const studentNo = (fields[1] ?? '').trim().replace(/\s+/g, '').toUpperCase();
    const note = (fields[2] ?? '').trim();
    const pushIssue = (message: string): void => {
      invalidRows += 1;
      errors.push({ line: record.line, studentNo: studentNo || undefined, message });
      rows.push({
        line: record.line,
        schoolCode,
        studentNo,
        note,
        status: 'error',
        message,
      });
    };

    if (fields.length < 2 || fields.length > 3) {
      pushIssue('列数不正确，应为 schoolCode,studentNo,note 三列');
      continue;
    }
    if (!SCHOOL_CODE_RE.test(schoolCode)) {
      pushIssue('学校编码应为 2–6 位字母或数字');
      continue;
    }
    if (knownSchools && !knownSchools.has(schoolCode)) {
      pushIssue('学校编码不存在：' + schoolCode);
      continue;
    }
    if (!STUDENT_NO_RE.test(studentNo)) {
      pushIssue('学号应为 4–20 位字母或数字');
      continue;
    }
    if (codePointLength(note) > WHITELIST_NOTE_MAX) {
      pushIssue('备注最多 50 个字符');
      continue;
    }
    const key = schoolCode + ':' + studentNo;
    if (seenKeys.has(key)) {
      duplicateRows += 1;
      rows.push({
        line: record.line,
        schoolCode,
        studentNo,
        note,
        status: 'duplicate',
        message: '文件内重复，导入时将跳过',
      });
      continue;
    }
    seenKeys.add(key);
    importableRows += 1;
    rows.push({
      line: record.line,
      schoolCode,
      studentNo,
      note,
      status: 'ok',
      message: null,
    });
  }

  const totalDataRows = dataRecords.length;
  const tooManyRows = totalDataRows > WHITELIST_CSV_MAX_DATA_ROWS;
  const tooLarge = totalDataRows > 0 && (text ?? '').length > WHITELIST_CSV_MAX_TEXT_LENGTH;
  return {
    headerDetected,
    totalDataRows,
    importableRows,
    duplicateRows,
    invalidRows,
    tooManyRows,
    tooLarge,
    rows,
    errors,
    canSubmit: totalDataRows > 0 && !tooManyRows && !tooLarge,
  };
}

/** 生成随当前学校列表变化的示例 CSV（用作「填入示例」/「下载示例」）。 */
export function buildSampleWhitelistCsv(schoolCodes: readonly string[] = []): string {
  const valid = schoolCodes
    .map((code) => String(code ?? '').trim().toUpperCase())
    .filter((code) => SCHOOL_CODE_RE.test(code));
  const first = valid[0] ?? 'QH';
  const second = valid.find((code) => code !== first) ?? first;
  return (
    [
      WHITELIST_CSV_HEADER,
      first + ',20239901,"示例备注：可留空，含逗号时请用双引号"',
      second + ',20239902,示例备注',
    ].join('\n') + '\n'
  );
}

/** 触发浏览器下载 CSV 文本（不可用环境静默跳过，例如 jsdom / 无 DOM）。 */
export function downloadCsvText(filename: string, text: string): void {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return;
  const blob = new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  try {
    URL.revokeObjectURL(url);
  } catch {
    // 忽略撤销失败
  }
}
