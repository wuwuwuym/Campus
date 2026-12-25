export interface CsvRecord {
  /** 该记录起始的物理行号（1 基，含表头与空行）。 */
  line: number;
  fields: string[];
}

/**
 * 轻量 CSV 解析：逗号分隔，支持双引号包裹字段、双引号转义（""）、引号内换行与 \r\n；
 * 跳过完全空白的行；返回每条记录及其起始行号（用于行级错误反馈）。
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
      if (ch === '\n') {
        line += 1;
      }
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
      if (ch === '\r' && input[i + 1] === '\n') {
        i += 2;
      } else {
        i += 1;
      }
      finishRecord();
      line += 1;
      recordLine = line;
      continue;
    }
    field += ch;
    touched = true;
    i += 1;
  }
  if (touched || field.length > 0 || fields.length > 0) {
    finishRecord();
  }
  return records;
}
