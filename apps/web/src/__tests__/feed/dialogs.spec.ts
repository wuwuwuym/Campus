import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import { nextTick, reactive } from 'vue';
import type { Pinia } from 'pinia';
import type { PostView, ReportTargetType } from '@meet/shared';
import ReportDialog from '@/components/feed/ReportDialog.vue';
import RepostDialog from '@/components/feed/RepostDialog.vue';
import { ApiError } from '@/api/errors';
import { useFeedStore } from '@/stores/feed';
import { useToastStore } from '@/stores/toast';
import * as postsApi from '@/api/posts';
import { createTestPinia, cleanupDom } from './helpers';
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

let pinia: Pinia;

beforeEach(() => {
  pinia = createTestPinia();
  vi.mocked(postsApi.createReport).mockResolvedValue({ id: 88 });
  vi.mocked(postsApi.repostPost).mockResolvedValue(makePost({ id: 900 }));
});

afterEach(() => {
  cleanupDom();
});

function mountReport(
  props: { open?: boolean; targetType?: ReportTargetType; targetId?: number } = {},
): VueWrapper {
  return mount(ReportDialog, {
    props: { open: true, targetType: 'POST', targetId: 7, ...props },
    global: { plugins: [pinia], stubs: { teleport: true } },
    attachTo: document.body,
  });
}

function buttonByText(wrapper: VueWrapper, text: string) {
  const button = wrapper.findAll('button').find((item) => item.text().includes(text));
  if (!button) throw new Error('未找到按钮：' + text);
  return button;
}

describe('ReportDialog 举报弹层', () => {
  it('渲染 6 种原因单选与补充说明计数；未选原因时提示且不提交', async () => {
    const wrapper = mountReport();
    expect(wrapper.find('.modal__title').text()).toBe('举报这条动态');
    expect(wrapper.text()).toContain('不会通知被举报人');
    const reasons = wrapper.findAll('.feed-report__reason');
    expect(reasons.map((item) => item.text())).toEqual([
      '垃圾广告',
      '骚扰攻击',
      '色情低俗',
      '违法违规',
      '虚假信息',
      '其他',
    ]);
    expect(wrapper.findAll('input[type="radio"]')).toHaveLength(6);
    expect(wrapper.find('.char-count').text()).toBe('0/200');

    await buttonByText(wrapper, '提交举报').trigger('click');
    await flushPromises();
    expect(wrapper.find('.feed-report__error').text()).toContain('请先选择一个举报原因');
    expect(postsApi.createReport).not.toHaveBeenCalled();
    expect(wrapper.emitted('update:open')).toBeUndefined();
    wrapper.unmount();
  });

  it('选择原因并填写说明后提交成功：trim 后传参、提示已收到举报并关闭', async () => {
    const wrapper = mountReport();
    await wrapper.findAll('input[type="radio"]')[0].setValue(true);
    expect(wrapper.findAll('.feed-report__reason')[0].classes()).toContain('is-selected');
    await wrapper.find('.feed-report__detail').setValue('  有广告引流  ');
    expect(wrapper.find('.char-count').text()).toBe('9/200');
    await buttonByText(wrapper, '提交举报').trigger('click');
    await flushPromises();
    expect(postsApi.createReport).toHaveBeenCalledWith({
      targetType: 'POST',
      targetId: 7,
      reason: 'SPAM',
      detail: '有广告引流',
    });
    expect(wrapper.emitted('submitted')).toEqual([[88]]);
    expect(wrapper.emitted('update:open')).toEqual([[false]]);
    expect(useToastStore().items.some((item) => item.kind === 'success')).toBe(true);
    expect(useToastStore().items.some((item) => item.message === '已收到举报，我们会尽快核实处理')).toBe(true);
    wrapper.unmount();
  });

  it('补充说明超过 200 字：计数告警，提交给出错误且不调用接口', async () => {
    const wrapper = mountReport();
    await wrapper.findAll('input[type="radio"]')[1].setValue(true);
    await wrapper.find('.feed-report__detail').setValue('长'.repeat(201));
    expect(wrapper.find('.char-count').text()).toBe('201/200');
    expect(wrapper.find('.char-count').classes()).toContain('is-over');
    await buttonByText(wrapper, '提交举报').trigger('click');
    await flushPromises();
    expect(wrapper.find('.feed-report__error').text()).toContain('补充说明最多 200 字');
    expect(postsApi.createReport).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('重复举报（409 REPORT_DUPLICATE）：在弹层内提示错误并保留选择', async () => {
    vi.mocked(postsApi.createReport).mockRejectedValueOnce(
      new ApiError('REPORT_DUPLICATE', '你已经举报过这条内容啦', 409),
    );
    const wrapper = mountReport();
    await wrapper.findAll('input[type="radio"]')[2].setValue(true);
    await buttonByText(wrapper, '提交举报').trigger('click');
    await flushPromises();
    expect(wrapper.find('.feed-report__error').text()).toContain('你已经举报过这条内容啦');
    expect(wrapper.emitted('submitted')).toBeUndefined();
    expect(wrapper.emitted('update:open')).toBeUndefined();
    expect((wrapper.findAll('input[type="radio"]')[2].element as HTMLInputElement).checked).toBe(true);
    expect(wrapper.find('.feed-report').exists()).toBe(true);
    wrapper.unmount();
  });

  it('评论举报：标题为「举报这条评论」，提交 targetType=COMMENT 且空说明为 undefined', async () => {
    const wrapper = mountReport({ targetType: 'COMMENT', targetId: 55 });
    expect(wrapper.find('.modal__title').text()).toBe('举报这条评论');
    await wrapper.findAll('input[type="radio"]')[5].setValue(true);
    await buttonByText(wrapper, '提交举报').trigger('click');
    await flushPromises();
    expect(postsApi.createReport).toHaveBeenCalledWith({
      targetType: 'COMMENT',
      targetId: 55,
      reason: 'OTHER',
      detail: undefined,
    });
    wrapper.unmount();
  });

  it('取消 / 关闭按钮不调用接口并关闭弹层', async () => {
    const wrapper = mountReport();
    await buttonByText(wrapper, '取消').trigger('click');
    expect(wrapper.emitted('update:open')).toEqual([[false]]);
    await wrapper.find('.modal__close').trigger('click');
    expect(wrapper.emitted('update:open')).toEqual([[false], [false]]);
    expect(postsApi.createReport).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});

function mountRepost(post: PostView, open = true): VueWrapper {
  return mount(RepostDialog, {
    props: { open, post },
    global: { plugins: [pinia], stubs: { teleport: true } },
    attachTo: document.body,
  });
}

describe('RepostDialog 引用转发弹层', () => {
  it('展示原动态摘要；转发语 0–300；提交成功后插入列表、原动态计数 +1 并关闭', async () => {
    const original = reactive(
      makePost({
        id: 300,
        content: '周末一起去看展吗？学校旁边新开的美术馆。',
        repostCount: 2,
        author: makeUser({ id: 2, nickname: '周予安' }),
      }),
    );
    const feedStore = useFeedStore();
    feedStore.posts = [original];
    const created = makePost({
      id: 301,
      content: '',
      repostOfId: 300,
      quoted: makeQuoted({ id: 300, content: original.content, author: original.author }),
      author: makeUser({ id: 1, nickname: '林小满' }),
    });
    vi.mocked(postsApi.repostPost).mockResolvedValueOnce(created);

    const wrapper = mountRepost(original);
    expect(wrapper.find('.modal__title').text()).toBe('引用转发');
    expect(wrapper.find('.feed-repost__original-author').text()).toContain('周予安');
    expect(wrapper.find('.feed-repost__original-excerpt').text()).toContain('周末一起去看展吗');
    expect(wrapper.find('.char-count').text()).toBe('0/300');
    await wrapper.find('.feed-repost__textarea').setValue('太有共鸣了');
    expect(wrapper.find('.char-count').text()).toBe('5/300');

    await buttonByText(wrapper, '转发动态').trigger('click');
    await flushPromises();
    expect(postsApi.repostPost).toHaveBeenCalledWith(300, { content: '太有共鸣了' });
    expect(original.repostCount).toBe(3);
    expect(feedStore.posts.map((post) => post.id)).toEqual([301, 300]);
    expect(feedStore.posts[0]?.repostCount).toBe(0);
    expect(feedStore.posts[1]?.repostCount).toBe(3);
    expect(wrapper.emitted('reposted')).toEqual([[created]]);
    expect(wrapper.emitted('update:open')).toEqual([[false]]);
    expect(useToastStore().items.some((item) => item.kind === 'success')).toBe(true);
    wrapper.unmount();
  });

  it('转发语可留空：直接转发原动态', async () => {
    const original = makePost({ id: 310, content: '', media: [{ type: 'IMAGE', url: '/a.jpg' }, { type: 'IMAGE', url: '/b.jpg' }] });
    const feedStore = useFeedStore();
    feedStore.posts = [original];
    const created = makePost({ id: 311, repostOfId: 310, quoted: makeQuoted({ id: 310, content: '' }) });
    vi.mocked(postsApi.repostPost).mockResolvedValueOnce(created);

    const wrapper = mountRepost(original);
    expect(wrapper.find('.feed-repost__original-excerpt').text()).toBe('分享了 2 张图片');
    expect(buttonByText(wrapper, '转发动态').attributes('disabled')).toBeUndefined();
    await buttonByText(wrapper, '转发动态').trigger('click');
    await flushPromises();
    expect(postsApi.repostPost).toHaveBeenCalledWith(310, { content: undefined });
    expect(original.repostCount).toBe(1);
    expect(feedStore.posts[0]?.id).toBe(311);
    wrapper.unmount();
  });

  it('超过 300 字：计数告警、提交按钮禁用；压到 300 字后可提交', async () => {
    const original = makePost({ id: 320, repostCount: 0 });
    const feedStore = useFeedStore();
    feedStore.posts = [original];
    vi.mocked(postsApi.repostPost).mockResolvedValueOnce(makePost({ id: 321, repostOfId: 320 }));

    const wrapper = mountRepost(original);
    await wrapper.find('.feed-repost__textarea').setValue('长'.repeat(301));
    expect(wrapper.find('.char-count').text()).toBe('301/300');
    expect(wrapper.find('.char-count').classes()).toContain('is-over');
    expect(wrapper.find('.feed-repost .field__hint').text()).toContain('转发语最多 300 字');
    expect(buttonByText(wrapper, '转发动态').attributes('disabled')).toBeDefined();
    await buttonByText(wrapper, '转发动态').trigger('click');
    await flushPromises();
    expect(postsApi.repostPost).not.toHaveBeenCalled();

    await wrapper.find('.feed-repost__textarea').setValue('长'.repeat(300));
    expect(wrapper.find('.char-count').classes()).not.toContain('is-over');
    expect(buttonByText(wrapper, '转发动态').attributes('disabled')).toBeUndefined();
    await buttonByText(wrapper, '转发动态').trigger('click');
    await flushPromises();
    expect(postsApi.repostPost).toHaveBeenCalledTimes(1);
    expect((vi.mocked(postsApi.repostPost).mock.calls[0]?.[1] as { content: string }).content).toHaveLength(300);
    wrapper.unmount();
  });

  it('提交失败（如原动态已不可用）：弹层内提示错误、保留转发语且不插入列表', async () => {
    vi.mocked(postsApi.repostPost).mockRejectedValueOnce(
      new ApiError('NOT_FOUND', '内容不存在或已不可用', 404),
    );
    const original = makePost({ id: 330, repostCount: 0 });
    const feedStore = useFeedStore();
    feedStore.posts = [original];
    const wrapper = mountRepost(original);
    await wrapper.find('.feed-repost__textarea').setValue('想转发');
    await buttonByText(wrapper, '转发动态').trigger('click');
    await flushPromises();
    expect(wrapper.find('.feed-repost__error').text()).toContain('内容不存在或已不可用');
    expect(wrapper.emitted('reposted')).toBeUndefined();
    expect(wrapper.emitted('update:open')).toBeUndefined();
    expect((wrapper.find('.feed-repost__textarea').element as HTMLTextAreaElement).value).toBe('想转发');
    expect(original.repostCount).toBe(0);
    expect(feedStore.posts.map((post) => post.id)).toEqual([330]);
    wrapper.unmount();
  });

  it('提交中防重复：按钮进入 loading 且忽略二次点击/关闭；成功后关闭', async () => {
    let resolveRepost!: (value: PostView) => void;
    vi.mocked(postsApi.repostPost).mockImplementationOnce(
      () => new Promise<PostView>((resolve) => { resolveRepost = resolve; }),
    );
    const original = makePost({ id: 340, repostCount: 0 });
    const feedStore = useFeedStore();
    feedStore.posts = [original];
    const created = makePost({ id: 341, repostOfId: 340 });
    const wrapper = mountRepost(original);
    await buttonByText(wrapper, '转发动态').trigger('click');
    await nextTick();
    const pending = buttonByText(wrapper, '转发中');
    expect(pending.classes()).toContain('is-loading');
    expect(pending.attributes('disabled')).toBeDefined();
    await pending.trigger('click');
    await wrapper.find('.modal__close').trigger('click');
    await nextTick();
    expect(postsApi.repostPost).toHaveBeenCalledTimes(1);
    expect(wrapper.emitted('update:open')).toBeUndefined();

    resolveRepost(created);
    await flushPromises();
    expect(wrapper.emitted('reposted')).toEqual([[created]]);
    expect(wrapper.emitted('update:open')).toEqual([[false]]);
    wrapper.unmount();
  });

  it('取消关闭后再次打开会清空转发语与错误', async () => {
    const wrapper = mountRepost(makePost({ id: 350, repostCount: 0 }));
    await wrapper.find('.feed-repost__textarea').setValue('写了一半');
    await buttonByText(wrapper, '取消').trigger('click');
    expect(wrapper.emitted('update:open')).toEqual([[false]]);
    await wrapper.setProps({ open: false });
    await wrapper.setProps({ open: true });
    expect((wrapper.find('.feed-repost__textarea').element as HTMLTextAreaElement).value).toBe('');
    expect(wrapper.find('.char-count').text()).toBe('0/300');
    wrapper.unmount();
  });
});
