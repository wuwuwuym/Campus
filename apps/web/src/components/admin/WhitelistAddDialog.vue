<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { CircleAlert, Info } from 'lucide-vue-next';
import type { AdminSchool, AdminWhitelistItem } from '@meet/shared';
import { adminErrorText, createAdminWhitelist } from '@/api/admin';
import { codePointLength, normalizeStudentNo } from '@/utils/text';
import MeetButton from '@/components/common/MeetButton.vue';
import AdminModal from './AdminModal.vue';
import { useAdminFeedback } from './useAdminFeedback';

/** 单条新增白名单：学校下拉 + 学号（自动大写去空格，4–20 位字母数字）+ 备注（≤50）。 */
const props = defineProps<{
  open: boolean;
  schools: AdminSchool[];
  defaultSchoolId?: number | null;
}>();
const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'created', item: AdminWhitelistItem): void;
}>();

const feedback = useAdminFeedback();
const STUDENT_NO_RE = /^[A-Z0-9]{4,20}$/;
const NOTE_MAX = 50;

const schoolId = ref<number | ''>('');
const studentNo = ref('');
const note = ref('');
const schoolError = ref('');
const studentNoError = ref('');
const noteError = ref('');
const formError = ref('');
const submitting = ref(false);
const schoolSelect = ref<HTMLSelectElement | null>(null);
const studentInput = ref<HTMLInputElement | null>(null);
const noteInput = ref<HTMLInputElement | null>(null);

const noteLength = computed(() => codePointLength(note.value.trim()));
const hasSchools = computed(() => props.schools.length > 0);

function pickDefaultSchool(): number | '' {
  const preferred = props.defaultSchoolId ?? null;
  if (preferred !== null && props.schools.some((school) => school.id === preferred)) return preferred;
  return props.schools[0]?.id ?? '';
}

function reset(): void {
  schoolId.value = pickDefaultSchool();
  studentNo.value = '';
  note.value = '';
  schoolError.value = '';
  studentNoError.value = '';
  noteError.value = '';
  formError.value = '';
  submitting.value = false;
}

watch(
  () => props.open,
  (open) => {
    if (open) reset();
  },
);

function onSchoolChange(event: Event): void {
  const raw = (event.target as HTMLSelectElement).value;
  schoolId.value = raw ? Number(raw) : '';
  schoolError.value = '';
  formError.value = '';
}

function onStudentInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  const normalized = normalizeStudentNo(target.value).slice(0, 20);
  studentNo.value = normalized;
  target.value = normalized;
  studentNoError.value = '';
  formError.value = '';
}

function onNoteInput(event: Event): void {
  note.value = (event.target as HTMLInputElement).value;
  noteError.value = '';
  formError.value = '';
}

function close(): void {
  if (submitting.value) return;
  emit('update:open', false);
}

async function onSubmit(): Promise<void> {
  if (submitting.value) return;
  schoolError.value = '';
  studentNoError.value = '';
  noteError.value = '';
  formError.value = '';
  const normalizedNo = normalizeStudentNo(studentNo.value);
  const trimmedNote = note.value.trim();
  if (schoolId.value === '') schoolError.value = '请选择学校';
  if (!STUDENT_NO_RE.test(normalizedNo)) studentNoError.value = '学号需为 4–20 位字母或数字';
  if (codePointLength(trimmedNote) > NOTE_MAX) noteError.value = `备注最多 ${NOTE_MAX} 个字符`;
  if (schoolError.value || studentNoError.value || noteError.value) {
    await nextTick();
    if (schoolError.value) schoolSelect.value?.focus();
    else if (studentNoError.value) studentInput.value?.focus();
    else noteInput.value?.focus();
    return;
  }
  submitting.value = true;
  try {
    const created = await createAdminWhitelist({
      schoolId: Number(schoolId.value),
      studentNo: normalizedNo,
      note: trimmedNote || undefined,
    });
    feedback.success(`已新增白名单：${created.school.name} · ${created.studentNo}`);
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
    title="新增白名单"
    subtitle="仅白名单内的学号可注册；学号会转大写并去除空格。"
    :busy="submitting"
    @update:open="emit('update:open', $event)"
  >
    <form class="admin-form" novalidate @submit.prevent="onSubmit">
      <p v-if="!hasSchools" class="inline-alert inline-alert--coral" role="status">
        <Info :size="16" aria-hidden="true" />
        <span>还没有学校，请先在「学校与白名单」页面上方新增学校，再添加白名单。</span>
      </p>
      <p v-if="formError" class="form-alert" role="alert">
        <CircleAlert :size="16" aria-hidden="true" />
        <span>{{ formError }}</span>
      </p>

      <div class="field">
        <label class="field__label" for="admin-whitelist-school">
          学校 <span class="optional">必填</span>
        </label>
        <select
          id="admin-whitelist-school"
          ref="schoolSelect"
          class="select"
          :value="schoolId === '' ? '' : String(schoolId)"
          :disabled="!hasSchools || submitting"
          :aria-invalid="schoolError ? 'true' : undefined"
          :aria-describedby="schoolError ? 'admin-whitelist-school-error' : undefined"
          @change="onSchoolChange"
        >
          <option v-if="!hasSchools" value="">暂无学校</option>
          <option v-for="school in schools" :key="school.id" :value="String(school.id)">
            {{ school.name }}（{{ school.code }}）
          </option>
        </select>
        <p v-if="schoolError" id="admin-whitelist-school-error" class="field__error" role="alert">{{ schoolError }}</p>
      </div>

      <div class="field">
        <label class="field__label" for="admin-whitelist-student-no">
          学号 <span class="optional">必填 · 4–20 位</span>
        </label>
        <input
          id="admin-whitelist-student-no"
          ref="studentInput"
          class="input admin-mono"
          :value="studentNo"
          type="text"
          autocomplete="off"
          spellcheck="false"
          placeholder="如 20239901"
          maxlength="20"
          :disabled="submitting"
          :aria-invalid="studentNoError ? 'true' : undefined"
          :aria-describedby="studentNoError ? 'admin-whitelist-student-hint admin-whitelist-student-error' : 'admin-whitelist-student-hint'"
          @input="onStudentInput"
        />
        <p id="admin-whitelist-student-hint" class="field__hint">4–20 位字母或数字；输入时自动转大写并去除空格。</p>
        <p v-if="studentNoError" id="admin-whitelist-student-error" class="field__error" role="alert">{{ studentNoError }}</p>
      </div>

      <div class="field">
        <div class="field__row">
          <label class="field__label" for="admin-whitelist-note">
            备注 <span class="optional">可选 · 最多 50 字</span>
          </label>
          <span class="char-count" :class="{ 'is-over': noteLength > NOTE_MAX }">{{ noteLength }}/{{ NOTE_MAX }}</span>
        </div>
        <input
          id="admin-whitelist-note"
          ref="noteInput"
          class="input"
          :value="note"
          type="text"
          autocomplete="off"
          placeholder="如 2023 级 计算机学院 1 班"
          :disabled="submitting"
          :aria-invalid="noteError ? 'true' : undefined"
          :aria-describedby="noteError ? 'admin-whitelist-note-hint admin-whitelist-note-error' : 'admin-whitelist-note-hint'"
          @input="onNoteInput"
        />
        <p id="admin-whitelist-note-hint" class="field__hint">备注仅管理员可见，便于核对；不会展示给用户。</p>
        <p v-if="noteError" id="admin-whitelist-note-error" class="field__error" role="alert">{{ noteError }}</p>
      </div>

      <div class="admin-form__actions">
        <MeetButton variant="outline" :disabled="submitting" @click="close">取消</MeetButton>
        <MeetButton variant="primary" type="submit" :loading="submitting" :disabled="!hasSchools">
          新增白名单
        </MeetButton>
      </div>
    </form>
  </AdminModal>
</template>
