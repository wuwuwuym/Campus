<script setup lang="ts">
import { Sparkles } from 'lucide-vue-next';

interface Note {
  tone: 'coral' | 'butter' | 'mint';
  text: string;
  name: string;
  meta: string;
  tag: string;
  avatar: string;
  photo?: string;
  photoCaption?: string;
}

const NOTES: readonly Note[] = [
  {
    tone: 'coral',
    text: '原来同校真的有人，会把周末泡在图书馆三楼，还刚好也喜欢靠窗的位置。',
    name: '林见夏',
    meta: '星屿大学 · 大二 · INFJ',
    tag: '第一次互关',
    avatar: '/landing/avatar-lin.png',
    photo: '/landing/post-library.jpg',
    photoCaption: '那天图书馆的靠窗位，后来分了一半给同频的人。',
  },
  {
    tone: 'butter',
    text: '第一次互关那天，我们谁都没先说话。后来是他先发来一句「今天的晚霞，你看到了吗？」',
    name: '江予辰',
    meta: '临江大学 · 大三 · ENFP',
    tag: '第一次聊天',
    avatar: '/landing/avatar-jiang.png',
  },
  {
    tone: 'mint',
    text: '打卡到第 7 天的时候，突然觉得「默契」这个词，也可以是很具体的小事。',
    name: '沈星晚',
    meta: '青禾大学 · 大一 · INFP',
    tag: '第一次打卡',
    avatar: '/landing/avatar-shen.png',
  },
];
</script>

<template>
  <section id="notes" class="lp-notes" aria-labelledby="lp-notes-title">
    <div class="lp-wrap">
      <header class="lp-notes__head" data-lp-reveal>
        <div class="lp-section-head__main">
          <p class="lp-eyebrow"><span class="lp-eyebrow__dot" aria-hidden="true"></span> 手账摘录</p>
          <h2 id="lp-notes-title" class="lp-section-head__title">
            同频发生的瞬间，<span class="lp-mark-underline">大概长这样</span>
          </h2>
          <p class="lp-section-head__desc">
            三段来自虚构示例同学的手账片段——关于遇见、开口和慢慢变熟。
            <span class="lp-notes__demo">示例手账 · 虚构文案</span>
          </p>
        </div>
        <p class="lp-section-head__note hand" aria-hidden="true">
          也许下一段，<br />是你写的 <span>✎</span>
        </p>
      </header>

      <ul class="lp-notes__grid" aria-label="示例手账摘录">
        <li
          v-for="(note, index) in NOTES"
          :key="note.name"
          class="lp-note-cell"
          data-lp-reveal
          :style="{ '--lp-delay': index * 90 + 'ms' }"
        >
          <article class="lp-note" :class="'lp-note--' + note.tone">
            <span class="lp-note__tape" aria-hidden="true"></span>
            <figure v-if="note.photo" class="lp-note__photo">
              <img :src="note.photo" alt="" width="300" height="132" loading="lazy" />
              <figcaption class="hand">{{ note.photoCaption }}</figcaption>
            </figure>
            <p class="lp-note__text">“{{ note.text }}”</p>
            <div class="lp-note__who">
              <img :src="note.avatar" alt="" width="38" height="38" loading="lazy" />
              <div class="lp-note__who-text">
                <b>{{ note.name }}</b>
                <small>{{ note.meta }}</small>
              </div>
              <span class="lp-note__tag hand">{{ note.tag }}</span>
            </div>
            <span class="lp-note__star" aria-hidden="true">✦</span>
          </article>
        </li>
      </ul>

      <p class="lp-notes__foot hand" data-lp-reveal>
        <Sparkles :size="13" aria-hidden="true" /> 以上为虚构示例手账，不是真实用户评价；故事仅供参考，等你来写下一段。
      </p>
    </div>
  </section>
</template>
