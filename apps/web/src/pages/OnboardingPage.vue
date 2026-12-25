<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { GraduationCap } from 'lucide-vue-next';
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
  toast.success('资料已保存，去扭第一颗缘分蛋吧');
  await router.replace('/match');
}
</script>

<template>
  <div class="wizard-page onboarding-page">
    <BubbleField :count="9" />
    <header class="wizard-top">
      <div class="wizard-top__group">
        <BrandWordmark size="md" tone="ink" />
      </div>
      <span class="pill pill--mint">
        <GraduationCap :size="13" aria-hidden="true" />
        {{ identityText }}
      </span>
    </header>

    <main class="wizard-main">
      <div class="wizard-intro">
        <p class="eyebrow">三步，把自己介绍给同频的人</p>
        <h1 class="wizard-title" data-page-heading tabindex="-1">先认识一下你，再帮你遇见 TA</h1>
        <p class="wizard-sub">
          资料越真诚，同频越容易被看见；学号、生日与期望性别不会公开，随时可以在「编辑资料」里调整。未保存的草稿只保留在当前页面，刷新后需要重新填写。
        </p>
      </div>
      <ProfileWizard mode="onboarding" :initial-profile="profile" @saved="onSaved" />
    </main>
  </div>
</template>
