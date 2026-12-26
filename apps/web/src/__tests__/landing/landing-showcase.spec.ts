import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { mount } from '@vue/test-utils';
import LandingShowcase from '@/components/landing/LandingShowcase.vue';

function tabs(wrapper: ReturnType<typeof mount>) {
  return wrapper.findAll('[role="tab"]');
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('LandingShowcase 手账内页（四个交互页签 + 演示预览）', () => {
  it('四个页签可访问：默认缘分扭蛋，带 role=tablist/tab/tabpanel 与 roving tabindex', () => {
    const wrapper = mount(LandingShowcase);
    const list = wrapper.find('[role="tablist"]');
    expect(list.exists()).toBe(true);
    const all = tabs(wrapper);
    expect(all).toHaveLength(4);
    expect(all.map((t) => t.text())).toEqual([
      expect.stringContaining('缘分扭蛋'),
      expect.stringContaining('互关才聊'),
      expect.stringContaining('每日打卡'),
      expect.stringContaining('校园圈'),
    ]);
    expect(all[0].attributes('aria-selected')).toBe('true');
    expect(all[0].attributes('tabindex')).toBe('0');
    expect(all[1].attributes('aria-selected')).toBe('false');
    expect(all[1].attributes('tabindex')).toBe('-1');

    const panel = wrapper.find('[role="tabpanel"]');
    expect(panel.exists()).toBe(true);
    expect(panel.attributes('id')).toBe('lp-panel-match');
    expect(panel.attributes('aria-labelledby')).toBe('lp-showcase-tab-match');
    expect(panel.text()).toContain('林见夏');
    expect(wrapper.find('.lp-match__avatar').attributes('src')).toBe('/landing/avatar-lin.png');
    expect(wrapper.find('.lp-chat__avatar').exists()).toBe(false);
    expect(panel.text()).toContain('92');
    expect(panel.text()).toContain('同频指数');
    expect(panel.text()).toContain('互关后才解锁私聊与每日打卡');
    expect(wrapper.find('.lp-showcase__badge').text()).toBe('界面示意 · 演示数据');
    expect(wrapper.find('.lp-ui__badge').text()).toBe('今日手气 · 上上签');
    wrapper.unmount();
  });

  it('切到「互关才聊」：展示对话；快捷回复发送后出现输入中，820ms 后收到回应', async () => {
    const wrapper = mount(LandingShowcase);
    await tabs(wrapper)[1].trigger('click');
    await nextTick();
    expect(tabs(wrapper)[1].attributes('aria-selected')).toBe('true');
    expect(wrapper.find('[role="tabpanel"]').attributes('id')).toBe('lp-panel-chat');
    expect(wrapper.find('.lp-chat__who').text()).toContain('林见夏');
    expect(wrapper.find('.lp-chat__mutual').text()).toContain('已互关');
    expect(wrapper.findAll('.lp-bubble--left').length).toBeGreaterThanOrEqual(2);

    const quick = wrapper.findAll('.lp-quick');
    expect(quick).toHaveLength(3);
    expect(quick.map((b) => b.text())).toEqual(['一起去图书馆？', '晚霞分你一半', '今天也辛苦啦']);

    await quick[0].trigger('click');
    await nextTick();
    expect(wrapper.find('.lp-bubble--fresh').text()).toContain('一起去图书馆？');
    expect(wrapper.find('.lp-typing').exists()).toBe(true);
    expect(wrapper.find('.lp-typing').attributes('aria-label')).toBe('对方正在输入');
    expect(quick[0].attributes('disabled')).toBeDefined();
    expect(wrapper.find('.lp-chat__input').text()).toContain('说点什么');

    vi.advanceTimersByTime(820);
    await nextTick();
    expect(wrapper.find('.lp-typing').exists()).toBe(false);
    const fresh = wrapper.findAll('.lp-bubble--fresh');
    expect(fresh[fresh.length - 1].text()).toContain('好呀，那图书馆靠窗见。');
    expect(wrapper.findAll('.lp-quick')[0].attributes('disabled')).toBeUndefined();
    expect(wrapper.find('.lp-chat__body').attributes('aria-live')).toBe('polite');

    await wrapper.findAll('.lp-quick')[1].trigger('click');
    await nextTick();
    expect(wrapper.find('.lp-typing').exists()).toBe(true);
    vi.advanceTimersByTime(820);
    await nextTick();
    const replies = wrapper.findAll('.lp-bubble--fresh');
    expect(replies[replies.length - 1].text()).toContain('成交，晚霞拍下来发你。');
    wrapper.unmount();
  });

  it('键盘 ←/→/Home/End 切换页签并移动焦点', async () => {
    const wrapper = mount(LandingShowcase, { attachTo: document.body });
    const first = tabs(wrapper)[0];
    await first.trigger('keydown', { key: 'ArrowRight' });
    await nextTick();
    await nextTick();
    expect(tabs(wrapper)[1].attributes('aria-selected')).toBe('true');
    expect(tabs(wrapper)[0].attributes('tabindex')).toBe('-1');
    expect(document.activeElement?.id).toBe('lp-showcase-tab-chat');

    await tabs(wrapper)[1].trigger('keydown', { key: 'End' });
    await nextTick();
    await nextTick();
    expect(tabs(wrapper)[3].attributes('aria-selected')).toBe('true');
    expect(wrapper.find('[role="tabpanel"]').attributes('id')).toBe('lp-panel-feed');
    expect(document.activeElement?.id).toBe('lp-showcase-tab-feed');

    await tabs(wrapper)[3].trigger('keydown', { key: 'ArrowRight' });
    await nextTick();
    await nextTick();
    expect(tabs(wrapper)[0].attributes('aria-selected')).toBe('true');

    await tabs(wrapper)[0].trigger('keydown', { key: 'ArrowLeft' });
    await nextTick();
    await nextTick();
    expect(tabs(wrapper)[3].attributes('aria-selected')).toBe('true');

    await tabs(wrapper)[3].trigger('keydown', { key: 'Home' });
    await nextTick();
    await nextTick();
    expect(tabs(wrapper)[0].attributes('aria-selected')).toBe('true');
    wrapper.unmount();
  });

  it('「每日打卡」：7 天印章、4 张共享成就（2 已解锁 / 2 进行中）与进度条', async () => {
    const wrapper = mount(LandingShowcase);
    await tabs(wrapper)[2].trigger('click');
    await nextTick();
    expect(wrapper.find('[role="tabpanel"]').attributes('id')).toBe('lp-panel-checkin');
    expect(wrapper.findAll('.lp-week__day')).toHaveLength(7);
    expect(wrapper.find('.lp-week__day.is-today').text()).toContain('26');
    expect(wrapper.findAll('.lp-ach__card')).toHaveLength(4);
    expect(wrapper.findAll('.lp-ach__card.is-done')).toHaveLength(2);
    expect(wrapper.text()).toContain('同频初遇');
    expect(wrapper.text()).toContain('默契冒泡');
    expect(wrapper.text()).toContain('心动气泡');
    expect(wrapper.text()).toContain('长伴星球');
    expect(wrapper.text()).toContain('7 / 15');
    expect(wrapper.text()).toContain('7 / 30');
    expect(wrapper.find('.lp-ach__card.is-done .lp-ach__stamp').exists()).toBe(true);
    expect(wrapper.find('.lp-checkin__today').text()).toContain('今日已打卡');
    wrapper.unmount();
  });

  it('「校园圈」：图文动态、三图拼贴、点赞评论与示例旁注', async () => {
    const wrapper = mount(LandingShowcase);
    await tabs(wrapper)[3].trigger('click');
    await nextTick();
    expect(wrapper.find('[role="tabpanel"]').attributes('id')).toBe('lp-panel-feed');
    expect(wrapper.find('.lp-post__who').text()).toContain('林见夏');
    expect(wrapper.find('.lp-post__text').text()).toContain('风把云吹成了棉花糖');
    expect(wrapper.findAll('.lp-post__img')).toHaveLength(3);
    expect(wrapper.find('.lp-post__foot').text()).toContain('24');
    expect(wrapper.find('.lp-post__foot').text()).toContain('6');
    expect(wrapper.find('.lp-post__comment').text()).toContain('沈星晚');
    expect(wrapper.find('.lp-feed__mini').text()).toContain('图书馆的靠窗位');
    expect(wrapper.find('.lp-feed__note').text()).toContain('让同频的人看见你');
    wrapper.unmount();
  });

  it('卸载清理聊天回复计时器', async () => {
    const wrapper = mount(LandingShowcase);
    await tabs(wrapper)[1].trigger('click');
    await nextTick();
    await wrapper.findAll('.lp-quick')[0].trigger('click');
    await nextTick();
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    wrapper.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
