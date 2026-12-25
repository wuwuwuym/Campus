import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import { nextTick, reactive } from 'vue';
import type { Pinia } from 'pinia';
import type { Router } from 'vue-router';
import type { PostView } from '@meet/shared';
import PostCard from '@/components/feed/PostCard.vue';
import { ApiError } from '@/api/errors';
import { useSocialStore } from '@/stores/social';
import { useToastStore } from '@/stores/toast';
import * as postsApi from '@/api/posts';
import * as followsApi from '@/api/follows';
import { createFeedRouter, createTestPinia, cleanupDom } from './helpers';
import { makePost, makeQuoted, makeUser } from './fixtures';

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

vi.mock('@/api/follows', () => ({
  followUser: vi.fn(),
  unfollowUser: vi.fn(),
  fetchFriendList: vi.fn(),
  fetchFollowingList: vi.fn(),
  fetchFollowersList: vi.fn(),
}));

let pinia: Pinia;
let router: Router;

function mountCard(
  post: PostView,
  options: { hideFollow?: boolean; detail?: boolean; showCommentSummary?: boolean; index?: number } = {},
): VueWrapper {
  // 真实页面中 post 来自 feedStore.posts（深层响应式）；测试里同样包一层 reactive，保证 computed 能追踪字段变化
  return mount(PostCard, {
    props: { post: reactive(post), ...options },
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  });
}

beforeEach(async () => {
  pinia = createTestPinia();
  router = await createFeedRouter('/feed');
  vi.mocked(postsApi.likePost).mockResolvedValue({ liked: true, likeCount: 4 });
  vi.mocked(postsApi.unlikePost).mockResolvedValue({ liked: false, likeCount: 3 });
  vi.mocked(postsApi.deletePost).mockResolvedValue({ removed: true });
  vi.mocked(postsApi.repostPost).mockResolvedValue(makePost({ id: 999 }));
  vi.mocked(postsApi.createReport).mockResolvedValue({ id: 1 });
  vi.mocked(followsApi.followUser).mockResolvedValue({ isFollowing: true, isFollowedBy: false, isMutual: false });
});

afterEach(() => {
  cleanupDom();
});

describe('PostCard 渲染', () => {
  it('渲染作者、学校、时间、保留换行的正文与操作计数', () => {
    const post = makePost({ content: '第一行\n第二行', likeCount: 7, commentCount: 2, repostCount: 1 });
    const wrapper = mountCard(post);
    expect(wrapper.find('.post-card__nickname').text()).toBe('周予安');
    expect(wrapper.find('.post-card__school').text()).toBe('星屿大学');
    expect(wrapper.find('.post-card__time').text()).toBeTruthy();
    expect(wrapper.find('.post-card__text').text()).toBe('第一行\n第二行');
    expect(wrapper.find('.post-card__text').classes()).toContain('pre-wrap');
    expect(wrapper.find('.post-card__action--like').text()).toContain('7');
    expect(wrapper.find('.post-card__action--comment').text()).toContain('2');
    expect(wrapper.find('.post-card__action--repost').text()).toContain('1');
    expect(wrapper.find('.post-card__action--report').exists()).toBe(true);
    expect(wrapper.find('.post-card__comment-summary').text()).toContain('查看全部 2 条评论');
    wrapper.unmount();
  });

  it('图片：1 张单列 / 3 张两列网格 / 5 张三列网格，懒加载并可打开灯箱', async () => {
    const one = mountCard(
      makePost({ id: 101, media: [{ type: 'IMAGE', url: '/uploads/post-image/a.jpg' }] }),
    );
    expect(one.find('.post-media__grid--single').exists()).toBe(true);
    expect(one.find('.post-media__img').attributes('loading')).toBe('lazy');
    one.unmount();

    const media = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        type: 'IMAGE' as const,
        url: `/uploads/post-image/${i + 1}.jpg`,
      }));

    const three = mountCard(makePost({ id: 102, media: media(3) }));
    expect(three.find('.post-media__grid--quad').exists()).toBe(true);
    expect(three.findAll('.post-media__cell')).toHaveLength(3);
    three.unmount();

    const five = mountCard(makePost({ id: 103, media: media(5) }));
    expect(five.find('.post-media__grid--nine').exists()).toBe(true);
    expect(five.findAll('.post-media__cell')).toHaveLength(5);
    five.unmount();

    const gallery = mountCard(makePost({ id: 104, media: media(3) }));
    await gallery.find('.post-media__cell').trigger('click');
    await nextTick();
    const lightbox = document.body.querySelector('.lightbox');
    expect(lightbox).not.toBeNull();
    expect(lightbox?.textContent).toContain('1 / 3');
    (document.body.querySelector('.lightbox__close') as HTMLButtonElement).click();
    await nextTick();
    await nextTick();
    expect(document.body.querySelector('.lightbox')).toBeNull();
    gallery.unmount();
  });

  it('视频：controls、preload=metadata，不渲染图片网格', () => {
    const wrapper = mountCard(
      makePost({ id: 110, media: [{ type: 'VIDEO', url: '/uploads/post-video/seed-campus.mp4' }] }),
    );
    const video = wrapper.find('video');
    expect(video.exists()).toBe(true);
    expect(video.attributes('src')).toBe('/uploads/post-video/seed-campus.mp4');
    expect(video.attributes('controls')).toBeDefined();
    expect(video.attributes('preload')).toBe('metadata');
    expect(wrapper.find('.post-media__grid').exists()).toBe(false);
    wrapper.unmount();
  });

  it('引用转发：展示原作者 / 摘要 / 缩略图与视频标识，点击打开原动态；转发卡不再提供转发按钮', async () => {
    const quoted = makeQuoted({
      id: 200,
      media: [
        { type: 'IMAGE', url: '/uploads/post-image/q1.jpg' },
        { type: 'IMAGE', url: '/uploads/post-image/q2.jpg' },
        { type: 'IMAGE', url: '/uploads/post-image/q3.jpg' },
        { type: 'IMAGE', url: '/uploads/post-image/q4.jpg' },
      ],
    });
    const post = makePost({
      id: 201,
      content: '这条太有共鸣了',
      quoted,
      repostOfId: 200,
      author: makeUser({ id: 1, nickname: '林小满', school: { id: 1, name: '青禾大学' } }),
    });
    const wrapper = mountCard(post);
    const quote = wrapper.find('button.post-quote');
    expect(quote.exists()).toBe(true);
    expect(quote.text()).toContain('陈一诺');
    expect(quote.text()).toContain('图书馆四楼靠窗');
    expect(quote.findAll('.post-quote__thumb')).toHaveLength(3);
    expect(quote.find('.post-quote__more').text()).toBe('+1');
    await quote.trigger('click');
    expect(wrapper.emitted('open-quote')).toEqual([[200]]);
    expect(wrapper.find('.post-card__action--repost').exists()).toBe(false);
    wrapper.unmount();
  });

  it('引用视频仅显示视频标识；原动态不可用时显示占位条且不可点击', async () => {
    const videoQuote = mountCard(
      makePost({
        id: 202,
        content: '',
        quoted: makeQuoted({ id: 203, content: '', media: [{ type: 'VIDEO', url: '/uploads/post-video/q.mp4' }] }),
        repostOfId: 203,
      }),
    );
    expect(videoQuote.find('.post-quote__video').text()).toContain('视频');
    expect(videoQuote.find('.post-quote__text').text()).toContain('分享了一段视频');
    videoQuote.unmount();

    const unavailable = mountCard(
      makePost({ id: 204, content: '可惜原动态没了', quoted: null, quotedUnavailable: true, repostOfId: 205 }),
    );
    const placeholder = unavailable.find('.post-quote--unavailable');
    expect(placeholder.exists()).toBe(true);
    expect(placeholder.text()).toContain('原动态已被删除或不可用');
    expect(unavailable.find('button.post-quote').exists()).toBe(false);
    unavailable.unmount();
  });

  it('长文折叠展开 / 收起；详情模式不折叠', async () => {
    const long = '这是一段很长的动态，记录了今天在校园里发生的很多小事。'.repeat(12);
    const post = makePost({ id: 120, content: long });
    const wrapper = mountCard(post);
    expect(wrapper.find('.post-card__text').classes()).toContain('post-card__text--folded');
    const toggle = wrapper.find('.post-card__fold-btn');
    expect(toggle.text()).toContain('展开全文');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    await toggle.trigger('click');
    expect(wrapper.find('.post-card__text').classes()).not.toContain('post-card__text--folded');
    expect(wrapper.find('.post-card__fold-btn').text()).toContain('收起');
    expect(wrapper.find('.post-card__fold-btn').attributes('aria-expanded')).toBe('true');
    await wrapper.find('.post-card__fold-btn').trigger('click');
    expect(wrapper.find('.post-card__text').classes()).toContain('post-card__text--folded');
    wrapper.unmount();

    const detail = mountCard(makePost({ id: 121, content: long }), { detail: true });
    expect(detail.find('.post-card__text').classes()).not.toContain('post-card__text--folded');
    expect(detail.find('.post-card__fold-btn').exists()).toBe(false);
    expect(detail.find('.post-card__text').text()).toBe(long);
    detail.unmount();

    const short = mountCard(makePost({ id: 122, content: '短短一句' }));
    expect(short.find('.post-card__fold-btn').exists()).toBe(false);
    expect(short.find('.post-card__text').classes()).not.toContain('post-card__text--folded');
    short.unmount();
  });

  it('点击作者与已关注按钮触发 open-profile；详情模式不渲染评论摘要', async () => {
    const post = makePost({ id: 130, followedByMe: true });
    const wrapper = mountCard(post);
    await wrapper.find('.post-card__author').trigger('click');
    expect(wrapper.emitted('open-profile')).toEqual([[2]]);
    // 已关注（非互关）点击去主页
    vi.mocked(followsApi.followUser).mockClear();
    await wrapper.find('.post-card__follow').trigger('click');
    expect(wrapper.emitted('open-profile')).toEqual([[2], [2]]);
    expect(followsApi.followUser).not.toHaveBeenCalled();
    wrapper.unmount();

    const detail = mountCard(makePost({ id: 131, commentCount: 3 }), { detail: true });
    expect(detail.find('.post-card__comment-summary').exists()).toBe(false);
    detail.unmount();
  });
});

describe('PostCard 关注三态', () => {
  it('未关注 → 关注成功 → 已关注；互关时显示互关与发消息入口并跳转 /messages/:id', async () => {
    const post = makePost({ id: 140, author: makeUser({ id: 2 }), followedByMe: false });
    const wrapper = mountCard(post);
    const followBtn = wrapper.find('.post-card__follow');
    expect(followBtn.text()).toContain('关注');
    expect(followBtn.text()).not.toContain('已关注');
    expect(wrapper.find('.post-card__icon-btn[aria-label="给 周予安 发消息"]').exists()).toBe(false);

    await followBtn.trigger('click');
    await flushPromises();
    expect(followsApi.followUser).toHaveBeenCalledWith(2);
    expect(post.followedByMe).toBe(true);
    expect(wrapper.find('.post-card__follow').text()).toContain('已关注');
    expect(useToastStore().items.some((item) => item.kind === 'success')).toBe(true);
    wrapper.unmount();

    const mutualPost = makePost({ id: 141, author: makeUser({ id: 2 }), followedByMe: true });
    useSocialStore().setRelationshipHint(2, { isFollowing: true, isFollowedBy: true, isMutual: true });
    const mutualWrap = mountCard(mutualPost);
    const mutualBtn = mutualWrap.find('.post-card__follow');
    expect(mutualBtn.text()).toContain('互关');
    const messageBtn = mutualWrap.find('.post-card__icon-btn[aria-label="给 周予安 发消息"]');
    expect(messageBtn.exists()).toBe(true);
    await messageBtn.trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/messages/2');
    mutualWrap.unmount();
  });

  it('关注失败时提示错误并保持未关注', async () => {
    vi.mocked(followsApi.followUser).mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了，请检查网络连接后重试', 0));
    const post = makePost({ id: 142, author: makeUser({ id: 2 }), followedByMe: false });
    const wrapper = mountCard(post);
    await wrapper.find('.post-card__follow').trigger('click');
    await flushPromises();
    expect(post.followedByMe).toBe(false);
    expect(wrapper.find('.post-card__follow').text()).toContain('关注');
    expect(wrapper.find('.post-card__follow').text()).not.toContain('已关注');
    expect(useToastStore().items.some((item) => item.kind === 'error')).toBe(true);
    wrapper.unmount();
  });

  it('本人动态与 hideFollow 不显示关注 / 发消息入口，更多菜单仍有举报与删除自己的动态', async () => {
    const own = mountCard(
      makePost({ id: 143, isOwn: true, author: makeUser({ id: 1, nickname: '林小满' }) }),
    );
    expect(own.find('.post-card__follow').exists()).toBe(false);
    expect(own.find('.post-card__icon-btn[aria-label^="给"]').exists()).toBe(false);
    await own.find('.post-card__more-btn').trigger('click');
    expect(own.findAll('.menu__item').map((item) => item.text())).toEqual(['举报', '删除动态']);
    own.unmount();

    useSocialStore().setRelationshipHint(2, { isFollowing: true, isFollowedBy: true, isMutual: true });
    const hidden = mountCard(makePost({ id: 144, followedByMe: true }), { hideFollow: true });
    expect(hidden.find('.post-card__follow').exists()).toBe(false);
    expect(hidden.find('.post-card__icon-btn[aria-label^="给"]').exists()).toBe(false);
    await hidden.find('.post-card__more-btn').trigger('click');
    expect(hidden.findAll('.menu__item').map((item) => item.text())).toEqual(['举报']);
    hidden.unmount();
  });
});

describe('PostCard 点赞乐观更新与回滚', () => {
  it('点赞立即点亮并出现泡泡粒子，成功后以服务端计数为准', async () => {
    const post = makePost({ id: 150, likedByMe: false, likeCount: 4 });
    let resolveLike!: (value: { liked: boolean; likeCount: number }) => void;
    vi.mocked(postsApi.likePost).mockImplementation(
      () => new Promise((resolve) => { resolveLike = resolve; }),
    );
    const wrapper = mountCard(post);
    const likeBtn = wrapper.find('.post-card__action--like');
    expect(likeBtn.attributes('aria-pressed')).toBe('false');
    await likeBtn.trigger('click');
    // 请求未返回：乐观更新已生效
    expect(post.likedByMe).toBe(true);
    expect(post.likeCount).toBe(5);
    expect(wrapper.find('.post-card__action--like').attributes('aria-pressed')).toBe('true');
    expect(wrapper.find('.post-card__action--like').text()).toContain('5');
    expect(wrapper.find('.post-card__like-burst').exists()).toBe(true);
    expect(wrapper.findAll('.post-card__like-burst span')).toHaveLength(6);

    resolveLike({ liked: true, likeCount: 9 });
    await flushPromises();
    expect(post.likedByMe).toBe(true);
    expect(post.likeCount).toBe(9);
    expect(wrapper.find('.post-card__action--like').text()).toContain('9');
    expect(wrapper.find('.post-card__action--like').attributes('aria-pressed')).toBe('true');
    wrapper.unmount();
  });

  it('点赞失败：回滚计数与状态，撤销粒子并提示错误', async () => {
    const post = makePost({ id: 151, likedByMe: false, likeCount: 4 });
    let rejectLike!: (reason?: unknown) => void;
    vi.mocked(postsApi.likePost).mockImplementation(
      () => new Promise((_resolve, reject) => { rejectLike = reject; }),
    );
    const wrapper = mountCard(post);
    await wrapper.find('.post-card__action--like').trigger('click');
    expect(post.likedByMe).toBe(true);
    expect(post.likeCount).toBe(5);
    expect(wrapper.find('.post-card__like-burst').exists()).toBe(true);

    rejectLike(new ApiError('NETWORK_ERROR', '网络开小差了，请检查网络连接后重试', 0));
    await flushPromises();
    expect(post.likedByMe).toBe(false);
    expect(post.likeCount).toBe(4);
    expect(wrapper.find('.post-card__action--like').attributes('aria-pressed')).toBe('false');
    expect(wrapper.find('.post-card__action--like').text()).toContain('4');
    expect(wrapper.find('.post-card__like-burst').exists()).toBe(false);
    expect(useToastStore().items.some((item) => item.kind === 'error')).toBe(true);
    expect(wrapper.find('.post-card__action--like').attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });

  it('取消点赞：乐观减少计数且不出现粒子，失败时回滚', async () => {
    const post = makePost({ id: 152, likedByMe: true, likeCount: 5 });
    let rejectUnlike!: (reason?: unknown) => void;
    vi.mocked(postsApi.unlikePost).mockImplementation(
      () => new Promise((_resolve, reject) => { rejectUnlike = reject; }),
    );
    const wrapper = mountCard(post);
    await wrapper.find('.post-card__action--like').trigger('click');
    expect(post.likedByMe).toBe(false);
    expect(post.likeCount).toBe(4);
    expect(wrapper.find('.post-card__like-burst').exists()).toBe(false);
    rejectUnlike(new ApiError('NETWORK_ERROR', '网络开小差了', 0));
    await flushPromises();
    expect(post.likedByMe).toBe(true);
    expect(post.likeCount).toBe(5);
    expect(wrapper.find('.post-card__action--like').attributes('aria-pressed')).toBe('true');
    wrapper.unmount();
  });
});

describe('PostCard 评论 / 转发 / 举报 / 删除入口', () => {
  it('评论按钮打开详情并聚焦输入；评论摘要打开详情；空评论提示聚焦输入', async () => {
    const post = makePost({ id: 160, commentCount: 3 });
    const wrapper = mountCard(post);
    await wrapper.find('.post-card__action--comment').trigger('click');
    expect(wrapper.emitted('open-detail')).toEqual([[160, true]]);
    const summary = wrapper.find('.post-card__comment-link');
    expect(summary.text()).toContain('查看全部 3 条评论');
    await summary.trigger('click');
    expect(wrapper.emitted('open-detail')).toEqual([[160, true], [160, false]]);
    wrapper.unmount();

    const empty = mountCard(makePost({ id: 161, commentCount: 0 }));
    expect(empty.find('.post-card__comment-link').text()).toContain('还没有评论');
    await empty.find('.post-card__comment-link').trigger('click');
    expect(empty.emitted('open-detail')).toEqual([[161, true]]);
    empty.unmount();
  });

  it('仅原创显示转发按钮；点击打开引用转发弹层', async () => {
    const original = mountCard(makePost({ id: 170, repostCount: 2 }));
    expect(original.find('.post-card__action--repost').exists()).toBe(true);
    await original.find('.post-card__action--repost').trigger('click');
    await nextTick();
    const dialog = document.body.querySelector('.feed-repost');
    expect(dialog).not.toBeNull();
    expect(document.body.textContent).toContain('引用转发');
    original.unmount();

    const repost = mountCard(
      makePost({ id: 171, repostOfId: 170, quoted: makeQuoted({ id: 170 }) }),
    );
    expect(repost.find('.post-card__action--repost').exists()).toBe(false);
    repost.unmount();
  });

  it('举报按钮与更多菜单均可打开举报弹层；非本人菜单只有举报', async () => {
    const wrapper = mountCard(makePost({ id: 180 }));
    await wrapper.find('.post-card__action--report').trigger('click');
    await nextTick();
    expect(document.body.querySelector('.feed-report')).not.toBeNull();
    expect(document.body.querySelector('.modal__title')?.textContent).toContain('举报这条动态');
    (document.body.querySelector('.modal__close') as HTMLButtonElement).click();
    await nextTick();
    await nextTick();
    expect(document.body.querySelector('.feed-report')).toBeNull();

    await wrapper.find('.post-card__more-btn').trigger('click');
    const items = wrapper.findAll('.menu__item');
    expect(items.map((item) => item.text())).toEqual(['举报']);
    await items[0].trigger('click');
    await nextTick();
    expect(document.body.querySelector('.feed-report')).not.toBeNull();
    wrapper.unmount();
  });

  it('删除自己的动态需二次确认：取消不调用接口，确认后删除并 emit deleted', async () => {
    const post = makePost({ id: 190, isOwn: true, author: makeUser({ id: 1, nickname: '林小满' }) });
    const wrapper = mountCard(post);

    await wrapper.find('.post-card__more-btn').trigger('click');
    await wrapper.findAll('.menu__item').find((item) => item.text().includes('删除动态'))!.trigger('click');
    await nextTick();
    const confirm = document.body.querySelector('.confirm');
    expect(confirm).not.toBeNull();
    expect(confirm?.textContent).toContain('删除这条动态？');
    (document.body.querySelector('.confirm__actions .btn--outline') as HTMLButtonElement).click();
    await nextTick();
    await nextTick();
    expect(postsApi.deletePost).not.toHaveBeenCalled();
    expect(document.body.querySelector('.confirm')).toBeNull();
    expect(wrapper.emitted('deleted')).toBeUndefined();

    await wrapper.find('.post-card__more-btn').trigger('click');
    await wrapper.findAll('.menu__item').find((item) => item.text().includes('删除动态'))!.trigger('click');
    await nextTick();
    const confirmBtn = document.body.querySelector('.confirm__actions .btn--danger');
    expect(confirmBtn).not.toBeNull();
    (confirmBtn as HTMLButtonElement).click();
    await flushPromises();
    await nextTick();
    expect(postsApi.deletePost).toHaveBeenCalledWith(190);
    expect(wrapper.emitted('deleted')).toEqual([[190]]);
    expect(document.body.querySelector('.confirm')).toBeNull();
    wrapper.unmount();
  });

  it('删除失败时提示错误且不 emit deleted', async () => {
    vi.mocked(postsApi.deletePost).mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了', 0));
    const post = makePost({ id: 191, isOwn: true, author: makeUser({ id: 1, nickname: '林小满' }) });
    const wrapper = mountCard(post);
    await wrapper.find('.post-card__more-btn').trigger('click');
    await wrapper.findAll('.menu__item').find((item) => item.text().includes('删除动态'))!.trigger('click');
    await nextTick();
    (document.body.querySelector('.confirm__actions .btn--danger') as HTMLButtonElement).click();
    await flushPromises();
    await nextTick();
    expect(wrapper.emitted('deleted')).toBeUndefined();
    expect(useToastStore().items.some((item) => item.kind === 'error')).toBe(true);
    expect(document.body.querySelector('.confirm')).toBeNull();
    wrapper.unmount();
  });
});
