import { ApiException } from './errors';

export interface CursorPosition {
  createdAt: Date;
  id: number;
}

/** 不透明游标：base64url(JSON.stringify({ createdAt: ISO, id }))。 */
export function encodeCursor(createdAt: Date | string, id: number): string {
  const iso = typeof createdAt === 'string' ? createdAt : createdAt.toISOString();
  return Buffer.from(JSON.stringify({ createdAt: iso, id }), 'utf8').toString('base64url');
}

export function decodeCursor(raw: unknown, field = 'cursor'): CursorPosition {
  const fail = (): never => {
    throw new ApiException(400, 'VALIDATION_ERROR', '分页参数无效，请刷新后重试', {
      fields: [{ field, message: 'cursor 无效' }],
    });
  };
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 512) {
    return fail();
  }
  try {
    const json = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as { createdAt?: unknown; id?: unknown };
    if (typeof json.createdAt !== 'string' || typeof json.id !== 'number' || !Number.isInteger(json.id)) {
      return fail();
    }
    const createdAt = new Date(json.createdAt);
    if (Number.isNaN(createdAt.getTime())) {
      return fail();
    }
    return { createdAt, id: json.id };
  } catch {
    return fail();
  }
}

/** createdAt + id 倒序游标过滤（严格早于游标）。 */
export function buildCursorWhere(cursor: CursorPosition): {
  OR: Array<{ createdAt: { lt: Date } } | { createdAt: Date; id: { lt: number } }>;
} {
  return {
    OR: [
      { createdAt: { lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, id: { lt: cursor.id } },
    ],
  };
}
