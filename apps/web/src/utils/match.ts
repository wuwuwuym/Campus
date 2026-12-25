import {
  MATCH_DIMENSIONS,
  MATCH_DIMENSION_LABELS,
  MATCH_MODE_LABELS,
  MATCH_PRESETS,
  REQUIRE_THRESHOLDS,
  detectPreset,
} from '@meet/shared';
import type {
  CompatibilityBreakdown,
  GenderPreference,
  MatchCriteria,
  MatchDimension,
  MatchMode,
  MatchPresetKey,
} from '@meet/shared';

export const DIMENSION_ORDER: readonly MatchDimension[] = MATCH_DIMENSIONS;

export interface ModeOption {
  value: MatchMode;
  label: string;
  hint: string;
}

export const MODE_OPTIONS: readonly ModeOption[] = [
  { value: 'IGNORE', label: '不限', hint: '不参与筛选，也不影响被抽中的概率' },
  { value: 'PREFER', label: '优先', hint: '得分越高，越容易被抽中' },
  { value: 'REQUIRE', label: '必须', hint: '未达到门槛的同学不会出现' },
];

export const DIMENSION_HINTS: Record<MatchDimension, string> = {
  mbti: 'E/I 互补、S/N 同频、T/F 互补、J/P 同频，至少 3 维吻合才达标',
  zodiac: '同元素或相生元素（火↔风、土↔水）视为合拍，趣味参考',
  personality: '共同标签或互补标签对命中即达标',
  hobby: '至少 1 个共同爱好即达标',
};

export function modeHint(mode: MatchMode): string {
  return MODE_OPTIONS.find((item) => item.value === mode)?.hint ?? '';
}

export function countModes(criteria: MatchCriteria): { ignore: number; prefer: number; require: number } {
  const counts = { ignore: 0, prefer: 0, require: 0 };
  for (const dimension of DIMENSION_ORDER) {
    const mode = criteria[dimension];
    if (mode === 'IGNORE') counts.ignore += 1;
    else if (mode === 'PREFER') counts.prefer += 1;
    else counts.require += 1;
  }
  return counts;
}

export function presetDescription(key: MatchPresetKey): string {
  switch (key) {
    case 'perfect':
      return '四项都设为「必须」，只遇见全部达标的同学';
    case 'easy':
      return '四项都设为「优先」，聊得来的人更容易被抽中';
    case 'random':
      return '四项都不限，把相遇交给随机';
  }
}

/** 条件摘要：命中预设时展示预设名，否则展示自定义计数。 */
export function summarizeCriteria(criteria: MatchCriteria): string {
  const preset = detectPreset(criteria);
  if (preset) return MATCH_PRESETS[preset].label + '：' + presetDescription(preset);
  const counts = countModes(criteria);
  return '自定义：必须 ' + counts.require + ' 项 · 优先 ' + counts.prefer + ' 项 · 不限 ' + counts.ignore + ' 项';
}

export interface CriteriaBadge {
  dimension: MatchDimension;
  label: string;
  mode: MatchMode;
  modeLabel: string;
}

/** 结果卡上的「本次条件」徽标（含不限项，便于回看快照）。 */
export function criteriaBadges(criteria: MatchCriteria): CriteriaBadge[] {
  return DIMENSION_ORDER.map((dimension) => ({
    dimension,
    label: MATCH_DIMENSION_LABELS[dimension],
    mode: criteria[dimension],
    modeLabel: MATCH_MODE_LABELS[criteria[dimension]],
  }));
}

/** 必须项门槛摘要，展示在条件面板下方。 */
export function requirementSummary(criteria: MatchCriteria): string {
  const required = DIMENSION_ORDER.filter((dimension) => criteria[dimension] === 'REQUIRE');
  if (required.length === 0) {
    return '没有「必须」门槛，符合性别偏好的同学都会进入候选池';
  }
  return (
    '必须项：' +
    required
      .map((dimension) => MATCH_DIMENSION_LABELS[dimension] + ' ≥ ' + REQUIRE_THRESHOLDS[dimension] + ' 分')
      .join('、') +
    ' 才会出现'
  );
}

/** 四维得分依据文案（结果卡四维明细下方）。 */
export function dimensionBasis(
  dimension: MatchDimension,
  score: number,
  compatibility: CompatibilityBreakdown,
): string {
  const highlights = compatibility.highlights;
  switch (dimension) {
    case 'mbti': {
      const matched = Math.max(0, Math.min(4, Math.round(score / 25)));
      return matched + '/4 维同频互补：E/I 互补、S/N 同频、T/F 互补、J/P 同频';
    }
    case 'zodiac': {
      if (score >= 100) return '相生元素（火↔风、土↔水），节奏刚好合拍';
      if (score >= 85) return '同元素星座，步调相近';
      return '元素不同，可以慢慢了解（星座仅供趣味参考）';
    }
    case 'personality': {
      const shared = highlights.sharedPersonalityTags.length;
      const pairs = highlights.complementaryPairs.length;
      if (shared === 0 && pairs === 0) return '暂无共同或互补的性格标签';
      const parts: string[] = [];
      if (shared > 0) parts.push('共同标签 ' + shared + ' 个');
      if (pairs > 0) parts.push('互补标签 ' + pairs + ' 对');
      return parts.join(' + ');
    }
    case 'hobby': {
      const shared = highlights.sharedHobbies.length;
      if (shared === 0) return '暂无共同爱好';
      return '共同爱好 ' + shared + ' 个';
    }
    default:
      return '';
  }
}

export interface RelaxSuggestion {
  id: string;
  label: string;
  description: string;
  criteria?: MatchCriteria;
  preferredGender?: GenderPreference;
}

export interface RelaxSuggestionSet {
  suggestions: RelaxSuggestion[];
  summary: string;
}

/**
 * 无候选时的一键放宽建议：
 * - 每个 REQUIRE 维度 → 改为 PREFER（仍优先考虑合拍度，不再硬性排除）
 * - 性别偏好非 ANY → 改为不限
 * 只给建议，不自动修改条件与发起抽取。
 */
export function buildRelaxSuggestions(
  criteria: MatchCriteria,
  preferredGender: GenderPreference,
): RelaxSuggestionSet {
  const suggestions: RelaxSuggestion[] = [];
  for (const dimension of DIMENSION_ORDER) {
    if (criteria[dimension] !== 'REQUIRE') continue;
    const label = MATCH_DIMENSION_LABELS[dimension];
    suggestions.push({
      id: 'relax-' + dimension,
      label: '把「' + label + '」改为优先',
      description: '仍会优先考虑「' + label + '」合拍的同学，但不再硬性排除其他候选',
      criteria: { ...criteria, [dimension]: 'PREFER' },
    });
  }
  if (preferredGender !== 'ANY') {
    suggestions.push({
      id: 'relax-gender',
      label: '把性别偏好改为「不限」',
      description: '不再按性别偏好过滤，候选范围会更大；随时可以再改回来',
      preferredGender: 'ANY',
    });
  }
  let summary: string;
  const counts = countModes(criteria);
  if (suggestions.length === 0) {
    summary = '当前条件已经很宽松了，可能是候选池暂时没有新同学；稍后再来试试，或重新检查性别偏好。';
  } else if (counts.require > 0) {
    summary = '可以放宽任意一个「必须」条件，或把性别偏好改为不限；修改后不会自动抽取，点「再扭一次」即可。';
  } else {
    summary = '可以试着把性别偏好改为不限；修改后不会自动抽取，点「再扭一次」即可。';
  }
  return { suggestions, summary };
}

/** 应用一条放宽建议，返回新的条件与性别偏好（纯函数，不修改入参）。 */
export function applyRelaxSuggestion(
  criteria: MatchCriteria,
  preferredGender: GenderPreference,
  suggestion: RelaxSuggestion,
): { criteria: MatchCriteria; preferredGender: GenderPreference } {
  return {
    criteria: suggestion.criteria ? { ...suggestion.criteria } : { ...criteria },
    preferredGender: suggestion.preferredGender ?? preferredGender,
  };
}

/** 结果卡 / 摘要里条件档位对应的 pill 颜色类。 */
export function modePillClass(mode: MatchMode): string {
  if (mode === 'REQUIRE') return 'pill--coral';
  if (mode === 'PREFER') return 'pill--mint';
  return 'pill--ghost';
}

/** 条件面板描述某维度当前档位的一行解释。 */
export function dimensionModeLine(dimension: MatchDimension, mode: MatchMode): string {
  switch (mode) {
    case 'IGNORE':
      return '不计入筛选与加权，所有人都可能被抽中';
    case 'PREFER':
      return '合拍得分越高，被抽中的概率越大（不保证）';
    case 'REQUIRE':
      return '低于 ' + REQUIRE_THRESHOLDS[dimension] + ' 分的同学不会出现';
  }
}
