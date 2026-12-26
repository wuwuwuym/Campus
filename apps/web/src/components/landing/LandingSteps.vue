<script setup lang="ts">
import { Egg, HeartHandshake, PenLine } from 'lucide-vue-next';

const STEPS = [
  {
    no: '01',
    kicker: '先认识自己',
    title: '写好同频名片',
    tone: 'butter',
    icon: PenLine,
    desc: '选学校、用白名单学号注册，填好 MBTI、星座、性格、爱好与交友偏好。',
  },
  {
    no: '02',
    kicker: '再遇见同频',
    title: '扭一颗缘分蛋',
    tone: 'coral',
    icon: Egg,
    desc: '设置你在意的同频条件，点一下扭蛋机；同校或全站，都可能抽到合拍的人。',
  },
  {
    no: '03',
    kicker: '然后慢慢变熟',
    title: '互关、聊天、攒成就',
    tone: 'mint',
    icon: HeartHandshake,
    desc: '从关注开始，互关后解锁私聊；每天互动打卡，把「认识」慢慢变成「默契」。',
  },
] as const;
</script>

<template>
  <section id="how" class="lp-steps" aria-labelledby="lp-steps-title">
    <div class="lp-wrap">
      <header class="lp-section-head" data-lp-reveal>
        <div class="lp-section-head__main">
          <p class="lp-eyebrow"><span class="lp-eyebrow__dot" aria-hidden="true"></span> 怎么玩</p>
          <h2 id="lp-steps-title" class="lp-section-head__title">
            三步，把缘分<span class="lp-mark-underline">扭进日常</span>
          </h2>
          <p class="lp-section-head__desc">
            不用复杂操作，从写好一张同频名片开始。
          </p>
        </div>
        <p class="lp-section-head__note hand" aria-hidden="true">
          跟着虚线走，<br />三步就熟络 <span class="lp-section-head__arrow">↘</span>
        </p>
      </header>

      <ol class="lp-steps__list" aria-label="玩法三步">
        <li
          v-for="(step, index) in STEPS"
          :key="step.no"
          class="lp-step-cell"
          data-lp-reveal
          :style="{ '--lp-delay': index * 90 + 'ms' }"
        >
          <article class="lp-step" :class="'lp-step--' + step.tone">
            <span class="lp-step__wm" aria-hidden="true">{{ step.no }}</span>
            <div class="lp-step__top">
              <span class="lp-step__no" aria-hidden="true">{{ step.no }}</span>
              <span class="lp-step__icon" aria-hidden="true">
                <component :is="step.icon" :size="21" />
              </span>
            </div>
            <p class="lp-step__kicker hand">{{ step.kicker }}</p>
            <h3 class="lp-step__title">{{ step.title }}</h3>
            <p class="lp-step__desc">{{ step.desc }}</p>
            <div class="lp-step__stub" aria-hidden="true">
              <span>STEP {{ step.no }} / 03</span>
              <span>· 觅特手账 ·</span>
            </div>
          </article>
        </li>
      </ol>

      <p class="lp-steps__foot hand" data-lp-reveal>
        缘分这件事，慢一点也很好。 <span aria-hidden="true">✦</span>
      </p>
    </div>
  </section>
</template>
