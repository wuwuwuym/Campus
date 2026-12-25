<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { ArrowRight, Check, CircleAlert, Eye, EyeOff, RefreshCw, ShieldCheck } from 'lucide-vue-next';
import type { School } from '@meet/shared';
import AuthLayout from '@/components/shell/AuthLayout.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import { fetchSchools } from '@/api/auth';
import { fieldErrorsOf, normalizeApiError } from '@/api/errors';
import { useAuthStore } from '@/stores/auth';
import { useToastStore } from '@/stores/toast';
import { normalizeStudentNo, passwordChecks } from '@/utils/text';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const toast = useToastStore();

const schools = ref<School[]>([]);
const schoolsLoading = ref(true);
const schoolsError = ref('');

const form = reactive({
  schoolId: 0,
  studentNo: '',
  password: '',
  confirmPassword: '',
});
const errors = reactive({ schoolId: '', studentNo: '', password: '', confirmPassword: '' });
const formError = ref('');
const registeredHint = ref(false);
const submitting = ref(false);
const showPassword = ref(false);

const checks = computed(() => passwordChecks(form.password));
const redirectQuery = computed(() => (typeof route.query.redirect === 'string' ? route.query.redirect : ''));
const loginTarget = computed(() => ({
  path: '/login',
  query: redirectQuery.value ? { redirect: redirectQuery.value } : {},
}));

async function loadSchools(): Promise<void> {
  schoolsLoading.value = true;
  schoolsError.value = '';
  try {
    schools.value = await fetchSchools();
    if (schools.value.length === 0) {
      schoolsError.value = '暂时没有可选的学校，请稍后再试。';
    }
  } catch {
    schoolsError.value = '学校列表没能加载出来，请检查网络后重试。';
  } finally {
    schoolsLoading.value = false;
  }
}

function clearErrors(): void {
  errors.schoolId = '';
  errors.studentNo = '';
  errors.password = '';
  errors.confirmPassword = '';
  formError.value = '';
  registeredHint.value = false;
}

function onFieldInput(field: keyof typeof errors): void {
  if (errors[field]) errors[field] = '';
  formError.value = '';
  registeredHint.value = false;
}

function onStudentNoInput(event: Event): void {
  form.studentNo = normalizeStudentNo((event.target as HTMLInputElement).value);
  onFieldInput('studentNo');
}

async function focusFirstError(): Promise<void> {
  await nextTick();
  if (errors.schoolId) document.getElementById('reg-school')?.focus();
  else if (errors.studentNo) document.getElementById('reg-studentNo')?.focus();
  else if (errors.password) document.getElementById('reg-password')?.focus();
  else if (errors.confirmPassword) document.getElementById('reg-confirm')?.focus();
}

async function onSubmit(): Promise<void> {
  if (submitting.value) return;
  clearErrors();
  if (!form.schoolId) errors.schoolId = '请选择你的学校';
  const studentNo = normalizeStudentNo(form.studentNo);
  form.studentNo = studentNo;
  if (!studentNo) errors.studentNo = '请输入学号';
  else if (!/^[A-Z0-9]{4,20}$/.test(studentNo)) errors.studentNo = '学号为 4–20 位字母或数字';
  if (!form.password) {
    errors.password = '设置一个密码吧';
  } else if (!checks.value.length || !checks.value.letter || !checks.value.digit) {
    errors.password = '密码需为 8–72 个字符，且同时包含字母和数字';
  }
  if (!form.confirmPassword) errors.confirmPassword = '请再输入一次密码';
  else if (form.confirmPassword !== form.password) errors.confirmPassword = '两次输入的密码不一致';
  if (errors.schoolId || errors.studentNo || errors.password || errors.confirmPassword) {
    await focusFirstError();
    return;
  }

  submitting.value = true;
  try {
    await auth.register({ schoolId: form.schoolId, studentNo, password: form.password });
    toast.success('注册成功，欢迎加入觅特meet');
    await router.replace('/onboarding');
  } catch (e) {
    const apiError = normalizeApiError(e);
    if (apiError.code === 'STUDENT_ID_NOT_WHITELISTED') {
      formError.value = '该学号暂未在认证名单中，请联系管理员确认后再试。';
    } else if (apiError.code === 'STUDENT_ID_ALREADY_REGISTERED') {
      formError.value = '该学号已注册，可以直接登录。';
      registeredHint.value = true;
    } else if (apiError.code === 'RATE_LIMITED') {
      formError.value = '操作太频繁啦，请稍等片刻再试';
    } else if (apiError.code === 'VALIDATION_ERROR') {
      const fields = fieldErrorsOf(apiError);
      let matched = false;
      for (const [field, message] of Object.entries(fields)) {
        if (field === 'schoolId' || field === 'studentNo' || field === 'password') {
          errors[field] = message;
          matched = true;
        }
      }
      formError.value = matched ? '请检查标出的字段后再试。' : apiError.message || '填写的内容有误，请检查后再试';
      await focusFirstError();
    } else {
      formError.value = apiError.message || '注册没有成功，请稍后再试';
    }
  } finally {
    submitting.value = false;
  }
}

onMounted(() => {
  void loadSchools();
});
</script>

<template>
  <AuthLayout
    mode="register"
    title="登记入校，认识同频的 TA"
    subtitle="用学校发放的学号注册；学号只用于登录与认证，不会展示给其他人。"
  >
    <form class="auth-form" novalidate @submit.prevent="onSubmit">
      <div v-if="formError" class="form-alert" role="alert">
        <CircleAlert :size="16" aria-hidden="true" />
        <div class="grow">
          <p>{{ formError }}</p>
          <RouterLink v-if="registeredHint" class="link" :to="loginTarget">去登录 →</RouterLink>
        </div>
      </div>

      <div v-if="schoolsError" class="form-alert" role="alert">
        <CircleAlert :size="16" aria-hidden="true" />
        <div class="grow">
          <p>{{ schoolsError }}</p>
          <button type="button" class="link" @click="loadSchools">
            <RefreshCw :size="12" aria-hidden="true" class="inline-icon" /> 重新加载学校列表
          </button>
        </div>
      </div>

      <div class="field">
        <label class="field__label" for="reg-school">学校</label>
        <select
          id="reg-school"
          v-model.number="form.schoolId"
          class="select"
          :disabled="schoolsLoading || submitting || Boolean(schoolsError)"
          :aria-invalid="errors.schoolId ? 'true' : undefined"
          :aria-describedby="errors.schoolId ? 'reg-school-error' : undefined"
          @change="onFieldInput('schoolId')"
        >
          <option :value="0" disabled>{{ schoolsLoading ? '学校列表加载中…' : '请选择你的学校' }}</option>
          <option v-for="school in schools" :key="school.id" :value="school.id">
            {{ school.name }}（{{ school.code }}）
          </option>
        </select>
        <p v-if="errors.schoolId" id="reg-school-error" class="field__error" role="alert">{{ errors.schoolId }}</p>
      </div>

      <div class="field">
        <label class="field__label" for="reg-studentNo">学号</label>
        <input
          id="reg-studentNo"
          :value="form.studentNo"
          class="input"
          type="text"
          name="studentNo"
          inputmode="text"
          autocomplete="username"
          autocapitalize="characters"
          spellcheck="false"
          placeholder="例如 20269001"
          :disabled="submitting"
          :aria-invalid="errors.studentNo ? 'true' : undefined"
          :aria-describedby="errors.studentNo ? 'reg-studentNo-error' : 'reg-studentNo-hint'"
          @input="onStudentNoInput"
        />
        <p v-if="errors.studentNo" id="reg-studentNo-error" class="field__error" role="alert">{{ errors.studentNo }}</p>
        <p v-else id="reg-studentNo-hint" class="field__hint">4–20 位字母或数字，将自动转为大写。</p>
      </div>

      <div class="field">
        <label class="field__label" for="reg-password">设置密码</label>
        <div class="input-wrap">
          <input
            id="reg-password"
            v-model="form.password"
            class="input"
            :type="showPassword ? 'text' : 'password'"
            name="new-password"
            autocomplete="new-password"
            placeholder="至少 8 位，含字母和数字"
            :disabled="submitting"
            :aria-invalid="errors.password ? 'true' : undefined"
            :aria-describedby="errors.password ? 'reg-password-error' : 'reg-password-hint'"
            @input="onFieldInput('password')"
          />
          <button
            type="button"
            class="input-wrap__suffix"
            :aria-label="showPassword ? '隐藏密码' : '显示密码'"
            :aria-pressed="showPassword"
            @click="showPassword = !showPassword"
          >
            <component :is="showPassword ? EyeOff : Eye" :size="17" aria-hidden="true" />
          </button>
        </div>
        <div id="reg-password-hint" class="password-checks" aria-live="polite">
          <span class="password-check" :class="{ 'is-ok': checks.length }">
            <Check v-if="checks.length" :size="11" aria-hidden="true" /> 8–72 个字符
          </span>
          <span class="password-check" :class="{ 'is-ok': checks.letter }">
            <Check v-if="checks.letter" :size="11" aria-hidden="true" /> 包含字母
          </span>
          <span class="password-check" :class="{ 'is-ok': checks.digit }">
            <Check v-if="checks.digit" :size="11" aria-hidden="true" /> 包含数字
          </span>
        </div>
        <p v-if="errors.password" id="reg-password-error" class="field__error" role="alert">{{ errors.password }}</p>
      </div>

      <div class="field">
        <label class="field__label" for="reg-confirm">确认密码</label>
        <input
          id="reg-confirm"
          v-model="form.confirmPassword"
          class="input"
          :type="showPassword ? 'text' : 'password'"
          name="confirm-password"
          autocomplete="new-password"
          placeholder="再输入一次密码"
          :disabled="submitting"
          :aria-invalid="errors.confirmPassword ? 'true' : undefined"
          :aria-describedby="errors.confirmPassword ? 'reg-confirm-error' : undefined"
          @input="onFieldInput('confirmPassword')"
        />
        <p v-if="errors.confirmPassword" id="reg-confirm-error" class="field__error" role="alert">
          {{ errors.confirmPassword }}
        </p>
      </div>

      <MeetButton type="submit" variant="primary" size="lg" block :loading="submitting" class="auth-form__submit">
        <span>注册并开始引导</span>
        <ArrowRight v-if="!submitting" :size="16" aria-hidden="true" />
      </MeetButton>
    </form>

    <p class="auth-tip">
      <ShieldCheck :size="14" aria-hidden="true" />
      <span>学号需在学校的认证名单中；如提示未在名单，请联系管理员。我们不会公开你的学号、生日与期望性别。</span>
    </p>

    <p class="auth-alt">
      已有账号？
      <RouterLink class="link" :to="loginTarget">去登录</RouterLink>
    </p>
  </AuthLayout>
</template>
