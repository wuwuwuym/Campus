import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import { installAppBridge } from './services/bridge';
import { useToastStore } from './stores/toast';

import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/motion.css';
import './styles/shell.css';
import './styles/auth.css';
import './styles/match.css';
import './styles/feed.css';
import './styles/chat.css';
import './styles/friends.css';
import './styles/profile.css';
import './styles/notifications.css';
import './styles/landing.css';
import './styles/admin.css';

const app = createApp(App);
const pinia = createPinia();
app.use(pinia);

// 全局错误兜底：不向用户暴露堆栈，只给可继续操作的轻提示
app.config.errorHandler = (error) => {
  console.error('[meet] unexpected error:', error);
  try {
    useToastStore().error('页面出了点小状况，请刷新或稍后再试');
  } catch {
    // 忽略 toast 自身异常
  }
};

installAppBridge(router);
app.use(router);
app.mount('#app');
