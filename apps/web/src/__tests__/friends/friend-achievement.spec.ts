import { describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import { mount } from '@vue/test-utils';
import type { AchievementCardView, CheckinFriendView, PublicProfile } from '@meet/shared';
import AchievementCard from '@/components/friends/AchievementCard.vue';
import FriendCard from '@/components/friends/FriendCard.vue';

const profile = (over: Partial<PublicProfile> = {}): PublicProfile => ({
  id: 2,
  nickname: '陈一诺',
  avatarUrl: null,
  school: { id: 2, name: '临江大学' },
  gender: 'FEMALE',
  zodiac: 'PISCES',
  mbti: 'ENFP',
  personalityTags: ['外向', '热情'],
  hobbies: ['音乐', '电影', '咖啡'],
  bio: '喜欢在傍晚散步。',
  major: '外国语学院',
  grade: 'SOPHOMORE',
  joinedAt: '2026-09-01T06:00:00.000Z',
  stats: { followingCount: 3, followerCount: 4, mutualCount: 1 },
  relationship: { isSelf: false, isFollowing: true, isFollowedBy: true, isMutual: true },
  ...over,
});

function achievement(over: Partial<AchievementCardView> = {}): AchievementCardView {
  return {
    key: 'first-meet',
    threshold: 3,
    title: '同频初遇',
    subtitle: '故事刚刚冒泡',
    description: '和 TA 累计打卡 3 次，第一次同频被认真记下。',
    accent: 'coral',
    unlocked: false,
    unlockedAt: null,
    partners: [],
    ...over,
  };
}

const PARTNERS = [
  { id: 2, nickname: '陈一诺', avatarUrl: null, pairKey: '1:2', unlockedAt: '2026-12-20T08:00:00.000Z' },
  { id: 3, nickname: '周予安', avatarUrl: null, pairKey: '1:3', unlockedAt: '2026-12-20T08:00:00.000Z' },
];

describe('AchievementCard 成就卡（锁定 / 解锁 / 伙伴 / 详情）', () => {
  it('未解锁：低饱和锁定样式、门槛与锁定提示，不显示伙伴与日期', () => {
    const wrapper = mount(AchievementCard, { props: { card: achievement() } });
    expect(wrapper.text()).toContain('同频初遇');
    expect(wrapper.text()).toContain('故事刚刚冒泡');
    expect(wrapper.text()).toContain('和 TA 累计打卡 3 次');
    expect(wrapper.text()).toContain('累计打卡 3 次');
    expect(wrapper.text()).toContain('未解锁');
    expect(wrapper.text()).toContain('累计打卡 3 次即可解锁');
    expect(wrapper.find('.ach-card__partners').exists()).toBe(false);
    expect(wrapper.find('.ach-card__locked-line').exists()).toBe(true);
    expect(wrapper.find('.ach-card').classes()).toContain('ach-card--locked');
    expect(wrapper.find('.ach-card--unlocked').exists()).toBe(false);
    // 未解锁不可点击（即使传 interactive 也不渲染为按钮、不 emit）
    const interactive = mount(AchievementCard, { props: { card: achievement({ unlocked: false }), interactive: true } });
    expect(interactive.find('button').exists()).toBe(false);
    expect(interactive.element.tagName).toBe('DIV');
    expect(interactive.find('.ach-wrap').exists()).toBe(true);
  });

  it('已解锁：暖色卡、已解锁徽章、伙伴头像/文案与解锁日期', () => {
    const card = achievement({ unlocked: true, unlockedAt: '2026-12-20T08:00:00.000Z', partners: PARTNERS });
    const wrapper = mount(AchievementCard, { props: { card, reducedMotion: true } });
    expect(wrapper.text()).toContain('已解锁');
    expect(wrapper.text()).not.toContain('未解锁');
    expect(wrapper.text()).toContain('陈一诺 等 2 位搭子');
    expect(wrapper.text()).toContain('2026-12-20 解锁');
    expect(wrapper.find('.ach-card__partners').exists()).toBe(true);
    expect(wrapper.findAll('.avatar-stack .avatar')).toHaveLength(2);
    expect(wrapper.find('.ach-card').classes()).toContain('ach-card--unlocked');
    expect(wrapper.find('.ach-card__locked-line').exists()).toBe(false);
  });

  it('已解锁 + interactive：渲染为按钮、可点击打开详情；无伙伴时给出兜底文案', () => {
    const card = achievement({ unlocked: true, unlockedAt: '2026-12-20T08:00:00.000Z', partners: [] });
    const wrapper = mount(AchievementCard, { props: { card, interactive: true, reducedMotion: true } });
    expect(wrapper.element.tagName).toBe('BUTTON');
    expect(wrapper.attributes('type')).toBe('button');
    expect(wrapper.attributes('aria-label')).toContain('查看成就「同频初遇」详情');
    expect(wrapper.text()).toContain('与搭子一起解锁');
    return wrapper.trigger('click').then(() => {
      expect(wrapper.emitted('open')?.[0]?.[0]).toEqual(card);
    });
  });

  it('已解锁非 interactive：不渲染按钮也不 emit；celebrate 带翻出动画类', async () => {
    const card = achievement({ unlocked: true, unlockedAt: '2026-12-20T08:00:00.000Z', partners: PARTNERS });
    const wrapper = mount(AchievementCard, { props: { card, interactive: false } });
    expect(wrapper.find('button').exists()).toBe(false);
    await wrapper.trigger('click');
    expect(wrapper.emitted('open')).toBeUndefined();
    const celebrate = mount(AchievementCard, { props: { card, celebrate: true, reducedMotion: true } });
    expect(celebrate.find('.ach-card').classes()).toContain('ach-card--celebrate');
  });

  it('不同 accent 与 key 均能渲染（4 张卡）', () => {
    const cards: AchievementCardView[] = [
      achievement({ key: 'first-meet', accent: 'coral', title: '同频初遇' }),
      achievement({ key: 'tacit-bubble', accent: 'mint', title: '默契冒泡', threshold: 7, subtitle: '聊着聊着就懂' }),
      achievement({ key: 'heartbeat-bubble', accent: 'butter', title: '心动气泡', threshold: 15, subtitle: '日常有了期待' }),
      achievement({ key: 'together-planet', accent: 'lilac', title: '长伴星球', threshold: 30, subtitle: '搭子变成长久陪伴' }),
    ];
    for (const card of cards) {
      const wrapper = mount(AchievementCard, { props: { card } });
      expect(wrapper.find('.ach-card').classes()).toContain('ach-card--' + card.accent);
      expect(wrapper.text()).toContain(card.title);
      expect(wrapper.text()).toContain('累计打卡 ' + card.threshold + ' 次');
    }
  });
});

function friend(over: Partial<CheckinFriendView> = {}): CheckinFriendView {
  return {
    user: profile(),
    mutualSince: '2026-12-20T08:00:00.000Z',
    today: { bothMessagedToday: false, checkedInToday: false, checkedInBy: null },
    totalCheckins: 2,
    nextMilestone: { milestone: 7, title: '默契冒泡', remaining: 5 },
    unlockedMilestones: [3],
    ...over,
  };
}

describe('FriendCard 搭子卡（进度 / 今日状态 / 登记 / 操作）', () => {
  it('渲染搭子资料、互关日期、累计进度与已解锁卡片贴纸；未互聊时打卡按钮禁用', () => {
    const card = friend();
    const wrapper = mount(FriendCard, { props: { card, myId: 1 } });
    expect(wrapper.text()).toContain('陈一诺');
    expect(wrapper.text()).toContain('临江大学');
    expect(wrapper.text()).toContain('ENFP');
    expect(wrapper.text()).toContain('双鱼座');
    expect(wrapper.text()).toContain('互关搭子');
    expect(wrapper.text()).toContain('自 2026-12-20 成为搭子');
    expect(wrapper.text()).toContain('2 次累计打卡');
    expect(wrapper.text()).toContain('下一张「默契冒泡」还差 5 次');
    // 进度条：2 / 7 → 约 29%
    const progress = wrapper.get('.progress');
    expect(progress.attributes('aria-valuenow')).toBe('2');
    expect(progress.attributes('aria-valuemax')).toBe('7');
    expect(progress.get('.progress__bar').attributes('style')).toContain('width: 29%');
    // 已解锁贴纸
    expect(wrapper.find('.friend-card__cards').text()).toContain('同频初遇');
    // 今日未互聊
    expect(wrapper.text()).toContain('今天还没互相发消息');
    const checkinBtn = wrapper.get('.friend-card__checkin');
    expect(checkinBtn.text()).toContain('先互聊再打卡');
    expect(checkinBtn.attributes('disabled')).toBeDefined();
    expect(wrapper.find('.friend-card__nocards').exists()).toBe(false);
  });

  it('今日已互聊未打卡：打卡按钮可用，点击 emit checkin(peerId)', async () => {
    const card = friend({ today: { bothMessagedToday: true, checkedInToday: false, checkedInBy: null } });
    const wrapper = mount(FriendCard, { props: { card, myId: 1 } });
    const btn = wrapper.get('.friend-card__checkin');
    expect(btn.text()).toContain('登记今日打卡');
    expect(btn.attributes('disabled')).toBeUndefined();
    expect(wrapper.text()).toContain('已经互相发过消息啦');
    await btn.trigger('click');
    expect(wrapper.emitted('checkin')?.[0]).toEqual([2]);
  });

  it('今日已打卡：显示已打卡贴纸与登记人提示，按钮禁用', () => {
    const mine = mount(FriendCard, {
      props: { card: friend({ today: { bothMessagedToday: true, checkedInToday: true, checkedInBy: 1 } }), myId: 1 },
    });
    expect(mine.classes()).toContain('is-checked');
    expect(mine.get('.friend-card__checkin').text()).toContain('今日已打卡');
    expect(mine.get('.friend-card__checkin').attributes('disabled')).toBeDefined();
    expect(mine.text()).toContain('今日已打卡（你登记的）');
    const theirs = mount(FriendCard, {
      props: { card: friend({ today: { bothMessagedToday: true, checkedInToday: true, checkedInBy: 2 } }), myId: 1 },
    });
    expect(theirs.text()).toContain('今日已打卡（对方登记的）');
    // checkedInBy 为 null（如对方被禁用）时兜底
    const unknown = mount(FriendCard, {
      props: { card: friend({ today: { bothMessagedToday: true, checkedInToday: true, checkedInBy: null } }), myId: 1 },
    });
    expect(unknown.text()).toContain('今日已打卡，明天也可以继续哦');
  });

  it('loading 时打卡按钮禁用', () => {
    const wrapper = mount(FriendCard, { props: { card: friend({ today: { bothMessagedToday: true, checkedInToday: false, checkedInBy: null } }), myId: 1, checkinLoading: true } });
    expect(wrapper.get('.friend-card__checkin').attributes('disabled')).toBeDefined();
  });

  it('4 张成就卡全部解锁：进度满格、下一张提示为全部解锁', () => {
    const card = friend({
      totalCheckins: 30,
      nextMilestone: null,
      unlockedMilestones: [3, 7, 15, 30],
    });
    const wrapper = mount(FriendCard, { props: { card, myId: 1 } });
    expect(wrapper.text()).toContain('4 张成就卡已全部解锁');
    expect(wrapper.text()).toContain('长伴星球');
    const progress = wrapper.get('.progress');
    expect(progress.attributes('aria-valuenow')).toBe('100');
    expect(progress.get('.progress__bar').attributes('style')).toContain('width: 100%');
    expect(wrapper.findAll('.friend-card__card')).toHaveLength(4);
    expect(wrapper.find('.friend-card__nocards').exists()).toBe(false);
  });

  it('尚未解锁任何成就卡：显示引导文案；无 nextMilestone 前 3 次进度按门槛 3 展示', () => {
    const card = friend({
      totalCheckins: 1,
      unlockedMilestones: [],
      nextMilestone: { milestone: 3, title: '同频初遇', remaining: 2 },
    });
    const wrapper = mount(FriendCard, { props: { card, myId: 1 } });
    expect(wrapper.text()).toContain('下一张「同频初遇」还差 2 次');
    expect(wrapper.text()).toContain('还没有解锁成就卡');
    expect(wrapper.find('.friend-card__cards').exists()).toBe(false);
    expect(wrapper.get('.progress__bar').attributes('style')).toContain('width: 33%');
  });

  it('操作按钮：去聊天 / 主页 / 取关 emit 对应事件与载荷', async () => {
    const wrapper = mount(FriendCard, { props: { card: friend(), myId: 1 } });
    const buttons = wrapper.findAll('.friend-card__actions button');
    const byText = (text: string) => buttons.find((btn) => btn.text().includes(text));
    const chatBtn = byText('去聊天');
    const profileBtn = byText('主页');
    const unfollowBtn = byText('取关');
    expect(chatBtn).toBeTruthy();
    expect(profileBtn).toBeTruthy();
    expect(unfollowBtn).toBeTruthy();
    await chatBtn!.trigger('click');
    await profileBtn!.trigger('click');
    await unfollowBtn!.trigger('click');
    expect(wrapper.emitted('chat')?.[0]).toEqual([2]);
    expect(wrapper.emitted('profile')?.[0]).toEqual([2]);
    expect(wrapper.emitted('unfollow')?.[0]).toEqual([{ id: 2, nickname: '陈一诺' }]);
    expect(unfollowBtn!.attributes('aria-label')).toContain('取消关注 陈一诺');
  });
});
