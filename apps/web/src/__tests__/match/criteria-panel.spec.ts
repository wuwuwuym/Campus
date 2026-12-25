import { describe, expect, it } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { mount } from '@vue/test-utils';
import { applyPreset } from '@meet/shared';
import type { GenderPreference, MatchCriteria } from '@meet/shared';
import CriteriaPanel from '@/components/match/CriteriaPanel.vue';

function makeHarness(initial: Partial<MatchCriteria> = {}, initialPref: GenderPreference = 'ANY') {
  return defineComponent({
    setup() {
      const criteria = ref<MatchCriteria>({ ...applyPreset('easy'), ...initial });
      const preferredGender = ref<GenderPreference>(initialPref);
      const disabled = ref(false);
      const saving = ref(false);
      return { criteria, preferredGender, disabled, saving };
    },
    render() {
      return h(CriteriaPanel, {
        criteria: this.criteria,
        preferredGender: this.preferredGender,
        disabled: this.disabled,
        preferenceSaving: this.saving,
        'onUpdate:criteria': (value: MatchCriteria) => {
          this.criteria = value;
        },
        'onUpdate:preferredGender': (value: GenderPreference) => {
          this.preferredGender = value;
        },
      });
    },
  });
}

function modeButton(wrapper: ReturnType<typeof mount>, dimensionLabel: string, modeLabel: string) {
  const row = wrapper
    .findAll('.criteria-row')
    .find((item) => item.find('.criteria-label').text() === dimensionLabel);
  if (!row) throw new Error('missing criteria row: ' + dimensionLabel);
  return row.findAll('.segmented__btn').find((btn) => btn.text() === modeLabel) ?? null;
}

describe('CriteriaPanel 条件面板', () => {
  it('默认轻松优先：四项均 PREFER、预设高亮、计数与必填摘要正确', () => {
    const wrapper = mount(makeHarness());
    expect(wrapper.findAll('.criteria-row')).toHaveLength(4);
    expect(wrapper.text()).toContain('当前：轻松优先');
    expect(wrapper.text()).toContain('没有「必须」门槛');
    expect(wrapper.text()).toContain('必须 0 项');
    expect(wrapper.text()).toContain('优先 4 项');
    // 每个维度的「优先」按钮为选中态（role=radio + aria-checked）
    for (const label of ['MBTI', '星座', '性格', '爱好']) {
      const prefer = modeButton(wrapper, label, '优先');
      expect(prefer?.attributes('aria-checked')).toBe('true');
      expect(prefer?.classes()).toContain('is-active');
      const ignore = modeButton(wrapper, label, '不限');
      expect(ignore?.attributes('aria-checked')).toBe('false');
    }
    // 预设按钮 aria-pressed
    const presetButtons = wrapper.findAll('.preset-btn');
    expect(presetButtons).toHaveLength(3);
    const easy = presetButtons.find((btn) => btn.text().includes('轻松优先'));
    expect(easy?.attributes('aria-pressed')).toBe('true');
    expect(presetButtons.find((btn) => btn.text().includes('完全契合'))?.attributes('aria-pressed')).toBe('false');
  });

  it('三档切换：点击「必须」/「不限」会 emit 新条件并即时更新选中态与摘要', async () => {
    const wrapper = mount(makeHarness());
    const row = wrapper.findAll('.criteria-row').find((item) => item.find('.criteria-label').text() === 'MBTI');
    const require = row?.findAll('.segmented__btn').find((btn) => btn.text() === '必须');
    await require?.trigger('click');
    const panel = wrapper.findComponent(CriteriaPanel);
    const emitted = panel.emitted('update:criteria');
    expect(emitted).toBeTruthy();
    expect(emitted?.[0]?.[0]).toEqual({ mbti: 'REQUIRE', zodiac: 'PREFER', personality: 'PREFER', hobby: 'PREFER' });
    // 重新读取（harness 已更新 prop）
    const updatedRow = wrapper.findAll('.criteria-row').find((item) => item.find('.criteria-label').text() === 'MBTI');
    expect(updatedRow?.findAll('.segmented__btn').find((btn) => btn.text() === '必须')?.attributes('aria-checked')).toBe('true');
    expect(wrapper.text()).toContain('当前：自定义组合');
    expect(wrapper.text()).toContain('必须 1 项');
    expect(wrapper.text()).toContain('MBTI ≥ 75 分');
  });

  it('预设：点击「完全契合」全部 REQUIRE；点击「缘分随机」全部 IGNORE；点击「轻松优先」全部 PREFER', async () => {
    const wrapper = mount(makeHarness());
    const panel = wrapper.findComponent(CriteriaPanel);
    const clickPreset = async (label: string) => {
      const btn = wrapper.findAll('.preset-btn').find((item) => item.text().includes(label));
      await btn?.trigger('click');
    };

    await clickPreset('完全契合');
    expect(panel.emitted('update:criteria')?.at(-1)?.[0]).toEqual(applyPreset('perfect'));
    expect(wrapper.text()).toContain('当前：完全契合');
    expect(wrapper.text()).toContain('必须 4 项');
    expect(wrapper.findAll('.criteria-row').every((row) => row.findAll('.segmented__btn').find((b) => b.text() === '必须')?.attributes('aria-checked') === 'true')).toBe(true);

    await clickPreset('缘分随机');
    expect(panel.emitted('update:criteria')?.at(-1)?.[0]).toEqual(applyPreset('random'));
    expect(wrapper.text()).toContain('当前：缘分随机');
    expect(wrapper.text()).toContain('不限 4 项');

    await clickPreset('轻松优先');
    expect(panel.emitted('update:criteria')?.at(-1)?.[0]).toEqual(applyPreset('easy'));
    expect(wrapper.text()).toContain('当前：轻松优先');
  });

  it('性别偏好：点击不同选项 emit update:preferredGender；点击当前值或保存中不 emit', async () => {
    const wrapper = mount(makeHarness({}, 'ANY'));
    const panel = wrapper.findComponent(CriteriaPanel);
    const opposite = wrapper.findAll('.pref-btn').find((btn) => btn.text().includes('异性'));
    expect(opposite?.attributes('aria-checked')).toBe('false');
    await opposite?.trigger('click');
    expect(panel.emitted('update:preferredGender')?.[0]?.[0]).toBe('OPPOSITE');
    expect(wrapper.findAll('.pref-btn').find((btn) => btn.text().includes('异性'))?.attributes('aria-checked')).toBe('true');

    const same = wrapper.findAll('.pref-btn').find((btn) => btn.text().includes('同性'));
    await same?.trigger('click');
    await same?.trigger('click');
    expect(panel.emitted('update:preferredGender')).toHaveLength(2);
    expect(panel.emitted('update:preferredGender')?.[1]?.[0]).toBe('SAME');
  });

  it('disabled：条件按钮与预设均禁用，点击不 emit', async () => {
    const wrapper = mount(makeHarness());
    const harness = wrapper.vm as unknown as { disabled: boolean };
    harness.disabled = true;
    await wrapper.vm.$nextTick();
    const panel = wrapper.findComponent(CriteriaPanel);
    const require = modeButton(wrapper, 'MBTI', '必须');
    expect(require?.attributes('disabled')).toBeDefined();
    await require?.trigger('click');
    const preset = wrapper.findAll('.preset-btn').find((btn) => btn.text().includes('完全契合'));
    expect(preset?.attributes('disabled')).toBeDefined();
    await preset?.trigger('click');
    expect(panel.emitted('update:criteria')).toBeUndefined();
    expect(wrapper.findAll('.pref-btn').every((btn) => btn.attributes('disabled') !== undefined)).toBe(true);
  });

  it('规则说明可展开 / 收起（aria-expanded + 规则内容）', async () => {
    const wrapper = mount(makeHarness());
    const toggle = wrapper.get('.criteria-rules-toggle');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(toggle.attributes('aria-controls')).toBe('criteria-rules');
    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(wrapper.get('#criteria-rules').text()).toContain('同频指数');
    expect(wrapper.get('#criteria-rules').text()).toContain('软排除');
    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('false');
  });
});
