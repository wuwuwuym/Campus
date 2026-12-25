<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import { Flag, TriangleAlert } from 'lucide-vue-next';
import { LIMITS, REPORT_REASONS } from '@meet/shared';
import type { ReportTargetType } from '@meet/shared';
import BaseModal from '@/components/common/BaseModal.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import { createReport } from '@/api/posts';
import { errorMessage } from '@/api/errors';
import { useToastStore } from '@/stores/toast';
import { codePointLength } from '@/utils/text';

/**
 * 举报弹层（动态 / 评论共用）：
 * - 6 种原因单选（必选，未选时提交给出明确提示）
 * - 补充说明选填，按码点计数 ≤ 200
 * - 成功提示「已收到举报」；重复举报（409 REPORT_DUPLICATE）等在弹层内展示错误
 * - 不自动隐藏被举报内容
 */
const props = withDefaults(
  defineProps<{
    open: boolean;
    targetType?: ReportTargetType;
    targetId?: number;
    /** 可选目标描述（如「动态」「评论」），用于标题与屏幕阅读器 */
    targetLabel?: string;
  }>(),
  { targetType: 'POST', targetId: 0, targetLabel: '' },
);

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'submitted', reportId: number): void;
}>();

const toast = useToastStore();
const uid = useId();

const reason = ref<string>('');
const detail = ref('');
const submitting = ref(false);
const error = ref('');

const maxDetail = LIMITS.reportDetailMax;
const detailLength = computed(() => codePointLength(detail.value));
const overLimit = computed(() => detailLength.value > maxDetail);
const title = computed(() => (props.targetType === 'COMMENT' ? '举报这条评论' : '举报这条动态'));
const reasonName = computed(() => (props.targetType === 'COMMENT' ? '评论' : '动态'));
const canSubmit = computed(() => !submitting.value && props.targetId > 0);
const detailId = computed(() => uid + '-report-detail');
const radioName = computed(() => uid + '-report-reason');

watch(
  () => props.open,
  (open) => {
    if (open) {
      reason.value = '';
      detail.value = '';
      error.value = '';
      submitting.value = false;
    }
  },
);

function clearError(): void {
  if (error.value) error.value = '';
}

async function submit(): Promise<void> {
  if (submitting.value) return;
  if (!reason.value) {
    error.value = '请先选择一个举报原因';
    return;
  }
  const matched = REPORT_REASONS.find((item) => item.value === reason.value);
  if (!matched) {
    error.value = '请先选择一个举报原因';
    return;
  }
  if (overLimit.value) {
    error.value = '补充说明最多 ' + maxDetail + ' 字，请精简后再提交';
    return;
  }
  if (props.targetId <= 0) {
    error.value = '举报目标不存在，请刷新后再试';
    return;
  }
  submitting.value = true;
  error.value = '';
  try {
    const res = await createReport({
      targetType: props.targetType,
      targetId: props.targetId,
      reason: matched.value,
      detail: detail.value.trim() || undefined,
    });
    toast.success('已收到举报，我们会尽快核实处理');
    emit('submitted', res.id);
    emit('update:open', false);
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    submitting.value = false;
  }
}

function close(): void {
  if (submitting.value) return;
  emit('update:open', false);
}
</script>

<template>
  <BaseModal
    :open="open"
    size="sm"
    :title="title"
    :subtitle="'举报信息只有管理员能看到，不会通知被举报人；我们不会自动隐藏这条' + reasonName + '。'"
    :persistent="submitting"
    :close-on-backdrop="!submitting"
    @close="close"
  >
    <form class="feed-report" novalidate @submit.prevent="submit">
      <fieldset class="feed-report__fieldset">
        <legend class="field__label">举报原因 <span class="optional">请选择一项</span></legend>
        <div class="feed-report__reasons">
          <label
            v-for="item in REPORT_REASONS"
            :key="item.value"
            class="feed-report__reason"
            :class="{ 'is-selected': reason === item.value }"
          >
            <input
              v-model="reason"
              class="feed-report__radio"
              type="radio"
              :name="radioName"
              :value="item.value"
              :disabled="submitting"
              @change="clearError"
            />
            <span class="feed-report__reason-label">{{ item.label }}</span>
          </label>
        </div>
      </fieldset>

      <div class="field">
        <label class="field__label" :for="detailId">
          补充说明 <span class="optional">选填，最多 {{ maxDetail }} 字</span>
        </label>
        <textarea
          :id="detailId"
          v-model="detail"
          class="textarea feed-report__detail"
          rows="3"
          placeholder="可以补充具体哪里让你觉得不适，方便管理员核实…"
          :aria-invalid="overLimit ? 'true' : undefined"
          :disabled="submitting"
          @input="clearError"
        ></textarea>
        <div class="field__row">
          <span class="field__hint">描述越具体，越方便管理员判断</span>
          <span class="char-count" :class="{ 'is-over': overLimit }" aria-live="polite">
            {{ detailLength }}/{{ maxDetail }}
          </span>
        </div>
      </div>

      <div v-if="error" class="form-alert feed-report__error" role="alert">
        <TriangleAlert :size="15" aria-hidden="true" />
        <span>{{ error }}</span>
      </div>

      <div class="modal__foot">
        <MeetButton variant="outline" :disabled="submitting" @click="close">取消</MeetButton>
        <MeetButton
          variant="primary"
          type="button"
          :loading="submitting"
          :disabled="!canSubmit"
          @click="submit"
        >
          <Flag :size="15" aria-hidden="true" />
          {{ submitting ? '提交中…' : '提交举报' }}
        </MeetButton>
      </div>
    </form>
  </BaseModal>
</template>
