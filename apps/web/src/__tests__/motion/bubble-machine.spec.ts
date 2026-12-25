import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { mount } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import BubbleMachine from '@/components/motion/BubbleMachine.vue';

describe('BubbleMachine 泡泡机（规格 3.3）', () => {
  let wrapper: VueWrapper | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const bubbles = () => wrapper!.findAll('.bubble-machine__bubble');
  const blowButton = () => wrapper!.get('button.bubble-machine__btn');

  it('点击吹泡泡：每次吹出 6–8 个带短句泡泡，按钮有可读名称', async () => {
    wrapper = mount(BubbleMachine);
    const btn = blowButton();
    expect(btn.attributes('aria-label')).toBe('吹泡泡');
    expect(bubbles()).toHaveLength(0);
    await btn.trigger('click');
    const count = bubbles().length;
    expect(count).toBeGreaterThanOrEqual(6);
    expect(count).toBeLessThanOrEqual(8);
    for (const bubble of bubbles()) {
      expect(bubble.text().length).toBeGreaterThan(0);
      expect(bubble.attributes('aria-label')).toContain('戳破泡泡');
    }
  });

  it('冷却 500ms：重复点击被忽略；500ms 后可再次吹出', async () => {
    wrapper = mount(BubbleMachine);
    await blowButton().trigger('click');
    const first = bubbles().length;
    // 立刻再次点击：忽略
    await blowButton().trigger('click');
    await blowButton().trigger('click');
    expect(bubbles()).toHaveLength(first);
    // 499ms 时仍冷却
    await vi.advanceTimersByTimeAsync(499);
    await blowButton().trigger('click');
    expect(bubbles()).toHaveLength(first);
    // 满 500ms 后可再次吹出
    await vi.advanceTimersByTimeAsync(1);
    await blowButton().trigger('click');
    const second = bubbles().length;
    expect(second).toBeGreaterThan(first);
    expect(second - first).toBeGreaterThanOrEqual(6);
    expect(second - first).toBeLessThanOrEqual(8);
  });

  it('同时存在上限 24 个：达到上限后再点不增加', async () => {
    wrapper = mount(BubbleMachine, { props: { cooldownMs: 0, max: 24 } });
    for (let i = 0; i < 4; i += 1) {
      await blowButton().trigger('click');
    }
    expect(bubbles()).toHaveLength(24);
    await blowButton().trigger('click');
    await blowButton().trigger('click');
    await nextTick();
    expect(bubbles()).toHaveLength(24);
  });

  it('点击单个泡泡可戳破：立即移除并出现小圆环，约 300ms 后圆环消失', async () => {
    wrapper = mount(BubbleMachine);
    await blowButton().trigger('click');
    const before = bubbles().length;
    expect(before).toBeGreaterThanOrEqual(6);
    const target = bubbles()[0];
    await target.trigger('click');
    expect(bubbles()).toHaveLength(before - 1);
    expect(wrapper.findAll('.bubble-machine__pop')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(299);
    expect(wrapper.findAll('.bubble-machine__pop')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(wrapper.findAll('.bubble-machine__pop')).toHaveLength(0);
  });

  it('泡泡会自动消失（定时清理）', async () => {
    wrapper = mount(BubbleMachine);
    await blowButton().trigger('click');
    expect(bubbles().length).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(6500);
    expect(bubbles()).toHaveLength(0);
    expect(wrapper.findAll('.bubble-machine__pop')).toHaveLength(0);
  });

  it('减少动态：泡泡静态呈现（无动画类）、戳破不冒圆环，仍会自动消失', async () => {
    wrapper = mount(BubbleMachine, { props: { reducedMotion: true } });
    expect(wrapper.get('.bubble-machine').classes()).toContain('reduce-motion');
    await blowButton().trigger('click');
    const list = bubbles();
    expect(list.length).toBeGreaterThanOrEqual(6);
    expect(list.length).toBeLessThanOrEqual(8);
    for (const bubble of list) {
      expect(bubble.classes()).toContain('bubble-machine__bubble--static');
    }
    const before = bubbles().length;
    await bubbles()[0].trigger('click');
    expect(bubbles()).toHaveLength(before - 1);
    expect(wrapper.findAll('.bubble-machine__pop')).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(6500);
    expect(bubbles()).toHaveLength(0);
  });

  it('自定义短句与提示；默认标题可用', async () => {
    wrapper = mount(BubbleMachine, {
      props: { sentences: ['同频', '好运'], title: '测试泡泡机', hint: '点一下试试' },
    });
    expect(wrapper.get('.bubble-machine__label').text()).toBe('测试泡泡机');
    expect(wrapper.get('.bubble-machine__hint').text()).toBe('点一下试试');
    await blowButton().trigger('click');
    for (const bubble of bubbles()) {
      expect(['同频', '好运']).toContain(bubble.text());
    }
  });

  it('卸载时清理所有定时器（不会在卸载后触发状态更新）', async () => {
    wrapper = mount(BubbleMachine);
    await blowButton().trigger('click');
    expect(bubbles().length).toBeGreaterThan(0);
    wrapper.unmount();
    wrapper = null;
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(8000);
  });
});
