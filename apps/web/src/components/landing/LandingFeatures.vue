<script setup lang="ts">
import { BookOpen, CalendarCheck, Egg, MessageCircle, ShieldCheck } from 'lucide-vue-next';
import FeatureVisual from './FeatureVisual.vue';

const FEATURES = [
  {
    no: '01',
    title: '同频扭蛋',
    tag: '自选条件 · 加权抽取',
    tone: 'coral',
    icon: Egg,
    visual: 'match',
    desc: 'MBTI、星座、性格、爱好四项都由你定——不限、优先还是必须。每一次抽取，都更靠近你想遇见的人。',
    remark: '先选你在意的，再让缘分出场。',
  },
  {
    no: '02',
    title: '互关才聊',
    tag: '双向关注 · 历史只读',
    tone: 'mint',
    icon: MessageCircle,
    visual: 'chat',
    desc: '双方互相关注，才解锁实时私聊。取关后历史只读，重新互关又能接着说。',
    remark: '两个人都点头，才算真的认识。',
  },
  {
    no: '03',
    title: '每日打卡',
    tag: '每日一次 · 共享成就',
    tone: 'butter',
    icon: CalendarCheck,
    visual: 'checkin',
    desc: '当天双方都发过消息，就能一起打卡。累计 3 / 7 / 15 / 30 次，解锁 4 张共享成就卡。',
    remark: '把「聊过」攒成「一直在」。',
  },
  {
    no: '04',
    title: '校园圈',
    tag: '同校圈 · 全站广场',
    tone: 'lilac',
    icon: BookOpen,
    visual: 'feed',
    desc: '发图文或短视频，点赞、评论、引用转发。同校圈与全站广场，随时切换着逛。',
    remark: '日常有回音，才叫校园。',
  },
  {
    no: '05',
    title: '学号认证',
    tag: '白名单学号 · 完善资料',
    tone: 'bubble',
    icon: ShieldCheck,
    visual: 'verify',
    desc: '学校 + 白名单学号注册，完善资料才进主站。校内同频，边界清清楚楚。',
    remark: '只和同校的人，认真认识。',
  },
] as const;

/** 卡片跟随光斑：把指针位置写进 CSS 变量（纯装饰，降级时由 reduced-motion 隐藏） */
function onCardMove(event: PointerEvent): void {
  const el = event.currentTarget as HTMLElement | null;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  el.style.setProperty('--mx', (event.clientX - rect.left).toFixed(0) + 'px');
  el.style.setProperty('--my', (event.clientY - rect.top).toFixed(0) + 'px');
}
</script>

<template>
  <section id="features" class="lp-features" aria-labelledby="lp-features-title">
    <div class="lp-wrap">
      <header class="lp-section-head" data-lp-reveal>
        <div class="lp-section-head__main">
          <p class="lp-eyebrow"><span class="lp-eyebrow__dot" aria-hidden="true"></span> 核心功能</p>
          <h2 id="lp-features-title" class="lp-section-head__title">
            在觅特meet，<span class="lp-mark-underline">能遇见什么？</span>
          </h2>
          <p class="lp-section-head__desc">
            从「遇见」到「熟悉」，把校园里的同频信号，收进一本会冒泡的手账。
          </p>
        </div>
        <p class="lp-section-head__note hand" aria-hidden="true">
          五个小抽屉，<br />装着五种同频方式 <span class="lp-section-head__arrow">↙</span>
        </p>
      </header>

      <div class="lp-features__grid">
        <div
          v-for="(feature, index) in FEATURES"
          :key="feature.title"
          class="lp-feature-cell"
          :class="{ 'lp-feature-cell--wide': index < 2 }"
          data-lp-reveal
          :style="{ '--lp-delay': index * 75 + 'ms' }"
        >
          <article
            class="lp-feature"
            :class="['lp-feature--' + feature.tone, { 'lp-feature--wide': index < 2 }]"
            @pointermove="onCardMove"
          >
            <span class="lp-feature__tape" aria-hidden="true"></span>
            <span class="lp-feature__sticker" aria-hidden="true">{{ feature.no }}</span>

            <FeatureVisual :kind="feature.visual" />

            <div class="lp-feature__body">
              <div class="lp-feature__meta">
                <span class="lp-feature__icon" aria-hidden="true">
                  <component :is="feature.icon" :size="21" />
                </span>
                <p class="lp-feature__tag">{{ feature.tag }}</p>
              </div>
              <h3 class="lp-feature__title">{{ feature.title }}</h3>
              <p class="lp-feature__desc">{{ feature.desc }}</p>
              <p class="lp-feature__remark hand" aria-hidden="true">{{ feature.remark }}</p>
            </div>
          </article>
        </div>
      </div>
    </div>
  </section>
</template>
