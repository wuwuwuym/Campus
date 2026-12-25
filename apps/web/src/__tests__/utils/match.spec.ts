import { describe, expect, it } from 'vitest';
import { applyPreset, detectPreset } from '@meet/shared';
import type { CompatibilityBreakdown, MatchCriteria } from '@meet/shared';
import {
  applyRelaxSuggestion,
  buildRelaxSuggestions,
  countModes,
  criteriaBadges,
  dimensionBasis,
  dimensionModeLine,
  modeHint,
  modePillClass,
  presetDescription,
  requirementSummary,
  summarizeCriteria,
} from '@/utils/match';

const criteria = (over: Partial<MatchCriteria> = {}): MatchCriteria => ({
  mbti: 'PREFER',
  zodiac: 'PREFER',
  personality: 'PREFER',
  hobby: 'PREFER',
  ...over,
});

const breakdown = (over: Partial<CompatibilityBreakdown['highlights']> = {}): CompatibilityBreakdown => ({
  total: 80,
  dimensions: { mbti: 75, zodiac: 85, personality: 80, hobby: 60 },
  highlights: {
    sharedHobbies: ['音乐', '阅读'],
    sharedPersonalityTags: ['认真'],
    complementaryPairs: [{ mine: '慢热', theirs: '外向' }],
    ...over,
  },
});

describe('匹配条件与结果展示工具', () => {
  it('预设摘要与自定义计数', () => {
    expect(summarizeCriteria(applyPreset('perfect'))).toBe('完全契合：四项都设为「必须」，只遇见全部达标的同学');
    expect(summarizeCriteria(applyPreset('easy'))).toBe('轻松优先：四项都设为「优先」，聊得来的人更容易被抽中');
    expect(summarizeCriteria(applyPreset('random'))).toBe('缘分随机：四项都不限，把相遇交给随机');
    expect(summarizeCriteria(criteria({ mbti: 'REQUIRE', zodiac: 'IGNORE' }))).toBe(
      '自定义：必须 1 项 · 优先 2 项 · 不限 1 项',
    );
    expect(countModes(applyPreset('perfect'))).toEqual({ ignore: 0, prefer: 0, require: 4 });
    expect(countModes(applyPreset('random'))).toEqual({ ignore: 4, prefer: 0, require: 0 });
    expect(detectPreset(criteria({ mbti: 'REQUIRE' }))).toBeNull();
    expect(presetDescription('easy')).toContain('优先');
    expect(modeHint('REQUIRE')).toContain('不会出现');
    expect(modePillClass('REQUIRE')).toBe('pill--coral');
    expect(modePillClass('PREFER')).toBe('pill--mint');
    expect(modePillClass('IGNORE')).toBe('pill--ghost');
    expect(dimensionModeLine('mbti', 'REQUIRE')).toContain('75');
    expect(dimensionModeLine('hobby', 'PREFER')).toContain('概率');
    expect(dimensionModeLine('zodiac', 'IGNORE')).toContain('不计入筛选');
  });

  it('结果卡条件徽标含四项与档位', () => {
    const badges = criteriaBadges(criteria({ mbti: 'REQUIRE', hobby: 'IGNORE' }));
    expect(badges.map((badge) => [badge.label, badge.modeLabel])).toEqual([
      ['MBTI', '必须'],
      ['星座', '优先'],
      ['性格', '优先'],
      ['爱好', '不限'],
    ]);
  });

  it('requirementSummary 列出必须项门槛；无必须时给出说明', () => {
    expect(requirementSummary(criteria())).toBe('没有「必须」门槛，符合性别偏好的同学都会进入候选池');
    expect(requirementSummary(criteria({ mbti: 'REQUIRE', hobby: 'REQUIRE' }))).toBe(
      '必须项：MBTI ≥ 75 分、爱好 ≥ 60 分 才会出现',
    );
  });

  it('dimensionBasis 依据得分与高亮生成说明', () => {
    const b = breakdown();
    expect(dimensionBasis('mbti', 75, b)).toContain('3/4 维同频互补');
    expect(dimensionBasis('mbti', 100, b)).toContain('4/4');
    expect(dimensionBasis('zodiac', 100, b)).toContain('相生元素');
    expect(dimensionBasis('zodiac', 85, b)).toContain('同元素');
    expect(dimensionBasis('zodiac', 40, b)).toContain('元素不同');
    expect(dimensionBasis('personality', 80, b)).toBe('共同标签 1 个 + 互补标签 1 对');
    expect(dimensionBasis('personality', 60, breakdown({ sharedPersonalityTags: [], complementaryPairs: [] }))).toBe(
      '暂无共同或互补的性格标签',
    );
    expect(dimensionBasis('hobby', 60, b)).toBe('共同爱好 2 个');
    expect(dimensionBasis('hobby', 0, breakdown({ sharedHobbies: [] }))).toBe('暂无共同爱好');
  });

  it('无候选放宽建议：每个必须项改优先 + 性别偏好改不限，不自动应用', () => {
    const set = buildRelaxSuggestions(criteria({ mbti: 'REQUIRE', hobby: 'REQUIRE' }), 'SAME');
    expect(set.suggestions.map((item) => item.id)).toEqual(['relax-mbti', 'relax-hobby', 'relax-gender']);
    expect(set.suggestions[0].criteria).toEqual(criteria({ mbti: 'PREFER', hobby: 'REQUIRE' }));
    expect(set.suggestions[1].criteria).toEqual(criteria({ mbti: 'REQUIRE', hobby: 'PREFER' }));
    expect(set.suggestions[2].criteria).toBeUndefined();
    expect(set.suggestions[2].preferredGender).toBe('ANY');
    expect(set.summary).toContain('不会自动抽取');
    // 原条件不被修改
    const original = criteria({ mbti: 'REQUIRE', hobby: 'REQUIRE' });
    buildRelaxSuggestions(original, 'SAME');
    expect(original.mbti).toBe('REQUIRE');

    // 性别偏好已是 ANY 时不出现性别建议
    const noGender = buildRelaxSuggestions(criteria({ mbti: 'REQUIRE' }), 'ANY');
    expect(noGender.suggestions.map((item) => item.id)).toEqual(['relax-mbti']);
    expect(noGender.summary).toContain('放宽任意一个「必须」条件');

    // 没有必须项且性别偏好非 ANY：只给性别建议
    const genderOnly = buildRelaxSuggestions(criteria(), 'OPPOSITE');
    expect(genderOnly.suggestions.map((item) => item.id)).toEqual(['relax-gender']);
    expect(genderOnly.summary).toContain('性别偏好改为不限');

    // 无任何建议时给出说明
    const none = buildRelaxSuggestions(criteria(), 'ANY');
    expect(none.suggestions).toEqual([]);
    expect(none.summary).toContain('当前条件已经很宽松');
  });

  it('applyRelaxSuggestion 合并条件与偏好（纯函数）', () => {
    const set = buildRelaxSuggestions(criteria({ mbti: 'REQUIRE' }), 'SAME');
    const applied = applyRelaxSuggestion(criteria({ mbti: 'REQUIRE' }), 'SAME', set.suggestions[0]);
    expect(applied.criteria).toEqual(criteria({ mbti: 'PREFER' }));
    expect(applied.preferredGender).toBe('SAME');
    const genderApplied = applyRelaxSuggestion(criteria({ mbti: 'REQUIRE' }), 'SAME', set.suggestions[1]);
    expect(genderApplied.criteria).toEqual(criteria({ mbti: 'REQUIRE' }));
    expect(genderApplied.preferredGender).toBe('ANY');
  });
});
