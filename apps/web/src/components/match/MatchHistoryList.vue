<script setup lang="ts">
import { History, RefreshCw } from 'lucide-vue-next';
import type { MatchDrawView } from '@meet/shared';
import type { ApiError } from '@/api/errors';
import AvatarBubble from '@/components/common/AvatarBubble.vue';
import SkeletonBlock from '@/components/common/SkeletonBlock.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import { formatRelativeTime } from '@/utils/time';

withDefaults(
  defineProps<{
    items: MatchDrawView[];
    loading?: boolean;
    loaded?: boolean;
    error?: ApiError | null;
  }>(),
  { loading: false, loaded: false, error: null },
);

const emit = defineEmits<{
  (e: 'select', draw: MatchDrawView): void;
  (e: 'retry'): void;
}>();

function relationLabel(draw: MatchDrawView): string {
  const rel = draw.target.relationship;
  if (rel.isMutual) return '互关';
  if (rel.isFollowing) return '已关注';
  if (rel.isFollowedBy) return '关注了你';
  return '待认识';
}

function relationClass(draw: MatchDrawView): string {
  const rel = draw.target.relationship;
  if (rel.isMutual) return 'pill--ink';
  if (rel.isFollowing) return 'pill--mint';
  if (rel.isFollowedBy) return 'pill--butter';
  return 'pill--ghost';
}
</script>

<template>
  <div class="match-history">
    <div class="section-head">
      <h2 class="section-head__title">
        <History :size="16" aria-hidden="true" /> 最近扭蛋记录
      </h2>
      <div class="row row--wrap match-history__tools">
        <span class="muted text-xs">最多 10 条 · 点击回看，不写入新记录</span>
        <button
          type="button"
          class="btn btn--ghost btn--icon btn--sm"
          aria-label="刷新最近扭蛋记录"
          :disabled="loading"
          @click="emit('retry')"
        >
          <RefreshCw :size="15" :class="{ 'is-spinning': loading }" aria-hidden="true" />
        </button>
      </div>
    </div>

    <div v-if="loading && !loaded" class="history-skeleton" aria-hidden="true">
      <SkeletonBlock v-for="index in 4" :key="index" width="224px" height="78px" radius="16px" />
    </div>

    <div v-else-if="error && items.length === 0" class="history-error" role="alert">
      <span class="history-error__text">最近记录没能加载出来：{{ error.message }}</span>
      <MeetButton variant="outline" size="sm" @click="emit('retry')">再试一次</MeetButton>
    </div>

    <p v-else-if="items.length === 0" class="history-empty">
      还没有扭蛋记录。点一下扭蛋机，遇见第一位同频同学吧。
    </p>

    <template v-else>
      <ul class="history-strip" aria-label="最近扭蛋记录，可点击回看">
        <li v-for="item in items" :key="item.id" class="history-strip__item">
          <button
            type="button"
            class="history-card"
            :aria-label="`回看与 ${item.target.nickname} 的扭蛋结果，同频指数 ${item.compatibility.total} 分`"
            @click="emit('select', item)"
          >
            <AvatarBubble :user="item.target" size="md" decorative />
            <span class="history-card__main">
              <span class="history-card__name-row">
                <span class="history-card__name ellipsis">{{ item.target.nickname }}</span>
                <span class="history-card__score">{{ item.compatibility.total }}</span>
              </span>
              <span class="history-card__meta">
                <span class="ellipsis">{{ item.target.school.name }}</span>
                <span aria-hidden="true">·</span>
                <span class="nowrap">{{ formatRelativeTime(item.createdAt) }}</span>
              </span>
              <span class="row">
                <span class="pill pill--sm" :class="relationClass(item)">{{ relationLabel(item) }}</span>
                <span class="pill pill--ghost pill--sm">同频 {{ item.compatibility.total }}</span>
              </span>
            </span>
          </button>
        </li>
      </ul>
      <p v-if="error" class="history-inline-error" role="status">
        刷新失败，当前展示的是稍早的记录：{{ error.message }}
      </p>
    </template>
  </div>
</template>
