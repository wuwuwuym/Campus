import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MatchCriteria, MatchDrawView } from '@meet/shared';
import { ApiError } from '@/api/errors';
import { useGachaMachine } from '@/composables/useGacha';

const baseCriteria = (over: Partial<MatchCriteria> = {}): MatchCriteria => ({
  mbti: 'PREFER',
  zodiac: 'PREFER',
  personality: 'PREFER',
  hobby: 'PREFER',
  ...over,
});

const makeDraw = (id = 1): MatchDrawView =>
  ({
    id,
    createdAt: '2026-12-25T10:00:00.000Z',
    criteria: baseCriteria(),
    compatibility: {
      total: 80,
      dimensions: { mbti: 75, zodiac: 100, personality: 70, hobby: 80 },
      highlights: {
        sharedHobbies: ['音乐'],
        sharedPersonalityTags: ['认真'],
        complementaryPairs: [{ mine: '慢热', theirs: '外向' }],
      },
    },
    target: {
      id: 2,
      nickname: '陈一诺',
      avatarUrl: null,
      school: { id: 2, name: '临江大学' },
      gender: 'FEMALE',
      zodiac: 'PISCES',
      mbti: 'ENFP',
      personalityTags: ['外向'],
      hobbies: ['音乐'],
      bio: '喜欢在傍晚散步。',
      major: null,
      grade: null,
      joinedAt: '2026-01-01T00:00:00.000Z',
      stats: { followingCount: 1, followerCount: 1, mutualCount: 0 },
      relationship: { isSelf: false, isFollowing: false, isFollowedBy: false, isMutual: false },
    },
  }) as unknown as MatchDrawView;

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useGachaMachine 扭蛋状态机（规格 3.4）', () => {
  let machine: ReturnType<typeof useGachaMachine> | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T10:00:00.000Z'));
  });

  afterEach(() => {
    machine?.dispose();
    machine = null;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('成功链路：idle → drawing → capsule-ready（最短 1250ms）→ opening → revealed；点击胶囊才开壳', async () => {
    const draw = vi.fn(async () => makeDraw(11));
    machine = useGachaMachine({ draw });
    expect(machine.phase.value).toBe('idle');
    expect(machine.canDraw.value).toBe(true);

    const pendingPromise = machine.draw(baseCriteria());
    expect(machine.phase.value).toBe('drawing');
    expect(machine.isBusy.value).toBe(true);
    expect(machine.canDraw.value).toBe(false);
    // 请求立即发起；胶囊此时不存在
    expect(draw).toHaveBeenCalledTimes(1);
    expect(machine.showCapsule.value).toBe(false);

    await pendingPromise;
    // API 立即返回，但最短动画未到：仍在 drawing
    expect(machine.phase.value).toBe('drawing');
    await vi.advanceTimersByTimeAsync(1249);
    expect(machine.phase.value).toBe('drawing');
    expect(machine.showCapsule.value).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(machine.phase.value).toBe('capsule-ready');
    expect(machine.showCapsule.value).toBe(true);
    // 胶囊出现后不会自动开壳
    expect(machine.result.value).toBeNull();
    await vi.advanceTimersByTimeAsync(5000);
    expect(machine.phase.value).toBe('capsule-ready');
    expect(machine.result.value).toBeNull();

    machine.openCapsule();
    expect(machine.phase.value).toBe('opening');
    expect(machine.isOpening.value).toBe(true);
    expect(machine.isBusy.value).toBe(true);
    await vi.advanceTimersByTimeAsync(449);
    expect(machine.phase.value).toBe('opening');
    expect(machine.result.value).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(machine.phase.value).toBe('revealed');
    expect(machine.result.value?.id).toBe(11);
    expect(machine.pending.value).toBeNull();
    expect(machine.isBusy.value).toBe(false);
    expect(machine.canDraw.value).toBe(false);
  });

  it('请求慢于最短动画时，响应返回后立即进入 capsule-ready', async () => {
    const d = deferred<MatchDrawView>();
    const draw = vi.fn(() => d.promise);
    machine = useGachaMachine({ draw });
    const p = machine.draw(baseCriteria());
    await vi.advanceTimersByTimeAsync(1300);
    expect(machine.phase.value).toBe('drawing');
    d.resolve(makeDraw(3));
    await p;
    expect(machine.phase.value).toBe('capsule-ready');
    expect(machine.pending.value?.id).toBe(3);
  });

  it('按请求时的条件快照发起与展示（drawing 期间修改入参不影响快照）', async () => {
    const d = deferred<MatchDrawView>();
    const draw = vi.fn((_criteria: MatchCriteria) => d.promise);
    machine = useGachaMachine({ draw });
    const input = baseCriteria({ mbti: 'IGNORE' });
    const p = machine.draw(input);
    input.mbti = 'REQUIRE';
    input.hobby = 'REQUIRE';
    expect(draw).toHaveBeenCalledWith(baseCriteria({ mbti: 'IGNORE' }));
    expect(machine.requestCriteria.value).toEqual(baseCriteria({ mbti: 'IGNORE' }));
    // 修改原始对象不应改变内部快照
    expect(machine.requestCriteria.value?.hobby).toBe('PREFER');
    d.resolve(makeDraw(4));
    await p;
    await vi.advanceTimersByTimeAsync(1250);
    machine.openCapsule();
    await vi.advanceTimersByTimeAsync(450);
    expect(machine.phase.value).toBe('revealed');
    expect(machine.result.value?.id).toBe(4);
    expect(machine.requestCriteria.value).toEqual(baseCriteria({ mbti: 'IGNORE' }));
  });

  it('无候选（422 NO_MATCH_CANDIDATES）：进入 error、不出现胶囊、无结果；900ms 后回 idle 且保留错误供提示', async () => {
    const rejectError = new ApiError(
      'NO_MATCH_CANDIDATES',
      '当前条件下暂时没有合适的同学，试试放宽一个条件。',
      422,
    );
    const draw = vi.fn(async () => {
      throw rejectError;
    });
    machine = useGachaMachine({ draw });
    await machine.draw(baseCriteria({ mbti: 'REQUIRE', zodiac: 'REQUIRE' }));
    expect(machine.phase.value).toBe('error');
    expect(machine.error.value?.code).toBe('NO_MATCH_CANDIDATES');
    expect(machine.error.value?.status).toBe(422);
    expect(machine.pending.value).toBeNull();
    expect(machine.result.value).toBeNull();
    expect(machine.showCapsule.value).toBe(false);
    // 错误态下不允许开壳
    machine.openCapsule();
    expect(machine.phase.value).toBe('error');
    await vi.advanceTimersByTimeAsync(899);
    expect(machine.phase.value).toBe('error');
    await vi.advanceTimersByTimeAsync(1);
    expect(machine.phase.value).toBe('idle');
    // 错误信息保留，直到下一次抽取或手动清除
    expect(machine.error.value?.code).toBe('NO_MATCH_CANDIDATES');
    expect(machine.canDraw.value).toBe(true);
  });

  it('网络错误同样进入 error 并可重试；重试成功后正常揭晓', async () => {
    const draw = vi
      .fn<() => Promise<MatchDrawView>>()
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了，请检查网络连接后重试', 0))
      .mockResolvedValueOnce(makeDraw(5));
    machine = useGachaMachine({ draw });
    await machine.draw(baseCriteria());
    expect(machine.phase.value).toBe('error');
    expect(machine.error.value?.code).toBe('NETWORK_ERROR');
    // error 期间立即重试（不等待 900ms 复位）
    const retry = machine.draw(baseCriteria());
    expect(machine.phase.value).toBe('drawing');
    expect(machine.error.value).toBeNull();
    await retry;
    await vi.advanceTimersByTimeAsync(1250);
    expect(machine.phase.value).toBe('capsule-ready');
    machine.openCapsule();
    await vi.advanceTimersByTimeAsync(450);
    expect(machine.phase.value).toBe('revealed');
    expect(machine.result.value?.id).toBe(5);
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('重复点击：drawing / opening / revealed 期间的 draw 与 openCapsule 被忽略，不重复请求', async () => {
    const d = deferred<MatchDrawView>();
    const draw = vi.fn(() => d.promise);
    machine = useGachaMachine({ draw });
    const p1 = machine.draw(baseCriteria());
    await machine.draw(baseCriteria());
    await machine.draw(baseCriteria());
    expect(draw).toHaveBeenCalledTimes(1);
    expect(machine.phase.value).toBe('drawing');
    machine.openCapsule();
    expect(machine.phase.value).toBe('drawing');

    d.resolve(makeDraw(6));
    await p1;
    await vi.advanceTimersByTimeAsync(1250);
    expect(machine.phase.value).toBe('capsule-ready');
    machine.openCapsule();
    expect(machine.phase.value).toBe('opening');
    machine.openCapsule();
    expect(machine.phase.value).toBe('opening');
    // 开壳过程中再次点击抽取也被忽略
    await machine.draw(baseCriteria());
    expect(draw).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(450);
    expect(machine.phase.value).toBe('revealed');
    await machine.draw(baseCriteria());
    expect(draw).toHaveBeenCalledTimes(1);
    // revealed 后再开壳无效
    machine.openCapsule();
    expect(machine.phase.value).toBe('revealed');
  });

  it('减少动态：请求成功直接 revealed（无胶囊/开壳步骤）；失败直接 error', async () => {
    const draw = vi
      .fn<() => Promise<MatchDrawView>>()
      .mockResolvedValueOnce(makeDraw(7))
      .mockRejectedValueOnce(new ApiError('NO_MATCH_CANDIDATES', '暂时没有合适的同学', 422));
    machine = useGachaMachine({ draw, reducedMotion: () => true });
    const p = machine.draw(baseCriteria());
    expect(machine.phase.value).toBe('drawing');
    await p;
    expect(machine.phase.value).toBe('revealed');
    expect(machine.result.value?.id).toBe(7);
    expect(machine.requestCriteria.value).toEqual(baseCriteria());
    expect(machine.showCapsule.value).toBe(false);
    expect(vi.getTimerCount()).toBe(0);

    machine.closeResult();
    expect(machine.phase.value).toBe('idle');
    expect(machine.result.value).toBeNull();
    expect(machine.requestCriteria.value).toBeNull();

    await machine.draw(baseCriteria());
    expect(machine.phase.value).toBe('error');
    expect(machine.error.value?.code).toBe('NO_MATCH_CANDIDATES');
    expect(machine.result.value).toBeNull();
    expect(machine.showCapsule.value).toBe(false);
  });

  it('closeResult 回到 idle 并清空结果 / 快照 / 错误；reset 清理定时器', async () => {
    const draw = vi.fn(async () => makeDraw(8));
    machine = useGachaMachine({ draw });
    const p = machine.draw(baseCriteria());
    await p;
    await vi.advanceTimersByTimeAsync(1250);
    machine.openCapsule();
    await vi.advanceTimersByTimeAsync(450);
    expect(machine.phase.value).toBe('revealed');
    machine.closeResult();
    expect(machine.phase.value).toBe('idle');
    expect(machine.result.value).toBeNull();
    expect(machine.error.value).toBeNull();
    expect(machine.requestCriteria.value).toBeNull();
    expect(machine.canDraw.value).toBe(true);
  });

  it('卸载 / reset 后丢弃迟到的响应与定时器', async () => {
    const d1 = deferred<MatchDrawView>();
    const draw = vi.fn(() => d1.promise);
    machine = useGachaMachine({ draw });
    const p1 = machine.draw(baseCriteria());
    machine.reset();
    expect(machine.phase.value).toBe('idle');
    d1.resolve(makeDraw(9));
    await p1;
    expect(machine.phase.value).toBe('idle');
    expect(machine.result.value).toBeNull();
    expect(machine.pending.value).toBeNull();

    // 已进入 drawing 后 dispose：定时推进不再改变状态；迟到的响应被丢弃
    const d2 = deferred<MatchDrawView>();
    draw.mockImplementationOnce(() => d2.promise);
    const m2 = useGachaMachine({ draw, reducedMotion: () => false });
    const p2 = m2.draw(baseCriteria());
    m2.dispose();
    d2.resolve(makeDraw(10));
    await p2;
    await vi.advanceTimersByTimeAsync(5000);
    expect(m2.phase.value).toBe('drawing');
    expect(m2.result.value).toBeNull();
    // dispose 后不再接受新的抽取
    await m2.draw(baseCriteria());
    expect(m2.phase.value).toBe('drawing');
  });
});
