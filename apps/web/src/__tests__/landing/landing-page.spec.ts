import { afterEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import LandingPage from '@/pages/LandingPage.vue';

async function mountPage() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: LandingPage },
      { path: '/login', component: { template: '<div />' } },
      { path: '/register', component: { template: '<div />' } },
      { path: '/admin/login', component: { template: '<div />' } },
    ],
  });
  await router.push('/');
  await router.isReady();
  const wrapper = mount(LandingPage, { global: { plugins: [router] } });
  return { wrapper, router };
}

afterEach(() => {
  document.documentElement.classList.remove('lp-scroll-smooth');
});

describe('公开落地页 LandingPage（方案 A · 手账拼贴 + 侧边扭蛋星球）', () => {
  it('首屏展示品牌/主标题/副文案与主次 CTA，并带页面标题焦点标记', async () => {
    const { wrapper } = await mountPage();
    const h1 = wrapper.find('h1#lp-hero-title');
    expect(h1.exists()).toBe(true);
    expect(h1.attributes('data-page-heading')).toBeDefined();
    expect(h1.attributes('tabindex')).toBe('-1');
    expect(h1.text().replace(/\s+/g, '')).toContain('把同频的人，扭进你的校园生活');
    expect(wrapper.text()).toContain('觅特meet · 校园同频，觅见搭子');
    expect(wrapper.text()).toContain('选好 MBTI、星座、性格与爱好里的同频信号，扭一颗缘分蛋；互关之后，从一句「你好」开始。');
    expect(wrapper.text()).toContain('学号白名单');
    expect(wrapper.text()).toContain('互关才聊');
    expect(wrapper.text()).toContain('每日打卡');

    const hero = wrapper.find('.lp-hero');
    const registerCta = hero.findAll('a').find((a) => a.text().includes('开始扭蛋'));
    const loginCta = hero.findAll('a').find((a) => a.text().includes('我已有账号'));
    expect(registerCta?.attributes('href')).toBe('/register');
    expect(loginCta?.attributes('href')).toBe('/login');
    expect(wrapper.find('.lp-hero__giant').exists()).toBe(true);
    expect(wrapper.find('.lp-hero__meta').text()).toContain('4 所演示校园 · 32 位同学的手账');
    expect(wrapper.find('.lp-float--chat').text()).toContain('晚上一起去图书馆吗');
    expect(wrapper.find('.lp-float--photo').text()).toContain('今天的晚霞');
    expect(wrapper.find('.lp-float--score').text()).toContain('同频指数');
    expect(wrapper.find('.lp-float--bubble').text()).toContain('默契冒泡');
    expect(wrapper.find('.lp-art__planet-text').text()).toBe('meet');
    expect(wrapper.find('.lp-gacha__machine text').text()).toBe('meet');
    wrapper.unmount();
  });

  it('吸顶导航：品牌回首页、锚点「核心功能/怎么玩」、登录→/login、注册→/register、滚动进度条', async () => {
    const { wrapper } = await mountPage();
    const nav = wrapper.find('header.lp-nav');
    expect(nav.exists()).toBe(true);
    expect(wrapper.find('.lp-nav__brand').attributes('href')).toBe('/');
    expect(wrapper.find('.lp-nav__login').attributes('href')).toBe('/login');
    expect(wrapper.find('.lp-nav__register').attributes('href')).toBe('/register');
    expect(wrapper.find('.lp-nav__login').text()).toBe('登录');
    expect(wrapper.find('.lp-nav__register').text()).toBe('注册');
    const links = wrapper.findAll('.lp-nav__link');
    expect(links).toHaveLength(3);
    expect(links.map((l) => l.attributes('href'))).toEqual(['#features', '#showcase', '#how']);
    expect(links.map((l) => l.text())).toEqual(['核心功能', '手账内页', '怎么玩']);
    expect(wrapper.find('.lp-nav__progress').exists()).toBe(true);
    expect(wrapper.find('.lp-nav__progress').attributes('aria-hidden')).toBe('true');
    wrapper.unmount();
  });

  it('核心功能 5 张手账卡：同频扭蛋 / 互关才聊 / 每日打卡 / 校园圈 / 学号认证', async () => {
    const { wrapper } = await mountPage();
    const features = wrapper.findAll('#features .lp-feature');
    expect(features).toHaveLength(5);
    const titles = features.map((f) => f.find('.lp-feature__title').text());
    expect(titles).toEqual(['同频扭蛋', '互关才聊', '每日打卡', '校园圈', '学号认证']);
    expect(features.map((f) => f.find('.lp-feature__sticker').text())).toEqual(['01', '02', '03', '04', '05']);
    expect(wrapper.findAll('#features .lp-fv')).toHaveLength(5);
    expect(wrapper.find('.lp-feature-cell--wide').exists()).toBe(true);
    expect(wrapper.find('.lp-fv--match').text()).toContain('MBTI');
    expect(wrapper.find('.lp-fv--chat').text()).toContain('晚上一起去图书馆吗');
    expect(wrapper.find('.lp-fv--checkin').text()).toContain('本周 5 / 7');
    expect(wrapper.find('.lp-fv--feed').findAll('img')).toHaveLength(2);
    expect(wrapper.find('.lp-fv--verify').text()).toContain('白名单学号');
    expect(wrapper.find('#features').text()).toContain('在觅特meet，能遇见什么？');
    expect(wrapper.find('#features').text()).toContain('不限、优先还是必须');
    expect(wrapper.find('#features').text()).toContain('3 / 7 / 15 / 30');
    expect(wrapper.find('#features').text()).toContain('双方互相关注，才解锁实时私聊');
    expect(wrapper.find('#features').text()).toContain('白名单学号');
    wrapper.unmount();
  });

  it('玩法三步与底部 CTA：三步票根、注册/登录入口、管理后台与演示声明', async () => {
    const { wrapper } = await mountPage();
    const steps = wrapper.findAll('#how .lp-step');
    expect(steps).toHaveLength(3);
    expect(steps.map((s) => s.find('.lp-step__title').text())).toEqual(['写好同频名片', '扭一颗缘分蛋', '互关、聊天、攒成就']);
    expect(wrapper.find('#how').text()).toContain('三步，把缘分扭进日常');

    const final = wrapper.find('.lp-final');
    expect(final.text()).toContain('校园很大，先认识一个同频的人吧。');
    expect(final.findAll('a').map((a) => a.attributes('href'))).toEqual(['/register', '/login']);
    expect(final.findAll('a')[0].text()).toContain('注册加入觅特');

    const footer = wrapper.find('footer.lp-footer');
    expect(footer.text()).toContain('觅特meet · 校园交友平台');
    expect(footer.text()).toContain('课程 / 毕设演示项目 · 数据为虚构演示，非真实校园认证');
    expect(wrapper.find('.lp-marquee').text()).toContain('校园同频');
    expect(wrapper.find('.lp-marquee').text()).toContain('扭一颗缘分蛋');
    // 无缝轮播：每组 4 轮 × 7 条，轨道 2 组 = 56 条，滚动周期内不会露白
    expect(wrapper.findAll('.lp-marquee__item')).toHaveLength(56);
    expect(wrapper.findAll('.lp-marquee__star')).toHaveLength(56);
    expect(wrapper.findAll('.lp-marquee__group')).toHaveLength(2);
    expect(wrapper.find('.lp-marquee-band').attributes('aria-hidden')).toBe('true');
    expect(wrapper.find('#showcase').findAll('[role="tab"]')).toHaveLength(4);
    const notes = wrapper.find('#notes');
    expect(notes.findAll('.lp-note')).toHaveLength(3);
    expect(notes.text()).toContain('示例手账 · 虚构文案');
    expect(notes.text()).toContain('不是真实用户评价');
    expect(wrapper.find('.lp-final__friends').text()).toContain('29 位演示同学');
    expect(wrapper.find('.lp-final__friends').text()).toContain('+29');
    expect(footer.find('.lp-footer__admin').attributes('href')).toBe('/admin/login');
    expect(footer.find('.lp-footer__admin').text()).toBe('管理后台');
    expect(footer.find('.lp-footer__top').attributes('aria-label')).toBe('回到顶部');
    expect(footer.findAll('a').map((a) => a.attributes('href'))).toEqual(
      expect.arrayContaining(['/', '#features', '#showcase', '#how', '#notes', '/login', '/register', '/admin/login']),
    );
    wrapper.unmount();
  });

  it('可戳泡泡：点击装饰泡泡后标记 is-popped，不影响页面结构', async () => {
    const { wrapper } = await mountPage();
    const bubbles = wrapper.findAll('.lp-pop-bubble');
    expect(bubbles.length).toBeGreaterThanOrEqual(4);
    expect(bubbles.every((b) => b.attributes('aria-hidden') === 'true')).toBe(true);
    const first = bubbles[0];
    expect(first.classes()).not.toContain('is-popped');
    await first.trigger('click');
    expect(first.classes()).toContain('is-popped');
    const others = wrapper.findAll('.lp-pop-bubble').filter((b) => !b.classes().includes('is-popped'));
    expect(others.length).toBe(bubbles.length - 1);
    wrapper.unmount();
  });

  it('渐进增强与清理：启用平滑滚动类、内容默认渲染、揭示节点存在，卸载后清理', async () => {
    const { wrapper } = await mountPage();
    expect(document.documentElement.classList.contains('lp-scroll-smooth')).toBe(true);
    expect(wrapper.findAll('[data-lp-reveal]').length).toBeGreaterThanOrEqual(8);
    expect(wrapper.find('.lp-main').exists()).toBe(true);
    expect(wrapper.find('.skip-link').attributes('href')).toBe('#main-content');
    wrapper.unmount();
    expect(document.documentElement.classList.contains('lp-scroll-smooth')).toBe(false);
  });
});
