<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref } from 'vue';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CircleAlert,
  GraduationCap,
  Info,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-vue-next';
import {
  GENDER_LABELS,
  GRADES,
  GRADE_LABELS,
  HOBBIES,
  LIMITS,
  MBTI_TYPES,
  PERSONALITY_TAGS,
  ZODIAC_LABELS,
} from '@meet/shared';
import type {
  Gender,
  GenderPreference,
  Grade,
  Hobby,
  MbtiType,
  PersonalityTag,
  ProfileView,
} from '@meet/shared';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import ChoiceGroup from '@/components/common/ChoiceGroup.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import { uploadFile } from '@/api/upload';
import { fieldErrorsOf, normalizeApiError } from '@/api/errors';
import { useAuthStore } from '@/stores/auth';
import { useToastStore } from '@/stores/toast';
import { MBTI_DIMENSIONS, MBTI_NICKNAMES } from '@/utils/mbti';
import {
  PROFILE_STEP_FIELDS,
  birthDateToZodiacPreview,
  isProfileField,
  profileToForm,
  stepOfProfileField,
  toProfileUpdateInput,
  validateProfileForm,
  validateProfileStep,
} from '@/utils/profileForm';
import type { ProfileField, ProfileFormErrors, ProfileFormState } from '@/utils/profileForm';
import { codePointLength } from '@/utils/text';
import { validateAvatarFile } from '@/utils/upload';

const props = withDefaults(
  defineProps<{
    mode: 'onboarding' | 'edit';
    initialProfile?: ProfileView | null;
  }>(),
  { initialProfile: null },
);

const emit = defineEmits<{ (e: 'saved'): void }>();

const auth = useAuthStore();
const toast = useToastStore();

const STEPS = [
  { id: 1, title: '基础资料', desc: '昵称 · 头像 · 生日' },
  { id: 2, title: '性格与爱好', desc: 'MBTI · 标签 · 爱好' },
  { id: 3, title: '介绍与期待', desc: '简介 · 期望性别' },
] as const;

const form = reactive<ProfileFormState>(profileToForm(props.initialProfile));
const step = ref<1 | 2 | 3>(1);
const maxVisited = ref<1 | 2 | 3>(1);
const errors = reactive<ProfileFormErrors>({});
const formError = ref('');
const submitting = ref(false);

const avatarInput = ref<HTMLInputElement | null>(null);
const avatarUploading = ref(false);
const avatarError = ref('');
const avatarPreview = ref<string | null>(null);

const GENDER_OPTIONS = [
  { value: 'MALE', label: '男生', hint: '会展示在公开资料上' },
  { value: 'FEMALE', label: '女生', hint: '会展示在公开资料上' },
];

const GRADE_OPTIONS = [
  { value: '', label: '暂不填写', hint: '之后可以在编辑资料里补充' },
  ...GRADES.map((grade) => ({ value: grade, label: GRADE_LABELS[grade], hint: '' })),
];

const PREFERENCE_OPTIONS = [
  { value: 'SAME', label: '同性', hint: '想认识和我同性别的同学' },
  { value: 'OPPOSITE', label: '异性', hint: '想认识和我异性别的同学' },
  { value: 'ANY', label: '不限', hint: '都可以，把相遇交给缘分' },
];

const FIELD_ORDER: ProfileField[] = [
  'nickname',
  'avatarUrl',
  'gender',
  'birthDate',
  'major',
  'grade',
  'mbti',
  'personalityTags',
  'hobbies',
  'bio',
  'preferredGender',
];

const FIELD_IDS: Record<ProfileField, string> = {
  nickname: 'pf-nickname',
  avatarUrl: 'pf-avatar-btn',
  gender: 'pf-gender-MALE',
  birthDate: 'pf-birthdate',
  mbti: 'pf-mbti-INTJ',
  personalityTags: 'pf-personality-group',
  hobbies: 'pf-hobbies-group',
  bio: 'pf-bio',
  major: 'pf-major',
  grade: 'pf-grade-none',
  preferredGender: 'pf-preferredGender-ANY',
};

const todayKey = computed(() => {
  const now = new Date();
  return (
    now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0')
  );
});
const zodiacPreview = computed(() => birthDateToZodiacPreview(form.birthDate));
const nicknameCount = computed(() => codePointLength(form.nickname.trim()));
const bioCount = computed(() => codePointLength(form.bio));
const majorCount = computed(() => codePointLength(form.major.trim()));
const personalityCount = computed(() => form.personalityTags.length);
const hobbyCount = computed(() => form.hobbies.length);
const personalityMaxed = computed(() => personalityCount.value >= LIMITS.personalityTagsMax);
const hobbiesMaxed = computed(() => hobbyCount.value >= LIMITS.hobbiesMax);
const personalityInvalid = computed(
  () => personalityCount.value < LIMITS.personalityTagsMin || personalityCount.value > LIMITS.personalityTagsMax,
);
const hobbiesInvalid = computed(() => hobbyCount.value < LIMITS.hobbiesMin || hobbyCount.value > LIMITS.hobbiesMax);

const currentAvatarUrl = computed(() => avatarPreview.value ?? form.avatarUrl);
const previewNickname = computed(() => form.nickname.trim() || '你的昵称');
const previewGender = computed(() => (form.gender ? GENDER_LABELS[form.gender] + '生' : '性别待选'));
const previewZodiac = computed(() => (zodiacPreview.value ? ZODIAC_LABELS[zodiacPreview.value] : '星座待选'));
const previewMbti = computed(() => (form.mbti ? form.mbti + ' · ' + MBTI_NICKNAMES[form.mbti] : 'MBTI 待选'));
const previewSchool = computed(() => auth.user?.school?.name ?? '你的学校');
const previewGrade = computed(() => (form.grade ? GRADE_LABELS[form.grade] : ''));
const previewMajor = computed(() => form.major.trim());
const previewBio = computed(() => form.bio.trim());
const previewTags = computed(() => [...form.personalityTags]);
const previewHobbies = computed(() => [...form.hobbies]);

function clearFieldError(field: ProfileField): void {
  if (errors[field]) errors[field] = undefined;
  formError.value = '';
}

function onNicknameInput(event: Event): void {
  form.nickname = (event.target as HTMLInputElement).value;
  clearFieldError('nickname');
}

function onBirthDateInput(event: Event): void {
  form.birthDate = (event.target as HTMLInputElement).value;
  clearFieldError('birthDate');
}

function onMajorInput(event: Event): void {
  form.major = (event.target as HTMLInputElement).value;
  clearFieldError('major');
}

function onBioInput(event: Event): void {
  form.bio = (event.target as HTMLTextAreaElement).value;
  clearFieldError('bio');
}

function onGenderChange(value: string): void {
  form.gender = value as Gender;
  clearFieldError('gender');
}

function onGradeChange(value: string): void {
  form.grade = value as Grade | '';
  clearFieldError('grade');
}

function onPreferredGenderChange(value: string): void {
  form.preferredGender = value as GenderPreference;
  clearFieldError('preferredGender');
}

function selectMbti(type: MbtiType): void {
  form.mbti = type;
  clearFieldError('mbti');
}

function togglePersonality(tag: PersonalityTag): void {
  if (submitting.value) return;
  const index = form.personalityTags.indexOf(tag);
  if (index >= 0) {
    form.personalityTags.splice(index, 1);
  } else if (personalityCount.value < LIMITS.personalityTagsMax) {
    form.personalityTags.push(tag);
  }
  if (personalityCount.value >= LIMITS.personalityTagsMin && personalityCount.value <= LIMITS.personalityTagsMax) {
    errors.personalityTags = undefined;
  }
  formError.value = '';
}

function toggleHobby(hobby: Hobby): void {
  if (submitting.value) return;
  const index = form.hobbies.indexOf(hobby);
  if (index >= 0) {
    form.hobbies.splice(index, 1);
  } else if (hobbyCount.value < LIMITS.hobbiesMax) {
    form.hobbies.push(hobby);
  }
  if (hobbyCount.value >= LIMITS.hobbiesMin && hobbyCount.value <= LIMITS.hobbiesMax) {
    errors.hobbies = undefined;
  }
  formError.value = '';
}

function triggerAvatarPick(): void {
  if (avatarUploading.value || submitting.value) return;
  avatarError.value = '';
  avatarInput.value?.click();
}

async function onAvatarSelected(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0] ?? null;
  input.value = '';
  if (!file || avatarUploading.value) return;
  avatarError.value = '';
  const precheck = validateAvatarFile(file);
  if (precheck) {
    avatarError.value = precheck;
    return;
  }
  const previewUrl = URL.createObjectURL(file);
  avatarPreview.value = previewUrl;
  avatarUploading.value = true;
  try {
    const res = await uploadFile(file, 'avatar');
    form.avatarUrl = res.url;
    clearFieldError('avatarUrl');
    toast.success('头像上传成功，保存资料后生效');
  } catch (e) {
    avatarPreview.value = null;
    avatarError.value = normalizeApiError(e).message || '头像上传失败，请稍后重试';
  } finally {
    avatarUploading.value = false;
    if (avatarPreview.value === previewUrl) avatarPreview.value = null;
    URL.revokeObjectURL(previewUrl);
  }
}

function removeAvatar(): void {
  if (avatarUploading.value || submitting.value) return;
  form.avatarUrl = null;
  avatarPreview.value = null;
  avatarError.value = '';
  clearFieldError('avatarUrl');
}

async function focusFirstError(source: ProfileFormErrors): Promise<void> {
  await nextTick();
  const first = FIELD_ORDER.find((field) => source[field]);
  if (!first) return;
  const el = document.getElementById(FIELD_IDS[first]);
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView?.({ block: 'center' });
}

function clearAllErrors(): void {
  for (const field of FIELD_ORDER) errors[field] = undefined;
}

function applyAllErrors(all: ProfileFormErrors): ProfileField | null {
  for (const field of FIELD_ORDER) errors[field] = all[field];
  return FIELD_ORDER.find((field) => all[field]) ?? null;
}

function isStepDone(id: 1 | 2 | 3): boolean {
  return Object.keys(validateProfileStep(form, id)).length === 0;
}

function canJump(id: 1 | 2 | 3): boolean {
  if (id === step.value) return true;
  if (props.mode === 'edit') return true;
  return id <= maxVisited.value;
}

function goStep(id: 1 | 2 | 3): void {
  if (!canJump(id) || submitting.value) return;
  step.value = id;
  formError.value = '';
}

async function next(): Promise<void> {
  if (submitting.value || avatarUploading.value || step.value >= 3) return;
  const current = step.value;
  const stepErrors = validateProfileStep(form, current);
  for (const field of PROFILE_STEP_FIELDS[current]) errors[field] = undefined;
  let hasError = false;
  for (const [field, message] of Object.entries(stepErrors)) {
    if (!message) continue;
    errors[field as ProfileField] = message;
    hasError = true;
  }
  if (hasError) {
    await focusFirstError(stepErrors);
    return;
  }
  formError.value = '';
  const target = (current + 1) as 2 | 3;
  step.value = target;
  if (target > maxVisited.value) maxVisited.value = target;
}

function prev(): void {
  if (submitting.value || step.value <= 1) return;
  step.value = (step.value - 1) as 1 | 2;
  formError.value = '';
}

async function submit(): Promise<void> {
  if (submitting.value || avatarUploading.value) return;
  formError.value = '';

  // 全量本地校验（引导与编辑均执行；编辑模式可在任意步骤保存）
  const all = validateProfileForm(form);
  const first = applyAllErrors(all);
  if (first) {
    const targetStep = stepOfProfileField(first);
    step.value = targetStep;
    if (targetStep > maxVisited.value) maxVisited.value = targetStep;
    await focusFirstError(all);
    formError.value = '还有几处资料需要调整，已带你到对应步骤，修改后再保存。';
    return;
  }
  if (props.mode === 'onboarding' && step.value !== 3) {
    step.value = 3;
    return;
  }

  submitting.value = true;
  try {
    await auth.updateProfile(toProfileUpdateInput(form));
    emit('saved');
  } catch (e) {
    const apiError = normalizeApiError(e);
    const fields = fieldErrorsOf(apiError);
    let firstField: ProfileField | null = null;
    let matched = false;
    for (const [key, message] of Object.entries(fields)) {
      if (isProfileField(key)) {
        errors[key] = message;
        matched = true;
        if (!firstField) firstField = key;
      }
    }
    if (matched && firstField) {
      const targetStep = stepOfProfileField(firstField);
      step.value = targetStep;
      if (targetStep > maxVisited.value) maxVisited.value = targetStep;
      await focusFirstError({ [firstField]: errors[firstField] } as ProfileFormErrors);
      formError.value =
        apiError.code === 'SENSITIVE_CONTENT'
          ? '内容包含不适合发布的信息，请修改后再试'
          : apiError.message || '保存没有成功，请检查标出的字段';
    } else {
      formError.value = apiError.message || '保存没有成功，请稍后再试';
    }
  } finally {
    submitting.value = false;
  }
}

onBeforeUnmount(() => {
  if (avatarPreview.value) {
    URL.revokeObjectURL(avatarPreview.value);
    avatarPreview.value = null;
  }
});
</script>

<template>
  <div class="wizard card">
    <ol class="wizard-steps" aria-label="资料完善步骤">
      <li
        v-for="item in STEPS"
        :key="item.id"
        class="wizard-step"
        :class="{ 'is-active': step === item.id, 'is-done': isStepDone(item.id) }"
      >
        <button
          type="button"
          class="wizard-step__btn"
          :disabled="!canJump(item.id) || submitting"
          :aria-current="step === item.id ? 'step' : undefined"
          :aria-label="`第 ${item.id} 步：${item.title}${isStepDone(item.id) ? '（已完成）' : ''}`"
          @click="goStep(item.id)"
        >
          <span class="wizard-step__num" aria-hidden="true">
            <Check v-if="isStepDone(item.id) && step !== item.id" :size="13" />
            <template v-else>{{ item.id }}</template>
          </span>
          <span class="wizard-step__text">
            <span class="wizard-step__title">{{ item.title }}</span>
            <span class="wizard-step__desc">{{ item.desc }}</span>
          </span>
        </button>
      </li>
    </ol>

    <!-- 第 1 步：基础资料 -->
    <div v-if="step === 1" class="wizard-body wizard-pane">
      <div class="identity-banner">
        <GraduationCap :size="17" aria-hidden="true" />
        <span class="identity-banner__main">
          {{ auth.user?.school?.name ?? '我的学校' }} · 学号 {{ auth.user?.studentNo ?? '—' }}
        </span>
        <span class="identity-banner__note">学校与学号不可修改；学号仅本人可见</span>
      </div>

      <div class="avatar-editor">
        <div class="avatar-editor__preview">
          <AvatarBubble
            :user="{ id: auth.user?.id, nickname: form.nickname || '新同学', avatarUrl: currentAvatarUrl }"
            size="2xl"
            ring
            decorative
          />
          <span v-if="avatarUploading" class="avatar-editor__loading" role="status" aria-label="头像上传中">
            <span class="spinner spinner--sm" aria-hidden="true"></span>
          </span>
        </div>
        <div class="avatar-editor__text grow">
          <p class="avatar-editor__title">头像</p>
          <p class="avatar-editor__hint">JPG / PNG / WebP，不超过 2MB；留空会使用默认气泡头像。</p>
          <div class="avatar-editor__actions">
            <MeetButton
              id="pf-avatar-btn"
              variant="outline"
              size="sm"
              :loading="avatarUploading"
              :disabled="submitting"
              aria-label="上传头像"
              :aria-describedby="avatarError || errors.avatarUrl ? 'pf-avatar-error' : 'pf-avatar-hint'"
              @click="triggerAvatarPick"
            >
              <Camera v-if="!avatarUploading" :size="14" aria-hidden="true" />
              {{ form.avatarUrl ? '更换头像' : '上传头像' }}
            </MeetButton>
            <MeetButton
              v-if="form.avatarUrl && !avatarUploading"
              variant="ghost"
              size="sm"
              :disabled="submitting"
              aria-label="移除头像"
              @click="removeAvatar"
            >
              <Trash2 :size="14" aria-hidden="true" /> 移除
            </MeetButton>
            <input
              ref="avatarInput"
              class="sr-only"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              tabindex="-1"
              aria-hidden="true"
              @change="onAvatarSelected"
            />
          </div>
          <p v-if="avatarError || errors.avatarUrl" id="pf-avatar-error" class="field__error" role="alert">
            <CircleAlert :size="12" aria-hidden="true" /> {{ avatarError || errors.avatarUrl }}
          </p>
          <p v-else id="pf-avatar-hint" class="sr-only">头像上传成功后需保存资料才生效</p>
        </div>
      </div>

      <div class="form-grid">
        <div class="field">
          <div class="field__row">
            <label class="field__label" for="pf-nickname">昵称</label>
            <span class="char-count" :class="{ 'is-over': nicknameCount > LIMITS.nicknameMax }">
              {{ nicknameCount }}/{{ LIMITS.nicknameMax }}
            </span>
          </div>
          <input
            id="pf-nickname"
            class="input"
            type="text"
            name="nickname"
            autocomplete="nickname"
            placeholder="想让同学怎么称呼你？"
            :value="form.nickname"
            :disabled="submitting"
            :aria-invalid="errors.nickname ? 'true' : undefined"
            :aria-describedby="errors.nickname ? 'pf-nickname-error' : 'pf-nickname-hint'"
            @input="onNicknameInput"
          />
          <p v-if="errors.nickname" id="pf-nickname-error" class="field__error" role="alert">{{ errors.nickname }}</p>
          <p v-else id="pf-nickname-hint" class="field__hint">2–12 个字符，会展示在公开资料与动态上。</p>
        </div>

        <div class="field">
          <label class="field__label" for="pf-birthdate">出生日期</label>
          <input
            id="pf-birthdate"
            class="input"
            type="date"
            name="birthDate"
            :max="todayKey"
            :value="form.birthDate"
            :disabled="submitting"
            :aria-invalid="errors.birthDate ? 'true' : undefined"
            :aria-describedby="errors.birthDate ? 'pf-birthdate-error' : 'pf-birthdate-hint'"
            @input="onBirthDateInput"
          />
          <p v-if="errors.birthDate" id="pf-birthdate-error" class="field__error" role="alert">{{ errors.birthDate }}</p>
          <p v-else-if="zodiacPreview" id="pf-birthdate-hint" class="zodiac-preview">
            <Sparkles :size="13" aria-hidden="true" /> 星座预览：<strong>{{ ZODIAC_LABELS[zodiacPreview] }}</strong>
            <span class="muted text-xs">（趣味参考，以保存后计算为准；生日不会公开）</span>
          </p>
          <p v-else id="pf-birthdate-hint" class="field__hint">星座会按生日自动计算，仅作趣味参考；生日不会公开。</p>
        </div>

        <ChoiceGroup
          class="span-2"
          :model-value="form.gender"
          :options="GENDER_OPTIONS"
          label="性别"
          name="gender"
          id-prefix="pf"
          :columns="2"
          :error="errors.gender"
          :disabled="submitting"
          hint="性别会展示在公开资料上，并用于双向的性别偏好匹配。"
          @update:model-value="onGenderChange"
        />

        <div class="field">
          <div class="field__row">
            <label class="field__label" for="pf-major">院系 <span class="optional">选填</span></label>
            <span class="char-count" :class="{ 'is-over': majorCount > LIMITS.majorMax }">
              {{ majorCount }}/{{ LIMITS.majorMax }}
            </span>
          </div>
          <input
            id="pf-major"
            class="input"
            type="text"
            name="major"
            placeholder="例如：新闻与传播学院"
            :value="form.major"
            :disabled="submitting"
            :aria-invalid="errors.major ? 'true' : undefined"
            :aria-describedby="errors.major ? 'pf-major-error' : undefined"
            @input="onMajorInput"
          />
          <p v-if="errors.major" id="pf-major-error" class="field__error" role="alert">{{ errors.major }}</p>
          <p v-else class="field__hint">最多 20 个字符，帮助同校同学认出你。</p>
        </div>

        <ChoiceGroup
          :model-value="form.grade"
          :options="GRADE_OPTIONS"
          label="年级"
          name="grade"
          id-prefix="pf"
          optional
          :columns="3"
          :error="errors.grade"
          :disabled="submitting"
          @update:model-value="onGradeChange"
        />
      </div>
    </div>

    <!-- 第 2 步：性格与爱好 -->
    <div v-else-if="step === 2" class="wizard-body wizard-pane">
      <div
        class="field"
        role="group"
        aria-labelledby="pf-mbti-label"
        :aria-describedby="errors.mbti ? 'pf-mbti-error' : 'pf-mbti-hint'"
      >
        <div class="field__row">
          <span id="pf-mbti-label" class="field__label">MBTI 类型</span>
          <span class="pill pill--ghost pill--sm">趣味参考 · 非心理诊断</span>
        </div>
        <div class="mbti-head" aria-hidden="true">
          <span v-for="dim in MBTI_DIMENSIONS" :key="dim.pair" class="mbti-dim">
            <strong>{{ dim.pair }}</strong> {{ dim.label }}
          </span>
        </div>
        <div class="mbti-grid">
          <button
            v-for="type in MBTI_TYPES"
            :id="`pf-mbti-${type}`"
            :key="type"
            type="button"
            class="mbti-card"
            :class="{ 'is-selected': form.mbti === type }"
            :aria-pressed="form.mbti === type"
            :disabled="submitting"
            :aria-label="`${type} ${MBTI_NICKNAMES[type]}`"
            @click="selectMbti(type)"
          >
            <span class="mbti-card__code">{{ type }}</span>
            <span class="mbti-card__nick">{{ MBTI_NICKNAMES[type] }}</span>
          </button>
        </div>
        <p v-if="errors.mbti" id="pf-mbti-error" class="field__error" role="alert">{{ errors.mbti }}</p>
        <p v-else id="pf-mbti-hint" class="field__hint">
          不确定也没关系，选一个最接近的；匹配时「必须」只看四维中至少三维合拍。
        </p>
      </div>

      <div class="field">
        <div class="select-head">
          <span id="pf-personality-label" class="select-head__label">性格标签</span>
          <span class="muted text-xs">选 2–6 个最像你的</span>
          <span
            class="select-counter"
            :class="{ 'is-full': personalityMaxed, 'is-invalid': personalityInvalid }"
            :aria-label="`已选择 ${personalityCount} 个性格标签，需选择 2–6 个`"
          >
            {{ personalityCount }}/{{ LIMITS.personalityTagsMax }}
          </span>
        </div>
        <div
          id="pf-personality-group"
          class="tag-group tag-grid tag-grid--8"
          role="group"
          aria-labelledby="pf-personality-label"
          :aria-describedby="errors.personalityTags ? 'pf-personality-error' : 'pf-personality-hint'"
          tabindex="-1"
        >
          <button
            v-for="tag in PERSONALITY_TAGS"
            :key="tag"
            type="button"
            class="tag"
            :class="{ 'is-selected': form.personalityTags.includes(tag) }"
            :aria-pressed="form.personalityTags.includes(tag)"
            :disabled="submitting || (!form.personalityTags.includes(tag) && personalityMaxed)"
            :title="!form.personalityTags.includes(tag) && personalityMaxed ? '最多选择 6 个，先取消一个再换' : undefined"
            @click="togglePersonality(tag)"
          >
            {{ tag }}
          </button>
        </div>
        <p v-if="errors.personalityTags" id="pf-personality-error" class="field__error" role="alert">
          {{ errors.personalityTags }}
        </p>
        <p v-else id="pf-personality-hint" class="field__hint">
          选满 6 个后其余标签会禁用，需要先取消一个再换；互补标签也能提升默契分。
        </p>
      </div>

      <div class="field">
        <div class="select-head">
          <span id="pf-hobbies-label" class="select-head__label">爱好</span>
          <span class="muted text-xs">选 3–8 个</span>
          <span
            class="select-counter"
            :class="{ 'is-full': hobbiesMaxed, 'is-invalid': hobbiesInvalid }"
            :aria-label="`已选择 ${hobbyCount} 个爱好，需选择 3–8 个`"
          >
            {{ hobbyCount }}/{{ LIMITS.hobbiesMax }}
          </span>
        </div>
        <div
          id="pf-hobbies-group"
          class="tag-group tag-grid tag-grid--7"
          role="group"
          aria-labelledby="pf-hobbies-label"
          :aria-describedby="errors.hobbies ? 'pf-hobbies-error' : 'pf-hobbies-hint'"
          tabindex="-1"
        >
          <button
            v-for="hobby in HOBBIES"
            :key="hobby"
            type="button"
            class="tag tag--mint"
            :class="{ 'is-selected': form.hobbies.includes(hobby) }"
            :aria-pressed="form.hobbies.includes(hobby)"
            :disabled="submitting || (!form.hobbies.includes(hobby) && hobbiesMaxed)"
            :title="!form.hobbies.includes(hobby) && hobbiesMaxed ? '最多选择 8 个，先取消一个再换' : undefined"
            @click="toggleHobby(hobby)"
          >
            {{ hobby }}
          </button>
        </div>
        <p v-if="errors.hobbies" id="pf-hobbies-error" class="field__error" role="alert">{{ errors.hobbies }}</p>
        <p v-else id="pf-hobbies-hint" class="field__hint">
          选满 8 个后其余爱好会禁用；至少 1 个共同爱好就能在「必须」条件下遇见彼此。
        </p>
      </div>
    </div>

    <!-- 第 3 步：介绍与期待 -->
    <div v-else class="wizard-body wizard-pane">
      <div class="preview-grid">
        <div class="stack">
          <div class="field">
            <div class="field__row">
              <label class="field__label" for="pf-bio">简介</label>
              <span class="char-count" :class="{ 'is-over': bioCount > LIMITS.bioMax }">
                {{ bioCount }}/{{ LIMITS.bioMax }}
              </span>
            </div>
            <textarea
              id="pf-bio"
              class="textarea"
              name="bio"
              rows="4"
              placeholder="写写你的日常、喜欢的角落，或者想认识什么样的人…"
              :value="form.bio"
              :disabled="submitting"
              :aria-invalid="errors.bio ? 'true' : undefined"
              :aria-describedby="errors.bio ? 'pf-bio-error' : 'pf-bio-hint'"
              @input="onBioInput"
            />
            <p v-if="errors.bio" id="pf-bio-error" class="field__error" role="alert">{{ errors.bio }}</p>
            <p v-else id="pf-bio-hint" class="field__hint">最多 160 字；真诚一点，同频的人更容易认出你。</p>
          </div>

          <ChoiceGroup
            :model-value="form.preferredGender"
            :options="PREFERENCE_OPTIONS"
            label="期望认识的性别"
            name="preferredGender"
            id-prefix="pf"
            :columns="3"
            :error="errors.preferredGender"
            :disabled="submitting"
            hint="双向生效：对方也希望认识你，你们才会彼此出现；可随时在配对页快速切换。"
            @update:model-value="onPreferredGenderChange"
          />

          <div class="auth-tip">
            <Info :size="14" aria-hidden="true" />
            <span>这是别人看到的公开资料预览；学号、出生日期与期望性别不会公开展示。</span>
          </div>
        </div>

        <div class="preview-side">
          <p class="preview-side__title"><Sparkles :size="13" aria-hidden="true" /> 公开资料预览</p>
          <div class="profile-preview">
            <div class="profile-preview__cover" aria-hidden="true"></div>
            <div class="profile-preview__body">
              <div class="profile-preview__avatar">
                <AvatarBubble
                  :user="{ nickname: form.nickname || '你的昵称', avatarUrl: currentAvatarUrl }"
                  size="2xl"
                  ring
                  decorative
                />
              </div>
              <div class="profile-preview__name-row">
                <span class="profile-preview__name">{{ previewNickname }}</span>
                <span class="pill pill--coral">{{ previewGender }}</span>
                <span class="pill pill--butter">{{ previewZodiac }}</span>
              </div>
              <p class="profile-preview__meta">
                <span>{{ previewSchool }}</span>
                <span v-if="previewGrade">· {{ previewGrade }}</span>
                <span v-if="previewMajor">· {{ previewMajor }}</span>
                <span>· {{ previewMbti }}</span>
              </p>
              <p class="profile-preview__bio" :class="{ 'profile-preview__bio--empty': !previewBio }">
                {{ previewBio || '写一句介绍，让同频的人认出你。' }}
              </p>
              <div v-if="previewTags.length" class="profile-preview__section">
                <span class="profile-preview__label">性格标签</span>
                <div class="row row--wrap">
                  <span v-for="tag in previewTags" :key="tag" class="pill pill--lilac">{{ tag }}</span>
                </div>
              </div>
              <div v-if="previewHobbies.length" class="profile-preview__section">
                <span class="profile-preview__label">爱好</span>
                <div class="row row--wrap">
                  <span v-for="hobby in previewHobbies" :key="hobby" class="pill pill--mint">{{ hobby }}</span>
                </div>
              </div>
              <p class="profile-preview__note">
                <Info :size="12" aria-hidden="true" />
                <span>公开资料不会展示学号、出生日期、期望性别；星座与 MBTI 仅供趣味参考。</span>
              </p>
            </div>
          </div>
          <p class="preview-side__note">
            保存后可以随时在「编辑资料」里修改；头像与标签的改动保存后立即生效。
          </p>
        </div>
      </div>
    </div>

    <div v-if="formError" class="form-alert" role="alert">
      <CircleAlert :size="16" aria-hidden="true" />
      <span>{{ formError }}</span>
    </div>

    <footer class="wizard-foot">
      <div class="row">
        <MeetButton v-if="step > 1" variant="outline" :disabled="submitting || avatarUploading" @click="prev">
          <ArrowLeft :size="15" aria-hidden="true" /> 上一步
        </MeetButton>
        <span v-else-if="mode === 'edit'" class="wizard-foot__note">学校与学号不可修改</span>
        <span v-else class="wizard-foot__note">资料只用于同频匹配与手账展示，可随时修改</span>
      </div>
      <div class="row">
        <MeetButton
          v-if="step < 3"
          :variant="mode === 'edit' ? 'outline' : 'primary'"
          :size="mode === 'edit' ? 'md' : 'lg'"
          :disabled="submitting || avatarUploading"
          @click="next"
        >
          下一步 <ArrowRight :size="16" aria-hidden="true" />
        </MeetButton>
        <MeetButton
          v-if="mode === 'edit' || step === 3"
          variant="primary"
          size="lg"
          :loading="submitting"
          :disabled="avatarUploading"
          @click="submit"
        >
          <component :is="mode === 'edit' ? Check : Sparkles" v-if="!submitting" :size="16" aria-hidden="true" />
          {{ mode === 'edit' ? '保存修改' : '开启觅特' }}
        </MeetButton>
      </div>
    </footer>
  </div>
</template>
