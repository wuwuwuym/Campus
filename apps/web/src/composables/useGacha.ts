import { computed, getCurrentScope, onScopeDispose, ref, shallowRef } from 'vue';
import type { ComputedRef, Ref, ShallowRef } from 'vue';
import type { MatchCriteria, MatchDrawView } from '@meet/shared';
import { normalizeApiError } from '@/api/errors';
import type { ApiError } from '@/api/errors';

/**
 * 扭蛋揭晓状态机（规格 3.4）：
 * idle → drawing → capsule-ready → opening → revealed；异常进入 error 后回到 idle。
 * - drawing：立即发起请求并开始摇机；最短动画 1250ms；重复点击忽略
 * - capsule-ready：请求成功且最短时长已到，托盘出现可点击胶囊（不自动开壳）
 * - opening：openCapsule 后 450ms 开壳
 * - revealed：揭晓结果（result）
 * - 减少动态：请求成功后直接 revealed，不出现胶囊 / 开壳动画
 * - error：接口失败（含 422 无候选）不出现胶囊；900ms 后回 idle，error 保留供提示
 * 卸载（effect scope 销毁）时清理全部定时器并丢弃迟到响应；所有计时可注入以便测试。
 */
export type GachaPhase = 'idle' | 'drawing' | 'capsule-ready' | 'opening' | 'revealed' | 'error';

export interface GachaTimings {
  minAnimationMs: number;
  openAnimationMs: number;
  errorResetMs: number;
}

export const GACHA_TIMINGS: GachaTimings = {
  minAnimationMs: 1250,
  openAnimationMs: 450,
  errorResetMs: 900,
};

export interface GachaDeps {
  /** 调用 POST /matching/draw；resolve 为 MatchDrawView，reject 为 ApiError 或原始错误 */
  draw: (criteria: MatchCriteria) => Promise<MatchDrawView>;
  /** 是否启用减少动态（每次实时读取） */
  reducedMotion?: () => boolean;
  now?: () => number;
  timings?: Partial<GachaTimings>;
}

export interface GachaMachine {
  phase: Ref<GachaPhase>;
  /** 已返回但尚未开壳的结果 */
  pending: ShallowRef<MatchDrawView | null>;
  /** 已揭晓结果（仅 revealed 时非空） */
  result: ShallowRef<MatchDrawView | null>;
  error: ShallowRef<ApiError | null>;
  /** 本次请求发起时的条件快照（直到 closeResult / reset 前保留） */
  requestCriteria: ShallowRef<MatchCriteria | null>;
  isBusy: ComputedRef<boolean>;
  showCapsule: ComputedRef<boolean>;
  canDraw: ComputedRef<boolean>;
  isOpening: ComputedRef<boolean>;
  /** 开始抽取：仅在 idle / error 生效；返回 Promise 在请求结束（成功或失败）后 resolve */
  draw: (criteria: MatchCriteria) => Promise<void>;
  /** 点击胶囊开壳：仅 capsule-ready 生效 */
  openCapsule: () => void;
  /** 关闭结果卡回到 idle（清空 result / requestCriteria / error） */
  closeResult: () => void;
  /** 强制复位到 idle 并清空全部状态（含定时器与进行中的请求） */
  reset: () => void;
  /** 组件卸载时调用（若在 effect scope 中会自动注册） */
  dispose: () => void;
  /** 清除错误提示（保留其他状态；error 状态下可回 idle） */
  clearError: () => void;
}

export function useGachaMachine(deps: GachaDeps): GachaMachine {
  const timings: GachaTimings = { ...GACHA_TIMINGS, ...(deps.timings ?? {}) };
  const now = deps.now ?? (() => Date.now());
  const reduced = deps.reducedMotion ?? (() => false);

  const phase = ref<GachaPhase>('idle');
  const pending = shallowRef<MatchDrawView | null>(null);
  const result = shallowRef<MatchDrawView | null>(null);
  const error = shallowRef<ApiError | null>(null);
  const requestCriteria = shallowRef<MatchCriteria | null>(null);

  const timers = new Set<ReturnType<typeof setTimeout>>();
  let runId = 0;
  let disposed = false;

  function clearTimers(): void {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  }

  function later(fn: () => void, ms: number): void {
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!disposed) fn();
    }, Math.max(0, ms));
    timers.add(timer);
  }

  function reveal(drawResult: MatchDrawView): void {
    phase.value = 'revealed';
    result.value = drawResult;
    pending.value = null;
  }

  async function startDraw(criteria: MatchCriteria): Promise<void> {
    if (disposed) return;
    if (phase.value !== 'idle' && phase.value !== 'error') return;
    const run = ++runId;
    clearTimers();
    // 请求条件快照：drawing 期间条件面板被禁用；结果展示始终用这份快照
    const snapshot: MatchCriteria = { ...criteria };
    requestCriteria.value = snapshot;
    pending.value = null;
    result.value = null;
    error.value = null;
    phase.value = 'drawing';
    const startedAt = now();

    try {
      const drawResult = await deps.draw(snapshot);
      if (run !== runId || disposed) return;
      pending.value = drawResult;
      if (reduced()) {
        reveal(drawResult);
        return;
      }
      const elapsed = now() - startedAt;
      const wait = Math.max(0, timings.minAnimationMs - elapsed);
      if (wait <= 0) {
        phase.value = 'capsule-ready';
      } else {
        later(() => {
          if (run !== runId || disposed) return;
          phase.value = 'capsule-ready';
        }, wait);
      }
    } catch (e) {
      if (run !== runId || disposed) return;
      error.value = normalizeApiError(e);
      pending.value = null;
      result.value = null;
      phase.value = 'error';
      later(() => {
        if (run !== runId || disposed) return;
        if (phase.value === 'error') phase.value = 'idle';
      }, timings.errorResetMs);
    }
  }

  function openCapsule(): void {
    if (disposed || phase.value !== 'capsule-ready') return;
    if (!pending.value) return;
    if (reduced()) {
      reveal(pending.value);
      return;
    }
    const run = runId;
    phase.value = 'opening';
    later(() => {
      if (run !== runId || disposed) return;
      if (phase.value !== 'opening') return;
      if (pending.value) reveal(pending.value);
      else phase.value = 'idle';
    }, timings.openAnimationMs);
  }

  function closeResult(): void {
    if (phase.value !== 'revealed') return;
    phase.value = 'idle';
    result.value = null;
    pending.value = null;
    requestCriteria.value = null;
    error.value = null;
  }

  function clearError(): void {
    error.value = null;
    if (phase.value === 'error') {
      runId += 1;
      clearTimers();
      phase.value = 'idle';
    }
  }

  function reset(): void {
    runId += 1;
    clearTimers();
    phase.value = 'idle';
    pending.value = null;
    result.value = null;
    error.value = null;
    requestCriteria.value = null;
  }

  function dispose(): void {
    disposed = true;
    runId += 1;
    clearTimers();
  }

  const isBusy = computed(() => phase.value === 'drawing' || phase.value === 'opening');
  const showCapsule = computed(() => phase.value === 'capsule-ready');
  const canDraw = computed(() => phase.value === 'idle' || phase.value === 'error');
  const isOpening = computed(() => phase.value === 'opening');

  if (getCurrentScope()) {
    onScopeDispose(() => dispose());
  }

  return {
    phase,
    pending,
    result,
    error,
    requestCriteria,
    isBusy,
    showCapsule,
    canDraw,
    isOpening,
    draw: startDraw,
    openCapsule,
    closeResult,
    reset,
    dispose,
    clearError,
  };
}
