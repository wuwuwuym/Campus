import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, onMounted } from 'vue';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { RouterView, createMemoryHistory, createRouter } from 'vue-router';
import * as adminApi from '@/api/admin';
import AdminLayout from '@/pages/admin/AdminLayout.vue';
import AdminLoginPage from '@/pages/admin/AdminLoginPage.vue';
import { useAdminFeedback } from '@/components/admin/useAdminFeedback';
import { useAdminStore } from '@/stores/admin';
import { useToastStore } from '@/stores/toast';
import { settle } from './helpers';

vi.mock('@/api/admin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/admin')>();
  return { ...actual, adminLogout: vi.fn(), adminLogin: vi.fn() };
});

const adminLogout = vi.mocked(adminApi.adminLogout);
const ADMIN = { id: 1, username: 'admin' };

const OverviewStub = defineComponent({
  name: 'OverviewStub',
  render: () => h('div', { 'data-testid': 'overview-stub' }, '概览内容占位'),
});

const Root = defineComponent({
  name: 'Root',
  render: () => h(RouterView),
});

async function mountLayout(childComponent: ReturnType<typeof defineComponent> = OverviewStub) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = useAdminStore();
  store.admin = ADMIN;
  store.checked = true;
  adminLogout.mockResolvedValue(undefined);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/admin/login', name: 'admin-login', component: AdminLoginPage },
      {
        path: '/admin',
        component: AdminLayout,
        children: [{ path: '', name: 'admin-overview', component: childComponent }],
      },
      { path: '/:pathMatch(.*)*', name: 'not-found', component: OverviewStub },
    ],
  });
  await router.push('/admin');
  await router.isReady();
  const wrapper = mount(Root, {
    global: {
      plugins: [pinia, router],
      stubs: { transition: false, 'transition-group': false },
    },
    attachTo: document.body,
  });
  await settle();
  return { wrapper, router, pinia };
}

describe('AdminLayout · 独立 Provider 栈 + AdminShell + router-view', () => {
  beforeEach(() => {
    adminLogout.mockReset();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('挂载 NConfigProvider/NMessageProvider 内的 AdminShell，并渲染子路由内容', async () => {
    const { wrapper } = await mountLayout();
    expect(wrapper.find('.admin-shell').exists()).toBe(true);
    expect(wrapper.find('.admin-shell__who-name').text()).toBe('admin');
    expect(wrapper.findAll('.admin-nav__link')).toHaveLength(4);
    expect(wrapper.find('[data-testid="overview-stub"]').exists()).toBe(true);
    expect(wrapper.find('.admin-shell__content [data-testid="overview-stub"]').text()).toBe('概览内容占位');
    // 不使用用户侧 AppShell
    expect(wrapper.find('.app-shell').exists()).toBe(false);
  });

  it('子路由页面可注入 NMessageProvider：反馈走 Naive message 而非降级 toast', async () => {
    const Probe = defineComponent({
      name: 'Probe',
      setup() {
        const feedback = useAdminFeedback();
        onMounted(() => feedback.success('页面操作成功探针'));
        return () => h('div', { 'data-testid': 'probe' }, 'probe');
      },
    });
    const { wrapper } = await mountLayout(Probe);
    await settle();
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain('页面操作成功探针');
    });
    // Naive message 渲染在 .n-message 中，且没有落入降级 toast store
    expect(document.querySelector('.n-message')?.textContent).toContain('页面操作成功探针');
    expect(useToastStore().items.some((item) => item.message.includes('页面操作成功探针'))).toBe(false);
    expect(wrapper.find('[data-testid="probe"]').exists()).toBe(true);
  });

  it('在 Provider 内退出登录：调用接口、清空 store、跳转 /admin/login', async () => {
    const { wrapper, router } = await mountLayout();
    await wrapper.find('[data-testid="admin-logout"]').trigger('click');
    await settle();
    expect(adminLogout).toHaveBeenCalledTimes(1);
    expect(useAdminStore().admin).toBeNull();
    expect(router.currentRoute.value.path).toBe('/admin/login');
    // 路由切换后 AdminShell 卸下，渲染管理登录页
    expect(wrapper.find('.admin-shell').exists()).toBe(false);
    expect(wrapper.find('.admin-login').exists()).toBe(true);
  });
});
