<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { CircleAlert, Info, TriangleAlert } from 'lucide-vue-next';
import type { AdminReportItem, ReportAction } from '@meet/shared';
import { REPORT_REASON_LABELS } from '@meet/shared';
import { codePointLength, excerpt } from '@/utils/text';
import MeetButton from '@/components/common/MeetButton.vue';
import AdminModal from './AdminModal.vue';

/**
 * 举报处理确认弹窗：展示目标摘要与后果说明，可填处理备注（≤200），
 * 确认按钮即二次确认；具体请求与 409 处理由 AdminReportsPage 负责。
 */
const props = defineProps<{
  open: boolean;
  report: AdminReportItem | null;
  action: ReportAction | null;
  busy: boolean;
  error: string;
}>();
const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'confirm', note: string): void;
}>();

const NOTE_MAX = 200;
const note = ref('');
const noteError = ref('');
const noteInput = ref<HTMLTextAreaElement | null>(null);

const isRemove = computed(() => props.action === 'REMOVE_CONTENT');
const title = computed(() => (isRemove.value ? '下架被举报内容' : '驳回举报'));
const kindLabel = computed(() => (props.report?.targetType === 'COMMENT' ? '评论' : '动态'));
const subtitle = computed(() => {
  if (!props.report) return '';
  const reasonLabel = REPORT_REASON_LABELS[props.report.reason] ?? props.report.reason;
  return `举报 #${props.report.id} · 被举报${kindLabel.value} · ${reasonLabel}`;
});
const noteLength = computed(() => codePointLength(note.value.trim()));
const reporterName = computed(() => props.report?.reporter.nickname?.trim() || '举报人');
const targetContent = computed(() => {
  const target = props.report?.target;
  if (!target) return '';
  return excerpt(target.content, 120) || '（无文字内容）';
});
const targetAuthor = computed(() => {
  const author = props.report?.target?.author;
  if (!author) return '作者不可用';
  return author.nickname?.trim() || `用户 #${author.id}`;
});
const targetMeta = computed(() => {
  const target = props.report?.target;
  if (!target) return '';
  const postStatus = target.postStatus ? (target.postStatus === 'ACTIVE' ? '活跃' : '已下架') : null;
  if (target.kind === 'COMMENT') {
    return `评论状态：${target.status === 'ACTIVE' ? '活跃' : '已下架'}${postStatus ? ` · 所属动态：${postStatus}` : ''}`;
  }
  return `动态状态：${target.status === 'ACTIVE' ? '活跃' : '已下架'}${target.mediaCount > 0 ? ` · 含 ${target.mediaCount} 个媒体` : ''}`;
});
const consequences = computed<string[]>(() => {
  if (!props.report) return [];
  if (props.action === 'REMOVE_CONTENT') {
    if (props.report.targetType === 'COMMENT') {
      return [
        '下架后，这条评论将在用户端不可见，所属动态的评论数会同步减少；该评论相关的未读评论通知会被清理。',
        '操作不可撤销；已被删除的内容不会恢复；该举报会记为已处理。',
        '处理完成后将通知举报人：「你的举报已处理，相关内容已下架」。',
      ];
    }
    return [
      '下架后，这条动态将从信息流、详情与作者主页消失；引用它的转发会显示「原动态不可用」占位；该动态相关的未读点赞 / 评论 / 转发通知会被清理。',
      '操作不可撤销；已被删除的内容不会恢复；该举报会记为已处理。',
      '处理完成后将通知举报人：「你的举报已处理，相关内容已下架」。',
    ];
  }
  return [
    '驳回后不会改动被举报内容，它会继续在用户端展示；该举报会记为已处理。',
    '操作不可撤销，之后不能再次处理同一条举报。',
    '处理完成后将通知举报人：「你的举报已审核，暂未发现违规」。',
  ];
});

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    note.value = '';
    noteError.value = '';
  },
);

function onNoteInput(event: Event): void {
  note.value = (event.target as HTMLTextAreaElement).value;
  noteError.value = '';
}

function onConfirm(): void {
  if (props.busy) return;
  noteError.value = '';
  const trimmed = note.value.trim();
  if (codePointLength(trimmed) > NOTE_MAX) {
    noteError.value = `处理备注最多 ${NOTE_MAX} 个字符`;
    noteInput.value?.focus();
    return;
  }
  emit('confirm', trimmed);
}

function close(): void {
  if (props.busy) return;
  emit('update:open', false);
}

function onUpdateOpen(value: boolean): void {
  if (!value && props.busy) return;
  emit('update:open', value);
}
</script>

<template>
  <AdminModal
    :open="open"
    :title="title"
    :subtitle="subtitle"
    size="md"
    :busy="busy"
    @update:open="onUpdateOpen"
  >
    <form class="admin-form" novalidate @submit.prevent="onConfirm">
      <div class="admin-resolve__target">
        <div class="admin-resolve__target-head">
          <span class="admin-resolve__target-label">被举报{{ kindLabel }}</span>
          <span class="admin-resolve__reporter">举报人：{{ reporterName }}</span>
        </div>
        <template v-if="report && report.target">
          <p class="admin-resolve__target-meta">
            作者：{{ targetAuthor }}<span v-if="targetMeta"> · {{ targetMeta }}</span>
          </p>
          <blockquote class="admin-resolve__quote">{{ targetContent }}</blockquote>
        </template>
        <p v-else class="admin-resolve__target-gone">
          <Info :size="15" aria-hidden="true" /> 目标内容已不存在或不可用（可能已被删除或下架）；仍可处理该举报并记录结果。
        </p>
      </div>

      <div class="admin-resolve__consequences" role="note" aria-label="操作后果说明">
        <p class="admin-resolve__consequences-title">
          <TriangleAlert :size="16" aria-hidden="true" /> 确认后会发生什么
        </p>
        <ul>
          <li v-for="(line, index) in consequences" :key="index">{{ line }}</li>
        </ul>
      </div>

      <p v-if="error" class="form-alert" role="alert">
        <CircleAlert :size="16" aria-hidden="true" />
        <span>{{ error }}</span>
      </p>

      <div class="field">
        <div class="field__row">
          <label class="field__label" for="admin-resolve-note">
            处理备注 <span class="optional">可选 · 最多 200 字</span>
          </label>
          <span class="char-count" :class="{ 'is-over': noteLength > NOTE_MAX }">{{ noteLength }}/{{ NOTE_MAX }}</span>
        </div>
        <textarea
          id="admin-resolve-note"
          ref="noteInput"
          class="textarea admin-resolve__note"
          :value="note"
          rows="3"
          :disabled="busy"
          placeholder="例如：已核实为垃圾广告，予以下架 / 证据不足，驳回举报"
          aria-describedby="admin-resolve-note-hint"
          :aria-invalid="noteError ? 'true' : undefined"
          @input="onNoteInput"
        />
        <p id="admin-resolve-note-hint" class="field__hint">
          备注仅记录在管理后台的处理结果中；举报人收到的站内通知为固定文案，不包含备注原文。
        </p>
        <p v-if="noteError" class="field__error" role="alert">{{ noteError }}</p>
      </div>

      <div class="admin-form__actions">
        <MeetButton variant="outline" :disabled="busy" @click="close">取消</MeetButton>
        <MeetButton
          :variant="isRemove ? 'danger' : 'primary'"
          type="submit"
          :loading="busy"
          data-testid="admin-resolve-confirm"
        >
          {{ isRemove ? '确认下架' : '确认驳回' }}
        </MeetButton>
      </div>
    </form>
  </AdminModal>
</template>
