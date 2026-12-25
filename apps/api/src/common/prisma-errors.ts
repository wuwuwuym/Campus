/** 判断是否为指定 code 的 Prisma 已知错误（P2002 唯一冲突 / P2025 记录不存在等）。 */
export function isPrismaErrorCode(error: unknown, code: string): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const candidate = error as { code?: unknown; name?: unknown };
  return candidate.code === code && typeof candidate.name === 'string' && candidate.name.startsWith('Prisma');
}
