import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';
import type { Pinia } from 'pinia';
import type { UploadResult } from '@meet/shared';
import PostComposer from '@/components/feed/PostComposer.vue';
import { ApiError } from '@/api/errors';
import { useToastStore } from '@/stores/toast';
import * as postsApi from '@/api/posts';
import { uploadFile } from '@/api/upload';
import { readVideoDuration } from '@/utils/upload';
import { createTestPinia, cleanupDom } from './helpers';
import { makePost, makeUser } from './fixtures';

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

vi.mock('@/api/upload', () => ({ uploadFile: vi.fn() }));

vi.mock('@/utils/upload', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/upload')>();
  return { ...actual, readVideoDuration: vi.fn() };
});

let pinia: Pinia;
const wrappers: VueWrapper[] = [];

const DEFAULT_UPLOAD: UploadResult = {
  url: '/uploads/post-image/default.jpg',
  purpose: 'post-image',
  type: 'IMAGE',
  size: 1024,
};

function imgFile(name = 'a.jpg', type = 'image/jpeg'): File {
  return new File([new Uint8Array(64)], name, { type });
}

function videoFile(name = 'v.mp4', type = 'video/mp4'): File {
  return new File([new Uint8Array(64)], name, { type });
}

function withSize(file: File, size: number): File {
  Object.defineProperty(file, 'size', { value: size, configurable: true });
  return file;
}

beforeEach(() => {
  pinia = createTestPinia();
  vi.mocked(uploadFile).mockImplementation(async (file, purpose) => {
    const name = file instanceof File ? file.name : 'file';
    return {
      url: '/uploads/' + purpose + '/' + name,
      purpose,
      type: purpose === 'post-video' ? 'VIDEO' : 'IMAGE',
      size: 1024,
    };
  });
  vi.mocked(readVideoDuration).mockResolvedValue(12);
  vi.mocked(postsApi.createPost).mockImplementation(async (input) =>
    makePost({
      id: 900,
      content: input.content ?? '',
      media: input.media ?? [],
      isOwn: true,
      author: makeUser({ id: 1, nickname: '林小满', school: { id: 1, name: '青禾大学' } }),
    }),
  );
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

function mountComposer(open = true): VueWrapper {
  const wrapper = mount(PostComposer, {
    props: { open },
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

async function selectFiles(wrapper: VueWrapper, selector: string, files: File[]): Promise<void> {
  const input = wrapper.find(selector);
  Object.defineProperty(input.element, 'files', { value: files, configurable: true });
  await input.trigger('change');
}

describe('PostComposer 文本校验与发布', () => {
  it('初始禁用提交并提示；文本与媒体不能同时为空；输入后可发布纯文字动态', async () => {
    const wrapper = mountComposer();
    const submit = () => buttonByText(wrapper, '发布动态');
    expect(submit().attributes('disabled')).toBeDefined();
    expect(wrapper.find('.char-count').text()).toBe('0/1000');
    expect(wrapper.find('.post-composer__note').text()).toContain('写点什么，或添加图片 / 视频再发布');

    await wrapper.find('.post-composer__textarea').setValue('   ');
    expect(submit().attributes('disabled')).toBeDefined();

    await wrapper.find('.post-composer__textarea').setValue('今天操场风很舒服');
    expect(wrapper.find('.char-count').text()).toBe('8/1000');
    expect(submit().attributes('disabled')).toBeUndefined();
    await submit().trigger('click');
    await flushPromises();
    expect(postsApi.createPost).toHaveBeenCalledWith({ content: '今天操场风很舒服' });
    expect(wrapper.emitted('published')).toHaveLength(1);
    expect(wrapper.emitted('update:open')).toEqual([[false]]);
    expect(useToastStore().items.some((item) => item.kind === 'success')).toBe(true);
  });

  it('超过 1000 字：计数 is-over、提交禁用并提示；压到 1000 字后可提交', async () => {
    const wrapper = mountComposer();
    const textarea = wrapper.find('.post-composer__textarea');
    await textarea.setValue('长'.repeat(1001));
    expect(wrapper.find('.char-count').text()).toBe('1001/1000');
    expect(wrapper.find('.char-count').classes()).toContain('is-over');
    expect(buttonByText(wrapper, '发布动态').attributes('disabled')).toBeDefined();
    expect(wrapper.find('.post-composer__note').text()).toContain('正文最多 1000 字');
    await buttonByText(wrapper, '发布动态').trigger('click');
    await flushPromises();
    expect(postsApi.createPost).not.toHaveBeenCalled();

    await textarea.setValue('长'.repeat(1000));
    expect(wrapper.find('.char-count').classes()).not.toContain('is-over');
    expect(buttonByText(wrapper, '发布动态').attributes('disabled')).toBeUndefined();
  });

  it('提交中：按钮 loading 防重复、阻止关闭；成功后发布并关闭', async () => {
    let resolveCreate!: (value: ReturnType<typeof makePost>) => void;
    vi.mocked(postsApi.createPost).mockImplementationOnce(
      () => new Promise((resolve) => { resolveCreate = resolve; }),
    );
    const wrapper = mountComposer();
    await wrapper.find('.post-composer__textarea').setValue('慢慢来的一条动态');
    await buttonByText(wrapper, '发布动态').trigger('click');
    await nextTick();
    const pending = buttonByText(wrapper, '发布中');
    expect(pending.classes()).toContain('is-loading');
    expect(pending.attributes('disabled')).toBeDefined();
    await pending.trigger('click');
    await wrapper.find('.modal__close').trigger('click');
    await nextTick();
    expect(postsApi.createPost).toHaveBeenCalledTimes(1);
    expect(wrapper.emitted('update:open')).toBeUndefined();
    expect(wrapper.find('.confirm').exists()).toBe(false);

    const created = makePost({ id: 905, content: '慢慢来的一条动态', isOwn: true });
    resolveCreate(created);
    await flushPromises();
    expect(wrapper.emitted('published')).toEqual([[created]]);
    expect(wrapper.emitted('update:open')).toEqual([[false]]);
    expect((wrapper.find('.post-composer__textarea').element as HTMLTextAreaElement).value).toBe('');
  });

  it('敏感词等服务端错误：在弹层内显示、保留输入、不关闭，修改后可再次提交', async () => {
    vi.mocked(postsApi.createPost)
      .mockRejectedValueOnce(new ApiError('SENSITIVE_CONTENT', '内容包含不适合发布的信息，请修改后再试', 400))
      .mockResolvedValueOnce(makePost({ id: 906, content: '修改后的内容', isOwn: true }));
    const wrapper = mountComposer();
    const textarea = wrapper.find('.post-composer__textarea');
    await textarea.setValue('加我微信买答案');
    await buttonByText(wrapper, '发布动态').trigger('click');
    await flushPromises();
    expect(wrapper.find('.post-composer__error').text()).toContain('内容包含不适合发布的信息，请修改后再试');
    expect(wrapper.emitted('published')).toBeUndefined();
    expect(wrapper.emitted('update:open')).toBeUndefined();
    expect((wrapper.find('.post-composer__textarea').element as HTMLTextAreaElement).value).toBe('加我微信买答案');

    await wrapper.find('.post-composer__textarea').setValue('修改后的内容');
    await buttonByText(wrapper, '发布动态').trigger('click');
    await flushPromises();
    expect(postsApi.createPost).toHaveBeenLastCalledWith({ content: '修改后的内容' });
    expect(wrapper.emitted('published')).toHaveLength(1);
    expect(wrapper.emitted('update:open')).toEqual([[false]]);
  });
});

describe('PostComposer 图片上传', () => {
  it('选择图片逐张上传：本地预览、进度、上传中禁用提交；成功后带媒体发布', async () => {
    let resolveFirst!: (value: UploadResult) => void;
    vi.mocked(uploadFile).mockImplementationOnce((_file, purpose, options) => {
      options?.onProgress?.(40);
      return new Promise<UploadResult>((resolve) => { resolveFirst = resolve; });
    });
    const wrapper = mountComposer();
    await selectFiles(wrapper, '.post-composer__file--image', [imgFile('a.jpg'), imgFile('b.jpg')]);
    await nextTick();

    expect(wrapper.findAll('.post-composer__thumb')).toHaveLength(2);
    expect(wrapper.find('.post-composer__thumb').classes()).toContain('is-uploading');
    expect(wrapper.find('.post-composer__thumb-mask').text()).toContain('上传中 40%');
    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(buttonByText(wrapper, '发布动态').attributes('disabled')).toBeDefined();
    expect(wrapper.find('.post-composer__note').text()).toContain('媒体还在上传');
    // 上传中不提供继续添加，避免并发队列
    expect(wrapper.find('.post-composer__add-tile').exists()).toBe(false);

    resolveFirst({ url: '/uploads/post-image/a.jpg', purpose: 'post-image', type: 'IMAGE', size: 64 });
    await flushPromises();
    expect(uploadFile).toHaveBeenCalledTimes(2);
    expect(wrapper.find('.post-composer__add-tile').text()).toContain('2/9');
    expect(uploadFile).toHaveBeenNthCalledWith(1, expect.any(File), 'post-image', expect.any(Object));
    expect(uploadFile).toHaveBeenNthCalledWith(2, expect.any(File), 'post-image', expect.any(Object));
    expect(wrapper.findAll('.post-composer__thumb').every((thumb) => thumb.classes().includes('is-done'))).toBe(true);
    expect(wrapper.find('.post-composer__thumb-mask').exists()).toBe(false);

    await wrapper.find('.post-composer__textarea').setValue('配图动态');
    expect(buttonByText(wrapper, '发布动态').attributes('disabled')).toBeUndefined();
    await buttonByText(wrapper, '发布动态').trigger('click');
    await flushPromises();
    expect(postsApi.createPost).toHaveBeenCalledWith({
      content: '配图动态',
      media: [
        { type: 'IMAGE', url: '/uploads/post-image/a.jpg' },
        { type: 'IMAGE', url: '/uploads/post-image/b.jpg' },
      ],
    });
    expect(wrapper.emitted('published')).toHaveLength(1);
  });

  it('图片上传失败：失败态可重试，失败期间禁用提交；重试成功后可发布', async () => {
    vi.mocked(uploadFile).mockRejectedValueOnce(
      new ApiError('UPLOAD_TOO_LARGE', '文件太大了，请压缩或换一个文件', 413),
    );
    const wrapper = mountComposer();
    await wrapper.find('.post-composer__textarea').setValue('带图文字');
    await selectFiles(wrapper, '.post-composer__file--image', [imgFile('fail.jpg')]);
    await flushPromises();
    const thumb = wrapper.find('.post-composer__thumb');
    expect(thumb.classes()).toContain('is-failed');
    expect(thumb.text()).toContain('上传失败');
    expect(wrapper.find('.post-composer__note').text()).toContain('有媒体上传失败');
    expect(buttonByText(wrapper, '发布动态').attributes('disabled')).toBeDefined();
    await buttonByText(wrapper, '发布动态').trigger('click');
    await flushPromises();
    expect(postsApi.createPost).not.toHaveBeenCalled();

    await wrapper.find('.post-composer__thumb-retry').trigger('click');
    await flushPromises();
    expect(uploadFile).toHaveBeenCalledTimes(2);
    expect(wrapper.find('.post-composer__thumb').classes()).toContain('is-done');
    expect(wrapper.find('.post-composer__thumb-retry').exists()).toBe(false);
    expect(buttonByText(wrapper, '发布动态').attributes('disabled')).toBeUndefined();
  });

  it('单张校验：类型不支持 / 超过 5MB 时提示且不发起上传；可移除失败项', async () => {
    const wrapper = mountComposer();
    await selectFiles(wrapper, '.post-composer__file--image', [imgFile('bad.bmp', 'image/bmp')]);
    await flushPromises();
    expect(wrapper.find('.post-composer__media-error').text()).toContain('动态图片仅支持 JPG、PNG、GIF、WebP 格式');
    expect(uploadFile).not.toHaveBeenCalled();
    expect(wrapper.findAll('.post-composer__thumb')).toHaveLength(0);

    await selectFiles(wrapper, '.post-composer__file--image', [withSize(imgFile('big.jpg'), 6 * 1024 * 1024)]);
    await flushPromises();
    expect(wrapper.find('.post-composer__media-error').text()).toContain('动态图片不能超过 5MB');
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('最多 9 张：一次选 10 张只保留 9 张并提示；满 9 张后不再添加', async () => {
    const wrapper = mountComposer();
    await selectFiles(
      wrapper,
      '.post-composer__file--image',
      Array.from({ length: 10 }, (_, index) => imgFile('p' + (index + 1) + '.jpg')),
    );
    await flushPromises();
    expect(wrapper.findAll('.post-composer__thumb')).toHaveLength(9);
    expect(uploadFile).toHaveBeenCalledTimes(9);
    expect(wrapper.find('.post-composer__media-error').text()).toContain('最多上传 9 张图片');
    expect(wrapper.find('.post-composer__add-tile').exists()).toBe(false);
    expect(buttonByText(wrapper, '添加图片').attributes('disabled')).toBeDefined();

    await selectFiles(wrapper, '.post-composer__file--image', [imgFile('p10.jpg')]);
    await flushPromises();
    expect(wrapper.findAll('.post-composer__thumb')).toHaveLength(9);
    expect(wrapper.find('.post-composer__media-error').text()).toContain('超出的 1 张没有添加');
    expect(uploadFile).toHaveBeenCalledTimes(9);
  });

  it('移除图片后释放预览并恢复数量限额', async () => {
    const wrapper = mountComposer();
    await selectFiles(wrapper, '.post-composer__file--image', [imgFile('a.jpg')]);
    await flushPromises();
    expect(wrapper.findAll('.post-composer__thumb')).toHaveLength(1);
    await wrapper.find('.post-composer__thumb-remove').trigger('click');
    await nextTick();
    expect(wrapper.findAll('.post-composer__thumb')).toHaveLength(0);
    expect(wrapper.find('.post-composer__add-tile').exists()).toBe(false);
    expect(buttonByText(wrapper, '添加图片').text()).toContain('添加图片');
  });
});

describe('PostComposer 视频上传与图片/视频互斥', () => {
  it('图片与视频互斥：选图片后添加视频禁用并提示；移除图片后可切换为视频', async () => {
    const wrapper = mountComposer();
    expect(buttonByText(wrapper, '添加视频').attributes('disabled')).toBeUndefined();
    await selectFiles(wrapper, '.post-composer__file--image', [imgFile('a.jpg')]);
    await flushPromises();
    expect(buttonByText(wrapper, '添加视频').attributes('disabled')).toBeDefined();
    expect(wrapper.find('.post-composer__mode-hint').text()).toContain('已选图片：视频先放一放');
    expect(wrapper.find('.post-composer__mode-hint').text()).toContain('移除全部图片后可切换为视频');

    // 即使绕过按钮直接触发文件选择，也不会混入视频
    await selectFiles(wrapper, '.post-composer__file--video', [videoFile('v.mp4')]);
    await flushPromises();
    expect(wrapper.find('.post-composer__video').exists()).toBe(false);
    expect(wrapper.find('.post-composer__media-error').text()).toContain('图片和视频不能同时发布');

    await wrapper.find('.post-composer__thumb-remove').trigger('click');
    await nextTick();
    expect(buttonByText(wrapper, '添加视频').attributes('disabled')).toBeUndefined();
    expect(wrapper.find('.post-composer__mode-hint').exists()).toBe(false);
    expect(wrapper.find('.post-composer__media-error').exists()).toBe(false);
  });

  it('选择视频：读取时长、上传、完成后图片按钮禁用；成功带视频发布', async () => {
    const wrapper = mountComposer();
    await selectFiles(wrapper, '.post-composer__file--video', [videoFile('v.mp4')]);
    await flushPromises();
    expect(readVideoDuration).toHaveBeenCalledTimes(1);
    expect(uploadFile).toHaveBeenCalledWith(expect.any(File), 'post-video', expect.any(Object));
    expect(wrapper.find('.post-composer__video').exists()).toBe(true);
    expect(wrapper.find('.post-composer__video').classes()).toContain('is-done');
    expect(buttonByText(wrapper, '添加图片').attributes('disabled')).toBeDefined();
    expect(wrapper.find('.post-composer__mode-hint').text()).toContain('已选视频：图片先放一放');

    await wrapper.find('.post-composer__textarea').setValue('看这个视频');
    await buttonByText(wrapper, '发布动态').trigger('click');
    await flushPromises();
    expect(postsApi.createPost).toHaveBeenCalledWith({
      content: '看这个视频',
      media: [{ type: 'VIDEO', url: '/uploads/post-video/v.mp4' }],
    });
    expect(wrapper.emitted('published')).toHaveLength(1);
  });

  it('视频预检：类型不支持 / 超过 50MB / 时长超过 60 秒 / 无法读取时长均不发起上传', async () => {
    const wrapper = mountComposer();
    await selectFiles(wrapper, '.post-composer__file--video', [videoFile('v.avi', 'video/avi')]);
    await flushPromises();
    expect(wrapper.find('.post-composer__media-error').text()).toContain('视频仅支持 MP4 或 WebM 格式');
    expect(readVideoDuration).not.toHaveBeenCalled();
    expect(uploadFile).not.toHaveBeenCalled();

    await selectFiles(wrapper, '.post-composer__file--video', [
      withSize(videoFile('big.mp4'), 51 * 1024 * 1024),
    ]);
    await flushPromises();
    expect(wrapper.find('.post-composer__media-error').text()).toContain('视频不能超过 50MB');
    expect(readVideoDuration).not.toHaveBeenCalled();

    vi.mocked(readVideoDuration).mockResolvedValueOnce(75);
    await selectFiles(wrapper, '.post-composer__file--video', [videoFile('long.mp4')]);
    await flushPromises();
    expect(wrapper.find('.post-composer__media-error').text()).toContain('视频时长需在 60 秒以内');
    expect(wrapper.find('.post-composer__video').exists()).toBe(false);
    expect(uploadFile).not.toHaveBeenCalled();

    vi.mocked(readVideoDuration).mockRejectedValueOnce(new Error('boom'));
    await selectFiles(wrapper, '.post-composer__file--video', [videoFile('broken.mp4')]);
    await flushPromises();
    expect(wrapper.find('.post-composer__media-error').text()).toContain('无法读取视频时长');
    expect(wrapper.find('.post-composer__video').exists()).toBe(false);
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('视频上传失败可重试；移除视频后可切回图片', async () => {
    vi.mocked(uploadFile).mockRejectedValueOnce(
      new ApiError('UPLOAD_TOO_LARGE', '文件太大了，请压缩或换一个文件', 413),
    );
    const wrapper = mountComposer();
    await wrapper.find('.post-composer__textarea').setValue('视频配文');
    await selectFiles(wrapper, '.post-composer__file--video', [videoFile('v.mp4')]);
    await flushPromises();
    expect(wrapper.find('.post-composer__video').classes()).toContain('is-failed');
    expect(wrapper.find('.post-composer__video').text()).toContain('视频上传失败');
    expect(wrapper.find('.post-composer__note').text()).toContain('有媒体上传失败');
    expect(buttonByText(wrapper, '发布动态').attributes('disabled')).toBeDefined();

    await wrapper.find('.post-composer__video-retry').trigger('click');
    await flushPromises();
    expect(uploadFile).toHaveBeenCalledTimes(2);
    expect(wrapper.find('.post-composer__video').classes()).toContain('is-done');
    expect(buttonByText(wrapper, '发布动态').attributes('disabled')).toBeUndefined();

    await wrapper.find('.post-composer__video-remove').trigger('click');
    await nextTick();
    expect(wrapper.find('.post-composer__video').exists()).toBe(false);
    expect(buttonByText(wrapper, '添加图片').attributes('disabled')).toBeUndefined();
    expect(buttonByText(wrapper, '添加视频').attributes('disabled')).toBeUndefined();
  });
});

describe('PostComposer 关闭确认', () => {
  it('无内容直接关闭；有未发布内容时 X / 取消需二次确认，可继续编辑或放弃', async () => {
    const wrapper = mountComposer();
    await buttonByText(wrapper, '取消').trigger('click');
    await nextTick();
    expect(wrapper.emitted('update:open')).toEqual([[false]]);
    expect(wrapper.find('.confirm').exists()).toBe(false);

    await wrapper.find('.post-composer__textarea').setValue('写了一半的动态');
    await wrapper.find('.modal__close').trigger('click');
    await nextTick();
    expect(wrapper.find('.confirm').exists()).toBe(true);
    expect(wrapper.find('.confirm').text()).toContain('放弃这次编辑吗？');
    expect(wrapper.emitted('update:open')).toEqual([[false]]);

    await wrapper.find('.confirm__actions .btn--outline').trigger('click');
    await nextTick();
    expect(wrapper.find('.confirm').exists()).toBe(false);
    expect(wrapper.find('.post-composer').exists()).toBe(true);
    expect((wrapper.find('.post-composer__textarea').element as HTMLTextAreaElement).value).toBe('写了一半的动态');
    expect(wrapper.emitted('update:open')).toEqual([[false]]);

    await buttonByText(wrapper, '取消').trigger('click');
    await nextTick();
    expect(wrapper.find('.confirm').exists()).toBe(true);
    await wrapper.find('.confirm__actions .btn--danger').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('update:open')).toEqual([[false], [false]]);
    expect(wrapper.find('.confirm').exists()).toBe(false);

    // 放弃后表单已清空：再次关闭无需确认
    await wrapper.find('.modal__close').trigger('click');
    await nextTick();
    expect(wrapper.find('.confirm').exists()).toBe(false);
    expect(wrapper.emitted('update:open')).toEqual([[false], [false], [false]]);
  });

  it('有已添加媒体（即使无文字）也视为未发布内容，需要确认', async () => {
    const wrapper = mountComposer();
    await selectFiles(wrapper, '.post-composer__file--image', [imgFile('a.jpg')]);
    await flushPromises();
    await wrapper.find('.modal__close').trigger('click');
    await nextTick();
    expect(wrapper.find('.confirm').exists()).toBe(true);
    expect(wrapper.emitted('update:open')).toBeUndefined();
  });
});
