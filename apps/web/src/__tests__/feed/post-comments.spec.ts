import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';
import type { Pinia } from 'pinia';
import PostComments from '@/components/feed/PostComments.vue';
import { ApiError } from '@/api/errors';
import { useToastStore } from '@/stores/toast';
import * as postsApi from '@/api/posts';
import { createTestPinia, cleanupDom } from './helpers';
import { makeComment } from './fixtures';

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

let pinia: Pinia;
const wrappers: VueWrapper[] = [];

beforeEach(() => {
  pinia = createTestPinia();
  vi.mocked(postsApi.fetchComments).mockResolvedValue({ items: [], total: 0, nextCursor: null });
  vi.mocked(postsApi.createComment).mockResolvedValue(makeComment({ id: 900 }));
  vi.mocked(postsApi.deleteComment).mockResolvedValue({ removed: true });
  vi.mocked(postsApi.createReport).mockResolvedValue({ id: 1 });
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

function mountComments(postId = 7, options: { autofocus?: boolean } = {}): VueWrapper {
  const wrapper = mount(PostComments, {
    props: { postId, autofocus: options.autofocus ?? false },
    global: { plugins: [pinia], stubs: { teleport: true } },
    attachTo: document.body,
  });
  wrappers.push(wrapper);
  return wrapper;
}

function buttonByText(wrapper: VueWrapper, text: string) {
  const button = wrapper.findAll('button').find((item) => item.text().includes(text));
  if (!button) throw new Error('未找到按钮：' + text);
  return button;
}

describe('PostComments 加载 / 空态 / 错误', () => {
  it('首屏加载评论（最新优先）、总数与加载更多（cursor 追加去重）', async () => {
    const c1 = makeComment({ id: 1, content: '第一条评论' });
    const c2 = makeComment({ id: 2, content: '第二条评论' });
    const c3 = makeComment({ id: 3, content: '第三条评论' });
    vi.mocked(postsApi.fetchComments)
      .mockResolvedValueOnce({ items: [c1, c2], total: 3, nextCursor: 'cursor-2' })
      .mockResolvedValueOnce({ items: [c2, c3], total: 3, nextCursor: null });

    const wrapper = mountComments(7);
    await flushPromises();
    expect(postsApi.fetchComments).toHaveBeenCalledWith(7, { limit: 20 });
    expect(wrapper.findAll('.post-comment')).toHaveLength(2);
    expect(wrapper.find('.post-comments__count').text()).toBe('3');
    expect(wrapper.find('.post-comments__order').text()).toBe('最新优先');
    expect(wrapper.findAll('.post-comment__text').map((node) => node.text())).toEqual(['第一条评论', '第二条评论']);
    expect(wrapper.find('.post-comments__more').exists()).toBe(true);

    await buttonByText(wrapper, '加载更多评论').trigger('click');
    await flushPromises();
    expect(postsApi.fetchComments).toHaveBeenLastCalledWith(7, { cursor: 'cursor-2', limit: 20 });
    expect(wrapper.findAll('.post-comment')).toHaveLength(3);
    expect(wrapper.findAll('.post-comment__text').map((node) => node.text())).toEqual([
      '第一条评论',
      '第二条评论',
      '第三条评论',
    ]);
    expect(wrapper.find('.post-comments__more').exists()).toBe(false);
    expect(wrapper.find('.post-comments__end').text()).toContain('已经到底啦');
  });

  it('无评论时显示空提示，不显示加载更多 / 到底文案', async () => {
    const wrapper = mountComments(7);
    await flushPromises();
    expect(wrapper.find('.post-comments__empty').text()).toContain('还没有评论');
    expect(wrapper.find('.post-comments__more').exists()).toBe(false);
    expect(wrapper.find('.post-comments__end').exists()).toBe(false);
    expect(wrapper.find('.post-comments__count').text()).toBe('0');
  });

  it('首屏加载失败显示错误态并可重试', async () => {
    vi.mocked(postsApi.fetchComments)
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了，请检查网络连接后重试', 0))
      .mockResolvedValueOnce({ items: [makeComment({ id: 11, content: '重试后加载的评论' })], total: 1, nextCursor: null });
    const wrapper = mountComments(7);
    await flushPromises();
    expect(wrapper.find('.error-state').exists()).toBe(true);
    expect(wrapper.text()).toContain('评论没能加载出来');
    expect(wrapper.text()).toContain('网络开小差了');
    await buttonByText(wrapper, '重新加载').trigger('click');
    await flushPromises();
    expect(wrapper.find('.error-state').exists()).toBe(false);
    expect(wrapper.find('.post-comment__text').text()).toBe('重试后加载的评论');
  });

  it('加载更多失败显示行内错误与重试；重试成功后追加', async () => {
    vi.mocked(postsApi.fetchComments)
      .mockResolvedValueOnce({ items: [makeComment({ id: 21, content: '首条' })], total: 2, nextCursor: 'cursor-2' })
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了', 0))
      .mockResolvedValueOnce({ items: [makeComment({ id: 22, content: '次条' })], total: 2, nextCursor: null });
    const wrapper = mountComments(7);
    await flushPromises();
    await buttonByText(wrapper, '加载更多评论').trigger('click');
    await flushPromises();
    expect(wrapper.find('.post-comments__more-error').exists()).toBe(true);
    expect(wrapper.find('.post-comments__more-error').text()).toContain('加载更多评论失败');
    await buttonByText(wrapper, '重试').trigger('click');
    await flushPromises();
    expect(wrapper.find('.post-comments__more-error').exists()).toBe(false);
    expect(wrapper.findAll('.post-comment')).toHaveLength(2);
    expect(wrapper.find('.post-comments__end').text()).toContain('已经到底啦');
    expect(postsApi.fetchComments).toHaveBeenLastCalledWith(7, { cursor: 'cursor-2', limit: 20 });
  });
});

describe('PostComments 发布评论', () => {
  it('空内容禁用；填写后发布成功：插入最前、计数 +1、清空输入并 emit created', async () => {
    const wrapper = mountComments(7);
    await flushPromises();
    const textarea = wrapper.find('.post-comments__input');
    expect(buttonByText(wrapper, '发布评论').attributes('disabled')).toBeDefined();
    expect(wrapper.find('.char-count').text()).toBe('0/300');

    await textarea.setValue('好巧，我也常去操场！');
    expect(wrapper.find('.char-count').text()).toBe('10/300');
    expect(buttonByText(wrapper, '发布评论').attributes('disabled')).toBeUndefined();

    const created = makeComment({
      id: 901,
      content: '好巧，我也常去操场！',
      isOwn: true,
      canDelete: true,
      author: makeComment().author,
    });
    vi.mocked(postsApi.createComment).mockResolvedValueOnce(created);
    await buttonByText(wrapper, '发布评论').trigger('click');
    await flushPromises();
    expect(postsApi.createComment).toHaveBeenCalledWith(7, { content: '好巧，我也常去操场！' });
    expect(wrapper.findAll('.post-comment')).toHaveLength(1);
    expect(wrapper.find('.post-comment__text').text()).toBe('好巧，我也常去操场！');
    expect(wrapper.find('.post-comments__count').text()).toBe('1');
    expect(wrapper.emitted('created')).toEqual([[created]]);
    expect((wrapper.find('.post-comments__input').element as HTMLTextAreaElement).value).toBe('');
    expect(useToastStore().items.some((item) => item.kind === 'success')).toBe(true);
  });

  it('输入空白与超长：空白不提交；301 字时计数告警，Ctrl+Enter 给出错误且不调用接口', async () => {
    const wrapper = mountComments(7);
    await flushPromises();
    const textarea = wrapper.find('.post-comments__input');
    await textarea.setValue('   ');
    expect(buttonByText(wrapper, '发布评论').attributes('disabled')).toBeDefined();
    await textarea.trigger('keydown', { key: 'Enter', ctrlKey: true });
    await nextTick();
    expect(wrapper.find('.post-comments__error').text()).toContain('写点什么再发布吧');
    expect(postsApi.createComment).not.toHaveBeenCalled();

    await textarea.setValue('长'.repeat(301));
    expect(wrapper.find('.char-count').text()).toBe('301/300');
    expect(wrapper.find('.char-count').classes()).toContain('is-over');
    expect(wrapper.find('.post-comments__composer-hint').text()).toContain('评论最多 300 字');
    expect(buttonByText(wrapper, '发布评论').attributes('disabled')).toBeDefined();
    await textarea.trigger('keydown', { key: 'Enter', ctrlKey: true });
    await nextTick();
    expect(wrapper.find('.post-comments__error').text()).toContain('评论最多 300 字');
    expect(postsApi.createComment).not.toHaveBeenCalled();

    await textarea.setValue('长'.repeat(300));
    expect(wrapper.find('.char-count').classes()).not.toContain('is-over');
    expect(buttonByText(wrapper, '发布评论').attributes('disabled')).toBeUndefined();
  });

  it('发布失败（敏感词）：行内显示错误、保留输入、不 emit created', async () => {
    vi.mocked(postsApi.createComment).mockRejectedValueOnce(
      new ApiError('SENSITIVE_CONTENT', '内容包含不适合发布的信息，请修改后再试', 400),
    );
    const wrapper = mountComments(7);
    await flushPromises();
    await wrapper.find('.post-comments__input').setValue('加我微信买答案');
    await buttonByText(wrapper, '发布评论').trigger('click');
    await flushPromises();
    expect(wrapper.find('.post-comments__error').text()).toContain('内容包含不适合发布的信息');
    expect(wrapper.emitted('created')).toBeUndefined();
    expect((wrapper.find('.post-comments__input').element as HTMLTextAreaElement).value).toBe('加我微信买答案');
    expect(wrapper.find('.post-comments__count').text()).toBe('0');
  });
});

describe('PostComments 删除 / 举报 / 聚焦', () => {
  it('canDelete 才显示删除；二次确认后删除成功：移除、计数 -1、emit deleted；取消不调用接口', async () => {
    const mine = makeComment({
      id: 55,
      content: '我的评论',
      isOwn: true,
      canDelete: true,
      author: makeComment().author,
    });
    const other = makeComment({ id: 56, content: '别人的评论', canDelete: false });
    vi.mocked(postsApi.fetchComments).mockResolvedValueOnce({
      items: [mine, other],
      total: 2,
      nextCursor: null,
    });
    const wrapper = mountComments(7);
    await flushPromises();
    const items = wrapper.findAll('.post-comment');
    expect(items[0]!.find('.post-comment__action--danger').exists()).toBe(true);
    expect(items[1]!.find('.post-comment__action--danger').exists()).toBe(false);
    expect(items[0]!.find('.post-comment__self').text()).toBe('我');

    // 取消
    await items[0]!.find('.post-comment__action--danger').trigger('click');
    await nextTick();
    expect(wrapper.find('.confirm').exists()).toBe(true);
    expect(wrapper.find('.confirm').text()).toContain('删除这条评论？');
    await wrapper.find('.confirm__actions .btn--outline').trigger('click');
    await nextTick();
    expect(wrapper.find('.confirm').exists()).toBe(false);
    expect(postsApi.deleteComment).not.toHaveBeenCalled();
    expect(wrapper.findAll('.post-comment')).toHaveLength(2);

    // 确认
    await wrapper.findAll('.post-comment')[0]!.find('.post-comment__action--danger').trigger('click');
    await nextTick();
    await wrapper.find('.confirm__actions .btn--danger').trigger('click');
    await flushPromises();
    expect(postsApi.deleteComment).toHaveBeenCalledWith(55);
    expect(wrapper.findAll('.post-comment')).toHaveLength(1);
    expect(wrapper.find('.post-comments__count').text()).toBe('1');
    expect(wrapper.emitted('deleted')).toEqual([[mine]]);
    expect(useToastStore().items.some((item) => item.kind === 'success')).toBe(true);
  });

  it('删除评论失败：提示错误、保留评论、不 emit deleted', async () => {
    vi.mocked(postsApi.deleteComment).mockRejectedValueOnce(
      new ApiError('NETWORK_ERROR', '网络开小差了', 0),
    );
    const mine = makeComment({ id: 55, canDelete: true, isOwn: true });
    vi.mocked(postsApi.fetchComments).mockResolvedValueOnce({ items: [mine], total: 1, nextCursor: null });
    const wrapper = mountComments(7);
    await flushPromises();
    await wrapper.find('.post-comment__action--danger').trigger('click');
    await nextTick();
    await wrapper.find('.confirm__actions .btn--danger').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('.post-comment')).toHaveLength(1);
    expect(wrapper.find('.post-comments__count').text()).toBe('1');
    expect(wrapper.emitted('deleted')).toBeUndefined();
    expect(useToastStore().items.some((item) => item.kind === 'error')).toBe(true);
  });

  it('举报评论：打开举报弹层并提交 targetType=COMMENT 的举报', async () => {
    const comment = makeComment({ id: 70, content: '可疑评论' });
    vi.mocked(postsApi.fetchComments).mockResolvedValueOnce({ items: [comment], total: 1, nextCursor: null });
    const wrapper = mountComments(7);
    await flushPromises();
    const reportBtn = wrapper
      .findAll('.post-comment__action')
      .find((item) => item.text().includes('举报'));
    expect(reportBtn).toBeTruthy();
    await reportBtn!.trigger('click');
    await nextTick();
    expect(wrapper.find('.feed-report').exists()).toBe(true);
    expect(wrapper.find('.modal__title').text()).toBe('举报这条评论');
    await wrapper.findAll('input[type="radio"]')[1].setValue(true);
    await buttonByText(wrapper, '提交举报').trigger('click');
    await flushPromises();
    expect(postsApi.createReport).toHaveBeenCalledWith({
      targetType: 'COMMENT',
      targetId: 70,
      reason: 'HARASSMENT',
      detail: undefined,
    });
    expect(wrapper.emitted('deleted')).toBeUndefined();
    expect(wrapper.findAll('.post-comment')).toHaveLength(1);
  });

  it('点击评论作者 emit open-profile', async () => {
    const comment = makeComment({ id: 80, author: makeComment().author });
    vi.mocked(postsApi.fetchComments).mockResolvedValueOnce({ items: [comment], total: 1, nextCursor: null });
    const wrapper = mountComments(7);
    await flushPromises();
    await wrapper.find('.post-comment__author').trigger('click');
    expect(wrapper.emitted('open-profile')).toEqual([[comment.author.id]]);
  });

  it('autofocus=true 时挂载后聚焦评论输入框并 emit focus-consumed；false 时不抢焦点', async () => {
    const wrapper = mountComments(7, { autofocus: true });
    await flushPromises();
    await nextTick();
    const input = wrapper.find('.post-comments__input').element as HTMLTextAreaElement;
    expect(document.activeElement).toBe(input);
    expect(wrapper.emitted('focus-consumed')).toHaveLength(1);

    const quiet = mountComments(8, { autofocus: false });
    await flushPromises();
    await nextTick();
    const quietInput = quiet.find('.post-comments__input').element as HTMLTextAreaElement;
    expect(document.activeElement).not.toBe(quietInput);
    expect(quiet.emitted('focus-consumed')).toBeUndefined();
  });

  it('切换 postId 时重新加载该动态的评论并清空输入', async () => {
    vi.mocked(postsApi.fetchComments)
      .mockResolvedValueOnce({ items: [makeComment({ id: 1, content: '动态 7 的评论' })], total: 1, nextCursor: null })
      .mockResolvedValueOnce({ items: [makeComment({ id: 2, content: '动态 8 的评论' })], total: 1, nextCursor: null });
    const wrapper = mountComments(7);
    await flushPromises();
    await wrapper.find('.post-comments__input').setValue('还没发出去');
    expect(wrapper.find('.post-comment__text').text()).toBe('动态 7 的评论');
    await wrapper.setProps({ postId: 8 });
    await flushPromises();
    expect(postsApi.fetchComments).toHaveBeenLastCalledWith(8, { limit: 20 });
    expect(wrapper.find('.post-comment__text').text()).toBe('动态 8 的评论');
    expect((wrapper.find('.post-comments__input').element as HTMLTextAreaElement).value).toBe('');
  });
});
