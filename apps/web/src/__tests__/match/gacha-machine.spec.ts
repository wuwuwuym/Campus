import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import GachaMachine from '@/components/match/GachaMachine.vue';

describe('GachaMachine 扭蛋机组件', () => {
  it('idle：可点击的扭蛋机按钮，点击触发 request-draw；无胶囊', async () => {
    const wrapper = mount(GachaMachine, { props: { phase: 'idle' } });
    const trigger = wrapper.get('button.gacha__trigger');
    expect(trigger.attributes('disabled')).toBeUndefined();
    expect(trigger.attributes('aria-label')).toContain('扭蛋机');
    expect(wrapper.find('.gacha__capsule').exists()).toBe(false);
    await trigger.trigger('click');
    expect(wrapper.emitted('request-draw')).toHaveLength(1);
    expect(wrapper.emitted('open-capsule')).toBeUndefined();
  });

  it('drawing：扭蛋机按钮禁用、胶囊不出现、提示正在摇', () => {
    const wrapper = mount(GachaMachine, { props: { phase: 'drawing' } });
    const trigger = wrapper.get('button.gacha__trigger');
    expect(trigger.attributes('disabled')).toBeDefined();
    expect(wrapper.find('.gacha__capsule').exists()).toBe(false);
    expect(wrapper.get('.gacha__hint').text()).toContain('正在摇');
  });

  it('capsule-ready：胶囊可点击并触发 open-capsule；点击扭蛋机不再触发抽取', async () => {
    const wrapper = mount(GachaMachine, { props: { phase: 'capsule-ready' } });
    expect(wrapper.get('button.gacha__trigger').attributes('disabled')).toBeDefined();
    const capsule = wrapper.get('button.gacha__capsule');
    expect(capsule.attributes('aria-label')).toContain('打开扭蛋');
    expect(capsule.attributes('disabled')).toBeUndefined();
    await capsule.trigger('click');
    expect(wrapper.emitted('open-capsule')).toHaveLength(1);
    expect(wrapper.emitted('request-draw')).toBeUndefined();
    expect(wrapper.get('.gacha__hint').text()).toContain('点击胶囊');
  });

  it('opening：胶囊禁用并带开壳样式；revealed 不再渲染胶囊', () => {
    const opening = mount(GachaMachine, { props: { phase: 'opening' } });
    const capsule = opening.get('button.gacha__capsule');
    expect(capsule.attributes('disabled')).toBeDefined();
    expect(capsule.classes()).toContain('gacha__capsule--opening');
    const revealed = mount(GachaMachine, { props: { phase: 'revealed' } });
    expect(revealed.find('.gacha__capsule').exists()).toBe(false);
    expect(revealed.get('.gacha__hint').text()).toContain('缘分揭晓');
  });

  it('减少动态：idle 的按钮说明改为直接揭晓；不渲染彩纸喷发', () => {
    const wrapper = mount(GachaMachine, { props: { phase: 'idle', reducedMotion: true } });
    expect(wrapper.get('button.gacha__trigger').attributes('aria-label')).toContain('直接揭晓');
    expect(wrapper.find('.gacha__burst').exists()).toBe(false);
  });
});
