<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { Compass, LogIn, MapPin } from 'lucide-vue-next';
import BrandWordmark from '@/components/brand/BrandWordmark.vue';
import EmptyArt from '@/components/brand/EmptyArt.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import { useAuthStore } from '@/stores/auth';

const router = useRouter();
const auth = useAuthStore();

const ready = computed(() => auth.isLoggedIn && auth.onboardingCompleted);

onMounted(() => {
  if (!auth.loaded) void auth.ensureLoaded();
});

function goHome(): void {
  void router.replace('/');
}
</script>

<template>
  <div class="notfound-page">
    <header class="notfound-top">
      <RouterLink to="/" aria-label="觅特meet 首页">
        <BrandWordmark size="md" tone="ink" />
      </RouterLink>
    </header>
    <main class="notfound-main">
      <div class="notfound-card card">
        <EmptyArt variant="search" :width="190" />
        <p class="eyebrow">404 · 页面走丢了</p>
        <h1 class="notfound-title" data-page-heading tabindex="-1">这条小路暂时没有通向任何地方</h1>
        <p class="notfound-desc">
          可能是链接写错了，或者页面已经搬走。别担心，缘分蛋还在原地等你。
        </p>
        <div class="notfound-actions">
          <MeetButton variant="primary" size="lg" @click="goHome">
            <Compass :size="16" aria-hidden="true" /> 回到首页
          </MeetButton>
          <MeetButton v-if="!auth.isLoggedIn" variant="outline" @click="router.replace('/login')">
            <LogIn :size="15" aria-hidden="true" /> 去登录
          </MeetButton>
          <MeetButton v-else-if="ready" variant="outline" @click="router.replace('/match')">
            <MapPin :size="15" aria-hidden="true" /> 去扭蛋
          </MeetButton>
        </div>
      </div>
    </main>
  </div>
</template>
