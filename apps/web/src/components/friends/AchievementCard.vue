<script setup lang="ts">
import { computed } from 'vue';
import { Bubbles, Check, Egg, HeartPulse, Lock, Orbit, Sparkles } from 'lucide-vue-next';
import type { AchievementCardView } from '@meet/shared';
import TiltCard from '@/components/motion/TiltCard.vue';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import { formatDateOnly } from '@/utils/time';

const props = withDefaults(
  defineProps<{
    card: AchievementCardView;
    /** 已解锁卡在成就墙可点击查看详情 */
    interactive?: boolean;
    /** 解锁弹层中的翻出庆祝样式 */
    celebrate?: boolean;
    reducedMotion?: boolean;
  }>(),
  { interactive: false, celebrate: false, reducedMotion: undefined },
);

const emit = defineEmits<{ (e: 'open', card: AchievementCardView): void }>();

const ICONS = {
  'first-meet': Egg,
  'tacit-bubble': Bubbles,
  'heartbeat-bubble': HeartPulse,
  'together-planet': Orbit,
} as const;

const icon = computed(() => ICONS[props.card.key] ?? Sparkles);

const partnerNames = computed(() => {
  const names = (props.card.partners ?? []).map((partner) => partner.nickname?.trim()).filter(Boolean);
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  return names[0] + ' 等 ' + names.length + ' 位搭子';
});

const unlockedDate = computed(() => formatDateOnly(props.card.unlockedAt));
const partners = computed(() => (props.card.partners ?? []).slice(0, 4));
const showBubbles = computed(() => props.card.unlocked && !props.celebrate);

function onActivate(): void {
  if (!props.interactive || !props.card.unlocked) return;
  emit('open', props.card);
}
</script>

<template>
  <component
    :is="interactive && card.unlocked ? 'button' : 'div'"
    :type="interactive && card.unlocked ? 'button' : undefined"
    class="ach-wrap"
    :class="{ 'ach-wrap--interactive': interactive && card.unlocked }"
    :aria-label="interactive && card.unlocked ? `查看成就「${card.title}」详情` : undefined"
    @click="onActivate"
  >
    <TiltCard
      class="ach-card"
      :class="[`ach-card--${card.accent}`, { 'ach-card--locked': !card.unlocked, 'ach-card--unlocked': card.unlocked, 'ach-card--celebrate': celebrate }]"
      :disabled="!card.unlocked || celebrate"
      :reduced-motion="reducedMotion"
      :max-tilt="5"
    >
      <span v-if="showBubbles" class="ach-card__bubble ach-card__bubble--a" aria-hidden="true" />
      <span v-if="showBubbles" class="ach-card__bubble ach-card__bubble--b" aria-hidden="true" />

      <div class="ach-card__top">
        <span class="ach-card__icon" aria-hidden="true">
          <component :is="icon" :size="22" />
        </span>
        <span class="ach-card__threshold">累计打卡 {{ card.threshold }} 次</span>
        <span v-if="card.unlocked" class="ach-card__stamp">
          <Check :size="11" aria-hidden="true" /> 已解锁
        </span>
        <span v-else class="ach-card__stamp ach-card__stamp--locked">
          <Lock :size="11" aria-hidden="true" /> 未解锁
        </span>
      </div>

      <p class="ach-card__subtitle">{{ card.subtitle }}</p>
      <p class="ach-card__title">{{ card.title }}</p>
      <p class="ach-card__desc">{{ card.description }}</p>

      <div v-if="card.unlocked" class="ach-card__partners">
        <div class="avatar-stack" aria-hidden="true">
          <AvatarBubble
            v-for="partner in partners"
            :key="partner.id"
            :user="{ id: partner.id, nickname: partner.nickname, avatarUrl: partner.avatarUrl }"
            size="xs"
            decorative
          />
        </div>
        <span class="ach-card__partner-text">{{ partnerNames || '与搭子一起解锁' }}</span>
        <span v-if="unlockedDate" class="ach-card__date">{{ unlockedDate }} 解锁</span>
      </div>
      <div v-else class="ach-card__locked-line">
        <Lock :size="12" aria-hidden="true" />
        <span>累计打卡 {{ card.threshold }} 次即可解锁</span>
      </div>
    </TiltCard>
  </component>
</template>
