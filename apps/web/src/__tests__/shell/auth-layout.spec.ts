import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import AuthLayout from '@/components/shell/AuthLayout.vue';

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/login', component: { template: '<div />' } },
    ],
  });
}

describe('AuthLayout：认证页可返回公开落地页', () => {
  it('品牌区提供返回首页链接（品牌 Logo 与「返回首页」均指向 /）', async () => {
    const router = makeRouter();
    await router.push('/login');
    await router.isReady();
    const wrapper = mount(AuthLayout, {
      props: { title: '登录', subtitle: '欢迎回来', mode: 'login' },
      global: { plugins: [router] },
    });
    const home = wrapper.find('.auth-brand__home');
    expect(home.exists()).toBe(true);
    expect(home.attributes('href')).toBe('/');
    expect(home.attributes('aria-label')).toBe('返回觅特meet首页');
    const back = wrapper.find('.auth-brand__back');
    expect(back.exists()).toBe(true);
    expect(back.attributes('href')).toBe('/');
    expect(back.text()).toContain('返回首页');
    wrapper.unmount();
  });
});
