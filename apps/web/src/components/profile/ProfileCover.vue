<script setup lang="ts">
import { computed } from 'vue';
import type { Component } from 'vue';
import { GraduationCap, HeartHandshake, UserRound, Users } from 'lucide-vue-next';
import { GENDER_LABELS, GRADE_LABELS, ZODIAC_LABELS } from '@meet/shared';
import type { PublicProfile } from '@meet/shared';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import { MBTI_NICKNAMES } from '@/utils/mbti';
import { formatJoinedDate } from '@/utils/time';

export type ProfileStatKey = 'following' | 'followers' | 'mutual';

const props = withDefaults(
  defineProps<{
    profile: PublicProfile;
    /** 本人主页：统计可点击跳转到关注 / 粉丝 / 搭子列表 */
    interactiveStats?: boolean;
  }>(),
  { interactiveStats: false },
);

const emit = defineEmits<{ (e: 'stat', key: ProfileStatKey): void }>();

interface StatItem {
  key: ProfileStatKey;
  label: string;
  value: number;
  icon: Component;
}

const stats = computed<StatItem[]>(() => [
  { key: 'following', label: '关注', value: props.profile.stats.followingCount, icon: UserRound },
  { key: 'followers', label: '粉丝', value: props.profile.stats.followerCount, icon: Users },
  { key: 'mutual', label: '搭子', value: props.profile.stats.mutualCount, icon: HeartHandshake },
]);

const genderLabel = computed(() => GENDER_LABELS[props.profile.gender] + '生');
const mbtiNick = computed(() => MBTI_NICKNAMES[props.profile.mbti] ?? '');
const zodiacLabel = computed(() => ZODIAC_LABELS[props.profile.zodiac]);
const gradeLabel = computed(() => (props.profile.grade ? GRADE_LABELS[props.profile.grade] : ''));
const bioText = computed(() => props.profile.bio?.trim() ?? '');
const joinedText = computed(() => formatJoinedDate(props.profile.joinedAt));
const hasSections = computed(
  () => props.profile.personalityTags.length > 0 || props.profile.hobbies.length > 0,
);

function statLabel(item: StatItem): string {
  return '查看' + item.label + '列表，共 ' + item.value + ' 人';
}

function onStat(key: ProfileStatKey): void {
  if (!props.interactiveStats) return;
  emit('stat', key);
}

void statLabel;
</script>

<template>
  <section class="card profile-cover" :aria-label="profile.nickname + ' 的公开资料'">
    <div class="profile-cover__banner" aria-hidden="true">
      <span class="profile-cover__bubble profile-cover__bubble--a"></span>
      <span class="profile-cover__bubble profile-cover__bubble--b"></span>
      <span class="profile-cover__bubble profile-cover__bubble--c"></span>
      <span class="profile-cover__star">✦</span>
    </div>

    <div class="profile-cover__body">
      <div class="profile-cover__top">
        <div class="profile-cover__avatar">
          <AvatarBubble :user="profile" size="2xl" ring decorative />
        </div>
        <div class="profile-cover__badges">
          <span class="pill pill--coral">{{ genderLabel }}</span>
          <span class="pill pill--butter">{{ profile.mbti }} · {{ mbtiNick }}</span>
          <span class="pill pill--lilac">{{ zodiacLabel }}</span>
          <span v-if="profile.relationship.isSelf" class="pill pill--ghost">本人</span>
        </div>
      </div>

      <div class="profile-cover__name-row">
        <h2 class="profile-cover__name">{{ profile.nickname }}</h2>
      </div>

      <p class="profile-cover__meta">
        <GraduationCap :size="14" aria-hidden="true" />
        <span>{{ profile.school.name }}</span>
        <template v-if="profile.major">
          <span class="dot" aria-hidden="true">·</span>
          <span>{{ profile.major }}</span>
        </template>
        <template v-if="gradeLabel">
          <span class="dot" aria-hidden="true">·</span>
          <span>{{ gradeLabel }}</span>
        </template>
        <span class="dot" aria-hidden="true">·</span>
        <span>加入于 {{ joinedText }}</span>
      </p>

      <div class="profile-stats" role="group" aria-label="关系统计">
        <component
          :is="interactiveStats ? 'button' : 'div'"
          v-for="item in stats"
          :key="item.key"
          class="profile-stat"
          :class="{ 'profile-stat--btn': interactiveStats }"
          :type="interactiveStats ? 'button' : undefined"
          :aria-label="interactiveStats ? '查看' + item.label + '列表，共 ' + item.value + ' 人' : undefined"
          @click="onStat(item.key)"
        >
          <component :is="item.icon" :size="15" aria-hidden="true" />
          <span class="profile-stat__value">{{ item.value }}</span>
          <span class="profile-stat__label">{{ item.label }}</span>
        </component>
      </div>

      <p class="profile-bio" :class="{ 'profile-bio--empty': !bioText }">
        {{ bioText || '这位同学还没有写简介。' }}
      </p>

      <div v-if="hasSections" class="profile-sections">
        <div v-if="profile.personalityTags.length" class="profile-section">
          <span class="profile-section__label">性格标签</span>
          <div class="row row--wrap">
            <span v-for="tag in profile.personalityTags" :key="tag" class="pill pill--lilac">{{ tag }}</span>
          </div>
        </div>
        <div v-if="profile.hobbies.length" class="profile-section">
          <span class="profile-section__label">爱好</span>
          <div class="row row--wrap">
            <span v-for="hobby in profile.hobbies" :key="hobby" class="pill pill--mint">{{ hobby }}</span>
          </div>
        </div>
      </div>

      <div v-if="$slots.actions" class="profile-cover__actions">
        <slot name="actions" />
      </div>
    </div>
  </section>
</template>
