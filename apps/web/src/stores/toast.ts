import { ref } from 'vue';
import { defineStore } from 'pinia';

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

const DEFAULT_DURATION = 3400;

/** 轻提示（非阻塞）：固定右上角堆叠，自动消失，可手动关闭。 */
export const useToastStore = defineStore('toast', () => {
  const items = ref<ToastItem[]>([]);
  let seq = 0;
  const timers = new Map<number, ReturnType<typeof setTimeout>>();

  function dismiss(id: number): void {
    items.value = items.value.filter((item) => item.id !== id);
    const timer = timers.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.delete(id);
    }
  }

  function push(kind: ToastKind, message: string, duration = DEFAULT_DURATION): number {
    const text = (message ?? '').trim() || '操作已完成';
    // 相同文案短时间内去重，避免重复提示刷屏
    const existing = items.value.find((item) => item.kind === kind && item.message === text);
    if (existing) return existing.id;
    const id = ++seq;
    items.value = [...items.value, { id, kind, message: text }];
    if (duration > 0) {
      timers.set(
        id,
        setTimeout(() => dismiss(id), duration),
      );
    }
    return id;
  }

  function success(message: string, duration?: number): number {
    return push('success', message, duration);
  }

  function error(message: string, duration?: number): number {
    return push('error', message, duration);
  }

  function info(message: string, duration?: number): number {
    return push('info', message, duration);
  }

  function clearAll(): void {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    items.value = [];
  }

  return { items, push, dismiss, success, error, info, clearAll };
});
