<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { ArrowLeft, GraduationCap } from 'lucide-vue-next';
import BrandWordmark from '@/components/brand/BrandWordmark.vue';
import BubbleField from '@/components/motion/BubbleField.vue';
import ProfileWizard from '@/components/profile/ProfileWizard.vue';
import { useAuthStore } from '@/stores/auth';
import { useToastStore } from '@/stores/toast';

const router = useRouter();
const auth = useAuthStore();
const toast = useToastStore();

const profile = computed(() => auth.profile);
const identityText = computed(
  () => (auth.user?.school?.name ?? '我的学校') + ' · 学号 ' + (auth.user?.studentNo ?? '—'),
);

async function onSaved(): Promise<void> {
  toast.success('资料已保存');
  await router.replace('/me');
}
</script>

<template>
  <div class="wizard-page settings-page">
    <BubbleField :count="7" />
    <header class="wizard-top">
      <div class="wizard-top__group">
        <RouterLink to="/me" class="btn btn--ghost btn--sm">
          <ArrowLeft :size="15" aria-hidden="true" /> 返回我的主页
        </RouterLink>
        <BrandWordmark size="sm" tone="ink" />
      </div>
      <span class="pill pill--mint">
        <GraduationCap :size="13" aria-hidden="true" />
        {{ identityText }}
      </span>
    </header>

    <main class="wizard-main">
      <div class="wizard-intro">
        <p class="eyebrow">编辑资料</p>
        <h1 class="wizard-title" data-page-heading tabindex="-1">更新你的校园手账</h1>
        <p class="wizard-sub">
          学校与学号不可修改（仅本人可见）；昵称、头像、标签、简介与期望性别随时可以调整，保存后立即生效。
        </p>
      </div>
      <ProfileWizard mode="edit" :initial-profile="profile" @saved="onSaved" />
    </main>
  </div>
</template>
