import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';
import type { Pinia } from 'pinia';
import type { Router } from 'vue-router';
import type { PostListResponse } from '@meet/shared';
import FeedPage from '@/pages/FeedPage.vue';
import { ApiError } from '@/api/errors';
import { useAuthStore } from '@/stores/auth';
import { useFeedStore } from '@/stores/feed';
import { useToastStore } from '@/stores/toast';
import * as postsApi from '@/api/posts';
import * as checkinsApi from '@/api/checkins';
import { createFeedRouter, createTestPinia, cleanupDom } from './helpers';
import { makeAchievementCards, makeComment, makePost, makeUser } from './fixtures';

vi.mock('@/api/posts', () => ({
  fetchFeed: vi.fn(),
  fetchPost: vi.fn(),
  createPost: vi.fn(),
  deletePost: vi.fn(),
  repostPost: vi.fn(),
  likePost: vi.fn(),
  unlikePost: vi.fn(),
  fetchComments: vi.fn(),
  createComment: vi.fn(),
  deleteComment: vi.fn(),
  createReport: vi.fn(),
}));

vi.mock('@/api/checkins', () => ({
  fetchCheckinFriends: vi.fn(),
  fetchCheckinPair: vi.fn(),
  registerCheckin: vi.fn(),
  fetchAchievementCards: vi.fn(),
}));

vi.mock('@/api/upload', () => ({ uploadFile: vi.fn() }));

const wrappers: VueWrapper[] = [];

beforeEach(() => {
  vi.mocked(postsApi.fetchFeed).mockResolvedValue({
    items: [makePost({ id: 11, content: '默认动态' })],
    nextCursor: null,
  });
  vi.mocked(postsApi.fetchPost).mockResolvedValue(makePost({ id: 11, content: '默认动态' }));
  vi.mocked(postsApi.fetchComments).mockResolvedValue({ items: [], total: 0, nextCursor: null });
  vi.mocked(postsApi.createPost).mockResolvedValue(makePost({ id: 900, content: '新动态', isOwn: true }));
  vi.mocked(postsApi.deletePost).mockResolvedValue({ removed: true });
  vi.mocked(postsApi.likePost).mockResolvedValue({ liked: true, likeCount: 4 });
  vi.mocked(postsApi.createComment).mockResolvedValue(makeComment({ id: 901, content: '新评论', isOwn: true, canDelete: true }));
  vi.mocked(postsApi.deleteComment).mockResolvedValue({ removed: true });
  vi.mocked(checkinsApi.fetchCheckinFriends).mockResolvedValue({ items: [] });
  vi.mocked(checkinsApi.fetchAchievementCards).mockResolvedValue({
    cards: makeAchievementCards(['first-meet', 'tacit-bubble']),
  });
});

afterEach(() => {
  while (wrappers.length) {
    const wrapper = wrappers.pop();
    try {
      wrapper?.unmount();
    } catch {
      /* 已卸载 */
    }
  }
  cleanupDom();
});

async function mountPage(
  initial = '/feed',
  options: { realTeleport?: boolean } = {},
): Promise<{ wrapper: VueWrapper; router: Router; pinia: Pinia }> {
  const pinia = createTestPinia();
  const router = await createFeedRouter(initial);
  const auth = useAuthStore();
  auth.user = {
    id: 1,
    school: { id: 1, code: 'QH', name: '青禾大学' },
    studentNo: '20230101',
    status: 'ACTIVE',
    onboardingCompleted: true,
  };
  auth.profile = {
    nickname: '林小满',
    avatarUrl: null,
    gender: 'FEMALE',
    birthDate: '2004-05-20',
    zodiac: 'TAURUS',
    mbti: 'ENFP',
    personalityTags: ['外向', '幽默'],
    hobbies: ['摄影', '音乐', '阅读'],
    bio: '喜欢在校园里随手拍。',
    major: '新闻传播',
    grade: 'JUNIOR',
    preferredGender: 'ANY',
  };
  auth.stats = { followingCount: 4, followerCount: 6, mutualCount: 2 };
  auth.loaded = true;
  const wrapper = mount(FeedPage, {
    global: { plugins: [pinia, router], stubs: options.realTeleport ? {} : { teleport: true } },
    attachTo: document.body,
  });
  wrappers.push(wrapper);
  await flushPromises();
  return { wrapper, router, pinia };
}

function buttonByText(wrapper: VueWrapper, text: string) {
  const button = wrapper.findAll('button').find((item) => item.text().includes(text));
  if (!button) throw new Error('未找到按钮：' + text);
  return button;
}

describe('FeedPage 信息流加载 / 空态 / 错误 / 分页 / 刷新', () => {
  it('首屏骨架 → 列表渲染与到底提示', async () => {
    let resolveFeed!: (value: PostListResponse) => void;
    vi.mocked(postsApi.fetchFeed).mockImplementationOnce(
      () => new Promise<PostListResponse>((resolve) => { resolveFeed = resolve; }),
    );
    const { wrapper } = await mountPage();
    expect(wrapper.find('.feed-skeleton').exists()).toBe(true);
    expect(wrapper.findAll('.post-card--skeleton')).toHaveLength(3);
    expect(wrapper.find('.feed-end').exists()).toBe(false);

    resolveFeed({
      items: [
        makePost({ id: 11, content: '第一条动态' }),
        makePost({ id: 12, content: '第二条动态' }),
      ],
      nextCursor: null,
    });
    await flushPromises();
    expect(wrapper.find('.feed-skeleton').exists()).toBe(false);
    expect(wrapper.findAll('.feed-list .post-card')).toHaveLength(2);
    expect(wrapper.findAll('.feed-list .post-card__text').map((node) => node.text())).toEqual([
      '第一条动态',
      '第二条动态',
    ]);
    expect(wrapper.find('.feed-end').text()).toContain('已经看到底');
    expect(postsApi.fetchFeed).toHaveBeenCalledWith({ scope: 'school', cursor: null, limit: 10 });
  });

  it('空态：展示插画文案，点击「去发第一条动态」打开发布弹层', async () => {
    vi.mocked(postsApi.fetchFeed).mockResolvedValueOnce({ items: [], nextCursor: null });
    const { wrapper } = await mountPage();
    expect(wrapper.find('.empty-state').exists()).toBe(true);
    expect(wrapper.text()).toContain('这里还没有动态');
    expect(wrapper.text()).toContain('同校圈还很安静');
    await buttonByText(wrapper, '去发第一条动态').trigger('click');
    await nextTick();
    expect(wrapper.find('.post-composer').exists()).toBe(true);
    expect(wrapper.find('.modal__title').text()).toBe('发布动态');
  });

  it('初始加载失败：错误态可重试并恢复列表', async () => {
    vi.mocked(postsApi.fetchFeed)
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了，请检查网络连接后重试', 0))
      .mockResolvedValueOnce({ items: [makePost({ id: 13, content: '重试后的动态' })], nextCursor: null });
    const { wrapper } = await mountPage();
    expect(wrapper.find('.error-state').exists()).toBe(true);
    expect(wrapper.text()).toContain('信息流没能加载出来');
    expect(wrapper.text()).toContain('网络开小差了');
    await buttonByText(wrapper, '再试一次').trigger('click');
    await flushPromises();
    expect(wrapper.find('.error-state').exists()).toBe(false);
    expect(wrapper.find('.feed-list .post-card__text').text()).toBe('重试后的动态');
    expect(postsApi.fetchFeed).toHaveBeenCalledTimes(2);
  });

  it('范围切换与 ?scope 同步：同校圈 / 全站广场各自加载，aria-pressed 与高亮同步', async () => {
    const schoolPost = makePost({ id: 21, content: '同校圈动态' });
    const allPost = makePost({ id: 22, content: '全站动态' });
    vi.mocked(postsApi.fetchFeed).mockImplementation(async (query) => ({
      items: [query?.scope === 'all' ? allPost : schoolPost],
      nextCursor: null,
    }));
    const { wrapper, router } = await mountPage();
    expect(router.currentRoute.value.query.scope).toBeUndefined();
    expect(wrapper.find('.feed-list .post-card__text').text()).toBe('同校圈动态');
    expect(
      wrapper.findAll('.feed-scope__btn').find((item) => item.text().includes('同校圈'))!.attributes('aria-pressed'),
    ).toBe('true');

    await wrapper
      .findAll('.feed-scope__btn')
      .find((item) => item.text().includes('全站广场'))!
      .trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.scope).toBe('all');
    expect(postsApi.fetchFeed).toHaveBeenLastCalledWith({ scope: 'all', cursor: null, limit: 10 });
    expect(wrapper.find('.feed-list .post-card__text').text()).toBe('全站动态');
    const allBtn = wrapper.findAll('.feed-scope__btn').find((item) => item.text().includes('全站广场'))!;
    expect(allBtn.attributes('aria-pressed')).toBe('true');
    expect(allBtn.classes()).toContain('is-active');
    expect(wrapper.find('.page-head__sub').text()).toContain('全站同学');

    await wrapper
      .findAll('.feed-scope__btn')
      .find((item) => item.text().includes('同校圈'))!
      .trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.scope).toBe('school');
    expect(wrapper.find('.feed-list .post-card__text').text()).toBe('同校圈动态');
  });

  it('深链 ?scope=all 直接加载全站广场', async () => {
    vi.mocked(postsApi.fetchFeed).mockResolvedValueOnce({
      items: [makePost({ id: 23, content: '全站深链' })],
      nextCursor: null,
    });
    const { wrapper } = await mountPage('/feed?scope=all');
    expect(postsApi.fetchFeed).toHaveBeenCalledWith({ scope: 'all', cursor: null, limit: 10 });
    expect(wrapper.find('.feed-list .post-card__text').text()).toBe('全站深链');
    expect(
      wrapper.findAll('.feed-scope__btn').find((item) => item.text().includes('全站广场'))!.attributes('aria-pressed'),
    ).toBe('true');
  });

  it('加载更多：携带 cursor 追加列表，末页显示到底提示', async () => {
    vi.mocked(postsApi.fetchFeed)
      .mockResolvedValueOnce({ items: [makePost({ id: 31, content: '第一页动态' })], nextCursor: 'cursor-2' })
      .mockResolvedValueOnce({ items: [makePost({ id: 32, content: '第二页动态' })], nextCursor: null });
    const { wrapper } = await mountPage();
    expect(wrapper.findAll('.feed-list .post-card')).toHaveLength(1);
    await buttonByText(wrapper, '加载更多').trigger('click');
    await flushPromises();
    expect(postsApi.fetchFeed).toHaveBeenLastCalledWith({ scope: 'school', cursor: 'cursor-2', limit: 10 });
    expect(wrapper.findAll('.feed-list .post-card')).toHaveLength(2);
    expect(wrapper.findAll('.feed-list .post-card__text').map((node) => node.text())).toEqual([
      '第一页动态',
      '第二页动态',
    ]);
    expect(wrapper.find('.feed-end').text()).toContain('已经看到底');
  });

  it('加载更多失败：保留已有列表并显示行内错误与重试', async () => {
    vi.mocked(postsApi.fetchFeed)
      .mockResolvedValueOnce({ items: [makePost({ id: 33, content: '首页动态' })], nextCursor: 'cursor-3' })
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了', 0))
      .mockResolvedValueOnce({ items: [makePost({ id: 34, content: '重试后的第二页' })], nextCursor: null });
    const { wrapper } = await mountPage();
    await buttonByText(wrapper, '加载更多').trigger('click');
    await flushPromises();
    expect(wrapper.find('.feed-load-more__error').exists()).toBe(true);
    expect(wrapper.find('.feed-load-more__error').text()).toContain('加载更多失败：网络开小差了');
    expect(wrapper.findAll('.feed-list .post-card')).toHaveLength(1);

    await wrapper.find('.feed-load-more__error button').trigger('click');
    await flushPromises();
    expect(wrapper.find('.feed-load-more__error').exists()).toBe(false);
    expect(wrapper.findAll('.feed-list .post-card')).toHaveLength(2);
    expect(wrapper.findAll('.feed-list .post-card__text').map((node) => node.text())).toEqual([
      '首页动态',
      '重试后的第二页',
    ]);
  });

  it('刷新：重新拉取当前范围并替换列表', async () => {
    vi.mocked(postsApi.fetchFeed)
      .mockResolvedValueOnce({ items: [makePost({ id: 41, content: '旧内容' })], nextCursor: null })
      .mockResolvedValueOnce({ items: [makePost({ id: 42, content: '刷新后的内容' })], nextCursor: null });
    const { wrapper } = await mountPage();
    expect(wrapper.find('.feed-list .post-card__text').text()).toBe('旧内容');
    await wrapper.find('.feed-refresh').trigger('click');
    await flushPromises();
    expect(postsApi.fetchFeed).toHaveBeenCalledTimes(2);
    expect(wrapper.find('.feed-list .post-card__text').text()).toBe('刷新后的内容');
    expect(wrapper.find('.feed-refresh-error').exists()).toBe(false);
    expect(
      useToastStore().items.some((item) => item.kind === 'success' && item.message === '信息流已刷新'),
    ).toBe(true);
  });

  it('刷新失败：保留旧内容并显示行内错误，重试后恢复', async () => {
    vi.mocked(postsApi.fetchFeed)
      .mockResolvedValueOnce({ items: [makePost({ id: 43, content: '旧内容' })], nextCursor: null })
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了', 0))
      .mockResolvedValueOnce({ items: [makePost({ id: 44, content: '恢复后的内容' })], nextCursor: null });
    const { wrapper } = await mountPage();
    await wrapper.find('.feed-refresh').trigger('click');
    await flushPromises();
    expect(wrapper.find('.feed-list .post-card__text').text()).toBe('旧内容');
    expect(wrapper.find('.feed-refresh-error').exists()).toBe(true);
    expect(wrapper.find('.feed-refresh-error').text()).toContain('刷新失败：网络开小差了');
    expect(useToastStore().items.some((item) => item.kind === 'error')).toBe(true);

    await wrapper.find('.feed-refresh-error button').trigger('click');
    await flushPromises();
    expect(wrapper.find('.feed-refresh-error').exists()).toBe(false);
    expect(wrapper.find('.feed-list .post-card__text').text()).toBe('恢复后的内容');
  });
});

describe('FeedPage 深链详情 / 发布 / 右栏', () => {
  it('?post=ID 深链：加载详情与评论，关闭后移除 query 并保留 scope', async () => {
    vi.mocked(postsApi.fetchFeed).mockResolvedValueOnce({
      items: [makePost({ id: 51, content: '列表里的动态', commentCount: 1 })],
      nextCursor: null,
    });
    vi.mocked(postsApi.fetchPost).mockResolvedValueOnce(makePost({ id: 51, content: '详情里的动态', commentCount: 1 }));
    vi.mocked(postsApi.fetchComments).mockResolvedValueOnce({
      items: [makeComment({ id: 61, content: '详情评论' })],
      total: 1,
      nextCursor: null,
    });
    const { wrapper, router } = await mountPage('/feed?scope=school&post=51');
    expect(postsApi.fetchPost).toHaveBeenCalledWith(51);
    expect(wrapper.find('.modal').exists()).toBe(true);
    expect(wrapper.find('.modal__title').text()).toBe('动态详情');
    expect(wrapper.find('.feed-detail .post-card__text').text()).toBe('详情里的动态');
    expect(wrapper.find('.feed-detail .post-comment__text').text()).toBe('详情评论');
    expect(wrapper.find('.feed-detail .post-comments__count').text()).toBe('1');
    expect(wrapper.find('.feed-list .post-card__text').text()).toBe('列表里的动态');

    await wrapper.find('.modal__close').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.post).toBeUndefined();
    expect(router.currentRoute.value.query.scope).toBe('school');
    expect(wrapper.find('.modal').exists()).toBe(false);
  });

  it('深链目标不可用（404）：详情内错误态并从列表移除，可关闭', async () => {
    vi.mocked(postsApi.fetchFeed).mockResolvedValueOnce({
      items: [makePost({ id: 52, content: '将被删除的动态' })],
      nextCursor: null,
    });
    vi.mocked(postsApi.fetchPost).mockRejectedValueOnce(new ApiError('NOT_FOUND', '内容不存在或已不可用', 404));
    const { wrapper, router } = await mountPage('/feed?post=52');
    expect(wrapper.find('.modal .error-state').exists()).toBe(true);
    expect(wrapper.find('.modal').text()).toContain('这条动态暂时看不了');
    expect(wrapper.find('.modal').text()).toContain('原动态可能已被删除或不可用');
    expect(wrapper.findAll('.post-card')).toHaveLength(0);
    expect(wrapper.find('.empty-state').exists()).toBe(true);

    await buttonByText(wrapper, '关闭').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.post).toBeUndefined();
    expect(wrapper.find('.modal').exists()).toBe(false);
  });

  it('监听路由变化：query 增加 ?post 时打开详情，外部移除时关闭', async () => {
    vi.mocked(postsApi.fetchFeed).mockResolvedValueOnce({
      items: [makePost({ id: 97, content: '路由变化动态' })],
      nextCursor: null,
    });
    vi.mocked(postsApi.fetchPost).mockResolvedValueOnce(makePost({ id: 97, content: '路由变化详情' }));
    vi.mocked(postsApi.fetchComments).mockResolvedValueOnce({ items: [], total: 0, nextCursor: null });
    const { wrapper, router } = await mountPage();
    expect(wrapper.find('.modal').exists()).toBe(false);
    await router.replace({ path: '/feed', query: { post: '97' } });
    await flushPromises();
    expect(postsApi.fetchPost).toHaveBeenCalledWith(97);
    expect(wrapper.find('.modal__title').text()).toBe('动态详情');
    expect(wrapper.find('.feed-detail .post-card__text').text()).toBe('路由变化详情');

    await router.replace({ path: '/feed', query: {} });
    await flushPromises();
    expect(wrapper.find('.modal').exists()).toBe(false);
  });

  it('列表评论按钮打开详情并聚焦评论输入框', async () => {
    const post = makePost({ id: 61, content: '列表动态', commentCount: 0 });
    vi.mocked(postsApi.fetchFeed).mockResolvedValueOnce({ items: [post], nextCursor: null });
    vi.mocked(postsApi.fetchPost).mockResolvedValueOnce(makePost({ id: 61, content: '列表动态', commentCount: 0 }));
    vi.mocked(postsApi.fetchComments).mockResolvedValueOnce({ items: [], total: 0, nextCursor: null });
    // 真实 Teleport + 真实焦点：Teleport stub 在重渲染时会替换节点导致焦点丢失，不能用于焦点断言
    const { wrapper, router } = await mountPage('/feed', { realTeleport: true });
    await wrapper.find('.feed-list .post-card__action--comment').trigger('click');
    await flushPromises();
    await nextTick();
    await nextTick();
    expect(router.currentRoute.value.query.post).toBe('61');
    expect(postsApi.fetchPost).toHaveBeenCalledWith(61);
    const textarea = document.querySelector('.modal .post-comments__input') as HTMLTextAreaElement | null;
    expect(textarea).not.toBeNull();
    expect(document.activeElement).toBe(textarea);

    // 关闭弹层后 query 移除
    (document.querySelector('.modal__close') as HTMLButtonElement).click();
    await flushPromises();
    expect(router.currentRoute.value.query.post).toBeUndefined();
    expect(document.querySelector('.modal')).toBeNull();
  });

  it('发布弹层：填写正文提交后插入列表顶部、弹层关闭', async () => {
    const existing = makePost({ id: 71, content: '原有动态' });
    const created = makePost({
      id: 72,
      content: '新发布的动态',
      isOwn: true,
      author: makeUser({ id: 1, nickname: '林小满', school: { id: 1, name: '青禾大学' } }),
    });
    vi.mocked(postsApi.fetchFeed).mockResolvedValueOnce({ items: [existing], nextCursor: null });
    const { wrapper } = await mountPage();
    await wrapper.find('.feed-composer-entry__trigger').trigger('click');
    await nextTick();
    expect(wrapper.find('.post-composer').exists()).toBe(true);
    expect(wrapper.find('.modal__title').text()).toBe('发布动态');

    vi.mocked(postsApi.createPost).mockResolvedValueOnce(created);
    await wrapper.find('.post-composer__textarea').setValue('新发布的动态');
    await wrapper.find('.post-composer .btn--primary').trigger('click');
    await flushPromises();
    expect(postsApi.createPost).toHaveBeenCalledWith({ content: '新发布的动态' });
    expect(wrapper.find('.post-composer').exists()).toBe(false);
    expect(wrapper.findAll('.feed-list .post-card__text').map((node) => node.text())).toEqual([
      '新发布的动态',
      '原有动态',
    ]);
    expect(wrapper.find('.feed-list .post-card__nickname').text()).toBe('林小满');
  });

  it('右栏：个人名片、成就进度（x/4 + 下一张提示 + 链接）、泡泡机与小贴士', async () => {
    const { wrapper } = await mountPage();
    expect(checkinsApi.fetchCheckinFriends).toHaveBeenCalled();
    expect(checkinsApi.fetchAchievementCards).toHaveBeenCalled();

    expect(wrapper.find('.feed-profile-card__name').text()).toBe('林小满');
    expect(wrapper.find('.feed-profile-card__school').text()).toBe('青禾大学');
    expect(wrapper.findAll('.feed-profile-card__tags .pill').map((node) => node.text())).toEqual([
      'ENFP',
      '金牛座',
      '外向',
      '幽默',
    ]);
    expect(wrapper.find('.feed-profile-card__more').attributes('href')).toBe('/me');
    expect(wrapper.find('.feed-profile-card__stats').text()).toContain('4');
    expect(wrapper.find('.feed-profile-card__stats').text()).toContain('6');
    expect(wrapper.find('.feed-profile-card__stats').text()).toContain('搭子');

    const ach = wrapper.find('.feed-ach-card--link');
    expect(ach.exists()).toBe(true);
    expect(ach.attributes('href')).toBe('/friends?tab=achievements');
    expect(wrapper.find('.feed-ach-card__count').text().replace(/\s+/g, ' ').trim()).toBe('2 / 4');
    expect(wrapper.find('.feed-ach-card__bar').attributes('aria-valuenow')).toBe('2');
    expect(wrapper.find('.feed-ach-card__bar').attributes('aria-valuemax')).toBe('4');
    expect(wrapper.find('.feed-ach-card__next').text()).toContain('下一张「心动气泡」');
    expect(wrapper.find('.feed-ach-card__next').text()).toContain('累计打卡 15 次');
    expect(wrapper.find('.feed-ach-card__more').text()).toContain('去成就墙看看');

    expect(wrapper.findAll('.bubble-machine')).toHaveLength(1);
    expect(wrapper.find('.bubble-machine__btn').attributes('aria-label')).toBe('吹泡泡');

    const tips = wrapper.find('.feed-tips-card');
    expect(tips.text()).toContain('校园手账小贴士');
    expect(tips.text()).toContain('友善发言');
    expect(tips.text()).toContain('星座和 MBTI 只是趣味参考');
  });

  it('详情内点赞同步列表；详情内删除后关闭弹层并从列表移除', async () => {
    const ownUser = makeUser({ id: 1, nickname: '林小满', school: { id: 1, name: '青禾大学' } });
    const listPost = makePost({ id: 81, content: '同步测试', likeCount: 2, isOwn: true, author: ownUser });
    const detailPost = makePost({ id: 81, content: '同步测试', likeCount: 2, isOwn: true, author: ownUser });
    vi.mocked(postsApi.fetchFeed).mockResolvedValueOnce({ items: [listPost], nextCursor: null });
    vi.mocked(postsApi.fetchPost).mockResolvedValueOnce(detailPost);
    vi.mocked(postsApi.fetchComments).mockResolvedValueOnce({ items: [], total: 0, nextCursor: null });
    vi.mocked(postsApi.likePost).mockResolvedValueOnce({ liked: true, likeCount: 3 });
    const { wrapper, router } = await mountPage('/feed?post=81');

    await wrapper.find('.feed-detail .post-card__action--like').trigger('click');
    await flushPromises();
    expect(postsApi.likePost).toHaveBeenCalledWith(81);
    expect(detailPost.likeCount).toBe(3);
    expect(detailPost.likedByMe).toBe(true);
    const feedStore = useFeedStore();
    expect(feedStore.posts[0]?.likeCount).toBe(3);
    expect(feedStore.posts[0]?.likedByMe).toBe(true);
    expect(wrapper.find('.feed-list .post-card__action--like').text()).toContain('3');
    expect(wrapper.find('.feed-detail .post-card__action--like').attributes('aria-pressed')).toBe('true');

    vi.mocked(postsApi.deletePost).mockResolvedValueOnce({ removed: true });
    await wrapper.find('.feed-detail .post-card__more-btn').trigger('click');
    await nextTick();
    const deleteItem = wrapper
      .find('.feed-detail .post-card')
      .findAll('.menu__item')
      .find((item) => item.text().includes('删除动态'));
    expect(deleteItem).toBeTruthy();
    await deleteItem!.trigger('click');
    await nextTick();
    expect(wrapper.find('.confirm').exists()).toBe(true);
    expect(wrapper.find('.confirm').text()).toContain('删除这条动态？');
    await wrapper.find('.confirm__actions .btn--danger').trigger('click');
    await flushPromises();
    await nextTick();
    expect(postsApi.deletePost).toHaveBeenCalledWith(81);
    expect(router.currentRoute.value.query.post).toBeUndefined();
    expect(wrapper.find('.modal').exists()).toBe(false);
    expect(wrapper.findAll('.post-card')).toHaveLength(0);
    expect(wrapper.find('.empty-state').exists()).toBe(true);
  });

  it('详情内发布 / 删除评论：评论计数同步到详情与列表卡片', async () => {
    const listPost = makePost({ id: 85, content: '评论同步', commentCount: 1 });
    const detailPost = makePost({ id: 85, content: '评论同步', commentCount: 1 });
    vi.mocked(postsApi.fetchFeed).mockResolvedValueOnce({ items: [listPost], nextCursor: null });
    vi.mocked(postsApi.fetchPost).mockResolvedValueOnce(detailPost);
    vi.mocked(postsApi.fetchComments).mockResolvedValueOnce({
      items: [makeComment({ id: 90, content: '已有评论' })],
      total: 1,
      nextCursor: null,
    });
    const created = makeComment({ id: 91, content: '新评论', isOwn: true, canDelete: true });
    vi.mocked(postsApi.createComment).mockResolvedValueOnce(created);
    const { wrapper } = await mountPage('/feed?post=85');
    expect(wrapper.find('.feed-list .post-card__comment-link').text()).toContain('查看全部 1 条评论');

    await wrapper.find('.modal .post-comments__input').setValue('新评论');
    await wrapper.find('.modal .post-comments__composer .btn--primary').trigger('click');
    await flushPromises();
    expect(postsApi.createComment).toHaveBeenCalledWith(85, { content: '新评论' });
    expect(wrapper.find('.modal .post-comments__count').text()).toBe('2');
    expect(wrapper.find('.modal .post-card__action--comment').text()).toContain('2');
    expect(wrapper.find('.feed-list .post-card__comment-link').text()).toContain('查看全部 2 条评论');
    expect(wrapper.find('.feed-list .post-card__action--comment').text()).toContain('2');

    vi.mocked(postsApi.deleteComment).mockResolvedValueOnce({ removed: true });
    await wrapper.find('.modal .post-comment__action--danger').trigger('click');
    await nextTick();
    await wrapper.find('.confirm__actions .btn--danger').trigger('click');
    await flushPromises();
    expect(postsApi.deleteComment).toHaveBeenCalledWith(91);
    expect(wrapper.find('.modal .post-comments__count').text()).toBe('1');
    expect(wrapper.find('.modal .post-card__action--comment').text()).toContain('1');
    expect(wrapper.find('.feed-list .post-card__comment-link').text()).toContain('查看全部 1 条评论');
    expect(wrapper.find('.feed-list .post-card__action--comment').text()).toContain('1');
  });

  it('点击作者：他人去 /profile/:id，本人去 /me', async () => {
    const otherPost = makePost({ id: 95, content: '他人动态', author: makeUser({ id: 2 }) });
    const ownPost = makePost({
      id: 96,
      content: '我的动态',
      isOwn: true,
      author: makeUser({ id: 1, nickname: '林小满' }),
    });
    vi.mocked(postsApi.fetchFeed).mockResolvedValueOnce({ items: [otherPost, ownPost], nextCursor: null });
    const { wrapper, router } = await mountPage();
    await wrapper.findAll('.feed-list .post-card__author')[0]!.trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/profile/2');
    await router.replace('/feed');
    await flushPromises();
    await wrapper.findAll('.feed-list .post-card__author')[1]!.trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/me');
  });
});
