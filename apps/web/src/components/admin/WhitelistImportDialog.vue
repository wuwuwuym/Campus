<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { CircleAlert, CircleCheck, Download, FileSpreadsheet, Info, TriangleAlert } from 'lucide-vue-next';
import type { AdminWhitelistImportResult } from '@meet/shared';
import { adminErrorText, importAdminWhitelist } from '@/api/admin';
import MeetButton from '@/components/common/MeetButton.vue';
import AdminModal from './AdminModal.vue';
import { useAdminFeedback } from './useAdminFeedback';
import {
  WHITELIST_CSV_FORMAT_HINT,
  buildSampleWhitelistCsv,
  downloadCsvText,
  previewWhitelistCsv,
} from './whitelistCsv';
import type { WhitelistCsvPreviewRow } from './whitelistCsv';

/**
 * CSV 导入白名单：
 * 1) 选择 .csv 文件（FileReader 读取文本）或直接粘贴文本；2) 客户端预览行数 / 校验问题；
 * 3) 提交 POST /api/admin/whitelist/import；4) 展示服务端结果（成功 / 跳过 / 错误行：行号 + 原因）。
 * 导入成功即 emit('imported')，由页面刷新白名单、学校计数与概览。
 */
const props = defineProps<{
  open: boolean;
  schoolCodes: string[];
}>();
const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'imported', result: AdminWhitelistImportResult): void;
}>();

const feedback = useAdminFeedback();
const MAX_FILE_SIZE = 1024 * 1024;
const PREVIEW_ROW_LIMIT = 8;
const PREVIEW_ISSUE_LIMIT = 20;
const RESULT_ISSUE_LIMIT = 100;

const csvText = ref('');
const fileName = ref('');
const fileError = ref('');
const formError = ref('');
const reading = ref(false);
const submitting = ref(false);
const result = ref<AdminWhitelistImportResult | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const textarea = ref<HTMLTextAreaElement | null>(null);

const preview = computed(() => previewWhitelistCsv(csvText.value, { schoolCodes: props.schoolCodes }));
const previewRows = computed(() => preview.value.rows.slice(0, PREVIEW_ROW_LIMIT));
const previewIssues = computed(() => preview.value.errors.slice(0, PREVIEW_ISSUE_LIMIT));
const previewIssueOverflow = computed(() => Math.max(0, preview.value.errors.length - PREVIEW_ISSUE_LIMIT));
const resultIssues = computed(() => (result.value?.errors ?? []).slice(0, RESULT_ISSUE_LIMIT));
const resultIssueOverflow = computed(() => Math.max(0, (result.value?.errors.length ?? 0) - RESULT_ISSUE_LIMIT));

const hasText = computed(() => csvText.value.trim().length > 0);

function reset(): void {
  csvText.value = '';
  fileName.value = '';
  fileError.value = '';
  formError.value = '';
  reading.value = false;
  submitting.value = false;
  result.value = null;
}

watch(
  () => props.open,
  (open) => {
    if (open) reset();
  },
);

function rowStatusLabel(row: WhitelistCsvPreviewRow): string {
  if (row.status === 'ok') return '可导入';
  if (row.status === 'duplicate') return '重复跳过';
  return '格式有误';
}

function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsText(file, 'utf-8');
  });
}

async function onFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files && input.files[0];
  if (!file) return;
  fileError.value = '';
  formError.value = '';
  result.value = null;
  fileName.value = '';
  const lowerName = (file.name || '').toLowerCase();
  if (!lowerName.endsWith('.csv') && file.type !== 'text/csv') {
    fileError.value = '请选择 .csv 文件（或直接粘贴 CSV 文本）';
    input.value = '';
    return;
  }
  if (file.size > MAX_FILE_SIZE) {
    fileError.value = 'CSV 文件不能超过 1MB，请拆分后分批导入';
    input.value = '';
    return;
  }
  reading.value = true;
  try {
    const text = await readFileText(file);
    csvText.value = text;
    fileName.value = file.name;
  } catch {
    fileError.value = '文件读取失败，请重新选择文件或直接粘贴 CSV 文本';
  } finally {
    reading.value = false;
    input.value = '';
  }
}

function onTextInput(event: Event): void {
  csvText.value = (event.target as HTMLTextAreaElement).value;
  fileName.value = '';
  fileError.value = '';
  formError.value = '';
  if (result.value) result.value = null;
}

function fillSample(): void {
  csvText.value = buildSampleWhitelistCsv(props.schoolCodes);
  fileName.value = '';
  fileError.value = '';
  formError.value = '';
  result.value = null;
  void nextTick(() => textarea.value?.focus());
}

function downloadSample(): void {
  downloadCsvText('whitelist-import-sample.csv', buildSampleWhitelistCsv(props.schoolCodes));
  feedback.info('已生成示例 CSV（含表头与 2 行示例数据）');
}

function close(): void {
  if (submitting.value) return;
  emit('update:open', false);
}

function continueImport(): void {
  csvText.value = '';
  fileName.value = '';
  fileError.value = '';
  formError.value = '';
  result.value = null;
  void nextTick(() => fileInput.value?.focus());
}

async function onSubmit(): Promise<void> {
  if (submitting.value || reading.value) return;
  fileError.value = '';
  formError.value = '';
  const text = csvText.value;
  if (!text.trim()) {
    formError.value = '请先选择 CSV 文件或粘贴 CSV 文本，也可以点击「填入示例」';
    return;
  }
  if (preview.value.totalDataRows === 0) {
    formError.value = '没有可导入的数据行，请检查 CSV 内容（至少需要学校编码与学号）';
    return;
  }
  if (preview.value.tooManyRows) {
    formError.value = '数据行超过 1000 行上限，请分批导入';
    return;
  }
  if (preview.value.tooLarge) {
    formError.value = 'CSV 内容过大，请分批导入';
    return;
  }
  submitting.value = true;
  try {
    const res = await importAdminWhitelist({ csv: text });
    result.value = res;
    emit('imported', res);
    if (res.imported > 0) {
      feedback.success(
        res.skipped > 0
          ? `导入完成：新增 ${res.imported} 条，跳过 ${res.skipped} 条重复`
          : `导入完成：新增 ${res.imported} 条白名单`,
      );
    } else if (res.errors.length > 0) {
      feedback.error(`没有新增白名单：${res.errors.length} 行有误，请查看错误行`);
    } else if (res.skipped > 0) {
      feedback.info(`没有新增：${res.skipped} 条学号已存在，已跳过`);
    }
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
    title="CSV 导入白名单"
    subtitle="选择 .csv 文件读取文本，或直接粘贴 CSV；预览确认后提交，最多 1000 行数据。"
    size="lg"
    :busy="submitting"
    @update:open="emit('update:open', $event)"
  >
    <!-- 结果态：醒目的成功 / 跳过 / 错误行 -->
    <section v-if="result" class="admin-csv-result" data-testid="csv-result" role="status" aria-live="polite">
      <div class="admin-csv-result__banner" :class="result.errors.length ? 'admin-csv-result__banner--warn' : 'admin-csv-result__banner--ok'">
        <component :is="result.errors.length ? TriangleAlert : CircleCheck" :size="18" aria-hidden="true" />
        <span v-if="result.imported > 0 && result.errors.length === 0">
          导入完成：成功新增 {{ result.imported }} 条，跳过 {{ result.skipped }} 条重复，没有错误行。
        </span>
        <span v-else-if="result.imported > 0">
          部分导入：成功新增 {{ result.imported }} 条，跳过 {{ result.skipped }} 条重复，{{ result.errors.length }} 行有误未导入。
        </span>
        <span v-else-if="result.errors.length > 0">
          没有新增白名单：{{ result.errors.length }} 行有误，跳过 {{ result.skipped }} 条重复；请按下方错误行修正后重新导入。
        </span>
        <span v-else>没有新增白名单：{{ result.skipped }} 条学号已存在，全部跳过。</span>
      </div>

      <div class="admin-csv-result__stats">
        <div class="admin-csv-result__stat admin-csv-result__stat--ok">
          <span class="admin-csv-result__stat-label">成功导入</span>
          <span class="admin-csv-result__stat-value">{{ result.imported }}</span>
          <span class="admin-csv-result__stat-unit">条</span>
        </div>
        <div class="admin-csv-result__stat admin-csv-result__stat--skip">
          <span class="admin-csv-result__stat-label">跳过（已存在）</span>
          <span class="admin-csv-result__stat-value">{{ result.skipped }}</span>
          <span class="admin-csv-result__stat-unit">条</span>
        </div>
        <div class="admin-csv-result__stat" :class="result.errors.length ? 'admin-csv-result__stat--error' : ''">
          <span class="admin-csv-result__stat-label">错误行</span>
          <span class="admin-csv-result__stat-value">{{ result.errors.length }}</span>
          <span class="admin-csv-result__stat-unit">行</span>
        </div>
        <div class="admin-csv-result__stat">
          <span class="admin-csv-result__stat-label">数据总行数</span>
          <span class="admin-csv-result__stat-value">{{ result.totalDataRows }}</span>
          <span class="admin-csv-result__stat-unit">行</span>
        </div>
      </div>

      <div v-if="result.errors.length" class="admin-csv-result__errors" data-testid="csv-result-errors">
        <p class="admin-csv-result__errors-title">
          <CircleAlert :size="15" aria-hidden="true" /> 错误行（行号与原因）
        </p>
        <ul class="admin-csv-result__error-list">
          <li v-for="(err, index) in resultIssues" :key="index + ':' + err.line + ':' + err.message">
            <span class="admin-csv-result__line">第 {{ err.line }} 行</span>
            <span v-if="err.studentNo" class="admin-csv-result__student admin-mono">（{{ err.studentNo }}）</span>
            <span class="admin-csv-result__reason">{{ err.message }}</span>
          </li>
        </ul>
        <p v-if="resultIssueOverflow > 0" class="field__hint">另有 {{ resultIssueOverflow }} 行错误未列出；可分批修正后重新导入。</p>
      </div>
      <p v-else class="field__hint">所有数据行均已成功处理，没有错误行。重复行不会重复写入。</p>

      <div class="admin-form__actions">
        <MeetButton variant="outline" @click="continueImport">继续导入</MeetButton>
        <MeetButton variant="primary" @click="close">完成</MeetButton>
      </div>
    </section>

    <!-- 输入 / 预览态 -->
    <form v-else class="admin-form" novalidate @submit.prevent="onSubmit">
      <p v-if="formError" class="form-alert" role="alert">
        <CircleAlert :size="16" aria-hidden="true" />
        <span>{{ formError }}</span>
      </p>

      <div class="field">
        <label class="field__label" for="admin-csv-file">
          选择 .csv 文件 <span class="optional">可选 · 读取文本后预览</span>
        </label>
        <div class="admin-csv-file-row">
          <input
            id="admin-csv-file"
            ref="fileInput"
            class="admin-file"
            type="file"
            accept=".csv,text/csv"
            aria-describedby="admin-csv-file-hint"
            :disabled="submitting || reading"
            @change="onFileChange"
          />
          <span v-if="fileName" class="admin-csv-file-name">
            <FileSpreadsheet :size="14" aria-hidden="true" /> 已读取：{{ fileName }}
          </span>
        </div>
        <p id="admin-csv-file-hint" class="field__hint">只读取文本，不上传文件；文件需为 .csv 且不超过 1MB。</p>
        <p v-if="fileError" class="field__error" role="alert">{{ fileError }}</p>
      </div>

      <div class="field">
        <div class="field__row">
          <label class="field__label" for="admin-csv-text">
            或粘贴 CSV 文本 <span class="optional">可选</span>
          </label>
          <div class="admin-csv-tools">
            <button type="button" class="btn-link" :disabled="submitting" @click="fillSample">填入示例</button>
            <button type="button" class="btn-link" :disabled="submitting" @click="downloadSample">
              <Download :size="13" aria-hidden="true" /> 下载示例 CSV
            </button>
          </div>
        </div>
        <textarea
          id="admin-csv-text"
          ref="textarea"
          class="textarea admin-csv-textarea admin-mono"
          :value="csvText"
          rows="6"
          spellcheck="false"
          placeholder="schoolCode,studentNo,note&#10;QH,20239901,示例备注"
          aria-describedby="admin-csv-text-hint"
          :disabled="submitting"
          @input="onTextInput"
        />
        <p id="admin-csv-text-hint" class="field__hint">{{ WHITELIST_CSV_FORMAT_HINT }}</p>
      </div>

      <!-- 客户端预览 -->
      <section v-if="hasText" class="admin-csv-preview" data-testid="csv-preview" aria-live="polite">
        <div class="admin-csv-preview__summary">
          <span class="admin-csv-pill">共 {{ preview.totalDataRows }} 行数据</span>
          <span class="admin-csv-pill admin-csv-pill--ok">可导入 {{ preview.importableRows }} 行</span>
          <span v-if="preview.invalidRows > 0" class="admin-csv-pill admin-csv-pill--error">
            格式有误 {{ preview.invalidRows }} 行
          </span>
          <span v-if="preview.duplicateRows > 0" class="admin-csv-pill admin-csv-pill--skip">
            文件内重复 {{ preview.duplicateRows }} 行（将跳过）
          </span>
          <span v-if="preview.headerDetected" class="admin-csv-pill admin-csv-pill--ghost">已识别表头行</span>
        </div>

        <p v-if="preview.tooManyRows" class="form-alert" role="alert">
          <CircleAlert :size="16" aria-hidden="true" />
          <span>数据行超过 1000 行上限（当前 {{ preview.totalDataRows }} 行），请分批导入。</span>
        </p>
        <p v-else-if="preview.tooLarge" class="form-alert" role="alert">
          <CircleAlert :size="16" aria-hidden="true" />
          <span>CSV 内容过大（超过 900KB），请分批导入。</span>
        </p>
        <p v-else-if="preview.totalDataRows === 0" class="inline-alert" role="status">
          <Info :size="16" aria-hidden="true" />
          <span>没有识别到数据行：确认是否只有表头，或每行至少包含学校编码与学号。</span>
        </p>

        <template v-if="preview.rows.length > 0">
          <div class="admin-csv-tablewrap">
            <table class="admin-csv-table">
              <caption class="sr-only">CSV 导入预览（前 {{ Math.min(preview.rows.length, PREVIEW_ROW_LIMIT) }} 行）</caption>
              <thead>
                <tr>
                  <th scope="col">行号</th>
                  <th scope="col">学校编码</th>
                  <th scope="col">学号</th>
                  <th scope="col">备注</th>
                  <th scope="col">预览</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in previewRows" :key="row.line">
                  <td class="admin-mono">{{ row.line }}</td>
                  <td class="admin-mono">{{ row.schoolCode || '—' }}</td>
                  <td class="admin-mono">{{ row.studentNo || '—' }}</td>
                  <td class="admin-csv-table__note">{{ row.note || '—' }}</td>
                  <td>
                    <span class="admin-csv-status" :class="'admin-csv-status--' + row.status">
                      {{ rowStatusLabel(row) }}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="preview.rows.length > PREVIEW_ROW_LIMIT" class="field__hint">
            仅预览前 {{ PREVIEW_ROW_LIMIT }} 行（共 {{ preview.rows.length }} 行）；完整逐行校验以服务端导入结果为准。
          </p>
        </template>

        <div v-if="preview.errors.length" class="admin-csv-errors">
          <p class="admin-csv-errors__title">
            <TriangleAlert :size="14" aria-hidden="true" /> 格式有误的行（{{ preview.errors.length }} 行）
          </p>
          <ul class="admin-csv-errors__list">
            <li v-for="(err, index) in previewIssues" :key="index + ':' + err.line + ':' + err.message">
              <span class="admin-csv-result__line">第 {{ err.line }} 行</span>
              <span v-if="err.studentNo" class="admin-mono">（{{ err.studentNo }}）</span>
              <span>{{ err.message }}</span>
            </li>
          </ul>
          <p v-if="previewIssueOverflow > 0" class="field__hint">另有 {{ previewIssueOverflow }} 行错误未列出；提交后可在导入结果中查看。</p>
          <p class="field__hint">有错误行时仍可提交：服务端会导入其余有效行，并在结果中逐行返回错误原因（错误行不会写入）。</p>
        </div>
      </section>

      <div class="admin-form__actions">
        <MeetButton variant="outline" :disabled="submitting" @click="close">取消</MeetButton>
        <MeetButton variant="primary" type="submit" :loading="submitting" :disabled="reading">
          {{ reading ? '正在读取文件…' : '开始导入' }}
        </MeetButton>
      </div>
    </form>
  </AdminModal>
</template>
