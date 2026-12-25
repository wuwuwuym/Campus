import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  acceptsGender,
  applyPreset,
  bothAcceptGenders,
  buildPairKey,
  computeCompatibility,
  computeWeight,
  detectPreset,
  getCardsUnlockedAt,
  getDateKey,
  getMilestoneProgress,
  getNextMilestone,
  getZodiac,
  hobbyCompatibility,
  mbtiCompatibility,
  meetsRequirements,
  personalityCompatibility,
  pickWeighted,
  zodiacCompatibility,
  type CompatibilityProfile,
  type MatchCriteria,
} from '@meet/shared';
import { ApiException } from '../../src/common/errors';
import { getDayRangeUtc } from '../../src/common/date';
import { decodeCursor, encodeCursor, buildCursorWhere } from '../../src/common/cursor';
import { detectFileType, detectForPurpose } from '../../src/common/file-type';
import { applySoftExclusion, recentTargetIds } from '../../src/modules/matching/matching.logic';
import { assertNoSensitive, containsSensitiveWord, findSensitiveWord, loadSensitiveWords, normalizeForSensitive } from '../../src/common/sensitive-words';
import { isExistingUploadUrl, parseUploadUrl } from '../../src/common/upload-url';
import { parseCsvRecords } from '../../src/modules/admin/csv';
import { fakeImageBuffer, gifBuffer, jpegBuffer, mp4Buffer, pngBuffer, webmBuffer, webpBuffer, writeUpload } from '../helpers/fixtures';

describe('共享领域：星座与兼容度', () => {
  it('星座日期边界与 12 星座枚举', () => {
    expect(getZodiac('2004-03-20')).toBe('PISCES');
    expect(getZodiac('2004-03-21')).toBe('ARIES');
    expect(getZodiac('2004-04-19')).toBe('ARIES');
    expect(getZodiac('2004-04-20')).toBe('TAURUS');
    expect(getZodiac('2004-05-20')).toBe('TAURUS');
    expect(getZodiac('2004-05-21')).toBe('GEMINI');
    expect(getZodiac('2004-06-21')).toBe('GEMINI');
    expect(getZodiac('2004-06-22')).toBe('CANCER');
    expect(getZodiac('2004-07-22')).toBe('CANCER');
    expect(getZodiac('2004-07-23')).toBe('LEO');
    expect(getZodiac('2004-08-22')).toBe('LEO');
    expect(getZodiac('2004-08-23')).toBe('VIRGO');
    expect(getZodiac('2004-09-22')).toBe('VIRGO');
    expect(getZodiac('2004-09-23')).toBe('LIBRA');
    expect(getZodiac('2004-10-23')).toBe('LIBRA');
    expect(getZodiac('2004-10-24')).toBe('SCORPIO');
    expect(getZodiac('2004-11-22')).toBe('SCORPIO');
    expect(getZodiac('2004-11-23')).toBe('SAGITTARIUS');
    expect(getZodiac('2004-12-21')).toBe('SAGITTARIUS');
    expect(getZodiac('2004-12-22')).toBe('CAPRICORN');
    expect(getZodiac('2004-01-19')).toBe('CAPRICORN');
    expect(getZodiac('2004-01-20')).toBe('AQUARIUS');
    expect(getZodiac('2004-02-18')).toBe('AQUARIUS');
    expect(getZodiac('2004-02-19')).toBe('PISCES');
    expect(getZodiac('2004-12-31')).toBe('CAPRICORN');
    expect(() => getZodiac('2003-02-30')).toThrow();
    expect(() => getZodiac('2004/03/21')).toThrow();
    expect(() => getZodiac('1899-03-21')).toThrow();
  });

  it('星座兼容：同元素 85、相生 100、其他 40', () => {
    expect(zodiacCompatibility('ARIES', 'ARIES')).toBe(85);
    expect(zodiacCompatibility('ARIES', 'LEO')).toBe(85);
    expect(zodiacCompatibility('ARIES', 'GEMINI')).toBe(100); // 火↔风
    expect(zodiacCompatibility('GEMINI', 'ARIES')).toBe(100);
    expect(zodiacCompatibility('TAURUS', 'CANCER')).toBe(100); // 土↔水
    expect(zodiacCompatibility('CANCER', 'VIRGO')).toBe(100);
    expect(zodiacCompatibility('ARIES', 'TAURUS')).toBe(40);
    expect(zodiacCompatibility('ARIES', 'CANCER')).toBe(40);
    expect(zodiacCompatibility('GEMINI', 'TAURUS')).toBe(40);
    expect(zodiacCompatibility('GEMINI', 'CANCER')).toBe(40);
  });

  it('MBTI 四维规则：E/I 反、S/N 同、T/F 反、J/P 同', () => {
    expect(mbtiCompatibility('INFP', 'ENTP')).toEqual({ score: 100, matchedDims: 4 });
    expect(mbtiCompatibility('INFP', 'INFP')).toEqual({ score: 50, matchedDims: 2 });
    expect(mbtiCompatibility('INFP', 'ENFJ')).toEqual({ score: 50, matchedDims: 2 });
    // INTJ vs ESFP：仅 E/I 与 T/F 满足（S/N 不同、J/P 不同）=> 2 维 50 分
    expect(mbtiCompatibility('INTJ', 'ESFP')).toEqual({ score: 50, matchedDims: 2 });
    expect(mbtiCompatibility('ISTJ', 'ISTJ').score).toBe(50);
    // ISTJ vs ESTJ：E/I 反、S/N 同、J/P 同 => 3 维 75 分
    expect(mbtiCompatibility('ISTJ', 'ESTJ')).toEqual({ score: 75, matchedDims: 3 });
  });

  it('性格兼容：共同 + 互补去重与得分', () => {
    // 无信号 -> 0
    expect(personalityCompatibility(['慢热', '安静'], ['理性', '幽默']).score).toBe(0);
    // 共同 2 个，minLen 2 -> 60 + 40 = 100
    const shared = personalityCompatibility(['慢热', '安静', '理性'], ['慢热', '安静']);
    expect(shared.shared).toEqual(['慢热', '安静']);
    expect(shared.complementaryPairs).toEqual([]);
    expect(shared.score).toBe(100);
    // 互补对：慢热↔外向（双向只计一次）
    const comp = personalityCompatibility(['慢热', '安静'], ['外向', '热情']);
    expect(comp.complementaryPairs).toEqual([{ mine: '慢热', theirs: '外向' }, { mine: '安静', theirs: '热情' }]);
    expect(comp.score).toBe(100);
    // 双方同时含互补两端的同一对只计 1 次
    const both = personalityCompatibility(['慢热', '外向', '安静'], ['慢热', '外向']);
    expect(both.shared).toEqual(['慢热', '外向']);
    expect(both.complementaryPairs).toHaveLength(1);
    // s=1, minLen=1 -> 100；s=1, minLen=4 -> 60 + round(40*0.25)=70
    expect(personalityCompatibility(['慢热'], ['外向']).score).toBe(100);
    expect(personalityCompatibility(['慢热', '安静', '理性', '认真'], ['外向', '幽默', '随性', '体贴']).score).toBe(70);
  });

  it('爱好兼容与同频指数加权', () => {
    expect(hobbyCompatibility(['音乐', '电影'], ['音乐', '阅读', '咖啡']).score).toBe(80);
    expect(hobbyCompatibility(['音乐'], ['阅读']).score).toBe(0);
    expect(hobbyCompatibility(['音乐', '电影'], ['音乐', '电影']).score).toBe(100);
    // 共同 1 个，minLen=5：60 + round(40 * 1/5) = 68
    expect(hobbyCompatibility(['音乐', '电影', '阅读', '摄影', '绘画'], ['音乐', '跑步', '健身', '篮球', '羽毛球', '乒乓球', '滑板', '舞蹈']).score).toBe(68);

    const viewer: CompatibilityProfile = {
      mbti: 'INFP',
      zodiac: 'ARIES',
      personalityTags: ['慢热', '安静'],
      hobbies: ['音乐', '电影'],
    };
    const candidate: CompatibilityProfile = {
      mbti: 'ENTP',
      zodiac: 'LEO',
      personalityTags: ['外向', '热情'],
      hobbies: ['音乐', '电影'],
    };
    const breakdown = computeCompatibility(viewer, candidate);
    expect(breakdown.dimensions).toEqual({ mbti: 100, zodiac: 85, personality: 100, hobby: 100 });
    // round(0.30*100 + 0.15*85 + 0.25*100 + 0.30*100) = round(97.75) = 98
    expect(breakdown.total).toBe(98);
    expect(breakdown.highlights.sharedHobbies).toEqual(['音乐', '电影']);
    expect(breakdown.highlights.complementaryPairs).toEqual([
      { mine: '慢热', theirs: '外向' },
      { mine: '安静', theirs: '热情' },
    ]);
  });

  it('必须门槛与权重公式', () => {
    const criteria: MatchCriteria = { mbti: 'REQUIRE', zodiac: 'REQUIRE', personality: 'REQUIRE', hobby: 'REQUIRE' };
    const pass = { dimensions: { mbti: 75, zodiac: 85, personality: 60, hobby: 60 } };
    const failMbti = { dimensions: { mbti: 50, zodiac: 100, personality: 100, hobby: 100 } };
    const failZodiac = { dimensions: { mbti: 100, zodiac: 40, personality: 100, hobby: 100 } };
    const failPersonality = { dimensions: { mbti: 100, zodiac: 100, personality: 0, hobby: 100 } };
    const failHobby = { dimensions: { mbti: 100, zodiac: 100, personality: 100, hobby: 0 } };
    expect(meetsRequirements(criteria, pass)).toBe(true);
    expect(meetsRequirements(criteria, failMbti)).toBe(false);
    expect(meetsRequirements(criteria, failZodiac)).toBe(false);
    expect(meetsRequirements(criteria, failPersonality)).toBe(false);
    expect(meetsRequirements(criteria, failHobby)).toBe(false);
    // 单项非 REQUIRE 时对应维度不拦截
    expect(meetsRequirements({ ...criteria, mbti: 'PREFER' }, failMbti)).toBe(true);

    // 权重：1 + 2 * Σ(PREFER 维度得分 / 100)
    const easy: MatchCriteria = { mbti: 'PREFER', zodiac: 'PREFER', personality: 'PREFER', hobby: 'PREFER' };
    expect(computeWeight(easy, { dimensions: { mbti: 100, zodiac: 85, personality: 100, hobby: 100 } })).toBeCloseTo(1 + 2 * (1 + 0.85 + 1 + 1), 10);
    expect(computeWeight({ ...easy, mbti: 'REQUIRE', zodiac: 'IGNORE', personality: 'IGNORE', hobby: 'IGNORE' }, { dimensions: { mbti: 100, zodiac: 100, personality: 100, hobby: 100 } })).toBe(1);
    expect(computeWeight({ mbti: 'IGNORE', zodiac: 'PREFER', personality: 'IGNORE', hobby: 'IGNORE' }, { dimensions: { mbti: 0, zodiac: 40, personality: 0, hobby: 0 } })).toBeCloseTo(1.8, 10);
  });

  it('预设与性别偏好', () => {
    expect(applyPreset('perfect')).toEqual({ mbti: 'REQUIRE', zodiac: 'REQUIRE', personality: 'REQUIRE', hobby: 'REQUIRE' });
    expect(applyPreset('easy')).toEqual({ mbti: 'PREFER', zodiac: 'PREFER', personality: 'PREFER', hobby: 'PREFER' });
    expect(applyPreset('random')).toEqual({ mbti: 'IGNORE', zodiac: 'IGNORE', personality: 'IGNORE', hobby: 'IGNORE' });
    expect(detectPreset(applyPreset('perfect'))).toBe('perfect');
    expect(detectPreset(applyPreset('easy'))).toBe('easy');
    expect(detectPreset({ mbti: 'REQUIRE', zodiac: 'PREFER', personality: 'IGNORE', hobby: 'PREFER' })).toBeNull();

    expect(acceptsGender('ANY', 'MALE', 'MALE')).toBe(true);
    expect(acceptsGender('SAME', 'FEMALE', 'FEMALE')).toBe(true);
    expect(acceptsGender('SAME', 'FEMALE', 'MALE')).toBe(false);
    expect(acceptsGender('OPPOSITE', 'FEMALE', 'MALE')).toBe(true);
    expect(acceptsGender('OPPOSITE', 'MALE', 'MALE')).toBe(false);
    // 双向：A 想找异性、B 只想找同性 -> 即使 A 接受 B，B 不接受 A
    expect(bothAcceptGenders({ gender: 'MALE', preferredGender: 'OPPOSITE' }, { gender: 'FEMALE', preferredGender: 'SAME' })).toBe(false);
    expect(bothAcceptGenders({ gender: 'MALE', preferredGender: 'OPPOSITE' }, { gender: 'FEMALE', preferredGender: 'OPPOSITE' })).toBe(true);
    expect(bothAcceptGenders({ gender: 'MALE', preferredGender: 'SAME' }, { gender: 'MALE', preferredGender: 'ANY' })).toBe(true);
  });
});

describe('加权随机 pickWeighted（注入固定 RNG）', () => {
  const items = [
    { item: 'A', weight: 1 },
    { item: 'B', weight: 3 },
  ];
  it('边界：rng=0 取第一个、rng 接近 1 取最后一个', () => {
    expect(pickWeighted(items, () => 0)).toBe('A');
    expect(pickWeighted(items, () => 0.249999)).toBe('A');
    expect(pickWeighted(items, () => 0.25)).toBe('B');
    expect(pickWeighted(items, () => 0.999999)).toBe('B');
    expect(pickWeighted(items, () => 1)).toBe('B'); // 边界安全：落在末尾回退最后一个
  });
  it('零权重被跳过、单候选、总权重边界', () => {
    expect(pickWeighted([{ item: 'X', weight: 0 }, { item: 'Y', weight: 2 }, { item: 'Z', weight: 0 }], () => 0.99)).toBe('Y');
    expect(pickWeighted([{ item: 'only', weight: 0.001 }], () => 0.5)).toBe('only');
    expect(pickWeighted([{ item: 'p', weight: 2 }, { item: 'q', weight: 2 }], () => 0.5)).toBe('q');
    expect(pickWeighted([{ item: 'p', weight: 2 }, { item: 'q', weight: 2 }], () => 0.499999)).toBe('p');
    expect(() => pickWeighted([], () => 0)).toThrow();
    expect(() => pickWeighted([{ item: 'zero', weight: 0 }], () => 0)).toThrow();
  });
  it('固定序列分布可预测', () => {
    const seq = [0.0, 0.5, 0.99, 0.3];
    let index = 0;
    const rng = (): number => seq[index++ % seq.length];
    const weights = [
      { item: 'A', weight: 1 },
      { item: 'B', weight: 1 },
      { item: 'C', weight: 2 },
    ];
    // total=4，区间 A:[0,1) B:[1,2) C:[2,4)：0->A；0.5*4=2->C；0.99*4=3.96->C；0.3*4=1.2->B
    expect(pickWeighted(weights, rng)).toBe('A');
    expect(pickWeighted(weights, rng)).toBe('C');
    expect(pickWeighted(weights, rng)).toBe('C');
    expect(pickWeighted(weights, rng)).toBe('B');
  });
});

describe('软排除与最近抽取', () => {
  const hardPool = [1, 2, 3, 4].map((id) => ({ id }));
  it('优先排除集合内候选，保持原顺序', () => {
    const result = applySoftExclusion(hardPool, new Set([2, 3]), (entry) => entry.id);
    expect(result.pool.map((entry) => entry.id)).toEqual([1, 4]);
    expect(result.usedFallback).toBe(false);
  });
  it('全部被排除时回退到完整硬条件池', () => {
    const result = applySoftExclusion(hardPool, new Set([1, 2, 3, 4]), (entry) => entry.id);
    expect(result.pool.map((entry) => entry.id)).toEqual([1, 2, 3, 4]);
    expect(result.usedFallback).toBe(true);
  });
  it('最近 5 次按 createdAt+id 倒序取前 5 条并去重 targetId', () => {
    const draws = [
      { id: 1, targetId: 10, createdAt: new Date('2026-12-20T10:00:00Z') },
      { id: 2, targetId: 11, createdAt: new Date('2026-12-21T10:00:00Z') },
      { id: 3, targetId: 12, createdAt: new Date('2026-12-21T10:00:00Z') },
      { id: 4, targetId: 10, createdAt: new Date('2026-12-22T10:00:00Z') },
      { id: 5, targetId: 13, createdAt: new Date('2026-12-23T10:00:00Z') },
      { id: 6, targetId: 14, createdAt: new Date('2026-12-24T10:00:00Z') },
    ];
    // 最近 5 条：id 6,5,4,3,2 -> targetId [14,13,10,12,11]；id=1 不在最近 5 条内
    expect(recentTargetIds(draws, 5)).toEqual([14, 13, 10, 12, 11]);
    // 同 createdAt 时按 id 倒序
    expect(recentTargetIds(draws, 2)).toEqual([14, 13]);
    // 去重：仅取最近 2 条（id 6,5）不重复
    const dupDraws = [
      { id: 1, targetId: 7, createdAt: new Date('2026-12-20T10:00:00Z') },
      { id: 2, targetId: 7, createdAt: new Date('2026-12-21T10:00:00Z') },
    ];
    expect(recentTargetIds(dupDraws, 5)).toEqual([7]);
  });
});

describe('日期键与跨日边界（Asia/Shanghai）', () => {
  it('23:59 与 00:01 归属不同打卡日', () => {
    const beforeMidnight = new Date('2026-12-24T15:59:00Z'); // 上海 12-24 23:59
    const afterMidnight = new Date('2026-12-24T16:01:00Z'); // 上海 12-25 00:01
    expect(getDateKey(beforeMidnight)).toBe('2026-12-24');
    expect(getDateKey(afterMidnight)).toBe('2026-12-25');
    expect(getDateKey(new Date('2026-12-24T15:59:59Z'))).toBe('2026-12-24');
    expect(getDateKey(new Date('2026-12-24T16:00:00Z'))).toBe('2026-12-25');
  });
  it('getDayRangeUtc 给出当天 [start,end) UTC 区间', () => {
    const rangeBefore = getDayRangeUtc(new Date('2026-12-24T15:59:00Z'), 'Asia/Shanghai');
    expect(rangeBefore.dateKey).toBe('2026-12-24');
    expect(rangeBefore.start.toISOString()).toBe('2026-12-23T16:00:00.000Z');
    expect(rangeBefore.end.toISOString()).toBe('2026-12-24T16:00:00.000Z');
    const rangeAfter = getDayRangeUtc(new Date('2026-12-24T16:01:00Z'), 'Asia/Shanghai');
    expect(rangeAfter.dateKey).toBe('2026-12-25');
    expect(rangeAfter.start.toISOString()).toBe('2026-12-24T16:00:00.000Z');
    expect(rangeAfter.end.toISOString()).toBe('2026-12-25T16:00:00.000Z');
    // 边界消息归属：15:59:59 落在 12-24，16:00:00 落在 12-25
    const msgBefore = new Date('2026-12-24T15:59:59Z');
    const msgAfter = new Date('2026-12-24T16:00:00Z');
    expect(msgBefore >= rangeBefore.start && msgBefore < rangeBefore.end).toBe(true);
    expect(msgAfter >= rangeBefore.start && msgAfter < rangeBefore.end).toBe(false);
    expect(msgAfter >= rangeAfter.start && msgAfter < rangeAfter.end).toBe(true);
    // 自定义时区（UTC）也正确
    const utcRange = getDayRangeUtc(new Date('2026-12-24T23:59:00Z'), 'UTC');
    expect(utcRange.dateKey).toBe('2026-12-24');
    expect(utcRange.start.toISOString()).toBe('2026-12-24T00:00:00.000Z');
    expect(utcRange.end.toISOString()).toBe('2026-12-25T00:00:00.000Z');
  });
});

describe('成就门槛与下一里程碑', () => {
  it('3/7/15/30 累计门槛', () => {
    expect(getCardsUnlockedAt(0).map((card) => card.threshold)).toEqual([]);
    expect(getCardsUnlockedAt(2).map((card) => card.threshold)).toEqual([]);
    expect(getCardsUnlockedAt(3).map((card) => card.threshold)).toEqual([3]);
    expect(getCardsUnlockedAt(7).map((card) => card.threshold)).toEqual([3, 7]);
    expect(getCardsUnlockedAt(14).map((card) => card.threshold)).toEqual([3, 7]);
    expect(getCardsUnlockedAt(15).map((card) => card.threshold)).toEqual([3, 7, 15]);
    expect(getCardsUnlockedAt(30).map((card) => card.threshold)).toEqual([3, 7, 15, 30]);
    expect(getCardsUnlockedAt(99)).toHaveLength(4);
    expect(getNextMilestone(0)?.threshold).toBe(3);
    expect(getNextMilestone(2)?.threshold).toBe(3);
    expect(getNextMilestone(3)?.threshold).toBe(7);
    expect(getNextMilestone(7)?.threshold).toBe(15);
    expect(getNextMilestone(15)?.threshold).toBe(30);
    expect(getNextMilestone(30)).toBeNull();
    expect(getNextMilestone(31)).toBeNull();
    expect(getMilestoneProgress(0)).toEqual({ milestone: 3, title: '同频初遇', remaining: 3 });
    expect(getMilestoneProgress(2)).toEqual({ milestone: 3, title: '同频初遇', remaining: 1 });
    expect(getMilestoneProgress(3)).toEqual({ milestone: 7, title: '默契冒泡', remaining: 4 });
    expect(getMilestoneProgress(7)).toEqual({ milestone: 15, title: '心动气泡', remaining: 8 });
    expect(getMilestoneProgress(29)).toEqual({ milestone: 30, title: '长伴星球', remaining: 1 });
    expect(getMilestoneProgress(30)).toBeNull();
    // 累计不连续也不清零：计数只由传入 total 决定
    expect(getMilestoneProgress(3)).not.toBeNull();
  });
  it('pairKey 与累积规则', () => {
    expect(buildPairKey(9, 3)).toBe('3:9');
    expect(buildPairKey(3, 9)).toBe('3:9');
    expect(buildPairKey(5, 5)).toBe('5:5');
  });
});

describe('敏感词归一化与命中', () => {
  it('词表包含主要违规词类别', () => {
    const words = loadSensitiveWords();
    expect(words).toEqual(expect.arrayContaining(['赌博', '代考', '色情', '诈骗', '毒品']));
  });
  it('NFKC、大小写、空白与常见分隔符归一化', () => {
    expect(normalizeForSensitive('赌 博')).toBe('赌博');
    expect(normalizeForSensitive('代-考')).toBe('代考');
    expect(normalizeForSensitive('代_考')).toBe('代考');
    expect(normalizeForSensitive('赌.博')).toBe('赌博');
    expect(normalizeForSensitive('赌  · 博')).toBe('赌博');
    expect(normalizeForSensitive('ＡＢＣ')).toBe('abc');
    expect(findSensitiveWord('今天来赌 博吧')).toBe('赌博');
    expect(findSensitiveWord('这里可以代-考哦')).toBe('代考');
    expect(findSensitiveWord('有没有人做兼职 刷 单')).toBe('刷单');
    expect(findSensitiveWord('这是诈骗信息')).toBe('诈骗');
    expect(containsSensitiveWord('色情内容')).toBe(true);
    expect(containsSensitiveWord('毒品交易')).toBe(true);
    // 未命中
    expect(containsSensitiveWord('今天天气真好，一起去图书馆吧')).toBe(false);
    expect(containsSensitiveWord('考试周加油，认真复习')).toBe(false);
    expect(containsSensitiveWord('')).toBe(false);
  });
  it('命中抛 400 SENSITIVE_CONTENT 且 details.field 指明字段', () => {
    expect(() => assertNoSensitive('正常内容', 'bio')).not.toThrow();
    try {
      assertNoSensitive('这里可以代考', 'nickname');
      throw new Error('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiException);
      const apiError = error as ApiException;
      expect(apiError.getStatus()).toBe(400);
      const body = apiError.getResponse() as { code: string; message: string; details?: { field?: string } };
      expect(body.code).toBe('SENSITIVE_CONTENT');
      expect(body.message).toContain('不适合发布');
      expect(body.details?.field).toBe('nickname');
    }
  });
});

describe('文件头识别（不信任扩展名）', () => {
  it('识别 JPEG/PNG/WebP/GIF/MP4/WebM 与伪造内容', () => {
    expect(detectFileType(jpegBuffer())).toEqual({ kind: 'IMAGE', type: 'JPEG', ext: 'jpg' });
    expect(detectFileType(pngBuffer())).toEqual({ kind: 'IMAGE', type: 'PNG', ext: 'png' });
    expect(detectFileType(webpBuffer())).toEqual({ kind: 'IMAGE', type: 'WEBP', ext: 'webp' });
    expect(detectFileType(gifBuffer())).toEqual({ kind: 'IMAGE', type: 'GIF', ext: 'gif' });
    expect(detectFileType(mp4Buffer())).toEqual({ kind: 'VIDEO', type: 'MP4', ext: 'mp4' });
    expect(detectFileType(webmBuffer())).toEqual({ kind: 'VIDEO', type: 'WEBM', ext: 'webm' });
    expect(detectFileType(fakeImageBuffer())).toBeNull();
    expect(detectFileType(Buffer.from(''))).toBeNull();
    expect(detectFileType(Buffer.from([0xff, 0xd8]))).toBeNull();
    // MP4 仅当 ftyp 位于偏移 4
    expect(detectFileType(Buffer.from('ftypisom00000000', 'ascii'))).toBeNull();
    // EBML 头但不是 webm doctype
    expect(detectFileType(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from('matroska', 'ascii')]))).toBeNull();
  });
  it('按用途校验类型', () => {
    expect(detectForPurpose(jpegBuffer(), 'avatar')?.type).toBe('JPEG');
    expect(detectForPurpose(pngBuffer(), 'avatar')?.type).toBe('PNG');
    expect(detectForPurpose(webpBuffer(), 'avatar')?.type).toBe('WEBP');
    expect(detectForPurpose(gifBuffer(), 'avatar')).toBeNull();
    expect(detectForPurpose(mp4Buffer(), 'avatar')).toBeNull();
    expect(detectForPurpose(gifBuffer(), 'post-image')?.type).toBe('GIF');
    expect(detectForPurpose(mp4Buffer(), 'post-image')).toBeNull();
    expect(detectForPurpose(mp4Buffer(), 'post-video')?.kind).toBe('VIDEO');
    expect(detectForPurpose(webmBuffer(), 'post-video')?.type).toBe('WEBM');
    expect(detectForPurpose(mp4Buffer(), 'post-video')).not.toBeNull();
    expect(detectForPurpose(pngBuffer(), 'post-video')).toBeNull();
    expect(detectForPurpose(gifBuffer(), 'chat-image')?.type).toBe('GIF');
    expect(detectForPurpose(mp4Buffer(), 'chat-image')).toBeNull();
  });
});

describe('媒体 URL 校验与游标', () => {
  let dir: string;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'meet-upload-url-'));
    writeUpload(dir, 'post-image', 'seed-post-01.jpg', jpegBuffer());
    writeUpload(dir, 'post-image', 'abc-123.png', pngBuffer());
    writeUpload(dir, 'avatar', 'avatar-ok.png', pngBuffer());
  });
  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
  it('URL 规则：用途前缀、文件名与扩展名', () => {
    expect(parseUploadUrl('/uploads/post-image/seed-post-01.jpg')).toEqual({
      purpose: 'post-image',
      basename: 'seed-post-01',
      ext: 'jpg',
      fileName: 'seed-post-01.jpg',
    });
    expect(parseUploadUrl('/uploads/post-image/abc-123.png')?.purpose).toBe('post-image');
    // 非法：路径穿越、大写、非法扩展名、用途与扩展不符、外链
    expect(parseUploadUrl('/uploads/post-image/../avatar/x.png')).toBeNull();
    expect(parseUploadUrl('/uploads/post-image/Sub/x.png')).toBeNull();
    expect(parseUploadUrl('/uploads/post-image/UPPER.png')).toBeNull();
    expect(parseUploadUrl('/uploads/post-image/x.svg')).toBeNull();
    expect(parseUploadUrl('/uploads/post-image/x.html')).toBeNull();
    expect(parseUploadUrl('/uploads/avatar/x.mp4')).toBeNull();
    expect(parseUploadUrl('/uploads/other/x.png')).toBeNull();
    expect(parseUploadUrl('https://evil.example/a.png')).toBeNull();
    expect(parseUploadUrl('/uploads/post-image/x.png?x=1')).toBeNull();
    expect(parseUploadUrl('')).toBeNull();
  });
  it('文件存在且用途匹配', () => {
    expect(isExistingUploadUrl('/uploads/post-image/seed-post-01.jpg', 'post-image', dir)).toBe(true);
    expect(isExistingUploadUrl('/uploads/post-image/abc-123.png', 'post-image', dir)).toBe(true);
    expect(isExistingUploadUrl('/uploads/avatar/avatar-ok.png', 'avatar', dir)).toBe(true);
    // 用途不匹配
    expect(isExistingUploadUrl('/uploads/avatar/avatar-ok.png', 'post-image', dir)).toBe(false);
    // 不存在
    expect(isExistingUploadUrl('/uploads/post-image/missing.png', 'post-image', dir)).toBe(false);
    expect(isExistingUploadUrl('/uploads/post-image/seed-post-01.jpg', 'post-image', path.join(dir, 'nope'))).toBe(false);
  });
  it('游标编解码与非法游标', () => {
    const createdAt = new Date('2026-12-24T10:00:00.000Z');
    const encoded = encodeCursor(createdAt, 42);
    const decoded = decodeCursor(encoded);
    expect(decoded.id).toBe(42);
    expect(decoded.createdAt.toISOString()).toBe(createdAt.toISOString());
    expect(buildCursorWhere(decoded)).toEqual({
      OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: 42 } }],
    });
    for (const bad of ['', 'not-a-cursor', Buffer.from('{"id":1}', 'utf8').toString('base64url'), Buffer.from('{"createdAt":"nope","id":1}', 'utf8').toString('base64url'), Buffer.from('{"createdAt":"2026-12-24T10:00:00.000Z","id":1.5}', 'utf8').toString('base64url'), 123, null]) {
      let threw = false;
      try {
        decodeCursor(bad);
      } catch (error) {
        threw = true;
        expect(error).toBeInstanceOf(ApiException);
        expect((error as ApiException).getStatus()).toBe(400);
      }
      expect(threw).toBe(true);
    }
  });
});

describe('CSV 解析（管理端白名单导入）', () => {
  it('可选表头、空行、引号包裹、转义与行号', () => {
    const csv = '\ufeffschoolCode,studentNo,note\r\nQH,20269001,第一行\r\n\r\nLJ,20269002,"备注,带逗号"\r\nXY,20269003,"带""引号""的备注"\r\n';
    const records = parseCsvRecords(csv);
    expect(records).toEqual([
      { line: 1, fields: ['schoolCode', 'studentNo', 'note'] },
      { line: 2, fields: ['QH', '20269001', '第一行'] },
      { line: 4, fields: ['LJ', '20269002', '备注,带逗号'] },
      { line: 5, fields: ['XY', '20269003', '带"引号"的备注'] },
    ]);
  });
  it('无表头、末尾换行、空备注与引号内换行', () => {
    const records = parseCsvRecords('QH,20269001\nLJ,20269002,"多行\n备注"\nXY,20269003,');
    expect(records).toHaveLength(3);
    expect(records[0]).toEqual({ line: 1, fields: ['QH', '20269001'] });
    expect(records[1]).toEqual({ line: 2, fields: ['LJ', '20269002', '多行\n备注'] });
    expect(records[2]).toEqual({ line: 4, fields: ['XY', '20269003', ''] });
    expect(parseCsvRecords('')).toEqual([]);
    expect(parseCsvRecords('\n\n  \n')).toEqual([]);
  });
});
