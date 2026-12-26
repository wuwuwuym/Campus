<script setup lang="ts">
import { Check, Heart, MessageCircle, ShieldCheck, Sparkles } from 'lucide-vue-next';

defineProps<{
  kind: 'match' | 'chat' | 'checkin' | 'feed' | 'verify';
}>();
</script>

<template>
  <div class="lp-fv" :class="'lp-fv--' + kind" aria-hidden="true">
    <!-- 同频扭蛋：条件胶囊 + 同频指数球 -->
    <template v-if="kind === 'match'">
      <div class="lp-fv__conditions">
        <span class="lp-fv__chip lp-fv__chip--must">MBTI <b>必须 · INFJ</b></span>
        <span class="lp-fv__chip lp-fv__chip--prefer">星座 <b>优先 · 天秤</b></span>
        <span class="lp-fv__chip lp-fv__chip--prefer">性格 <b>优先 · 慢热</b></span>
        <span class="lp-fv__chip lp-fv__chip--any">爱好 <b>不限</b></span>
      </div>
      <div class="lp-fv__orb">
        <span class="lp-fv__orb-score">92<small>%</small></span>
        <span class="lp-fv__orb-cap">同频指数</span>
        <span class="lp-fv__orb-star">✦</span>
      </div>
    </template>

    <!-- 互关才聊：双头像 + 对话气泡 -->
    <template v-else-if="kind === 'chat'">
      <div class="lp-fv__pair">
        <img :src="'/landing/avatar-lin.png'" alt="" width="44" height="44" loading="lazy" />
        <span class="lp-fv__heart"><Heart :size="12" /></span>
        <img :src="'/landing/avatar-jiang.png'" alt="" width="44" height="44" loading="lazy" />
      </div>
      <div class="lp-fv__chats">
        <p class="lp-fv__bubble lp-fv__bubble--l">晚上一起去图书馆吗？</p>
        <p class="lp-fv__bubble lp-fv__bubble--r">好呀，靠窗见！</p>
      </div>
    </template>

    <!-- 每日打卡：七天印章 + 进度 -->
    <template v-else-if="kind === 'checkin'">
      <div class="lp-fv__stamps">
        <span v-for="n in 7" :key="n" class="lp-fv__stamp" :class="{ 'is-on': n <= 5 }">
          <Check v-if="n <= 5" :size="10" />
          <span v-else>{{ n }}</span>
        </span>
      </div>
      <div class="lp-fv__checkrow">
        <span class="lp-fv__pill"><Sparkles :size="11" /> 本周 5 / 7</span>
        <span class="lp-fv__checkphrase hand">把「聊过」攒成「一直在」</span>
      </div>
    </template>

    <!-- 校园圈：照片拼贴 + 互动 -->
    <template v-else-if="kind === 'feed'">
      <figure class="lp-fv__snap lp-fv__snap--a">
        <img :src="'/landing/post-cat.jpg'" alt="" width="120" height="120" loading="lazy" />
      </figure>
      <figure class="lp-fv__snap lp-fv__snap--b">
        <img :src="'/landing/post-coffee.jpg'" alt="" width="100" height="100" loading="lazy" />
      </figure>
      <div class="lp-fv__likes">
        <Heart :size="12" /> 24 <span>·</span> <MessageCircle :size="12" /> 6
      </div>
    </template>

    <!-- 学号认证：白名单学生卡 -->
    <template v-else>
      <div class="lp-fv__id">
        <img :src="'/landing/avatar-su.png'" alt="" width="42" height="42" loading="lazy" />
        <div class="lp-fv__id-text">
          <b>青禾大学</b>
          <span>白名单学号 · 2023****</span>
          <em><ShieldCheck :size="11" /> 学号已认证</em>
        </div>
      </div>
      <span class="lp-fv__ok hand">校内同频 ✓</span>
    </template>
  </div>
</template>