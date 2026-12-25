import {
  GENDERS,
  GENDER_PREFERENCES,
  GRADES,
  HOBBIES,
  LIMITS,
  MBTI_TYPES,
  PERSONALITY_TAGS,
  getZodiac,
} from '@meet/shared';
import type {
  Gender,
  GenderPreference,
  Grade,
  Hobby,
  MbtiType,
  PersonalityTag,
  ProfileUpdateInput,
  ProfileView,
  ZodiacSign,
} from '@meet/shared';
import { codePointLength } from './text';

export interface ProfileFormState {
  nickname: string;
  avatarUrl: string | null;
  gender: Gender | '';
  birthDate: string;
  mbti: MbtiType | '';
  personalityTags: PersonalityTag[];
  hobbies: Hobby[];
  bio: string;
  major: string;
  grade: Grade | '';
  preferredGender: GenderPreference;
}

export type ProfileField =
  | 'nickname'
  | 'avatarUrl'
  | 'gender'
  | 'birthDate'
  | 'mbti'
  | 'personalityTags'
  | 'hobbies'
  | 'bio'
  | 'major'
  | 'grade'
  | 'preferredGender';

export type ProfileFormErrors = Partial<Record<ProfileField, string>>;

export function emptyProfileForm(): ProfileFormState {
  return {
    nickname: '',
    avatarUrl: null,
    gender: '',
    birthDate: '',
    mbti: '',
    personalityTags: [],
    hobbies: [],
    bio: '',
    major: '',
    grade: '',
    preferredGender: 'ANY',
  };
}

/** 从已保存资料预填表单（编辑模式）；未完善时为空白默认值。 */
export function profileToForm(profile: ProfileView | null | undefined): ProfileFormState {
  const base = emptyProfileForm();
  if (!profile) return base;
  return {
    nickname: profile.nickname ?? '',
    avatarUrl: profile.avatarUrl ?? null,
    gender: profile.gender,
    birthDate: profile.birthDate ?? '',
    mbti: profile.mbti,
    personalityTags: [...(profile.personalityTags ?? [])],
    hobbies: [...(profile.hobbies ?? [])],
    bio: profile.bio ?? '',
    major: profile.major ?? '',
    grade: profile.grade ?? '',
    preferredGender: profile.preferredGender ?? 'ANY',
  };
}

function pad2(value: number): string {
  return value < 10 ? '0' + String(value) : String(value);
}

function localDateKey(date: Date): string {
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
}

/** 出生日期校验：必填、合法日期、不晚于今天、合理年份范围。 */
export function validateBirthDate(value: string, now: Date = new Date()): string | null {
  if (!value) return '请选择出生日期';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return '出生日期格式不正确，请重新选择';
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (year < 1900 || year > 2100) return '出生日期无效，请重新选择';
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return '出生日期无效，请重新选择';
  }
  if (value > localDateKey(now)) return '出生日期不能晚于今天';
  return null;
}

/** 根据生日即时预览星座（仅用于展示；最终以服务端计算为准）。 */
export function birthDateToZodiacPreview(birthDate: string, now: Date = new Date()): ZodiacSign | null {
  if (validateBirthDate(birthDate, now)) return null;
  try {
    return getZodiac(birthDate);
  } catch {
    return null;
  }
}

export function validateNickname(value: string): string | null {
  if (/[\u0000-\u001f\u007f]/.test(value)) return '昵称不能包含换行或控制字符';
  const points = codePointLength(value.trim());
  if (points === 0) return '给自己起个昵称吧';
  if (points < LIMITS.nicknameMin || points > LIMITS.nicknameMax) {
    return '昵称需为 ' + LIMITS.nicknameMin + '–' + LIMITS.nicknameMax + ' 个字符';
  }
  return null;
}

export function validateBio(value: string): string | null {
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    return '简介包含无法识别的控制字符';
  }
  if (codePointLength(value.trim()) > LIMITS.bioMax) {
    return '简介不能超过 ' + LIMITS.bioMax + ' 个字符';
  }
  return null;
}

export function validateMajor(value: string): string | null {
  if (/[\u0000-\u001f\u007f]/.test(value)) return '院系不能包含换行或控制字符';
  if (codePointLength(value.trim()) > LIMITS.majorMax) {
    return '院系不能超过 ' + LIMITS.majorMax + ' 个字符';
  }
  return null;
}

export function validatePersonalityTags(tags: readonly string[]): string | null {
  const unique = new Set(tags);
  if (unique.size !== tags.length) return '性格标签不能重复选择';
  if (tags.some((tag) => !(PERSONALITY_TAGS as readonly string[]).includes(tag))) {
    return '性格标签包含无效选项';
  }
  if (tags.length < LIMITS.personalityTagsMin || tags.length > LIMITS.personalityTagsMax) {
    return '请选择 ' + LIMITS.personalityTagsMin + '–' + LIMITS.personalityTagsMax + ' 个性格标签';
  }
  return null;
}

export function validateHobbies(hobbies: readonly string[]): string | null {
  const unique = new Set(hobbies);
  if (unique.size !== hobbies.length) return '爱好不能重复选择';
  if (hobbies.some((hobby) => !(HOBBIES as readonly string[]).includes(hobby))) {
    return '爱好包含无效选项';
  }
  if (hobbies.length < LIMITS.hobbiesMin || hobbies.length > LIMITS.hobbiesMax) {
    return '请选择 ' + LIMITS.hobbiesMin + '–' + LIMITS.hobbiesMax + ' 个爱好';
  }
  return null;
}

/** 校验整份资料，返回字段级错误。 */
export function validateProfileForm(form: ProfileFormState, now: Date = new Date()): ProfileFormErrors {
  const errors: ProfileFormErrors = {};
  const nickname = validateNickname(form.nickname);
  if (nickname) errors.nickname = nickname;
  if (!form.gender || !(GENDERS as readonly string[]).includes(form.gender)) {
    errors.gender = '请选择性别';
  }
  const birthDate = validateBirthDate(form.birthDate, now);
  if (birthDate) errors.birthDate = birthDate;
  if (!form.mbti || !(MBTI_TYPES as readonly string[]).includes(form.mbti)) {
    errors.mbti = '请选择 MBTI 类型';
  }
  const tags = validatePersonalityTags(form.personalityTags);
  if (tags) errors.personalityTags = tags;
  const hobbies = validateHobbies(form.hobbies);
  if (hobbies) errors.hobbies = hobbies;
  const bio = validateBio(form.bio);
  if (bio) errors.bio = bio;
  const major = validateMajor(form.major);
  if (major) errors.major = major;
  if (form.grade && !(GRADES as readonly string[]).includes(form.grade)) {
    errors.grade = '年级选项无效';
  }
  if (!(GENDER_PREFERENCES as readonly string[]).includes(form.preferredGender)) {
    errors.preferredGender = '请选择期望认识的性别';
  }
  return errors;
}

export const PROFILE_STEP_FIELDS: Record<1 | 2 | 3, ProfileField[]> = {
  1: ['nickname', 'avatarUrl', 'gender', 'birthDate', 'major', 'grade'],
  2: ['mbti', 'personalityTags', 'hobbies'],
  3: ['bio', 'preferredGender'],
};

/** 字段所属步骤（用于保存失败时定位到对应步骤）。 */
export function stepOfProfileField(field: ProfileField): 1 | 2 | 3 {
  if ((PROFILE_STEP_FIELDS[1] as ProfileField[]).includes(field)) return 1;
  if ((PROFILE_STEP_FIELDS[2] as ProfileField[]).includes(field)) return 2;
  return 3;
}

export function isProfileField(value: string): value is ProfileField {
  return (
    value === 'nickname' ||
    value === 'avatarUrl' ||
    value === 'gender' ||
    value === 'birthDate' ||
    value === 'mbti' ||
    value === 'personalityTags' ||
    value === 'hobbies' ||
    value === 'bio' ||
    value === 'major' ||
    value === 'grade' ||
    value === 'preferredGender'
  );
}

/** 校验某一步；仅返回该步字段的错误。 */
export function validateProfileStep(
  form: ProfileFormState,
  step: 1 | 2 | 3,
  now: Date = new Date(),
): ProfileFormErrors {
  const all = validateProfileForm(form, now);
  const subset: ProfileFormErrors = {};
  for (const field of PROFILE_STEP_FIELDS[step]) {
    const message = all[field];
    if (message) subset[field] = message;
  }
  return subset;
}

/** 提交前组装 PUT /users/me/profile 请求体（调用前应已通过校验）。 */
export function toProfileUpdateInput(form: ProfileFormState): ProfileUpdateInput {
  return {
    nickname: form.nickname.trim(),
    avatarUrl: form.avatarUrl,
    gender: form.gender as Gender,
    birthDate: form.birthDate,
    mbti: form.mbti as MbtiType,
    personalityTags: [...form.personalityTags],
    hobbies: [...form.hobbies],
    bio: form.bio.trim(),
    major: form.major.trim() || null,
    grade: (form.grade || null) as Grade | null,
    preferredGender: form.preferredGender,
  };
}
