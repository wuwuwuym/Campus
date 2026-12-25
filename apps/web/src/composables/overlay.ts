/** 浮层栈：支持嵌套弹层（详情 + 举报 / 确认 / 灯箱）的 ESC、焦点与滚动锁管理。 */

interface OverlayEntry {
  id: symbol;
  restoreFocus: HTMLElement | null;
}

const stack: OverlayEntry[] = [];
let savedOverflow: string | null = null;

function lockScroll(): void {
  if (typeof document === 'undefined') return;
  if (savedOverflow === null) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
}

function unlockScroll(): void {
  if (typeof document === 'undefined') return;
  if (stack.length === 0 && savedOverflow !== null) {
    document.body.style.overflow = savedOverflow;
    savedOverflow = null;
  }
}

export function pushOverlay(id: symbol): void {
  if (stack.some((entry) => entry.id === id)) return;
  const active = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
  stack.push({ id, restoreFocus: active });
  lockScroll();
}

export function popOverlay(id: symbol): void {
  const index = stack.findIndex((entry) => entry.id === id);
  if (index < 0) return;
  const [entry] = stack.splice(index, 1);
  unlockScroll();
  if (typeof document !== 'undefined' && entry.restoreFocus && entry.restoreFocus.isConnected) {
    const target = entry.restoreFocus;
    // 下一帧恢复焦点，等关闭方完成 DOM 更新
    setTimeout(() => {
      if (stack.length === 0 && target.isConnected) {
        try {
          target.focus({ preventScroll: true });
        } catch {
          /* noop */
        }
      }
    }, 0);
  }
}

export function isTopOverlay(id: symbol): boolean {
  return stack.length > 0 && stack[stack.length - 1].id === id;
}

export function overlayCount(): number {
  return stack.length;
}

export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'textarea:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  'video[controls]',
  'audio[controls]',
].join(',');

/** 获取容器内可聚焦元素（不依赖布局，兼容 jsdom）。 */
export function getFocusable(container: HTMLElement): HTMLElement[] {
  const nodes = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return nodes.filter((el) => {
    if (el.hasAttribute('disabled')) return false;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    if (el.closest('[hidden]')) return false;
    if (el.closest('[inert]')) return false;
    return true;
  });
}

/** 将焦点移入容器（优先 data-autofocus，其次首个可聚焦元素，其次容器本身）。 */
export function focusInto(container: HTMLElement | null): void {
  if (!container) return;
  const preferred = container.querySelector<HTMLElement>('[data-autofocus]');
  if (preferred && !preferred.hasAttribute('disabled')) {
    preferred.focus({ preventScroll: true });
    return;
  }
  const focusable = getFocusable(container);
  if (focusable.length > 0) {
    focusable[0].focus({ preventScroll: true });
    return;
  }
  if (!container.hasAttribute('tabindex')) container.setAttribute('tabindex', '-1');
  container.focus({ preventScroll: true });
}
