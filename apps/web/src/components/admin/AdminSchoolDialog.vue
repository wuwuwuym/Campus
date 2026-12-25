<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { CircleAlert } from 'lucide-vue-next';
import type { AdminSchool } from '@meet/shared';
import { adminErrorText, createAdminSchool } from '@/api/admin';
import { codePointLength, normalizeSchoolCode } from '@/utils/text';
import MeetButton from '@/components/common/MeetButton.vue';
import AdminModal from './AdminModal.vue';
import { useAdminFeedback } from './useAdminFeedback';

/** 新增学校弹窗：编码 2–6 位大写字母数字、名称 2–20 字符；重复 409 SCHOOL_DUPLICATE 在表单内提示。 */
const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'created', school: AdminSchool): void;
}>();

const feedback = useAdminFeedback();
const CODE_RE = /^[A-Z0-9]{2,6}$/;

const code = ref('');
const name = ref('');
const codeError = ref('');
const nameError = ref('');
const formError = ref('');
const submitting = ref(false);
const codeInput = ref<HTMLInputElement | null>(null);
const nameInput = ref<HTMLInputElement | null>(null);

const nameLength = computed(() => codePointLength(name.value.trim()));

function reset(): void {
  code.value = '';
  name.value = '';
  codeError.value = '';
  nameError.value = '';
  formError.value = '';
  submitting.value = false;
}

watch(
  () => props.open,
  (open) => {
    if (open) reset();
  },
);

function onCodeInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  const normalized = normalizeSchoolCode(target.value).slice(0, 6);
  code.value = normalized;
  target.value = normalized;
  codeError.value = '';
  formError.value = '';
}

function onNameInput(event: Event): void {
  name.value = (event.target as HTMLInputElement).value;
  nameError.value = '';
  formError.value = '';
}

function close(): void {
  if (submitting.value) return;
  emit('update:open', false);
}

async function onSubmit(): Promise<void> {
  if (submitting.value) return;
  codeError.value = '';
  nameError.value = '';
  formError.value = '';
  const normalizedCode = normalizeSchoolCode(code.value);
  const trimmedName = name.value.trim();
  if (!CODE_RE.test(normalizedCode)) {
    codeError.value = '学校编码需为 2–6 位大写字母或数字';
  }
  const length = codePointLength(trimmedName);
  if (length < 2 || length > 20) {
    nameError.value = '学校名称需为 2–20 个字符';
  }
  if (codeError.value || nameError.value) {
    await nextTick();
    if (codeError.value) codeInput.value?.focus();
    else nameInput.value?.focus();
    return;
  }
  submitting.value = true;
  try {
    const created = await createAdminSchool({ code: normalizedCode, name: trimmedName });
    feedback.success(`已新增学校「${created.name}」（${created.code}）`);
    emit('created', created);
    emit('update:open', false);
  } catch (error) {
    formError.value = adminErrorText(error);
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <AdminModal
    :open="open"
    title="新增学校"
    subtitle="学校编码与名称均不可重复；新增后不提供修改或删除。"
    size="sm"
    :busy="submitting"
    @update:open="emit('update:open', $event)"
  >
    <form class="admin-form" novalidate @submit.prevent="onSubmit">
      <p v-if="formError" class="form-alert" role="alert">
        <CircleAlert :size="16" aria-hidden="true" />
        <span>{{ formError }}</span>
      </p>

      <div class="field">
        <label class="field__label" for="admin-school-code">
          学校编码 <span class="optional">必填 · 2–6 位</span>
        </label>
        <input
          id="admin-school-code"
          ref="codeInput"
          class="input admin-mono"
          :value="code"
          type="text"
          autocomplete="off"
          spellcheck="false"
          placeholder="如 QH、LJ"
          maxlength="6"
          :aria-invalid="codeError ? 'true' : undefined"
          :aria-describedby="codeError ? 'admin-school-code-hint admin-school-code-error' : 'admin-school-code-hint'"
          @input="onCodeInput"
        />
        <p id="admin-school-code-hint" class="field__hint">2–6 位大写字母或数字；输入时自动转大写并去除空格。</p>
        <p v-if="codeError" id="admin-school-code-error" class="field__error" role="alert">{{ codeError }}</p>
      </div>

      <div class="field">
        <div class="field__row">
          <label class="field__label" for="admin-school-name">
            学校名称 <span class="optional">必填 · 2–20 字符</span>
          </label>
          <span class="char-count" :class="{ 'is-over': nameLength > 20 }">{{ nameLength }}/20</span>
        </div>
        <input
          id="admin-school-name"
          ref="nameInput"
          class="input"
          :value="name"
          type="text"
          autocomplete="off"
          placeholder="如 青禾大学"
          :aria-invalid="nameError ? 'true' : undefined"
          :aria-describedby="nameError ? 'admin-school-name-hint admin-school-name-error' : 'admin-school-name-hint'"
          @input="onNameInput"
        />
        <p id="admin-school-name-hint" class="field__hint">请使用虚构或已获授权的学校名称，避免冒用真实高校名义。</p>
        <p v-if="nameError" id="admin-school-name-error" class="field__error" role="alert">{{ nameError }}</p>
      </div>

      <div class="admin-form__actions">
        <MeetButton variant="outline" :disabled="submitting" @click="close">取消</MeetButton>
        <MeetButton variant="primary" type="submit" :loading="submitting">新增学校</MeetButton>
      </div>
    </form>
  </AdminModal>
</template>
