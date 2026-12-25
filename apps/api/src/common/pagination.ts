import { fieldError } from './errors';

function toInteger(raw: unknown, field: string): number | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (Array.isArray(raw)) {
    throw fieldError(field, '参数格式不正确');
  }
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw)) {
      throw fieldError(field, '参数格式不正确');
    }
    return raw;
  }
  const text = String(raw).trim();
  if (text.length === 0) {
    return undefined;
  }
  if (!/^-?\d+$/.test(text)) {
    throw fieldError(field, '参数格式不正确');
  }
  const value = Number.parseInt(text, 10);
  if (!Number.isSafeInteger(value)) {
    throw fieldError(field, '参数格式不正确');
  }
  return value;
}

/** 解析可选整数查询参数；非法格式抛 400 VALIDATION_ERROR。 */
export function parseOptionalInt(raw: unknown, field: string): number | undefined {
  return toInteger(raw, field);
}

/** 解析分页 limit：缺省用默认值，非数字报错，越界 clamp 到 [1, max]。 */
export function parseLimit(raw: unknown, defaultValue: number, max: number, field = 'limit'): number {
  const value = toInteger(raw, field);
  if (value === undefined) {
    return defaultValue;
  }
  return Math.min(Math.max(value, 1), max);
}

/** 解析正数 ID（路径参数/查询参数），非法抛 400。 */
export function parsePositiveIntOrThrow(raw: unknown, field: string): number {
  const value = toInteger(raw, field);
  if (value === undefined || value < 1) {
    throw fieldError(field, '参数格式不正确');
  }
  return value;
}

/** 管理端分页：page 默认 1（<1 归 1），pageSize 默认 20，上限 100。 */
export function parsePageParams(query: { page?: unknown; pageSize?: unknown }, defaultPageSize = 20, maxPageSize = 100): {
  page: number;
  pageSize: number;
} {
  const rawPage = toInteger(query.page, 'page');
  const rawPageSize = toInteger(query.pageSize, 'pageSize');
  const page = rawPage === undefined ? 1 : Math.max(rawPage, 1);
  const pageSize = rawPageSize === undefined ? defaultPageSize : Math.min(Math.max(rawPageSize, 1), maxPageSize);
  return { page, pageSize };
}

export function parseBooleanQuery(raw: unknown, field: string): boolean {
  if (raw === undefined || raw === null || raw === '') {
    return false;
  }
  if (raw === true || raw === 'true' || raw === '1' || raw === 1) {
    return true;
  }
  if (raw === false || raw === 'false' || raw === '0' || raw === 0) {
    return false;
  }
  throw fieldError(field, '参数格式不正确');
}

export function parseEnumQuery<T extends string>(raw: unknown, allowed: readonly T[], field: string, fallback?: T): T {
  if (raw === undefined || raw === null || raw === '') {
    if (fallback !== undefined) {
      return fallback;
    }
    throw fieldError(field, '参数格式不正确');
  }
  if (typeof raw === 'string' && (allowed as readonly string[]).includes(raw)) {
    return raw as T;
  }
  throw fieldError(field, '参数格式不正确');
}
