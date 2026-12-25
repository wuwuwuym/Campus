import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { applyPreset } from '@meet/shared';
import type { MatchCriteria, MatchDrawView } from '@meet/shared';
import MatchResultCard from '@/components/match/MatchResultCard.vue';

function draw(over: Partial<MatchDrawView['target']> = {}, criteria: MatchCriteria = applyPreset('easy')): MatchDrawView {
  const target = {
    id: 2,
    nickname: '陈一诺',
    avatarUrl: null,
    school: { id: 2, name: '临江大学' },
    gender: 'FEMALE' as const,
    zodiac: 'PISCES' as const,
    mbti: 'ENFP' as const,
    personalityTags: ['外向', '热情'] as ('外向' | '热情')[],
    hobbies: ['音乐', '电影', '咖啡'] as ('音乐' | '电影' | '咖啡')[],
    bio: '喜欢在傍晚散步，也喜欢在图书馆靠窗的位置。',
    major: '外国语学院',
    grade: 'SOPHOMORE' as const,
    joinedAt: '2026-09-01T06:00:00.000Z',
    stats: { followingCount: 3, followerCount: 4, mutualCount: 1 },
    relationship: { isSelf: false, isFollowing: false, isFollowedBy: false, isMutual: false },
    ...over,
  };
  return {
    id: 7,
    createdAt: '2026-12-25T10:00:00.000Z',
    criteria,
    compatibility: {
      total: 82,
      dimensions: { mbti: 75, zodiac: 100, personality: 70, hobby: 80 },
      highlights: {
        sharedHobbies: ['音乐', '咖啡'],
        sharedPersonalityTags: ['外向'],
        complementaryPairs: [{ mine: '慢热', theirs: '外向' }],
      },
    },
    target,
  };
}

const criteria = (over: Partial<MatchCriteria> = {}): MatchCriteria => ({ ...applyPreset('easy'), ...over });

describe('MatchResultCard 扭蛋结果卡', () => {
  it('展示对象公开资料、同频指数、四维明细与共同 / 互补高亮', () => {
    const wrapper = mount(MatchResultCard, {
      props: { draw: draw(), criteria: criteria(), reducedMotion: true },
    });
    const text = wrapper.text();
    expect(text).toContain('陈一诺');
    expect(text).toContain('临江大学');
    expect(text).toContain('ENFP · 竞选者');
    expect(text).toContain('双鱼座');
    expect(text).toContain('女生');
    expect(text).toContain('喜欢在傍晚散步');
    expect(text).toContain('性格标签');
    expect(text).toContain('外向');
    expect(text).toContain('爱好');
    expect(text).toContain('音乐');
    // 同频指数与评级
    expect(wrapper.get('.score-ring').attributes('aria-label')).toContain('同频指数 82 分');
    expect(wrapper.get('.score-ring__num').text()).toBe('82');
    expect(wrapper.get('.score-ring__badge').text()).toBe('很合拍');
    // 四维明细
    const dims = wrapper.findAll('.dim-row');
    expect(dims).toHaveLength(4);
    expect(dims[0].text()).toContain('MBTI');
    expect(dims[0].text()).toContain('75');
    expect(dims[0].text()).toContain('3/4 维同频互补');
    expect(dims[1].text()).toContain('星座');
    expect(dims[1].text()).toContain('100');
    expect(dims[1].text()).toContain('相生元素');
    expect(dims[2].text()).toContain('性格');
    expect(dims[2].text()).toContain('共同标签 1 个 + 互补标签 1 对');
    expect(dims[3].text()).toContain('爱好');
    expect(dims[3].text()).toContain('共同爱好 2 个');
    // 高亮
    expect(wrapper.text()).toContain('共同爱好');
    expect(wrapper.text()).toContain('共同性格标签');
    expect(wrapper.text()).toContain('互补标签对');
    const pair = wrapper.get('.pair-chip');
    expect(pair.get('.pair-chip__mine').text()).toBe('慢热');
    expect(pair.get('.pair-chip__theirs').text()).toBe('外向');
  });

  it('本次条件按传入快照展示（与 draw.criteria 不同也以快照为准）', () => {
    const custom = criteria({ mbti: 'REQUIRE', hobby: 'IGNORE' });
    const wrapper = mount(MatchResultCard, {
      props: { draw: draw({}, applyPreset('easy')), criteria: custom, reducedMotion: true },
    });
    const chipTexts = wrapper.findAll('.result-section--criteria .pill').map((pill) => pill.text());
    expect(chipTexts).toEqual(['MBTI · 必须', '星座 · 优先', '性格 · 优先', '爱好 · 不限']);
    expect(wrapper.text()).toContain('按本次请求的条件快照展示');
  });

  it('未关注：主按钮「关注 TA」emit follow；已关注：展示已关注状态，无关注按钮；被关注时显示「回关 TA」', async () => {
    const wrapper = mount(MatchResultCard, {
      props: { draw: draw(), criteria: criteria(), reducedMotion: true },
    });
    const followBtn = wrapper.findAll('.result-actions button').find((btn) => btn.text().includes('关注 TA'));
    expect(followBtn).toBeTruthy();
    expect(wrapper.text()).toContain('关注不会通知对方');
    await followBtn!.trigger('click');
    expect(wrapper.emitted('follow')?.[0]).toEqual([2]);
    expect(wrapper.text()).not.toContain('发消息');

    const followed = mount(MatchResultCard, {
      props: {
        draw: draw({ relationship: { isSelf: false, isFollowing: true, isFollowedBy: false, isMutual: false } }),
        criteria: criteria(),
        reducedMotion: true,
      },
    });
    expect(followed.text()).toContain('已关注');
    expect(followed.text()).toContain('等 TA 回关');
    expect(followed.findAll('.result-actions button').some((btn) => btn.text().includes('关注 TA'))).toBe(false);
    expect(followed.findAll('.result-actions button').some((btn) => btn.text().includes('发消息'))).toBe(false);

    const followedBack = mount(MatchResultCard, {
      props: {
        draw: draw({ relationship: { isSelf: false, isFollowing: false, isFollowedBy: true, isMutual: false } }),
        criteria: criteria(),
        reducedMotion: true,
      },
    });
    const backBtn = followedBack.findAll('.result-actions button').find((btn) => btn.text().includes('回关 TA'));
    expect(backBtn).toBeTruthy();
    await backBtn!.trigger('click');
    expect(followedBack.emitted('follow')?.[0]).toEqual([2]);
  });

  it('互关：显示发消息按钮并 emit chat，不显示关注按钮', async () => {
    const wrapper = mount(MatchResultCard, {
      props: {
        draw: draw({ relationship: { isSelf: false, isFollowing: true, isFollowedBy: true, isMutual: true } }),
        criteria: criteria(),
        reducedMotion: true,
      },
    });
    expect(wrapper.text()).toContain('你们已经互关啦');
    expect(wrapper.findAll('.result-actions button').some((btn) => btn.text().includes('关注 TA'))).toBe(false);
    const chatBtn = wrapper.findAll('.result-actions button').find((btn) => btn.text().includes('发消息'));
    expect(chatBtn).toBeTruthy();
    await chatBtn!.trigger('click');
    expect(wrapper.emitted('chat')?.[0]).toEqual([2]);
  });

  it('查看主页 / 再扭一次 / 关闭 均有可读操作并 emit', async () => {
    const wrapper = mount(MatchResultCard, {
      props: { draw: draw(), criteria: criteria(), reducedMotion: true },
    });
    const findBtn = (text: string) => wrapper.findAll('button').find((btn) => btn.text().includes(text));
    await findBtn('查看主页')!.trigger('click');
    await findBtn('再扭一次')!.trigger('click');
    const close = wrapper.get('.result-close');
    expect(close.attributes('aria-label')).toBe('关闭结果卡');
    await close.trigger('click');
    expect(wrapper.emitted('open-profile')?.[0]).toEqual([2]);
    expect(wrapper.emitted('again')).toHaveLength(1);
    expect(wrapper.emitted('close')).toHaveLength(1);
  });

  it('回看模式使用「回看这次遇见」文案；无高亮 / 无简介时给出兜底', () => {
    const emptyDraw = draw();
    emptyDraw.compatibility.highlights = { sharedHobbies: [], sharedPersonalityTags: [], complementaryPairs: [] };
    emptyDraw.target.bio = '';
    emptyDraw.target.personalityTags = [];
    emptyDraw.target.hobbies = [];
    const wrapper = mount(MatchResultCard, {
      props: { draw: emptyDraw, criteria: criteria(), mode: 'review', reducedMotion: true },
    });
    expect(wrapper.text()).toContain('回看这次遇见');
    expect(wrapper.text()).toContain('TA 还没有写简介');
    expect(wrapper.text()).toContain('这次没有重合或互补的标签');
    expect(wrapper.text()).toContain('粉丝 4');
    expect(wrapper.text()).toContain('搭子 1');
  });
});
