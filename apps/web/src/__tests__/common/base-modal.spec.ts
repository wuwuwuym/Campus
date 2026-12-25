import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { mount } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import BaseModal from '@/components/common/BaseModal.vue';

async function settle(): Promise<void> {
  await nextTick();
  await nextTick();
}

describe('BaseModal 弹层可访问性（焦点锁定 / ESC / 遮罩 / 焦点归还）', () => {
  let wrapper: VueWrapper | null = null;

  afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    document.body.innerHTML = '';
  });

  it('渲染 role=dialog + aria-modal 并带 aria-labelledby；打开后焦点进入弹层', async () => {
    wrapper = mount(BaseModal, {
      props: { open: true, title: '测试弹层' },
      slots: { default: '<button type="button" data-test="inside">内部按钮</button>' },
      attachTo: document.body,
    });
    await settle();
    const dialog = document.body.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const titleId = dialog.getAttribute('aria-labelledby');
    expect(titleId).toBeTruthy();
    expect(document.getElementById(titleId!)?.textContent).toContain('测试弹层');
    expect(dialog.contains(document.activeElement)).toBe(true);
    // 默认聚焦第一个可聚焦元素（此处为头部关闭按钮，带可读名称）
    expect(document.activeElement?.getAttribute('aria-label')).toBe('关闭弹层');
    // 内容渲染在 body 的 Teleport 中
    expect(wrapper.find('[data-test="inside"]').exists()).toBe(false);
  });

  it('ESC 关闭：emit update:open(false) 与 close；persistent 时忽略 ESC', async () => {
    wrapper = mount(BaseModal, {
      props: { open: true, title: '测试弹层' },
      slots: { default: '<button type="button">里</button>' },
      attachTo: document.body,
    });
    await settle();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await nextTick();
    expect(wrapper.emitted('update:open')?.[0]).toEqual([false]);
    expect(wrapper.emitted('close')).toHaveLength(1);

    wrapper.unmount();
    wrapper = mount(BaseModal, {
      props: { open: true, title: '危险操作', persistent: true },
      slots: { default: '<button type="button">里</button>' },
      attachTo: document.body,
    });
    await settle();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await nextTick();
    expect(wrapper.emitted('update:open')).toBeUndefined();
    expect(wrapper.emitted('close')).toBeUndefined();
  });

  it('点击遮罩关闭，点击弹层内部不关闭；closeOnBackdrop=false 时不关闭；关闭按钮可关闭', async () => {
    wrapper = mount(BaseModal, {
      props: { open: true, title: '测试弹层' },
      slots: { default: '<button type="button" data-test="inside">内部按钮</button>' },
      attachTo: document.body,
    });
    await settle();
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    const dialog = document.body.querySelector('[role="dialog"]') as HTMLElement;
    // 点内部不关闭
    dialog.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await nextTick();
    expect(wrapper.emitted('close')).toBeUndefined();
    // 点遮罩自身关闭
    backdrop.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await nextTick();
    expect(wrapper.emitted('update:open')?.[0]).toEqual([false]);
    expect(wrapper.emitted('close')).toHaveLength(1);

    // 关闭按钮
    const closeBtn = document.body.querySelector('.modal__close') as HTMLButtonElement;
    expect(closeBtn.getAttribute('aria-label')).toBe('关闭弹层');
    closeBtn.click();
    await nextTick();
    expect(wrapper.emitted('close')).toHaveLength(2);

    // closeOnBackdrop=false
    wrapper.unmount();
    wrapper = mount(BaseModal, {
      props: { open: true, title: '测试', closeOnBackdrop: false },
      slots: { default: '<button type="button">里</button>' },
      attachTo: document.body,
    });
    await settle();
    const backdrop2 = document.body.querySelector('.modal-backdrop') as HTMLElement;
    backdrop2.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await nextTick();
    expect(wrapper.emitted('close')).toBeUndefined();
  });

  it('关闭后焦点归还到触发元素；卸载时移除监听并恢复滚动', async () => {
    const trigger = document.createElement('button');
    trigger.textContent = '打开弹层';
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    wrapper = mount(BaseModal, {
      props: { open: true, title: '测试弹层' },
      slots: { default: '<button type="button">里</button>' },
      attachTo: document.body,
    });
    await settle();
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.activeElement).not.toBe(trigger);

    await wrapper.setProps({ open: false });
    await settle();
    // popOverlay 用 setTimeout(0) 恢复焦点
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(document.activeElement).toBe(trigger);
    expect(document.body.style.overflow).not.toBe('hidden');
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();

    // 重新打开后卸载：清理监听/滚动锁，不再响应 ESC
    await wrapper.setProps({ open: true });
    await settle();
    expect(document.body.querySelector('[role="dialog"]')).toBeTruthy();
    wrapper.unmount();
    wrapper = null;
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(document.body.style.overflow).not.toBe('hidden');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    // 无异常即可；弹层已卸载
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  });

  it('不带 title 时用 ariaLabel 作为可读名称；hideClose 时不渲染关闭按钮', async () => {
    wrapper = mount(BaseModal, {
      props: { open: true, plain: true, hideClose: true, hideHeader: true, ariaLabel: '成就解锁' },
      slots: { default: '<p>内容</p>' },
      attachTo: document.body,
    });
    await settle();
    const dialog = document.body.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.getAttribute('aria-label')).toBe('成就解锁');
    expect(document.body.querySelector('.modal__close')).toBeNull();
    expect(dialog.classList.contains('modal-wrap--plain')).toBe(true);
    expect(document.body.querySelector('.modal--plain')).toBeTruthy();
    expect(document.body.querySelector('.modal-backdrop--center')).toBeTruthy();
  });

  it('带关闭按钮时默认聚焦第一个可聚焦元素（data-autofocus 优先）', async () => {
    wrapper = mount(BaseModal, {
      props: { open: true, title: '确认' },
      slots: {
        default: '<button type="button">普通</button><button type="button" data-autofocus>优先</button>',
      },
      attachTo: document.body,
    });
    await settle();
    expect(document.activeElement?.textContent).toBe('优先');
  });

  it('未打开时不渲染任何内容，不锁定滚动', async () => {
    wrapper = mount(BaseModal, {
      props: { open: false, title: '隐藏' },
      slots: { default: '<button type="button">里</button>' },
      attachTo: document.body,
    });
    await settle();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.style.overflow).not.toBe('hidden');
  });
});
