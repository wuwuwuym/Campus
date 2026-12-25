import { ref } from 'vue';
import { defineStore } from 'pinia';
import { applyPreset } from '@meet/shared';
import type {
  GenderPreference,
  MatchCriteria,
  MatchDimension,
  MatchDrawView,
  MatchMode,
  MatchPresetKey,
  Relationship,
} from '@meet/shared';
import { fetchMatchHistory } from '@/api/matching';
import { normalizeApiError } from '@/api/errors';
import type { ApiError } from '@/api/errors';
import { useAuthStore } from './auth';

const HISTORY_LIMIT = 10;

/**
 * 缘分扭蛋状态：当前条件（默认轻松优先）、最近 10 条记录、性别偏好保存。
 * 抽取动画与请求由 composables/useGacha 驱动；结果通过 recordDraw 写入这里。
 */
export const useMatchStore = defineStore('match', () => {
  const criteria = ref<MatchCriteria>(applyPreset('easy'));
  const history = ref<MatchDrawView[]>([]);
  const historyLoading = ref(false);
  const historyLoaded = ref(false);
  const historyError = ref<ApiError | null>(null);
  const preferenceSaving = ref(false);
  let historySeq = 0;

  function setCriteria(next: MatchCriteria): void {
    criteria.value = { ...next };
  }

  function setMode(dimension: MatchDimension, mode: MatchMode): void {
    criteria.value = { ...criteria.value, [dimension]: mode };
  }

  function applyPresetKey(key: MatchPresetKey): void {
    criteria.value = applyPreset(key);
  }

  /** 即时保存期望性别（失败时抛出，由页面提示；auth.profile 保持旧值）。 */
  async function savePreferredGender(preferredGender: GenderPreference): Promise<void> {
    if (preferenceSaving.value) return;
    preferenceSaving.value = true;
    try {
      await useAuthStore().updatePreferences(preferredGender);
    } finally {
      preferenceSaving.value = false;
    }
  }

  async function fetchHistory(limit = HISTORY_LIMIT): Promise<void> {
    const run = ++historySeq;
    historyLoading.value = true;
    historyError.value = null;
    try {
      const res = await fetchMatchHistory(limit);
      if (run !== historySeq) return;
      history.value = (res.items ?? []).slice(0, HISTORY_LIMIT);
      historyLoaded.value = true;
    } catch (e) {
      if (run !== historySeq) return;
      historyError.value = normalizeApiError(e);
    } finally {
      if (run === historySeq) historyLoading.value = false;
    }
  }

  /** 本次抽取揭晓后写入最近记录（回看历史不会调用）。 */
  function recordDraw(draw: MatchDrawView): void {
    const rest = history.value.filter((item) => item.id !== draw.id);
    history.value = [draw, ...rest].slice(0, HISTORY_LIMIT);
    historyLoaded.value = true;
  }

  /**
   * 同步某位目标的关系与统计（结果卡 / 历史回看中关注或取关后）。
   * 所有同目标记录一并更新；按每条记录原关系计算计数增量。
   */
  function patchTargetRelationship(userId: number, relationship: Relationship): void {
    for (const item of history.value) {
      if (item.target.id !== userId) continue;
      const prev = item.target.relationship;
      const wasMutual = prev.isMutual;
      const wasFollowing = prev.isFollowing;
      if (!wasFollowing && relationship.isFollowing) {
        item.target.stats.followerCount = Math.max(0, item.target.stats.followerCount + 1);
      } else if (wasFollowing && !relationship.isFollowing) {
        item.target.stats.followerCount = Math.max(0, item.target.stats.followerCount - 1);
      }
      if (!wasMutual && relationship.isMutual) {
        item.target.stats.mutualCount = Math.max(0, item.target.stats.mutualCount + 1);
      } else if (wasMutual && !relationship.isMutual) {
        item.target.stats.mutualCount = Math.max(0, item.target.stats.mutualCount - 1);
      }
      item.target.relationship = {
        isSelf: prev.isSelf,
        isFollowing: relationship.isFollowing,
        isFollowedBy: relationship.isFollowedBy,
        isMutual: relationship.isMutual,
      };
    }
  }

  /** 静默刷新最近记录（例如回到配对页时）。 */
  async function refreshHistory(): Promise<void> {
    await fetchHistory(HISTORY_LIMIT);
  }

  function resetLocal(): void {
    historySeq += 1;
    criteria.value = applyPreset('easy');
    history.value = [];
    historyLoading.value = false;
    historyLoaded.value = false;
    historyError.value = null;
    preferenceSaving.value = false;
  }

  return {
    criteria,
    history,
    historyLoading,
    historyLoaded,
    historyError,
    preferenceSaving,
    setCriteria,
    setMode,
    applyPresetKey,
    savePreferredGender,
    fetchHistory,
    refreshHistory,
    recordDraw,
    patchTargetRelationship,
    resetLocal,
  };
});
