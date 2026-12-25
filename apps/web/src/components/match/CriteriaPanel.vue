<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ChevronDown,
  Heart,
  HeartHandshake,
  Info,
  Sparkles,
} from 'lucide-vue-next';
import {
  MATCH_DIMENSIONS,
  MATCH_DIMENSION_LABELS,
  MATCH_MODES,
  MATCH_MODE_LABELS,
  MATCH_PRESETS,
  MATCH_PRESET_KEYS,
  applyPreset,
  detectPreset,
} from '@meet/shared';
import type {
  GenderPreference,
  MatchCriteria,
  MatchDimension,
  MatchMode,
  MatchPresetKey,
} from '@meet/shared';
import {
  DIMENSION_HINTS,
  DIMENSION_ORDER,
  MODE_OPTIONS,
  countModes,
  dimensionModeLine,
  presetDescription,
  requirementSummary,
} from '@/utils/match';

const props = withDefaults(
  defineProps<{
    criteria: MatchCriteria;
    preferredGender: GenderPreference;
    disabled?: boolean;
    preferenceSaving?: boolean;
  }>(),
  { disabled: false, preferenceSaving: false },
);

const emit = defineEmits<{
  (e: 'update:criteria', value: MatchCriteria): void;
  (e: 'update:preferredGender', value: GenderPreference): void;
}>();

const PREF_OPTIONS = [
  { value: 'SAME', label: '同性', icon: Heart, title: '想认识和我同性别的同学' },
  { value: 'OPPOSITE', label: '异性', icon: HeartHandshake, title: '想认识和我异性别的同学' },
  { value: 'ANY', label: '不限', icon: Sparkles, title: '都可以，把相遇交给缘分' },
] as const;

const ruleOpen = ref(false);

const preset = computed(() => detectPreset(props.criteria));
const counts = computed(() => countModes(props.criteria));
const activePresetLabel = computed(() =>
  preset.value ? MATCH_PRESETS[preset.value].label : '自定义组合',
);

const rows = computed(() =>
  DIMENSION_ORDER.map((dimension) => ({
    dimension,
    label: MATCH_DIMENSION_LABELS[dimension],
    hint: DIMENSION_HINTS[dimension],
    value: props.criteria[dimension],
    line: dimensionModeLine(dimension, props.criteria[dimension]),
  })),
);

function setMode(dimension: MatchDimension, mode: MatchMode): void {
  if (props.disabled || props.criteria[dimension] === mode) return;
  emit('update:criteria', { ...props.criteria, [dimension]: mode });
}

function applyPresetKey(key: MatchPresetKey): void {
  if (props.disabled) return;
  emit('update:criteria', applyPreset(key));
}

function setPreference(value: GenderPreference): void {
  if (props.disabled || props.preferenceSaving || value === props.preferredGender) return;
  emit('update:preferredGender', value);
}

void MATCH_DIMENSIONS;
void MATCH_MODES;
void MATCH_MODE_LABELS;
</script>

<template>
  <div class="criteria-panel">
    <header class="criteria-head">
      <p class="eyebrow">缘分配置</p>
      <h2 class="criteria-title">这一颗，想遇见谁？</h2>
      <p class="criteria-sub">条件随时可调；「必须」是硬门槛，没达到的同学不会出现。修改只影响之后的扭蛋。</p>
    </header>

    <div class="criteria-block">
      <div class="criteria-row-head">
        <span id="criteria-gender-label" class="criteria-label">期望认识的性别</span>
        <span class="pill pill--ghost pill--sm">双向生效</span>
      </div>
      <div class="criteria-gender" role="radiogroup" aria-labelledby="criteria-gender-label">
        <button
          v-for="item in PREF_OPTIONS"
          :key="item.value"
          type="button"
          role="radio"
          class="pref-btn"
          :class="{ 'is-active': preferredGender === item.value }"
          :aria-checked="preferredGender === item.value"
          :disabled="disabled || preferenceSaving"
          :title="item.title"
          @click="setPreference(item.value)"
        >
          <component :is="item.icon" :size="15" aria-hidden="true" />
          <span>{{ item.label }}</span>
        </button>
      </div>
      <p class="criteria-note">
        双向生效：对方也接受你的性别时，才会出现在彼此的结果里；修改后立即保存，不影响已有扭蛋记录。
      </p>
    </div>

    <hr class="divider" />

    <div class="criteria-rows" role="group" aria-label="四项匹配条件">
      <div v-for="row in rows" :key="row.dimension" class="criteria-row">
        <div class="criteria-row__top">
          <div class="criteria-row__info">
            <span :id="`criteria-label-${row.dimension}`" class="criteria-label">{{ row.label }}</span>
            <span class="criteria-row__hint">{{ row.hint }}</span>
          </div>
          <div class="segmented" role="radiogroup" :aria-labelledby="`criteria-label-${row.dimension}`">
            <button
              v-for="option in MODE_OPTIONS"
              :key="option.value"
              type="button"
              role="radio"
              class="segmented__btn"
              :class="{ 'is-active': row.value === option.value }"
              :data-mode="option.value"
              :aria-checked="row.value === option.value"
              :disabled="disabled"
              :title="option.hint"
              @click="setMode(row.dimension, option.value)"
            >
              {{ option.label }}
            </button>
          </div>
        </div>
        <p class="criteria-row__mode">{{ row.line }}</p>
      </div>
    </div>

    <div class="criteria-presets">
      <div class="criteria-row-head">
        <span class="criteria-label">快捷预设</span>
        <span class="pill pill--sm" :class="preset ? 'pill--butter' : 'pill--ghost'">
          {{ preset ? '当前：' + activePresetLabel : '当前：' + activePresetLabel }}
        </span>
      </div>
      <div class="preset-grid" role="group" aria-label="快捷预设">
        <button
          v-for="key in MATCH_PRESET_KEYS"
          :key="key"
          type="button"
          class="preset-btn"
          :class="{ 'is-active': preset === key }"
          :aria-pressed="preset === key"
          :disabled="disabled"
          :title="MATCH_PRESETS[key].description"
          @click="applyPresetKey(key)"
        >
          <span class="preset-btn__label">{{ MATCH_PRESETS[key].label }}</span>
          <span class="preset-btn__desc">{{ presetDescription(key) }}</span>
        </button>
      </div>
    </div>

    <div class="criteria-summary">
      <p class="criteria-summary__line">
        <Info :size="13" aria-hidden="true" />
        <span>{{ requirementSummary(criteria) }}</span>
      </p>
      <p class="criteria-summary__counts" aria-live="polite">
        <span class="pill pill--coral pill--sm">必须 {{ counts.require }} 项</span>
        <span class="pill pill--mint pill--sm">优先 {{ counts.prefer }} 项</span>
        <span class="pill pill--ghost pill--sm">不限 {{ counts.ignore }} 项</span>
      </p>
      <button
        type="button"
        class="btn-link criteria-rules-toggle"
        :aria-expanded="ruleOpen"
        aria-controls="criteria-rules"
        @click="ruleOpen = !ruleOpen"
      >
        {{ ruleOpen ? '收起规则说明' : '展开规则说明' }}
        <ChevronDown :size="13" :class="{ 'is-open': ruleOpen }" aria-hidden="true" />
      </button>
      <dl v-show="ruleOpen" id="criteria-rules" class="criteria-rules">
        <div>
          <dt>优先</dt>
          <dd>不淘汰，但该维度得分越高，被抽中的权重越大（权重 = 1 + 2 × Σ 优先维度得分/100，不保证）。</dd>
        </div>
        <div>
          <dt>必须</dt>
          <dd>未达门槛不会出现：MBTI ≥ 75（至少 3 维合拍）、星座 ≥ 85（同元素或相生）、性格 ≥ 60（至少 1 个共同或互补标签）、爱好 ≥ 60（至少 1 个共同爱好）。</dd>
        </div>
        <div>
          <dt>不限</dt>
          <dd>不参与筛选与加权，但仍会计算并展示该维度得分。</dd>
        </div>
        <div>
          <dt>同频指数</dt>
          <dd>MBTI 30% + 星座 15% + 性格 25% + 爱好 30%，是展示性综合指标，不是概率。</dd>
        </div>
        <div>
          <dt>软排除</dt>
          <dd>会优先避开你已关注与最近 5 次抽到的同学；候选不足时自动回退到完整硬条件池，不会因此无结果。</dd>
        </div>
        <div>
          <dt>趣味参考</dt>
          <dd>星座与 MBTI 仅作破冰话题与趣味参考，不作心理诊断或科学承诺。</dd>
        </div>
      </dl>
    </div>
  </div>
</template>
