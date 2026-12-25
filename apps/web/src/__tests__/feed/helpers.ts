import { defineComponent } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import type { Pinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import type { Router } from 'vue-router';

/** 创建并激活独立 Pinia（每个测试一份，避免 store 串场）。 */
export function createTestPinia(): Pinia {
  const pinia = createPinia();
  setActivePinia(pinia);
  return pinia;
}

/** 内存路由：/feed、/me、/profile/:id、/messages/:peerId?、/friends（组件用空占位）。 */
export async function createFeedRouter(initial = '/feed'): Promise<Router> {
  const Stub = defineComponent({ name: 'RouteStub', template: '<div />' });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/feed', name: 'feed', component: Stub },
      { path: '/me', name: 'me', component: Stub },
      { path: '/profile/:id(\\d+)', name: 'profile', component: Stub },
      { path: '/messages/:peerId(\\d+)?', name: 'messages', component: Stub },
      { path: '/friends', name: 'friends', component: Stub },
    ],
  });
  await router.push(initial);
  await router.isReady();
  return router;
}

/** 清空 teleport 到 body 的弹层 / 挂载节点。 */
export function cleanupDom(): void {
  document.body.innerHTML = '';
}
