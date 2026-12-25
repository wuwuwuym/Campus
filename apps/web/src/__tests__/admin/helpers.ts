import { h, nextTick } from 'vue';
import type { Component } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import type { Pinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import type { Router } from 'vue-router';
import type {
  AdminReportItem,
  AdminReportTargetSnapshot,
  AdminSchool,
  AdminStats,
  AdminUserItem,
  AdminWhitelistItem,
} from '@meet/shared';
import { useAdminStore } from '@/stores/admin';

/** 管理后台测试公共工具：内存路由、Pinia、DOM 事件与固定夹具（不依赖真实 API / 后端）。 */

export const schoolQh: AdminSchool = {
  id: 1,
  code: 'QH',
  name: '青禾大学',
  whitelistCount: 10,
  usedCount: 6,
  createdAt: '2026-09-01T00:00:00.000Z',
};

export const schoolLj: AdminSchool = {
  id: 2,
  code: 'LJ',
  name: '临江大学',
  whitelistCount: 8,
  usedCount: 4,
  createdAt: '2026-09-01T00:00:00.000Z',
};

export const schoolsFixture: AdminSchool[] = [schoolQh, schoolLj];

export function makeStats(overrides: Partial<AdminStats> = {}): AdminStats {
  return {
    users: { total: 32, active: 28, disabled: 4, onboarded: 30 },
    schools: 4,
    whitelist: { total: 44, used: 32, unused: 12 },
    posts: { total: 19, active: 15, removed: 4 },
    comments: { total: 40, active: 36, removed: 4 },
    reports: { pending: 2, resolved: 3 },
    matches: 57,
    checkins: 18,
    achievements: 6,
    ...overrides,
  };
}

export function makeWhitelistItem(
  overrides: Partial<AdminWhitelistItem> & { id: number },
): AdminWhitelistItem {
  return {
    school: schoolQh,
    studentNo: '20239901',
    note: null,
    used: false,
    usedBy: null,
    createdAt: '2026-12-20T04:00:00.000Z',
    ...overrides,
  };
}

export function makeUser(overrides: Partial<AdminUserItem> = {}): AdminUserItem {
  return {
    id: 1,
    nickname: '林小满',
    avatarUrl: null,
    school: schoolQh,
    studentNo: '20230101',
    gender: 'FEMALE',
    mbti: 'INFP',
    status: 'ACTIVE',
    onboardingCompleted: true,
    createdAt: '2026-09-01T02:00:00.000Z',
    ...overrides,
  };
}

export function makeTarget(
  overrides: Partial<AdminReportTargetSnapshot> = {},
): AdminReportTargetSnapshot {
  return {
    kind: 'POST',
    id: 501,
    postId: 501,
    content: '周末一起去图书馆复习吗？顺便喝杯咖啡。',
    author: { id: 7, nickname: '陈一诺' },
    status: 'ACTIVE',
    postStatus: 'ACTIVE',
    mediaCount: 2,
    ...overrides,
  };
}

export function makeReport(overrides: Partial<AdminReportItem> = {}): AdminReportItem {
  return {
    id: 11,
    reporter: { id: 1, nickname: '林小满' },
    targetType: 'POST',
    targetId: 501,
    reason: 'SPAM',
    detail: null,
    status: 'PENDING',
    action: null,
    resolutionNote: null,
    handledByAdminId: null,
    handledAt: null,
    createdAt: '2026-12-24T10:30:00.000Z',
    target: makeTarget(),
    ...overrides,
  };
}

/** 管理后台相关路由的内存版（页面内的 RouterLink / useRouter / useRoute 均可用）。 */
export function createAdminTestRouter(initialPath = '/admin'): Router {
  const Stub = { name: 'Stub', render: () => h('div', { class: 'route-stub' }) };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'root', component: Stub },
      { path: '/login', name: 'login', component: Stub },
      { path: '/admin/login', name: 'admin-login', component: Stub },
      { path: '/admin', name: 'admin-overview', component: Stub },
      { path: '/admin/schools', name: 'admin-schools', component: Stub },
      { path: '/admin/users', name: 'admin-users', component: Stub },
      { path: '/admin/reports', name: 'admin-reports', component: Stub },
      { path: '/:pathMatch(.*)*', name: 'not-found', component: Stub },
    ],
  });
  void router.push(initialPath);
  return router;
}

export interface MountAdminOptions {
  path?: string;
  query?: Record<string, string>;
  pinia?: Pinia;
  /** 预设已登录管理员（用于登录页已登录跳转 / Shell 等场景） */
  admin?: { id: number; username: string } | null;
}

export interface MountedAdminPage {
  wrapper: ReturnType<typeof mount>;
  router: Router;
  pinia: Pinia;
}

/** 以真实 Pinia + 内存路由挂载管理页面；不自动安装 Naive providers（消息降级到 toast store）。 */
export async function mountAdminPage(
  component: Component,
  options: MountAdminOptions = {},
): Promise<MountedAdminPage> {
  const pinia = options.pinia ?? createPinia();
  setActivePinia(pinia);
  if (options.admin) {
    const adminStore = useAdminStore();
    adminStore.admin = options.admin;
    adminStore.checked = true;
  }
  const router = createAdminTestRouter();
  const targetPath = options.path ?? '/admin';
  await router.push(options.query ? { path: targetPath, query: options.query } : targetPath);
  await router.isReady();
  const wrapper = mount(component, {
    global: {
      plugins: [pinia, router],
      // VTU 默认 stub Transition，会把 NModal 内容包进 <transition-stub>，
      // 导致 Naive 的 FocusTrap 找不到主元素而把焦点放到哨兵上（真实浏览器无此问题）。
      stubs: { transition: false, 'transition-group': false },
    },
    attachTo: document.body,
  });
  return { wrapper, router, pinia };
}

/** 等待异步请求与 DOM 更新全部落地。 */
export async function settle(): Promise<void> {
  await flushPromises();
  await nextTick();
  await flushPromises();
  await nextTick();
}

export function el(selector: string, root: ParentNode = document): HTMLElement {
  const found = root.querySelector<HTMLElement>(selector);
  if (!found) throw new Error('Element not found: ' + selector);
  return found;
}

export function testId(id: string, root: ParentNode = document): HTMLElement {
  return el(`[data-testid="${id}"]`, root);
}

export function modalPanel(): HTMLElement {
  return el('.admin-modal__panel');
}

export function confirmPanel(): HTMLElement {
  return el('.confirm');
}

export function buttonsIn(root: ParentNode): HTMLButtonElement[] {
  return Array.from(root.querySelectorAll<HTMLButtonElement>('button'));
}

export function findButtonByText(text: string, root: ParentNode = document): HTMLButtonElement {
  const normalized = text.replace(/\s+/g, '');
  const found = buttonsIn(root).find((btn) =>
    (btn.textContent ?? '').replace(/\s+/g, '').includes(normalized),
  );
  if (!found) throw new Error('Button not found: ' + text);
  return found;
}

export function click(elToClick: Element): void {
  elToClick.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

/** 直接触发 form 的 submit（happy-dom/jsdom 下比依赖 submit 按钮激活更稳）。 */
export async function submitForm(form: Element | null): Promise<void> {
  if (!form) throw new Error('Form not found');
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await settle();
}

/** 给原生 input / textarea 赋值并触发 input 事件（适用于 :value + @input 与 v-model）。 */
export async function typeInto(
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string,
): Promise<void> {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
}

/** 给原生 select 赋值并触发 change 事件。 */
export async function selectOption(select: HTMLSelectElement, value: string): Promise<void> {
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await nextTick();
}
