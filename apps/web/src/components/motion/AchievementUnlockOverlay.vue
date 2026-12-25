<script setup lang="ts">
import { computed } from 'vue';
import { PartyPopper, Sparkles } from 'lucide-vue-next';
import type { AchievementCardView } from '@meet/shared';
import BaseModal from '@/components/common/BaseModal.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import AchievementCard from '@/components/friends/AchievementCard.vue';
import BubbleMachine from '@/components/motion/BubbleMachine.vue';
import { useReducedMotion } from '@/composables/useReducedMotion';

const props = withDefaults(
  defineProps<{
    open: boolean;
    cards: AchievementCardView[];
    /** 同页若已有可见泡泡机（如成就墙），传 false 避免同页两个实例 */
    withMachine?: boolean;
  }>(),
  { withMachine: true },
);

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'close'): void;
}>();

const reduced = useReducedMotion();

const COLORS = ['#FF7B67', '#5FC7B2', '#FFD469', '#B9A7FF', '#A8D8F0'];

const confetti = Array.from({ length: 14 }, (_, index) => ({
  key: index,
  style: {
    '--cl': 6 + ((index * 37) % 88) + '%',
    '--cc': COLORS[index % COLORS.length],
    '--cdelay': (index * 0.08).toFixed(2) + 's',
    '--cd': (1.9 + (index % 4) * 0.35).toFixed(2) + 's',
    '--cw': 6 + (index % 3) * 2 + 'px',
    '--ch': 10 + (index % 2) * 5 + 'px',
  } as Record<string, string>,
}));

const hasCards = computed(() => (props.cards ?? []).length > 0);
const title = computed(() =>
  (props.cards ?? []).length > 1 ? '一口气解锁 ' + props.cards.length + ' 张成就卡！' : '新成就解锁！',
);

function handleBaseClose(): void {
  emit('close');
}

function close(): void {
  emit('update:open', false);
  emit('close');
}
</script>

<template>
  <BaseModal
    :open="open"
    plain
    :hide-header="true"
    :hide-close="true"
    backdrop-class="unlock-backdrop"
    aria-label="成就解锁"
    @update:open="emit('update:open', $event)"
    @close="handleBaseClose"
  >
    <div v-if="hasCards" class="unlock">
      <div class="unlock__inner">
        <span v-if="!reduced" class="celebrate-confetti" aria-hidden="true">
          <span v-for="item in confetti" :key="item.key" :style="item.style" />
        </span>
        <span class="unlock__eyebrow"><PartyPopper :size="13" aria-hidden="true" /> 成就解锁 · 同频纪念</span>
        <h2 class="unlock__title">{{ title }}</h2>
        <p class="unlock__sub">你们又多了一张共同的校园手账贴纸，去成就墙看看它们吧。</p>
        <div class="unlock__cards">
          <AchievementCard
            v-for="card in cards"
            :key="card.key"
            :card="card"
            celebrate
            :reduced-motion="reduced"
          />
        </div>
        <div v-if="withMachine" class="unlock__machine">
          <BubbleMachine
            :reduced-motion="reduced"
            title="庆祝泡泡机"
            hint="点一下，为这份默契吹几个泡泡"
          />
        </div>
        <div class="unlock__actions">
          <MeetButton variant="primary" size="lg" data-autofocus @click="close">
            <Sparkles :size="16" aria-hidden="true" /> 收下这份开心
          </MeetButton>
        </div>
      </div>
    </div>
  </BaseModal>
</template>
