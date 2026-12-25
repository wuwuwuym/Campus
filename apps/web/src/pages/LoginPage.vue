<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { ArrowRight, CircleAlert, Eye, EyeOff, GraduationCap, RefreshCw } from 'lucide-vue-next';
import type { School } from '@meet/shared';
import AuthLayout from '@/components/shell/AuthLayout.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import { fetchSchools } from '@/api/auth';
import { normalizeApiError } from '@/api/errors';
import { useAuthStore } from '@/stores/auth';
import { useToastStore } from '@/stores/toast';
import { safeRedirect } from '@/router/guard';
import { normalizeStudentNo } from '@/utils/text';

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
});
const errors = reactive({ schoolId: '', studentNo: '', password: '' });
const formError = ref('');
const submitting = ref(false);
const showPassword = ref(false);

const redirectQuery = computed(() => (typeof route.query.redirect === 'string' ? route.query.redirect : ''));
const registerTarget = computed(() => ({
  path: '/register',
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
  formError.value = '';
}

function onStudentNoInput(event: Event): void {
  form.studentNo = normalizeStudentNo((event.target as HTMLInputElement).value);
  if (errors.studentNo) errors.studentNo = '';
  formError.value = '';
}

function onPasswordInput(): void {
  if (errors.password) errors.password = '';
  formError.value = '';
}

async function focusFirstError(): Promise<void> {
  await nextTick();
  if (errors.schoolId) document.getElementById('login-school')?.focus();
  else if (errors.studentNo) document.getElementById('login-studentNo')?.focus();
  else if (errors.password) document.getElementById('login-password')?.focus();
}

async function onSubmit(): Promise<void> {
  if (submitting.value) return;
  clearErrors();
  if (!form.schoolId) errors.schoolId = '请选择你的学校';
  const studentNo = normalizeStudentNo(form.studentNo);
  form.studentNo = studentNo;
  if (!studentNo) errors.studentNo = '请输入学号';
  else if (!/^[A-Z0-9]{4,20}$/.test(studentNo)) errors.studentNo = '学号为 4–20 位字母或数字';
  if (!form.password) errors.password = '请输入密码';
  if (errors.schoolId || errors.studentNo || errors.password) {
    await focusFirstError();
    return;
  }

  submitting.value = true;
  try {
    const user = await auth.login({ schoolId: form.schoolId, studentNo, password: form.password });
    toast.success(user.onboardingCompleted ? '欢迎回来，继续冒泡吧' : '登录成功，先来完善一下资料吧');
    const redirect = safeRedirect(route.query.redirect);
    if (!user.onboardingCompleted) await router.replace('/onboarding');
    else if (redirect) await router.replace(redirect);
    else await router.replace('/match');
  } catch (e) {
    const apiError = normalizeApiError(e);
    if (apiError.code === 'INVALID_CREDENTIALS') {
      formError.value = '学号或密码不正确，请再试一次';
    } else if (apiError.code === 'ACCOUNT_DISABLED') {
      formError.value = '该账号已被禁用，如有疑问请联系管理员';
    } else if (apiError.code === 'RATE_LIMITED') {
      formError.value = '操作太频繁啦，请稍等片刻再试';
    } else {
      formError.value = apiError.message || '登录没有成功，请稍后再试';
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
    mode="login"
    title="欢迎回来，继续冒泡"
    subtitle="用学校发放的学号和密码登录，去扭今天的缘分蛋。"
  >
    <form class="auth-form" novalidate @submit.prevent="onSubmit">
      <div v-if="formError" class="form-alert" role="alert">
        <CircleAlert :size="16" aria-hidden="true" />
        <span>{{ formError }}</span>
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
        <label class="field__label" for="login-school">学校</label>
        <select
          id="login-school"
          v-model.number="form.schoolId"
          class="select"
          :disabled="schoolsLoading || submitting || Boolean(schoolsError)"
          :aria-invalid="errors.schoolId ? 'true' : undefined"
          :aria-describedby="errors.schoolId ? 'login-school-error' : 'login-school-hint'"
          @change="errors.schoolId = ''; formError = ''"
        >
          <option :value="0" disabled>{{ schoolsLoading ? '学校列表加载中…' : '请选择你的学校' }}</option>
          <option v-for="school in schools" :key="school.id" :value="school.id">
            {{ school.name }}（{{ school.code }}）
          </option>
        </select>
        <p v-if="errors.schoolId" id="login-school-error" class="field__error" role="alert">{{ errors.schoolId }}</p>
        <p v-else id="login-school-hint" class="field__hint">选择你注册时使用的学校。</p>
      </div>

      <div class="field">
        <label class="field__label" for="login-studentNo">学号</label>
        <input
          id="login-studentNo"
          :value="form.studentNo"
          class="input"
          type="text"
          name="studentNo"
          inputmode="text"
          autocomplete="username"
          autocapitalize="characters"
          spellcheck="false"
          placeholder="例如 20230101"
          :disabled="submitting"
          :aria-invalid="errors.studentNo ? 'true' : undefined"
          :aria-describedby="errors.studentNo ? 'login-studentNo-error' : 'login-studentNo-hint'"
          @input="onStudentNoInput"
        />
        <p v-if="errors.studentNo" id="login-studentNo-error" class="field__error" role="alert">{{ errors.studentNo }}</p>
        <p v-else id="login-studentNo-hint" class="field__hint">字母会自动转为大写，空格会被忽略。</p>
      </div>

      <div class="field">
        <label class="field__label" for="login-password">密码</label>
        <div class="input-wrap">
          <input
            id="login-password"
            v-model="form.password"
            class="input"
            :type="showPassword ? 'text' : 'password'"
            name="password"
            autocomplete="current-password"
            placeholder="输入登录密码"
            :disabled="submitting"
            :aria-invalid="errors.password ? 'true' : undefined"
            :aria-describedby="errors.password ? 'login-password-error' : undefined"
            @input="onPasswordInput"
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
        <p v-if="errors.password" id="login-password-error" class="field__error" role="alert">{{ errors.password }}</p>
      </div>

      <MeetButton type="submit" variant="primary" size="lg" block :loading="submitting" class="auth-form__submit">
        <span>进入觅特meet</span>
        <ArrowRight v-if="!submitting" :size="16" aria-hidden="true" />
      </MeetButton>
    </form>

    <p class="auth-tip">
      <GraduationCap :size="14" aria-hidden="true" />
      <span>学号由学校发放，只用于登录认证，不会展示给其他人；还没注册过请先注册。</span>
    </p>

    <p class="auth-alt">
      还没有账号？
      <RouterLink class="link" :to="registerTarget">用学号注册</RouterLink>
    </p>
  </AuthLayout>
</template>
