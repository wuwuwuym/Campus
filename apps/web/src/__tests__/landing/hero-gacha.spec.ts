import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { mount } from '@vue/test-utils';
import HeroGacha from '@/components/landing/HeroGacha.vue';
import { sampleAvatar } from '@/components/landing/landingArt';

function button(wrapper: ReturnType<typeof mount>) {
  return wrapper.find('.lp-gacha__btn');
}

async function advance(ms: number): Promise<void> {
  vi.advanceTimersByTime(ms);
  await nextTick();
}

async function draw(wrapper: ReturnType<typeof mount>): Promise<void> {
  await button(wrapper).trigger('click');
  await nextTick();
  await advance(500);
  await advance(650);
}

async function open(wrapper: ReturnType<typeof mount>): Promise<void> {
  await button(wrapper).trigger('click');
  await nextTick();
  await advance(450);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('HeroGacha 迷你扭蛋机状态机（本地示例，不调接口）', () => {
  it('初始 idle：按钮「扭一颗」、无结果卡、结果区为 aria-live 状态容器', () => {
    const wrapper = mount(HeroGacha, { props: { reducedMotion: false } });
    expect(wrapper.classes()).toContain('is-idle');
    expect(button(wrapper).element.tagName).toBe('BUTTON');
    expect(button(wrapper).attributes('type')).toBe('button');
    expect(button(wrapper).text()).toContain('扭一颗');
    expect(button(wrapper).attributes('disabled')).toBeUndefined();
    expect(wrapper.find('.lp-card').exists()).toBe(false);
    expect(wrapper.find('.lp-gacha__burst').exists()).toBe(false);
    const status = wrapper.find('[role="status"]');
    expect(status.exists()).toBe(true);
    expect(status.attributes('aria-live')).toBe('polite');
    expect(wrapper.text()).not.toContain('示例搭子卡');
    expect(wrapper.text()).toContain('今天的同频搭子，会是谁呢？');
    wrapper.unmount();
  });

  it('完整流程：点「扭一颗」→ 摇机 500ms → 掉蛋 650ms → ready → 点开蛋 450ms → 展示第一张示例卡（92%）', async () => {
    const wrapper = mount(HeroGacha, { props: { reducedMotion: false } });
    await button(wrapper).trigger('click');
    await nextTick();
    expect(wrapper.classes()).toContain('is-shaking');
    expect(button(wrapper).text()).toContain('扭蛋转动中');
    expect(button(wrapper).attributes('disabled')).toBeDefined();
    expect(button(wrapper).attributes('aria-busy')).toBe('true');
    expect(wrapper.find('.lp-card').exists()).toBe(false);

    await advance(500);
    expect(wrapper.classes()).toContain('is-dropping');
    expect(button(wrapper).attributes('disabled')).toBeDefined();

    await advance(650);
    expect(wrapper.classes()).toContain('is-ready');
    expect(button(wrapper).text()).toContain('点开这颗蛋');
    expect(button(wrapper).attributes('disabled')).toBeUndefined();

    await button(wrapper).trigger('click');
    await nextTick();
    expect(wrapper.classes()).toContain('is-opening');
    expect(button(wrapper).text()).toContain('开蛋中');
    expect(button(wrapper).attributes('disabled')).toBeDefined();

    await advance(450);
    expect(wrapper.classes()).toContain('is-opened');
    expect(button(wrapper).text()).toContain('再扭一颗');
    expect(button(wrapper).attributes('disabled')).toBeUndefined();
    expect(wrapper.find('.lp-card').exists()).toBe(true);
    expect(wrapper.find('.lp-gacha__burst').exists()).toBe(true);
    expect(wrapper.find('.lp-gacha__burst').attributes('aria-hidden')).toBe('true');
    expect(wrapper.find('.lp-card__label').text()).toBe('示例搭子卡 · 本地演示');
    const avatar = wrapper.find('.lp-card__avatar');
    expect(avatar.exists()).toBe(true);
    expect(avatar.attributes('src')).toBe('/landing/avatar-lin.png');
    expect(avatar.attributes('width')).toBe('48');
    expect(avatar.attributes('loading')).toBeUndefined();
    expect(wrapper.text()).toContain('林见夏');
    expect(wrapper.text()).toContain('INFJ');
    expect(wrapper.text()).toContain('天秤座');
    expect(wrapper.text()).toContain('星屿大学');
    expect(wrapper.find('.lp-card__score').attributes('aria-label')).toBe('同频指数 92%');

    await advance(700);
    expect(wrapper.find('.lp-card__score-num').text()).toBe('92');
    wrapper.unmount();
  });

  it('再扭一颗：循环切换 3 张示例卡（林见夏 92 → 江予辰 88 → 沈星晚 95 → 林见夏 92）', async () => {
    const wrapper = mount(HeroGacha, { props: { reducedMotion: false } });
    await draw(wrapper);
    await open(wrapper);
    await advance(700);
    expect(wrapper.text()).toContain('林见夏');
    expect(wrapper.find('.lp-card__score-num').text()).toBe('92');
    expect(wrapper.find('.lp-card__avatar').attributes('src')).toBe('/landing/avatar-lin.png');

    await button(wrapper).trigger('click');
    await nextTick();
    expect(wrapper.classes()).toContain('is-shaking');
    expect(wrapper.find('.lp-card').exists()).toBe(false);
    expect(wrapper.find('.lp-gacha__burst').exists()).toBe(false);
    await advance(500);
    await advance(650);
    await open(wrapper);
    await advance(700);
    expect(wrapper.text()).toContain('江予辰');
    expect(wrapper.text()).toContain('ENFP');
    expect(wrapper.find('.lp-card__score-num').text()).toBe('88');
    expect(wrapper.find('.lp-card__avatar').attributes('src')).toBe('/landing/avatar-jiang.png');

    await button(wrapper).trigger('click');
    await nextTick();
    await advance(500);
    await advance(650);
    await open(wrapper);
    await advance(700);
    expect(wrapper.text()).toContain('沈星晚');
    expect(wrapper.text()).toContain('INFP');
    expect(wrapper.find('.lp-card__score-num').text()).toBe('95');
    expect(wrapper.find('.lp-card__avatar').attributes('src')).toBe('/landing/avatar-shen.png');

    await button(wrapper).trigger('click');
    await nextTick();
    await advance(500);
    await advance(650);
    await open(wrapper);
    await advance(700);
    expect(wrapper.text()).toContain('林见夏');
    expect(wrapper.find('.lp-card__score-num').text()).toBe('92');
    wrapper.unmount();
  });

  it('减少动态：点击后直接展示结果（不震动、无延迟、无数字滚动、不残留计时器）', async () => {
    const wrapper = mount(HeroGacha, { props: { reducedMotion: true } });
    await button(wrapper).trigger('click');
    await nextTick();
    expect(wrapper.classes()).toContain('is-opened');
    expect(button(wrapper).text()).toContain('再扭一颗');
    expect(wrapper.find('.lp-card').exists()).toBe(true);
    expect(wrapper.find('.lp-card__score-num').text()).toBe('92');
    expect(wrapper.find('.lp-gacha__burst').exists()).toBe(true);
    expect(vi.getTimerCount()).toBe(0);

    await button(wrapper).trigger('click');
    await nextTick();
    expect(wrapper.classes()).toContain('is-opened');
    expect(wrapper.text()).toContain('江予辰');
    expect(wrapper.find('.lp-card__score-num').text()).toBe('88');
    expect(vi.getTimerCount()).toBe(0);
    wrapper.unmount();
  });

  it('卸载清理：进行中卸载后清除全部计时器，避免后台状态更新', async () => {
    const wrapper = mount(HeroGacha, { props: { reducedMotion: false } });
    await button(wrapper).trigger('click');
    await nextTick();
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    wrapper.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('头像兜底：数据缺少 avatar 字段时按示例编号回退本地头像', () => {
    expect(sampleAvatar({ no: '01' })).toBe('/landing/avatar-lin.png');
    expect(sampleAvatar({ no: '02' })).toBe('/landing/avatar-jiang.png');
    expect(sampleAvatar({ no: '03' })).toBe('/landing/avatar-shen.png');
    expect(sampleAvatar({ no: '01', avatar: '/landing/custom.png' })).toBe('/landing/custom.png');
    expect(sampleAvatar({})).toBe('/landing/avatar-lin.png');
  });

  it('按压中再次点击不会跳过状态机（禁用期间保持 busy）', async () => {
    const wrapper = mount(HeroGacha, { props: { reducedMotion: false } });
    await button(wrapper).trigger('click');
    await nextTick();
    expect(button(wrapper).attributes('disabled')).toBeDefined();
    await button(wrapper).trigger('click');
    await nextTick();
    expect(wrapper.classes()).toContain('is-shaking');
    expect(wrapper.find('.lp-card').exists()).toBe(false);
    wrapper.unmount();
  });
});
