<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { CircleAlert, Eye, EyeOff, ShieldCheck } from 'lucide-vue-next';
import BrandWordmark from '@/components/brand/BrandWordmark.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import { adminErrorText } from '@/api/admin';
import { errorCode } from '@/api/errors';
import { useAdminStore } from '@/stores/admin';
import { useAdminFeedback } from '@/components/admin/useAdminFeedback';

/**
 * 管理员登录（独立居中卡片）：
 * - 用户名 / 密码不会自动填充用户端凭据；管理员 Cookie 独立（meet_admin_session）；
 * - 失败 401 INVALID_CREDENTIALS / 429 RATE_LIMITED 统一在表单内提示；
 * - 成功后 router.replace('/admin')，已有管理员会话访问本页跳 /admin。
 */
const router = useRouter();
const admin = useAdminStore();
const feedback = useAdminFeedback();

const username = ref('');
const password = ref('');
const usernameError = ref('');
const passwordError = ref('');
const formError = ref('');
/** INVALID_CREDENTIALS：把两个输入标记为无效并聚焦密码，便于重试 */
const authFailed = ref(false);
const submitting = ref(false);
const showPassword = ref(false);
const usernameInput = ref<HTMLInputElement | null>(null);
const passwordInput = ref<HTMLInputElement | null>(null);

const usernameDescribedBy = computed(() => {
  const ids: string[] = [];
  if (usernameError.value) ids.push('admin-login-username-error');
  if (formError.value) ids.push('admin-login-error');
  return ids.length ? ids.join(' ') : undefined;
});
const passwordDescribedBy = computed(() => {
  const ids: string[] = [];
  if (passwordError.value) ids.push('admin-login-password-error');
  if (formError.value) ids.push('admin-login-error');
  return ids.length ? ids.join(' ') : undefined;
});

function clearFormError(): void {
  formError.value = '';
  authFailed.value = false;
}

watch(username, () => {
  usernameError.value = '';
  clearFormError();
});
watch(password, () => {
  passwordError.value = '';
  clearFormError();
});

onMounted(() => {
  if (admin.isAuthenticated) {
    void router.replace('/admin');
    return;
  }
  void nextTick(() => usernameInput.value?.focus());
});

async function onSubmit(): Promise<void> {
  if (submitting.value) return;
  usernameError.value = '';
  passwordError.value = '';
  formError.value = '';
  authFailed.value = false;
  const trimmedUsername = username.value.trim();
  if (!trimmedUsername) {
    usernameError.value = '请输入管理员用户名';
  } else if (trimmedUsername.length > 50) {
    usernameError.value = '用户名不能超过 50 个字符';
  }
  if (!password.value) {
    passwordError.value = '请输入密码';
  } else if (password.value.length > 200) {
    passwordError.value = '密码不能超过 200 个字符';
  }
  if (usernameError.value || passwordError.value) {
    await nextTick();
    if (usernameError.value) usernameInput.value?.focus();
    else passwordInput.value?.focus();
    return;
  }
  submitting.value = true;
  try {
    await admin.login({ username: trimmedUsername, password: password.value });
    feedback.success('登录成功，正在进入管理后台');
    await router.replace('/admin');
  } catch (error) {
    formError.value = adminErrorText(error);
    if (errorCode(error) === 'INVALID_CREDENTIALS') {
      authFailed.value = true;
      // 先解除输入禁用（提交中 disabled），否则 focus() 不会生效
      submitting.value = false;
      await nextTick();
      passwordInput.value?.focus();
      passwordInput.value?.select();
    }
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div class="admin-login">
    <div class="admin-login__decor" aria-hidden="true">
      <span class="admin-login__bubble admin-login__bubble--1"></span>
      <span class="admin-login__bubble admin-login__bubble--2"></span>
      <span class="admin-login__bubble admin-login__bubble--3"></span>
      <span class="admin-login__bubble admin-login__bubble--4"></span>
      <span class="admin-login__orbit"></span>
    </div>

    <header class="admin-login__top">
      <RouterLink to="/" class="admin-login__brand" aria-label="觅特meet · 返回首页">
        <BrandWordmark size="md" />
      </RouterLink>
      <span class="admin-login__tag">校园同频，觅见搭子</span>
    </header>

    <main class="admin-login__main">
      <section class="admin-login__card" aria-labelledby="admin-login-title">
        <p class="eyebrow admin-login__eyebrow">
          <ShieldCheck :size="15" aria-hidden="true" />
          管理后台
        </p>
        <h1 id="admin-login-title" class="admin-login__title" data-page-heading tabindex="-1">管理员登录</h1>
        <p class="admin-login__sub">仅限管理员使用；管理员会话与用户端相互独立，不读取私聊内容。</p>

        <form class="admin-form admin-login__form" novalidate @submit.prevent="onSubmit">
          <p v-if="formError" id="admin-login-error" class="form-alert" role="alert">
            <CircleAlert :size="16" aria-hidden="true" />
            <span>{{ formError }}</span>
          </p>

          <div class="field">
            <label class="field__label" for="admin-login-username">用户名</label>
            <input
              id="admin-login-username"
              ref="usernameInput"
              v-model="username"
              class="input"
              type="text"
              name="username"
              autocomplete="username"
              autocapitalize="off"
              spellcheck="false"
              placeholder="请输入管理员用户名"
              maxlength="50"
              :disabled="submitting"
              :aria-invalid="usernameError || authFailed ? 'true' : undefined"
              :aria-describedby="usernameDescribedBy"
            />
            <p v-if="usernameError" id="admin-login-username-error" class="field__error" role="alert">
              {{ usernameError }}
            </p>
          </div>

          <div class="field">
            <div class="field__row">
              <label class="field__label" for="admin-login-password">密码</label>
              <button
                type="button"
                class="btn-link admin-login__peek"
                :aria-pressed="showPassword ? 'true' : 'false'"
                :aria-label="showPassword ? '隐藏密码' : '显示密码'"
                :disabled="submitting"
                @click="showPassword = !showPassword"
              >
                <component :is="showPassword ? EyeOff : Eye" :size="14" aria-hidden="true" />
                {{ showPassword ? '隐藏' : '显示' }}
              </button>
            </div>
            <input
              id="admin-login-password"
              ref="passwordInput"
              v-model="password"
              class="input"
              :type="showPassword ? 'text' : 'password'"
              name="password"
              autocomplete="current-password"
              placeholder="请输入管理员密码"
              maxlength="200"
              :disabled="submitting"
              :aria-invalid="passwordError || authFailed ? 'true' : undefined"
              :aria-describedby="passwordDescribedBy"
            />
            <p v-if="passwordError" id="admin-login-password-error" class="field__error" role="alert">
              {{ passwordError }}
            </p>
          </div>

          <MeetButton variant="primary" size="lg" block type="submit" :loading="submitting">
            {{ submitting ? '正在登录…' : '登录管理后台' }}
          </MeetButton>
        </form>

        <div class="admin-login__foot">
          <p class="admin-login__foot-note">
            <ShieldCheck :size="14" aria-hidden="true" />
            管理员会话使用独立 Cookie，与用户端互不通用。
          </p>
          <RouterLink to="/login" class="link-quiet admin-login__back">我是普通用户，去用户端登录</RouterLink>
        </div>
      </section>

      <p class="admin-login__hint">仅用于本地演示；连续尝试过多会被暂时限流，请稍等片刻再试。</p>
    </main>
  </div>
</template>
