import { describe, expect, it } from 'vitest';
import {
  validateAvatarFile,
  validateChatImageFile,
  validatePostImageFile,
  validatePostVideoFile,
  validateVideoDuration,
} from '@/utils/upload';
import {
  birthDateToZodiacPreview,
  emptyProfileForm,
  isProfileField,
  profileToForm,
  stepOfProfileField,
  toProfileUpdateInput,
  validateBio,
  validateBirthDate,
  validateHobbies,
  validateMajor,
  validateNickname,
  validatePersonalityTags,
  validateProfileForm,
  validateProfileStep,
} from '@/utils/profileForm';
import type { ProfileFormState } from '@/utils/profileForm';
import type { ProfileView } from '@meet/shared';

const MB = 1024 * 1024;

function img(type: string, size: number, name = 'a.jpg') {
  return { name, type, size };
}

describe('上传预检（前端）', () => {
  it('头像：仅 JPG/PNG/WebP，≤2MB；GIF 不接受', () => {
    expect(validateAvatarFile(img('image/png', 1 * MB))).toBeNull();
    expect(validateAvatarFile(img('image/jpeg', 2 * MB))).toBeNull();
    expect(validateAvatarFile(img('image/webp', 100))).toBeNull();
    expect(validateAvatarFile(img('image/gif', 100))).toContain('仅支持 JPG、PNG、WebP');
    expect(validateAvatarFile(img('image/svg+xml', 100))).toContain('仅支持');
    expect(validateAvatarFile(img('image/png', 2 * MB + 1))).toContain('头像不能超过 2MB');
    expect(validateAvatarFile(img('image/png', 0))).toContain('空的');
  });

  it('动态图片：允许 GIF，≤5MB；聊天图片同样 ≤5MB', () => {
    expect(validatePostImageFile(img('image/gif', 3 * MB))).toBeNull();
    expect(validatePostImageFile(img('image/png', 5 * MB))).toBeNull();
    expect(validatePostImageFile(img('image/png', 5 * MB + 1))).toContain('动态图片不能超过 5MB');
    expect(validatePostImageFile(img('image/bmp', 100))).toContain('仅支持 JPG、PNG、GIF、WebP');
    expect(validateChatImageFile(img('image/gif', 4 * MB))).toBeNull();
    expect(validateChatImageFile(img('image/jpeg', 6 * MB))).toContain('聊天图片不能超过 5MB');
  });

  it('动态视频：仅 MP4/WebM，≤50MB；空文件拒绝', () => {
    expect(validatePostVideoFile({ name: 'v.mp4', type: 'video/mp4', size: 20 * MB })).toBeNull();
    expect(validatePostVideoFile({ name: 'v.webm', type: 'video/webm', size: 1 * MB })).toBeNull();
    expect(validatePostVideoFile({ name: 'v.mov', type: 'video/quicktime', size: 1 * MB })).toContain('仅支持 MP4 或 WebM');
    expect(validatePostVideoFile({ name: 'v.mp4', type: 'video/mp4', size: 50 * MB + 1 })).toContain('视频不能超过 50MB');
    expect(validatePostVideoFile({ name: 'v.mp4', type: 'video/mp4', size: 0 })).toContain('空的');
  });

  it('视频时长校验：≤60 秒', () => {
    expect(validateVideoDuration(12.5)).toBeNull();
    expect(validateVideoDuration(60)).toBeNull();
    expect(validateVideoDuration(60.01)).toContain('60 秒以内');
    expect(validateVideoDuration(Number.NaN)).toContain('无法读取');
    expect(validateVideoDuration(0)).toContain('无法读取');
  });
});

const baseForm = (over: Partial<ProfileFormState> = {}): ProfileFormState => ({
  ...emptyProfileForm(),
  nickname: '林小满',
  gender: 'FEMALE',
  birthDate: '2005-03-15',
  mbti: 'INFJ',
  personalityTags: ['慢热', '细腻', '认真'],
  hobbies: ['阅读', '音乐', '咖啡'],
  bio: '喜欢傍晚的操场和图书馆的窗边。',
  major: '新闻与传播学院',
  grade: 'JUNIOR',
  preferredGender: 'ANY',
  ...over,
});

describe('资料表单校验（引导 / 编辑共用）', () => {
  const now = new Date(2026, 11, 25, 12, 0, 0);

  it('完整合法资料通过校验；空表单全部必填报错', () => {
    expect(validateProfileForm(baseForm(), now)).toEqual({});
    const empty = validateProfileForm(emptyProfileForm(), now);
    expect(empty.nickname).toBeTruthy();
    expect(empty.gender).toBeTruthy();
    expect(empty.birthDate).toBeTruthy();
    expect(empty.mbti).toBeTruthy();
    expect(empty.personalityTags).toBeTruthy();
    expect(empty.hobbies).toBeTruthy();
    expect(empty.preferredGender).toBeUndefined();
    // 选填：bio / major / grade 不报错
    expect(empty.bio).toBeUndefined();
    expect(empty.major).toBeUndefined();
    expect(empty.grade).toBeUndefined();
  });

  it('昵称：2–12 码点、不接受控制字符 / 换行', () => {
    expect(validateNickname('小满')).toBeNull();
    expect(validateNickname('一二三四五六七八九十十一')).toBeNull();
    expect(validateNickname('😀😀')).toBeNull();
    expect(validateNickname('😀'.repeat(12))).toBeNull();
    expect(validateNickname('😀'.repeat(13))).toContain('2–12');
    expect(validateNickname('a')).toContain('2–12');
    expect(validateNickname('  a  ')).toContain('2–12');
    expect(validateNickname('林\n小满')).toContain('换行或控制字符');
    expect(validateNickname('林\t小满')).toContain('换行或控制字符');
    expect(validateNickname('   ')).toContain('昵称');
  });

  it('出生日期：合法、不晚于今天、不早于 1900', () => {
    expect(validateBirthDate('2005-03-15', now)).toBeNull();
    expect(validateBirthDate('2026-12-25', now)).toBeNull();
    expect(validateBirthDate('2026-12-26', now)).toContain('不能晚于今天');
    expect(validateBirthDate('2005-02-30', now)).toContain('无效');
    expect(validateBirthDate('2005-13-01', now)).toContain('无效');
    expect(validateBirthDate('1899-12-31', now)).toContain('无效');
    expect(validateBirthDate('2005/03/15', now)).toContain('格式');
    expect(validateBirthDate('', now)).toContain('请选择出生日期');
  });

  it('生日即时星座预览：正确并在非法日期返回 null', () => {
    expect(birthDateToZodiacPreview('2005-03-15', now)).toBe('PISCES');
    expect(birthDateToZodiacPreview('2005-01-19', now)).toBe('CAPRICORN');
    expect(birthDateToZodiacPreview('2005-01-20', now)).toBe('AQUARIUS');
    expect(birthDateToZodiacPreview('2005-12-21', now)).toBe('SAGITTARIUS');
    expect(birthDateToZodiacPreview('2005-12-22', now)).toBe('CAPRICORN');
    expect(birthDateToZodiacPreview('2026-12-26', now)).toBeNull();
    expect(birthDateToZodiacPreview('', now)).toBeNull();
  });

  it('标签 / 爱好：数量、去重与合法选项', () => {
    expect(validatePersonalityTags(['慢热', '外向'])).toBeNull();
    expect(validatePersonalityTags(['慢热'])).toContain('2–6');
    expect(validatePersonalityTags(['慢热', '外向', '理性', '感性', '计划控', '随性', '直球'])).toContain('2–6');
    expect(validatePersonalityTags(['慢热', '慢热'])).toContain('重复');
    expect(validatePersonalityTags(['慢热', '不存在'])).toContain('无效');
    expect(validateHobbies(['阅读', '音乐', '咖啡'])).toBeNull();
    expect(validateHobbies(['阅读', '音乐'])).toContain('3–8');
    expect(validateHobbies(['阅读', '音乐', '咖啡', '摄影', '绘画', '手作', '美食', '旅行', '露营'])).toContain('3–8');
    expect(validateHobbies(['阅读', '阅读', '音乐'])).toContain('重复');
  });

  it('简介 / 院系：按码点限长 160 / 20', () => {
    expect(validateBio('😀'.repeat(160))).toBeNull();
    expect(validateBio('😀'.repeat(161))).toContain('160');
    expect(validateBio('a'.repeat(160))).toBeNull();
    expect(validateBio('a'.repeat(161))).toContain('160');
    expect(validateMajor('x'.repeat(20))).toBeNull();
    expect(validateMajor('x'.repeat(21))).toContain('20');
    expect(validateMinorPlaceholder()).toBeUndefined();
  });

  it('按步骤校验：只返回该步骤字段；步骤映射与字段判定', () => {
    const empty = emptyProfileForm();
    const step1 = validateProfileStep(empty, 1, now);
    expect(Object.keys(step1).sort()).toEqual(['birthDate', 'gender', 'nickname']);
    const step2 = validateProfileStep(empty, 2, now);
    expect(Object.keys(step2).sort()).toEqual(['hobbies', 'mbti', 'personalityTags']);
    const step3 = validateProfileStep(empty, 3, now);
    expect(Object.keys(step3)).toEqual([]);
    const full = validateProfileStep(baseForm(), 2, now);
    expect(full).toEqual({});
    expect(stepOfProfileField('nickname')).toBe(1);
    expect(stepOfProfileField('preferredGender')).toBe(3);
    expect(stepOfProfileField('mbti')).toBe(2);
    expect(isProfileField('bio')).toBe(true);
    expect(isProfileField('studentNo')).toBe(false);
  });

  it('profileToForm 预填已保存资料；空资料回到默认值', () => {
    const view: ProfileView = {
      nickname: '林小满',
      avatarUrl: '/uploads/avatar/a.png',
      gender: 'FEMALE',
      birthDate: '2005-03-15',
      zodiac: 'PISCES',
      mbti: 'INFJ',
      personalityTags: ['慢热', '细腻'],
      hobbies: ['阅读', '音乐', '咖啡'],
      bio: '简介',
      major: '新闻与传播学院',
      grade: 'JUNIOR',
      preferredGender: 'SAME',
    };
    const form = profileToForm(view);
    expect(form).toMatchObject({
      nickname: '林小满',
      avatarUrl: '/uploads/avatar/a.png',
      gender: 'FEMALE',
      birthDate: '2005-03-15',
      mbti: 'INFJ',
      personalityTags: ['慢热', '细腻'],
      hobbies: ['阅读', '音乐', '咖啡'],
      bio: '简介',
      major: '新闻与传播学院',
      grade: 'JUNIOR',
      preferredGender: 'SAME',
    });
    // 数组为副本，修改表单不影响原资料
    form.personalityTags.push('认真');
    expect(view.personalityTags).toEqual(['慢热', '细腻']);
    expect(profileToForm(null)).toEqual(emptyProfileForm());
  });

  it('toProfileUpdateInput：去首尾空白、选填空串转 null', () => {
    const input = toProfileUpdateInput(
      baseForm({ nickname: '  林小满  ', bio: '  你好  ', major: '  ', grade: '', avatarUrl: null }),
    );
    expect(input).toEqual({
      nickname: '林小满',
      avatarUrl: null,
      gender: 'FEMALE',
      birthDate: '2005-03-15',
      mbti: 'INFJ',
      personalityTags: ['慢热', '细腻', '认真'],
      hobbies: ['阅读', '音乐', '咖啡'],
      bio: '你好',
      major: null,
      grade: null,
      preferredGender: 'ANY',
    });
  });
});

function validateMinorPlaceholder(): undefined {
  return undefined;
}
