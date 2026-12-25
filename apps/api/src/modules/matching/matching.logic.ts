export interface WeightedItem<T> {
  item: T;
  weight: number;
}

export interface SoftExclusionResult<T> {
  pool: T[];
  usedFallback: boolean;
}

/**
 * 软排除：优先排除「已关注 + 最近 5 次抽到」的候选；
 * 若排除后为空，则回退到完整硬条件候选池（软排除只影响优先级，不导致无结果）。
 */
export function applySoftExclusion<T>(
  hardPool: ReadonlyArray<T>,
  excludeIds: ReadonlySet<number>,
  getId: (item: T) => number,
): SoftExclusionResult<T> {
  const remaining = hardPool.filter((item) => !excludeIds.has(getId(item)));
  if (remaining.length > 0) {
    return { pool: remaining, usedFallback: false };
  }
  return { pool: Array.from(hardPool), usedFallback: true };
}

/**
 * 最近 count 条抽取的目标集合：按 createdAt 倒序、id 倒序取前 count 条，再对 targetId 去重。
 */
export function recentTargetIds(
  draws: ReadonlyArray<{ id: number; targetId: number; createdAt: Date }>,
  count: number,
): number[] {
  const sorted = Array.from(draws).sort((a, b) => {
    const diff = b.createdAt.getTime() - a.createdAt.getTime();
    if (diff !== 0) {
      return diff;
    }
    return b.id - a.id;
  });
  const ids = sorted.slice(0, Math.max(0, count)).map((draw) => draw.targetId);
  return Array.from(new Set(ids));
}
