import {
  ACHIEVEMENT_CARDS,
  DEFAULT_TIMEZONE,
  HOBBIES,
  MATCH_DIMENSIONS,
  MATCH_PRESET_KEYS,
  MATCH_PRESETS,
  OVERALL_WEIGHTS,
  PERSONALITY_COMPLEMENTS,
  PERSONALITY_TAGS,
  REQUIRE_THRESHOLDS,
  ZODIAC_PAIRED_ELEMENTS,
  ZODIAC_SIGN_ELEMENTS,
} from './constants';
import type {
  AchievementCard,
  Gender,
  GenderPreference,
  Hobby,
  MatchPresetKey,
  MbtiType,
  PersonalityTag,
  ZodiacSign,
} from './constants';
import type {
  ComplementPair,
  CompatibilityBreakdown,
  CompatibilityDimensions,
  CompatibilityHighlights,
  CompatibilityProfile,
  MatchCriteria,
  MilestoneProgress,
} from './types';

const ZODIAC_BOUNDS: ReadonlyArray<{ start: number; end: number; sign: ZodiacSign }> = [
  { start: 101, end: 119, sign: 'CAPRICORN' },
  { start: 120, end: 218, sign: 'AQUARIUS' },
  { start: 219, end: 320, sign: 'PISCES' },
  { start: 321, end: 419, sign: 'ARIES' },
  { start: 420, end: 520, sign: 'TAURUS' },
  { start: 521, end: 621, sign: 'GEMINI' },
  { start: 622, end: 722, sign: 'CANCER' },
  { start: 723, end: 822, sign: 'LEO' },
  { start: 823, end: 922, sign: 'VIRGO' },
  { start: 923, end: 1023, sign: 'LIBRA' },
  { start: 1024, end: 1122, sign: 'SCORPIO' },
  { start: 1123, end: 1221, sign: 'SAGITTARIUS' },
  { start: 1222, end: 1231, sign: 'CAPRICORN' },
];

/**
 * 根据 YYYY-MM-DD 生日计算星座。格式错误或无效日期抛出 Error。
 * 日期边界：白羊 3/21-4/19、金牛 4/20-5/20、双子 5/21-6/21、巨蟹 6/22-7/22、
 * 狮子 7/23-8/22、处女 8/23-9/22、天秤 9/23-10/23、天蝎 10/24-11/22、
 * 射手 11/23-12/21、摩羯 12/22-1/19、水瓶 1/20-2/18、双鱼 2/19-3/20。
 */
export function getZodiac(birthDate: string): ZodiacSign {
  const parts = birthDate.split('-');
  if (parts.length !== 3 || parts[0].length !== 4 || parts[1].length !== 2 || parts[2].length !== 2) {
    throw new Error('Invalid birthDate format, expected YYYY-MM-DD');
  }
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    throw new Error('Invalid birthDate');
  }
  if (year < 1900) {
    throw new Error('Invalid birthDate year');
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error('Invalid calendar birthDate');
  }
  const monthDay = month * 100 + day;
  const found = ZODIAC_BOUNDS.find((item) => monthDay >= item.start && monthDay <= item.end);
  if (!found) {
    throw new Error('Unable to resolve zodiac sign');
  }
  return found.sign;
}

/** 星座得分：相生元素 100；同元素 85（含同星座）；其他 40。 */
export function zodiacCompatibility(a: ZodiacSign, b: ZodiacSign): number {
  const elementA = ZODIAC_SIGN_ELEMENTS[a];
  const elementB = ZODIAC_SIGN_ELEMENTS[b];
  if (elementA === elementB) {
    return 85;
  }
  if (ZODIAC_PAIRED_ELEMENTS[elementA] === elementB) {
    return 100;
  }
  return 40;
}

/** MBTI 四维：E/I 互补、S/N 同频、T/F 互补、J/P 同频；每满足一维 25 分。 */
export function mbtiCompatibility(
  a: MbtiType,
  b: MbtiType,
): { score: number; matchedDims: number } {
  const matchedDims = [
    a[0] !== b[0],
    a[1] === b[1],
    a[2] !== b[2],
    a[3] === b[3],
  ].filter(Boolean).length;
  return { score: matchedDims * 25, matchedDims };
}

export interface PersonalityCompatibility {
  score: number;
  shared: PersonalityTag[];
  complementaryPairs: ComplementPair[];
}

/**
 * 性格得分：共同标签 + 预设互补标签对（每对只计 1 次），
 * 信号数 s = c + p；s>=1 时 60 + round(40 * min(1, s / min(lenA, lenB)))，封顶 100，否则 0。
 */
export function personalityCompatibility(a: string[], b: string[]): PersonalityCompatibility {
  const setA = new Set(a);
  const setB = new Set(b);
  const shared = PERSONALITY_TAGS.filter((tag) => setA.has(tag) && setB.has(tag));
  const complementaryPairs: ComplementPair[] = [];
  for (const [x, y] of PERSONALITY_COMPLEMENTS) {
    if (setA.has(x) && setB.has(y)) {
      complementaryPairs.push({ mine: x, theirs: y });
    } else if (setA.has(y) && setB.has(x)) {
      complementaryPairs.push({ mine: y, theirs: x });
    }
  }
  const signalCount = shared.length + complementaryPairs.length;
  const minLen = Math.min(setA.size, setB.size);
  let score = 0;
  if (signalCount > 0 && minLen > 0) {
    score = Math.min(100, 60 + Math.round(40 * Math.min(1, signalCount / minLen)));
  }
  return { score, shared, complementaryPairs };
}

/** 爱好得分：共同爱好 c；c>=1 时 60 + round(40 * min(1, c / min(lenA, lenB)))，封顶 100，否则 0。 */
export function hobbyCompatibility(
  a: string[],
  b: string[],
): { score: number; shared: Hobby[] } {
  const setA = new Set(a);
  const setB = new Set(b);
  const shared = HOBBIES.filter((hobby) => setA.has(hobby) && setB.has(hobby));
  const minLen = Math.min(setA.size, setB.size);
  let score = 0;
  if (shared.length > 0 && minLen > 0) {
    score = Math.min(100, 60 + Math.round(40 * Math.min(1, shared.length / minLen)));
  }
  return { score, shared };
}

/** 计算四维契合度与同频指数。 */
export function computeCompatibility(
  viewer: CompatibilityProfile,
  candidate: CompatibilityProfile,
): CompatibilityBreakdown {
  const mbti = mbtiCompatibility(viewer.mbti, candidate.mbti);
  const zodiac = zodiacCompatibility(viewer.zodiac, candidate.zodiac);
  const personality = personalityCompatibility(viewer.personalityTags, candidate.personalityTags);
  const hobby = hobbyCompatibility(viewer.hobbies, candidate.hobbies);
  const dimensions: CompatibilityDimensions = {
    mbti: mbti.score,
    zodiac,
    personality: personality.score,
    hobby: hobby.score,
  };
  const total = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        OVERALL_WEIGHTS.mbti * dimensions.mbti +
          OVERALL_WEIGHTS.zodiac * dimensions.zodiac +
          OVERALL_WEIGHTS.personality * dimensions.personality +
          OVERALL_WEIGHTS.hobby * dimensions.hobby,
      ),
    ),
  );
  const highlights: CompatibilityHighlights = {
    sharedHobbies: hobby.shared,
    sharedPersonalityTags: personality.shared,
    complementaryPairs: personality.complementaryPairs,
  };
  return { total, dimensions, highlights };
}

/** REQUIRE 维度是否全部达到必须门槛。 */
export function meetsRequirements(
  criteria: MatchCriteria,
  compatibility: Pick<CompatibilityBreakdown, 'dimensions'>,
): boolean {
  for (const dimension of MATCH_DIMENSIONS) {
    if (
      criteria[dimension] === 'REQUIRE' &&
      compatibility.dimensions[dimension] < REQUIRE_THRESHOLDS[dimension]
    ) {
      return false;
    }
  }
  return true;
}

/** 候选权重：1 + 2 * Σ(维度得分/100)，仅对 PREFER 维度求和。 */
export function computeWeight(
  criteria: MatchCriteria,
  compatibility: Pick<CompatibilityBreakdown, 'dimensions'>,
): number {
  let boost = 0;
  for (const dimension of MATCH_DIMENSIONS) {
    if (criteria[dimension] === 'PREFER') {
      boost += compatibility.dimensions[dimension] / 100;
    }
  }
  return 1 + 2 * boost;
}

export interface WeightedCandidate<T> {
  item: T;
  weight: number;
}

/** 按权重随机抽取一个候选；rng 可注入用于测试。 */
export function pickWeighted<T>(
  candidates: ReadonlyArray<WeightedCandidate<T>>,
  rng: () => number = Math.random,
): T {
  if (candidates.length === 0) {
    throw new Error('pickWeighted requires at least one candidate');
  }
  let totalWeight = 0;
  for (const candidate of candidates) {
    if (candidate.weight > 0) {
      totalWeight += candidate.weight;
    }
  }
  if (totalWeight <= 0) {
    throw new Error('pickWeighted requires positive total weight');
  }
  let threshold = rng() * totalWeight;
  if (!Number.isFinite(threshold) || threshold < 0) {
    threshold = 0;
  }
  let fallback: T | null = null;
  for (const candidate of candidates) {
    if (candidate.weight <= 0) {
      continue;
    }
    fallback = candidate.item;
    threshold -= candidate.weight;
    if (threshold < 0) {
      return candidate.item;
    }
  }
  return fallback as T;
}

/** 按预设生成一份新的条件对象。 */
export function applyPreset(preset: MatchPresetKey): MatchCriteria {
  const criteria = MATCH_PRESETS[preset].criteria;
  return {
    mbti: criteria.mbti,
    zodiac: criteria.zodiac,
    personality: criteria.personality,
    hobby: criteria.hobby,
  };
}

/** 判断当前条件是否恰为某个预设；自定义组合返回 null。 */
export function detectPreset(criteria: MatchCriteria): MatchPresetKey | null {
  for (const key of MATCH_PRESET_KEYS) {
    const preset = MATCH_PRESETS[key].criteria;
    if (
      criteria.mbti === preset.mbti &&
      criteria.zodiac === preset.zodiac &&
      criteria.personality === preset.personality &&
      criteria.hobby === preset.hobby
    ) {
      return key;
    }
  }
  return null;
}

/** 某个性别偏好是否接受对方性别（以偏好拥有者自身性别为参照）。 */
export function acceptsGender(
  preference: GenderPreference,
  ownGender: Gender,
  otherGender: Gender,
): boolean {
  if (preference === 'ANY') {
    return true;
  }
  if (preference === 'SAME') {
    return otherGender === ownGender;
  }
  return otherGender !== ownGender;
}

/** 双向性别偏好：双方都接受对方时返回 true。 */
export function bothAcceptGenders(
  viewer: { gender: Gender; preferredGender: GenderPreference },
  candidate: { gender: Gender; preferredGender: GenderPreference },
): boolean {
  return (
    acceptsGender(viewer.preferredGender, viewer.gender, candidate.gender) &&
    acceptsGender(candidate.preferredGender, candidate.gender, viewer.gender)
  );
}

/** 将时刻转换为指定时区的 YYYY-MM-DD 日期键（默认 Asia/Shanghai）。 */
export function getDateKey(date: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  if (!year || !month || !day) {
    throw new Error('Unable to format date key for timezone ' + timeZone);
  }
  return year + '-' + month + '-' + day;
}

/** 返回累计次数已解锁的成就卡（按阈值升序）。 */
export function getCardsUnlockedAt(total: number): AchievementCard[] {
  return ACHIEVEMENT_CARDS.filter((card) => total >= card.threshold);
}

/** 返回下一张未解锁的成就卡；全部解锁后返回 null。 */
export function getNextMilestone(total: number): AchievementCard | null {
  const next = ACHIEVEMENT_CARDS.find((card) => total < card.threshold);
  return next ?? null;
}

/** 返回距离下一张卡的剩余次数；全部解锁后返回 null。 */
export function getMilestoneProgress(total: number): MilestoneProgress | null {
  const next = getNextMilestone(total);
  if (!next) {
    return null;
  }
  return {
    milestone: next.threshold,
    title: next.title,
    remaining: next.threshold - total,
  };
}

/** 无序用户对键：较小 id + ':' + 较大 id。 */
export function buildPairKey(idA: number, idB: number): string {
  return String(Math.min(idA, idB)) + ':' + String(Math.max(idA, idB));
}
