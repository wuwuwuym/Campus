import { onBeforeUnmount, onMounted, ref } from 'vue';
import type { Ref } from 'vue';

/**
 * 响应 prefers-reduced-motion: reduce 的响应式布尔值。
 * 无 matchMedia 的环境（SSR / 部分测试）默认 false；变更监听在卸载时清理。
 */
export function useReducedMotion(): Ref<boolean> {
  const reduced = ref(false);
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return reduced;
  }
  let mql: MediaQueryList | null = null;
  const update = (event?: MediaQueryListEvent) => {
    reduced.value = event ? event.matches : Boolean(mql?.matches);
  };
  const handler = (event: MediaQueryListEvent) => update(event);
  try {
    mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    update();
  } catch {
    mql = null;
  }
  onMounted(() => {
    if (!mql) return;
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handler);
    } else if (typeof mql.addListener === 'function') {
      mql.addListener(handler);
    }
  });
  onBeforeUnmount(() => {
    if (!mql) return;
    if (typeof mql.removeEventListener === 'function') {
      mql.removeEventListener('change', handler);
    } else if (typeof mql.removeListener === 'function') {
      mql.removeListener(handler);
    }
  });
  return reduced;
}
