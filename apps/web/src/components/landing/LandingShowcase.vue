<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  Check,
  Egg,
  Heart,
  Lock,
  MessageCircle,
  Sparkles,
  Star,
} from 'lucide-vue-next';
import { useReducedMotion } from '@/composables/useReducedMotion';
import { SAMPLE_CARDS, type SampleCard } from './landingData';
import { sampleAvatar } from './landingArt';

const lin = SAMPLE_CARDS[0] as SampleCard;
const shen = SAMPLE_CARDS[2] as SampleCard;
const linAvatar = sampleAvatar(lin);
const shenAvatar = sampleAvatar(shen);

const TABS = [
  { id: 'match', no: '01', label: '缘分扭蛋', sub: '选条件，扭一颗', icon: Egg, url: 'meet / 缘分扭蛋' },
  { id: 'chat', no: '02', label: '互关才聊', sub: '两个人都点头', icon: MessageCircle, url: 'meet / 消息 · 林见夏' },
  { id: 'checkin', no: '03', label: '每日打卡', sub: '把聊过攒成一直在', icon: CalendarCheck, url: 'meet / 我的主页 · 手账成就' },
  { id: 'feed', no: '04', label: '校园圈', sub: '把日常贴进同一页', icon: BookOpen, url: 'meet / 校园圈 · 同校' },
] as const;

type TabId = (typeof TABS)[number]['id'];
const prefersReduced = useReducedMotion();
const active = ref<TabId>('match');
const activeTab = computed(() => TABS.find((tab) => tab.id === active.value) ?? TABS[0]);

const MATCH_CHIPS = [
  { label: 'MBTI', state: '必须', value: 'INFJ', tone: 'must' },
  { label: '星座', state: '优先', value: '天秤座', tone: 'prefer' },
  { label: '性格', state: '优先', value: '慢热', tone: 'prefer' },
  { label: '爱好', state: '不限', value: '都可以', tone: 'any' },
] as const;

const MATCH_BARS = [
  { label: 'MBTI', value: 100 },
  { label: '星座', value: 85 },
  { label: '性格', value: 88 },
  { label: '爱好', value: 80 },
] as const;

const WEEK = [
  { label: '一', date: '20' },
  { label: '二', date: '21' },
  { label: '三', date: '22' },
  { label: '四', date: '23' },
  { label: '五', date: '24' },
  { label: '六', date: '25' },
  { label: '日', date: '26' },
] as const;

const ACHIEVEMENTS = [
  { name: '同频初遇', cond: '累计互关 3 次', progress: '3 / 3', pct: 100, done: true, icon: Sparkles },
  { name: '默契冒泡', cond: '累计打卡 7 次', progress: '7 / 7', pct: 100, done: true, icon: Heart },
  { name: '心动气泡', cond: '累计打卡 15 次', progress: '7 / 15', pct: 47, done: false, icon: MessageCircle },
  { name: '长伴星球', cond: '累计打卡 30 次', progress: '7 / 30', pct: 23, done: false, icon: Star },
] as const;

const QUICK_REPLIES = ['一起去图书馆？', '晚霞分你一半', '今天也辛苦啦'] as const;
const REPLIES = ['好呀，那图书馆靠窗见。', '成交，晚霞拍下来发你。', '收到！顺便请你喝热可可。'] as const;

const sent = ref<string[]>([]);
const reply = ref('');
const pending = ref(false);
const replyIndex = ref(0);
const chatBody = ref<HTMLElement | null>(null);
let replyTimer: number | null = null;

function scrollChat(): void {
  void nextTick(() => {
    const el = chatBody.value;
    if (el) el.scrollTop = el.scrollHeight;
  });
}

function selectTab(id: TabId): void {
  active.value = id;
  if (id === 'chat') scrollChat();
}

function sendQuick(text: string): void {
  if (pending.value) return;
  sent.value = [...sent.value, text];
  reply.value = '';
  if (prefersReduced.value) {
    reply.value = REPLIES[replyIndex.value % REPLIES.length] ?? '';
    replyIndex.value += 1;
    scrollChat();
    return;
  }
  pending.value = true;
  scrollChat();
  replyTimer = window.setTimeout(() => {
    replyTimer = null;
    pending.value = false;
    reply.value = REPLIES[replyIndex.value % REPLIES.length] ?? '';
    replyIndex.value += 1;
    scrollChat();
  }, 820);
}

function onTabKeydown(event: KeyboardEvent, index: number): void {
  let next = index;
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % TABS.length;
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + TABS.length) % TABS.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = TABS.length - 1;
  else return;
  event.preventDefault();
  const tab = TABS[next];
  if (!tab) return;
  selectTab(tab.id);
  void nextTick(() => {
    document.getElementById('lp-showcase-tab-' + tab.id)?.focus();
  });
}

onBeforeUnmount(() => {
  if (replyTimer !== null) {
    window.clearTimeout(replyTimer);
    replyTimer = null;
  }
});
</script>

<template>
  <section id="showcase" class="lp-showcase" aria-labelledby="lp-showcase-title">
    <div class="lp-wrap">
      <header class="lp-section-head lp-showcase__head" data-lp-reveal>
        <div class="lp-section-head__main">
          <p class="lp-eyebrow"><span class="lp-eyebrow__dot" aria-hidden="true"></span> 手账内页</p>
          <h2 id="lp-showcase-title" class="lp-section-head__title">
            先翻开一页，<span class="lp-mark-underline">看看里面长什么样</span>
          </h2>
          <p class="lp-section-head__desc">
            四页手账，对应四种心动瞬间。点一点标签，先替未来的自己预习一下。
          </p>
        </div>
        <p class="lp-section-head__note hand" aria-hidden="true">
          点标签翻页，<br />每一页都能戳 <span class="lp-section-head__arrow">↘</span>
        </p>
      </header>

      <div class="lp-showcase__layout" data-lp-reveal>
        <div class="lp-showcase__tabs" role="tablist" aria-label="手账内页预览">
          <button
            v-for="(tab, index) in TABS"
            :id="'lp-showcase-tab-' + tab.id"
            :key="tab.id"
            type="button"
            role="tab"
            class="lp-showcase__tab"
            :class="['lp-showcase__tab--' + tab.id, { 'is-active': active === tab.id }]"
            :aria-selected="active === tab.id"
            :aria-controls="'lp-panel-' + tab.id"
            :tabindex="active === tab.id ? 0 : -1"
            @click="selectTab(tab.id)"
            @keydown="onTabKeydown($event, index)"
          >
            <span class="lp-showcase__tab-no" aria-hidden="true">{{ tab.no }}</span>
            <span class="lp-showcase__tab-icon" aria-hidden="true">
              <component :is="tab.icon" :size="18" />
            </span>
            <span class="lp-showcase__tab-text">
              <b>{{ tab.label }}</b>
              <small>{{ tab.sub }}</small>
            </span>
            <span class="lp-showcase__tab-dot" aria-hidden="true"></span>
          </button>
          <p class="lp-showcase__tabs-note hand" aria-hidden="true">← 每一页，都是以后会用到的小日常</p>
        </div>

        <div class="lp-showcase__frame">
          <div class="lp-showcase__bar" aria-hidden="true">
            <span class="lp-showcase__dots"><i></i><i></i><i></i></span>
            <span class="lp-showcase__url hand">{{ activeTab.url }}</span>
            <span class="lp-showcase__badge">界面示意 · 演示数据</span>
          </div>

          <div
            :id="'lp-panel-' + active"
            class="lp-showcase__panel"
            role="tabpanel"
            :aria-labelledby="'lp-showcase-tab-' + active"
            tabindex="0"
          >
            <!-- 页 01：缘分扭蛋 -->
            <div v-if="active === 'match'" class="lp-ui lp-ui--match">
              <div class="lp-ui__head">
                <div>
                  <p class="lp-ui__eyebrow hand"><Egg :size="13" aria-hidden="true" /> 缘分扭蛋 · 今晚第 1 颗</p>
                  <h3 class="lp-ui__title">想遇见什么样的人？</h3>
                </div>
                <span class="lp-ui__badge">今日手气 · 上上签</span>
              </div>
              <div class="lp-ui__chips">
                <span
                  v-for="chip in MATCH_CHIPS"
                  :key="chip.label"
                  class="lp-ui__chip"
                  :class="'lp-ui__chip--' + chip.tone"
                >
                  {{ chip.label }} <b>{{ chip.state }} · {{ chip.value }}</b>
                </span>
              </div>
              <div class="lp-match">
                <article class="lp-match__card">
                  <div class="lp-match__top">
                    <img class="lp-match__avatar" :src="linAvatar" alt="" width="58" height="58" loading="lazy" />
                    <div class="lp-match__who">
                      <h4>{{ lin.name }}</h4>
                      <p>{{ lin.school }} · {{ lin.grade }} · {{ lin.zodiac }}</p>
                      <div class="lp-match__tags">
                        <span v-for="tag in lin.tags" :key="tag">{{ tag }}</span>
                      </div>
                    </div>
                    <div class="lp-match__ring" :style="{ '--score': lin.matchScore + '%' }" :aria-label="'同频指数 ' + lin.matchScore + '%'">
                      <span><b>{{ lin.matchScore }}</b><small>%</small></span>
                      <em>同频指数</em>
                    </div>
                  </div>
                  <div class="lp-match__bars">
                    <div v-for="(bar, index) in MATCH_BARS" :key="bar.label" class="lp-bar">
                      <span class="lp-bar__label">{{ bar.label }}</span>
                      <div class="lp-bar__track">
                        <i :style="{ '--v': bar.value + '%', '--d': 90 + index * 90 + 'ms' }"></i>
                      </div>
                      <b class="lp-bar__num">{{ bar.value }}</b>
                    </div>
                  </div>
                  <p class="lp-match__note hand">「{{ lin.note }}」</p>
                </article>
                <aside class="lp-match__side">
                  <p class="lp-match__side-title hand"><Sparkles :size="13" aria-hidden="true" /> 下一步</p>
                  <div class="lp-fake-btns">
                    <span class="lp-fake-btn lp-fake-btn--primary">关注 TA <Heart :size="12" aria-hidden="true" /></span>
                    <span class="lp-fake-btn">再扭一颗</span>
                  </div>
                  <p class="lp-match__hint"><Lock :size="12" aria-hidden="true" /> 互关后才解锁私聊与每日打卡</p>
                  <p class="lp-match__side-note hand">先悄悄关注，等对方也点头。</p>
                </aside>
              </div>
            </div>

            <!-- 页 02：互关才聊 -->
            <div v-else-if="active === 'chat'" class="lp-ui lp-ui--chat">
              <header class="lp-chat__head">
                <img class="lp-chat__avatar" :src="linAvatar" alt="" width="44" height="44" loading="lazy" />
                <div class="lp-chat__who">
                  <h3>{{ lin.name }} <span class="lp-chat__mutual"><Heart :size="10" aria-hidden="true" /> 已互关</span></h3>
                  <p>{{ lin.school }} · 大二 · 今日已互相发言</p>
                </div>
                <span class="lp-chat__stamp hand">可打卡 +1</span>
              </header>

              <div ref="chatBody" class="lp-chat__body" aria-live="polite">
                <p class="lp-chat__day hand">今天 · 校园同频手账</p>
                <div class="lp-bubble lp-bubble--left">
                  <img :src="linAvatar" alt="" width="24" height="24" loading="lazy" />
                  <p>晚上一起去图书馆吗？靠窗的位置我占到啦。</p>
                </div>
                <div class="lp-bubble lp-bubble--right">
                  <p>好呀！顺便去看操场那棵银杏，今天落了一地金。</p>
                </div>
                <div class="lp-bubble lp-bubble--left">
                  <img :src="linAvatar" alt="" width="24" height="24" loading="lazy" />
                  <figure class="lp-chat__photo">
                    <img :src="'/landing/post-cat.jpg'" alt="" width="220" height="132" loading="lazy" />
                    <figcaption class="hand">图书馆门口的小橘，也在等搭子</figcaption>
                  </figure>
                </div>
                <div v-for="(msg, index) in sent" :key="index" class="lp-bubble lp-bubble--right lp-bubble--fresh">
                  <p>{{ msg }}</p>
                </div>
                <div v-if="pending" class="lp-bubble lp-bubble--left lp-bubble--typing">
                  <img :src="linAvatar" alt="" width="24" height="24" loading="lazy" />
                  <span class="lp-typing" aria-label="对方正在输入"><i></i><i></i><i></i></span>
                </div>
                <div v-else-if="reply" class="lp-bubble lp-bubble--left lp-bubble--fresh">
                  <img :src="linAvatar" alt="" width="24" height="24" loading="lazy" />
                  <p>{{ reply }}</p>
                </div>
              </div>

              <div class="lp-chat__quick" role="group" aria-label="快捷回复示例">
                <span class="lp-chat__quick-label hand">换你回一句：</span>
                <button
                  v-for="quick in QUICK_REPLIES"
                  :key="quick"
                  type="button"
                  class="lp-quick"
                  :disabled="pending"
                  @click="sendQuick(quick)"
                >
                  {{ quick }}
                </button>
              </div>
              <div class="lp-chat__input" aria-hidden="true">
                <span>说点什么…</span>
                <b>发送</b>
              </div>
            </div>

            <!-- 页 03：每日打卡 -->
            <div v-else-if="active === 'checkin'" class="lp-ui lp-ui--checkin">
              <div class="lp-ui__head">
                <div>
                  <p class="lp-ui__eyebrow hand"><CalendarCheck :size="13" aria-hidden="true" /> 每日打卡 · 连续 7 天</p>
                  <h3 class="lp-ui__title">把「聊过」攒成「一直在」</h3>
                </div>
                <span class="lp-ui__badge">今日已打卡</span>
              </div>

              <div class="lp-week" role="group" aria-label="本周打卡记录">
                <div
                  v-for="(day, index) in WEEK"
                  :key="day.label"
                  class="lp-week__day"
                  :class="{ 'is-today': index === WEEK.length - 1 }"
                >
                  <span class="lp-week__label">周{{ day.label }}</span>
                  <span class="lp-week__stamp"><Check :size="14" aria-hidden="true" /></span>
                  <span class="lp-week__date">{{ day.date }}</span>
                </div>
              </div>

              <div class="lp-ach" role="list" aria-label="共享成就卡">
                <article
                  v-for="ach in ACHIEVEMENTS"
                  :key="ach.name"
                  class="lp-ach__card"
                  :class="{ 'is-done': ach.done }"
                  role="listitem"
                >
                  <span class="lp-ach__stamp" aria-hidden="true"><component :is="ach.icon" :size="16" /></span>
                  <div class="lp-ach__main">
                    <h4>{{ ach.name }} <span>{{ ach.done ? '已解锁' : '进行中' }}</span></h4>
                    <p>{{ ach.cond }} · {{ ach.progress }}</p>
                    <div class="lp-ach__bar"><i :style="{ '--v': ach.pct + '%' }"></i></div>
                  </div>
                </article>
              </div>

              <p class="lp-checkin__today hand">
                <span>今日已打卡</span> 「今天也有好好说话呀。」
              </p>
            </div>

            <!-- 页 04：校园圈 -->
            <div v-else class="lp-ui lp-ui--feed">
              <div class="lp-ui__head">
                <div>
                  <p class="lp-ui__eyebrow hand"><BookOpen :size="13" aria-hidden="true" /> 校园圈 · 同校圈</p>
                  <h3 class="lp-ui__title">把校园的小事，贴进同一本手账</h3>
                </div>
                <span class="lp-ui__badge">今日 12 条新日常</span>
              </div>

              <div class="lp-feed">
                <article class="lp-post">
                  <header class="lp-post__head">
                    <img :src="linAvatar" alt="" width="36" height="36" loading="lazy" />
                    <div class="lp-post__who">
                      <h4>{{ lin.name }} <span>{{ lin.school }} · 大二</span></h4>
                      <p>今天 17:42 · 同校圈</p>
                    </div>
                    <span class="lp-post__follow">已互关</span>
                  </header>
                  <p class="lp-post__text">
                    傍晚的操场，风把云吹成了棉花糖。顺便安利图书馆门口那只小橘，它今天也在等搭子。
                  </p>
                  <div class="lp-post__media">
                    <figure class="lp-post__img lp-post__img--wide">
                      <img :src="'/landing/post-campus.jpg'" alt="" width="240" height="180" loading="lazy" />
                    </figure>
                    <figure class="lp-post__img">
                      <img :src="'/landing/post-cat.jpg'" alt="" width="120" height="90" loading="lazy" />
                    </figure>
                    <figure class="lp-post__img">
                      <img :src="'/landing/post-coffee.jpg'" alt="" width="120" height="90" loading="lazy" />
                    </figure>
                  </div>
                  <footer class="lp-post__foot">
                    <span><Heart :size="14" aria-hidden="true" /> 24</span>
                    <span><MessageCircle :size="14" aria-hidden="true" /> 6</span>
                    <span><ArrowRight :size="14" aria-hidden="true" /> 转发 2</span>
                    <span class="lp-post__time hand">刚刚</span>
                  </footer>
                  <div class="lp-post__comment">
                    <img :src="shenAvatar" alt="" width="26" height="26" loading="lazy" />
                    <p><b>{{ shen.name }}</b>：小橘今天也在营业！</p>
                  </div>
                </article>

                <aside class="lp-feed__aside">
                  <figure class="lp-feed__mini">
                    <img :src="'/landing/post-library.jpg'" alt="" width="220" height="132" loading="lazy" />
                    <figcaption class="hand">「图书馆的靠窗位，留一半给同频的人。」</figcaption>
                  </figure>
                  <div class="lp-feed__note hand">
                    <span aria-hidden="true">✦</span> 把日常发出来，<br />让同频的人看见你。
                  </div>
                </aside>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>