import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import type { Identity, MeResponse, ProfileView } from '@meet/shared';
import { ApiError } from '@/api/errors';
import { useAuthStore } from '@/stores/auth';
import ProfileWizard from '@/components/profile/ProfileWizard.vue';

vi.mock('@/api/users', () => ({
  fetchMeOverview: vi.fn(),
  updateMyProfile: vi.fn(),
  updateMyPreferences: vi.fn(),
  fetchPublicProfile: vi.fn(),
  fetchUserPosts: vi.fn(),
}));
vi.mock('@/api/upload', () => ({
  uploadFile: vi.fn(),
}));

import * as usersApi from '@/api/users';
import * as uploadApi from '@/api/upload';

const MY_ID = 1;

const identity: Identity = {
  id: MY_ID,
  school: { id: 1, code: 'QH', name: '青禾大学' },
  studentNo: '20230101',
  status: 'ACTIVE',
  onboardingCompleted: false,
};

const savedProfile: ProfileView = {
  nickname: '林小满',
  avatarUrl: null,
  gender: 'FEMALE',
  birthDate: '2005-03-15',
  zodiac: 'PISCES',
  mbti: 'INFJ',
  personalityTags: ['慢热', '细腻'],
  hobbies: ['阅读', '音乐', '咖啡'],
  bio: '喜欢傍晚的操场和图书馆的窗边。',
  major: null,
  grade: null,
  preferredGender: 'SAME',
};

const existingProfile: ProfileView = {
  nickname: '林小满',
  avatarUrl: '/uploads/avatar/old.png',
  gender: 'FEMALE',
  birthDate: '2005-03-15',
  zodiac: 'PISCES',
  mbti: 'INFJ',
  personalityTags: ['慢热', '细腻'],
  hobbies: ['阅读', '音乐', '咖啡'],
  bio: '旧简介',
  major: '新闻与传播学院',
  grade: 'JUNIOR',
  preferredGender: 'OPPOSITE',
};

function meResponse(over: Partial<ProfileView> = {}): MeResponse {
  return {
    user: { ...identity, onboardingCompleted: true },
    profile: { ...savedProfile, ...over },
    stats: { followingCount: 0, followerCount: 0, mutualCount: 0 },
  };
}

let wrapper: VueWrapper | null = null;
let auth: ReturnType<typeof useAuthStore>;

function buttonByText(text: string) {
  const found = wrapper!.findAll('button').find((btn) => btn.text().includes(text));
  if (!found) throw new Error('button not found: ' + text);
  return found;
}

function activeStepTitle(): string {
  return wrapper!.get('.wizard-step.is-active .wizard-step__title').text();
}

async function clickRadio(id: string): Promise<void> {
  const radio = wrapper!.get(id);
  (radio.element as HTMLInputElement).checked = true;
  await radio.trigger('change');
  await nextTick();
}

async function nextStep(): Promise<void> {
  await buttonByText('下一步').trigger('click');
  await nextTick();
  await nextTick();
}

async function fillStep1(nickname = '林小满', birthDate = '2005-03-15'): Promise<void> {
  await wrapper!.get('#pf-nickname').setValue(nickname);
  await clickRadio('#pf-gender-FEMALE');
  await wrapper!.get('#pf-birthdate').setValue(birthDate);
}

async function fillStep2(): Promise<void> {
  await wrapper!.get('#pf-mbti-INFJ').trigger('click');
  const tags = wrapper!.findAll('#pf-personality-group button');
  for (const label of ['慢热', '细腻']) {
    await tags.find((btn) => btn.text() === label)!.trigger('click');
  }
  const hobbies = wrapper!.findAll('#pf-hobbies-group button');
  for (const label of ['阅读', '音乐', '咖啡']) {
    await hobbies.find((btn) => btn.text() === label)!.trigger('click');
  }
}

function personalityButton(label: string) {
  return wrapper!.findAll('#pf-personality-group button').find((btn) => btn.text() === label);
}

function hobbyButton(label: string) {
  return wrapper!.findAll('#pf-hobbies-group button').find((btn) => btn.text() === label);
}

beforeEach(() => {
  setActivePinia(createPinia());
  auth = useAuthStore();
  auth.user = { ...identity };
  auth.profile = null;
  auth.loaded = true;
  vi.mocked(usersApi.updateMyProfile).mockResolvedValue(meResponse());
  vi.mocked(uploadApi.uploadFile).mockResolvedValue({
    url: '/uploads/avatar/new.png',
    purpose: 'avatar',
    type: 'IMAGE',
    size: 128,
  });
  Object.defineProperty(URL, 'createObjectURL', { writable: true, configurable: true, value: vi.fn(() => 'blob:mock-avatar') });
  Object.defineProperty(URL, 'revokeObjectURL', { writable: true, configurable: true, value: vi.fn() });
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('ProfileWizard 三步资料引导（规格 8.2）', () => {
  it('展示认证身份（学校 + 学号）；空表单下一步被拦截并标出字段错误，聚焦到昵称', async () => {
    wrapper = mount(ProfileWizard, { props: { mode: 'onboarding', initialProfile: null }, attachTo: document.body });
    expect(wrapper.text()).toContain('青禾大学');
    expect(wrapper.text()).toContain('学号 20230101');
    expect(activeStepTitle()).toBe('基础资料');

    await nextStep();
    expect(activeStepTitle()).toBe('基础资料');
    expect(wrapper.text()).toContain('给自己起个昵称吧');
    expect(wrapper.text()).toContain('请选择性别');
    expect(wrapper.text()).toContain('请选择出生日期');
    expect(wrapper.find('#pf-nickname').attributes('aria-invalid')).toBe('true');
    await flushPromises();
    expect(document.activeElement?.id).toBe('pf-nickname');
    expect(usersApi.updateMyProfile).not.toHaveBeenCalled();
  });

  it('第 1 步：昵称、性别、生日（星座即时预览）与选填院系/年级', async () => {
    wrapper = mount(ProfileWizard, { props: { mode: 'onboarding', initialProfile: null } });
    await wrapper.get('#pf-nickname').setValue('林小满');
    expect(wrapper.text()).toContain('3/12');
    await clickRadio('#pf-gender-FEMALE');
    expect((wrapper.get('#pf-gender-FEMALE').element as HTMLInputElement).checked).toBe(true);
    await wrapper.get('#pf-birthdate').setValue('2005-03-15');
    expect(wrapper.text()).toContain('星座预览');
    expect(wrapper.text()).toContain('双鱼座');
    // 选填院系、年级
    await wrapper.get('#pf-major').setValue('新闻与传播学院');
    await clickRadio('#pf-grade-JUNIOR');
    expect(wrapper.text()).toContain('7/20');
    await nextStep();
    expect(activeStepTitle()).toBe('性格与爱好');
    // 步骤指示：第 1 步完成标记
    expect(wrapper.findAll('.wizard-step')[0].classes()).toContain('is-done');
  });

  it('生日晚于今天时给出错误且不进入下一步', async () => {
    wrapper = mount(ProfileWizard, { props: { mode: 'onboarding', initialProfile: null } });
    await fillStep1('林小满', '2099-01-01');
    await nextStep();
    expect(activeStepTitle()).toBe('基础资料');
    expect(wrapper.text()).toContain('出生日期不能晚于今天');
  });

  it('第 2 步：MBTI 16 型单选；性格标签 2–6 限选（满 6 后其余禁用）；爱好 3–8 限选（满 8 后其余禁用）', async () => {
    wrapper = mount(ProfileWizard, { props: { mode: 'onboarding', initialProfile: null } });
    await fillStep1();
    await nextStep();
    expect(activeStepTitle()).toBe('性格与爱好');
    expect(wrapper.findAll('.mbti-card')).toHaveLength(16);
    await wrapper.get('#pf-mbti-INFJ').trigger('click');
    expect(wrapper.get('#pf-mbti-INFJ').attributes('aria-pressed')).toBe('true');
    await wrapper.get('#pf-mbti-INFP').trigger('click');
    expect(wrapper.get('#pf-mbti-INFJ').attributes('aria-pressed')).toBe('false');
    expect(wrapper.get('#pf-mbti-INFP').attributes('aria-pressed')).toBe('true');

    // 性格：选 6 个后第 7 个禁用
    const selectedTags = ['慢热', '外向', '理性', '感性', '计划控', '随性'];
    for (const label of selectedTags) await personalityButton(label)!.trigger('click');
    expect(wrapper.get('#pf-personality-group').element.parentElement?.textContent).toContain('6/6');
    const extraTag = personalityButton('直球')!;
    expect(extraTag.attributes('disabled')).toBeDefined();
    await extraTag.trigger('click');
    expect(extraTag.classes()).not.toContain('is-selected');
    expect(personalityButton('慢热')!.classes()).toContain('is-selected');
    // 取消一个后可再选
    await personalityButton('慢热')!.trigger('click');
    expect(personalityButton('直球')!.attributes('disabled')).toBeUndefined();
    await personalityButton('直球')!.trigger('click');
    expect(personalityButton('直球')!.classes()).toContain('is-selected');

    // 爱好：选 8 个后第 9 个禁用
    const selectedHobbies = ['音乐', '电影', '阅读', '摄影', '绘画', '手作', '咖啡', '美食'];
    for (const label of selectedHobbies) await hobbyButton(label)!.trigger('click');
    expect(wrapper.get('#pf-hobbies-group').element.parentElement?.textContent).toContain('8/8');
    const extraHobby = hobbyButton('旅行')!;
    expect(extraHobby.attributes('disabled')).toBeDefined();
    await extraHobby.trigger('click');
    expect(extraHobby.classes()).not.toContain('is-selected');
    expect(wrapper.get('#pf-hobbies-group').element.parentElement?.textContent).toContain('8/8');
  });

  it('第 2 步缺标签 / 爱好时不能进入下一步，并显示错误提示', async () => {
    wrapper = mount(ProfileWizard, { props: { mode: 'onboarding', initialProfile: null } });
    await fillStep1();
    await nextStep();
    await wrapper.get('#pf-mbti-INFJ').trigger('click');
    await nextStep();
    expect(activeStepTitle()).toBe('性格与爱好');
    expect(wrapper.text()).toContain('请选择 2–6 个性格标签');
    expect(wrapper.text()).toContain('请选择 3–8 个爱好');
    // 只补性格，仍因爱好不足被拦截
    await personalityButton('慢热')!.trigger('click');
    await personalityButton('细腻')!.trigger('click');
    await nextStep();
    expect(activeStepTitle()).toBe('性格与爱好');
    expect(wrapper.text()).toContain('请选择 3–8 个爱好');
    expect(wrapper.text()).not.toContain('请选择 2–6 个性格标签');
  });

  it('第 3 步：公开资料预览（不含学号与生日）；简介超 160 字被拦截；提交完整 payload 并 emit saved', async () => {
    wrapper = mount(ProfileWizard, { props: { mode: 'onboarding', initialProfile: null } });
    await fillStep1();
    await nextStep();
    await fillStep2();
    await nextStep();
    expect(activeStepTitle()).toBe('介绍与期待');

    // 预览卡实时展示公开资料
    const preview = wrapper.get('.profile-preview');
    expect(preview.text()).toContain('林小满');
    expect(preview.text()).toContain('女生');
    expect(preview.text()).toContain('INFJ · 提倡者');
    expect(preview.text()).toContain('双鱼座');
    expect(preview.text()).toContain('青禾大学');
    expect(preview.text()).toContain('慢热');
    expect(preview.text()).toContain('阅读');
    expect(preview.text()).not.toContain('20230101');
    expect(preview.text()).not.toContain('2005-03-15');
    // 期望性别默认不限
    expect((wrapper.get('#pf-preferredGender-ANY').element as HTMLInputElement).checked).toBe(true);

    // 超长简介：计数变红并拦截
    await wrapper.get('#pf-bio').setValue('字'.repeat(161));
    expect(wrapper.text()).toContain('161/160');
    await buttonByText('开启觅特').trigger('click');
    await nextTick();
    expect(wrapper.text()).toContain('简介不能超过 160 个字符');
    expect(usersApi.updateMyProfile).not.toHaveBeenCalled();
    expect(wrapper.emitted('saved')).toBeUndefined();

    // 改为合法简介并选择期望性别「同性」
    await wrapper.get('#pf-bio').setValue('喜欢傍晚的操场和图书馆的窗边。');
    expect(wrapper.text()).toContain('15/160');
    await clickRadio('#pf-preferredGender-SAME');
    expect(preview.text()).toContain('喜欢傍晚的操场');

    await buttonByText('开启觅特').trigger('click');
    await flushPromises();
    expect(usersApi.updateMyProfile).toHaveBeenCalledTimes(1);
    expect(vi.mocked(usersApi.updateMyProfile).mock.calls[0][0]).toEqual({
      nickname: '林小满',
      avatarUrl: null,
      gender: 'FEMALE',
      birthDate: '2005-03-15',
      mbti: 'INFJ',
      personalityTags: ['慢热', '细腻'],
      hobbies: ['阅读', '音乐', '咖啡'],
      bio: '喜欢傍晚的操场和图书馆的窗边。',
      major: null,
      grade: null,
      preferredGender: 'SAME',
    });
    expect(wrapper.emitted('saved')).toHaveLength(1);
    // store 已回填最新资料
    expect(auth.profile?.nickname).toBe('林小满');
    expect(auth.user?.onboardingCompleted).toBe(true);
  });

  it('头像：非支持类型本地预检提示且不上传；合法头像上传成功写入表单并出现在预览；可移除', async () => {
    wrapper = mount(ProfileWizard, { props: { mode: 'onboarding', initialProfile: null } });
    const input = wrapper.get('input[type="file"]');

    const badFile = new File(['x'], 'notes.txt', { type: 'text/plain' });
    Object.defineProperty(input.element, 'files', { value: [badFile], configurable: true });
    await input.trigger('change');
    await nextTick();
    expect(wrapper.text()).toContain('头像仅支持 JPG、PNG、WebP 格式');
    expect(uploadApi.uploadFile).not.toHaveBeenCalled();

    const goodFile = new File(['abc'], 'me.png', { type: 'image/png' });
    Object.defineProperty(input.element, 'files', { value: [goodFile], configurable: true });
    await input.trigger('change');
    await flushPromises();
    expect(uploadApi.uploadFile).toHaveBeenCalledTimes(1);
    expect(vi.mocked(uploadApi.uploadFile).mock.calls[0][0]).toBe(goodFile);
    expect(vi.mocked(uploadApi.uploadFile).mock.calls[0][1]).toBe('avatar');
    // 头像进入表单与预览
    expect(wrapper.findAll('.avatar img').some((img) => img.attributes('src') === '/uploads/avatar/new.png')).toBe(true);
    expect(wrapper.text()).toContain('移除');
    expect(wrapper.text()).not.toContain('头像仅支持');

    // 移除头像
    await buttonByText('移除').trigger('click');
    await nextTick();
    expect(wrapper.findAll('.avatar img')).toHaveLength(0);
    expect(wrapper.text()).not.toContain('移除');

    // 上传失败：提示且保留旧状态
    vi.mocked(uploadApi.uploadFile).mockRejectedValueOnce(new ApiError('NETWORK_ERROR', '网络开小差了，请检查网络连接后重试', 0));
    Object.defineProperty(input.element, 'files', { value: [goodFile], configurable: true });
    await input.trigger('change');
    await flushPromises();
    expect(wrapper.text()).toContain('网络开小差了');
    expect(wrapper.findAll('.avatar img')).toHaveLength(0);
  });

  it('服务端校验失败：回到对应步骤、标出字段并显示提示（不 emit saved）', async () => {
    vi.mocked(usersApi.updateMyProfile).mockRejectedValueOnce(
      new ApiError('SENSITIVE_CONTENT', '内容包含不适合发布的信息，请修改后再试', 400, { field: 'bio' }),
    );
    wrapper = mount(ProfileWizard, { props: { mode: 'onboarding', initialProfile: null } });
    await fillStep1();
    await nextStep();
    await fillStep2();
    await nextStep();
    await wrapper.get('#pf-bio').setValue('一个会被服务端拒绝的简介');
    await buttonByText('开启觅特').trigger('click');
    await flushPromises();
    await nextTick();
    expect(activeStepTitle()).toBe('介绍与期待');
    expect(wrapper.text()).toContain('内容包含不适合发布的信息，请修改后再试');
    expect(wrapper.emitted('saved')).toBeUndefined();
    expect(wrapper.find('#pf-bio').attributes('aria-invalid')).toBe('true');
    // 再次提交会重试
    vi.mocked(usersApi.updateMyProfile).mockResolvedValueOnce(meResponse());
    await buttonByText('开启觅特').trigger('click');
    await flushPromises();
    expect(usersApi.updateMyProfile).toHaveBeenCalledTimes(2);
    expect(wrapper.emitted('saved')).toHaveLength(1);
  });

  it('编辑模式：预填已有资料；任意步骤可直接保存修改；学校与学号只读提示', async () => {
    wrapper = mount(ProfileWizard, { props: { mode: 'edit', initialProfile: existingProfile } });
    expect(activeStepTitle()).toBe('基础资料');
    expect(wrapper.text()).toContain('学校与学号不可修改');
    expect((wrapper.get('#pf-nickname').element as HTMLInputElement).value).toBe('林小满');
    expect((wrapper.get('#pf-birthdate').element as HTMLInputElement).value).toBe('2005-03-15');
    expect((wrapper.get('#pf-gender-FEMALE').element as HTMLInputElement).checked).toBe(true);
    // 编辑模式无需走完向导：第 1 步即可保存
    const saveBtn = buttonByText('保存修改');
    expect(saveBtn.attributes('disabled')).toBeUndefined();
    vi.mocked(usersApi.updateMyProfile).mockResolvedValueOnce(meResponse({ major: '新闻与传播学院', grade: 'JUNIOR', preferredGender: 'OPPOSITE' }));
    await saveBtn.trigger('click');
    await flushPromises();
    expect(usersApi.updateMyProfile).toHaveBeenCalledTimes(1);
    expect(vi.mocked(usersApi.updateMyProfile).mock.calls[0][0]).toEqual({
      nickname: '林小满',
      avatarUrl: '/uploads/avatar/old.png',
      gender: 'FEMALE',
      birthDate: '2005-03-15',
      mbti: 'INFJ',
      personalityTags: ['慢热', '细腻'],
      hobbies: ['阅读', '音乐', '咖啡'],
      bio: '旧简介',
      major: '新闻与传播学院',
      grade: 'JUNIOR',
      preferredGender: 'OPPOSITE',
    });
    expect(wrapper.emitted('saved')).toHaveLength(1);
  });
});
