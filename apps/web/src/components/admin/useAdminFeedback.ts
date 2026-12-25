import { useMessage } from 'naive-ui';
import { useToastStore } from '@/stores/toast';

type MessageApi = ReturnType<typeof useMessage>;

export interface AdminFeedback {
  success: (text: string) => void;
  error: (text: string) => void;
  info: (text: string) => void;
  warning: (text: string) => void;
}

/**
 * 管理后台操作反馈：
 * - 在 AdminLayout 的 n-message-provider 内优先使用 Naive UI message（品牌主题）；
 * - 在单测 / 无 provider 的独立挂载场景自动降级到全局 toast store（同样可见且可断言）。
 * 必须在组件 setup 中调用。
 */
export function useAdminFeedback(): AdminFeedback {
  let message: MessageApi | null = null;
  try {
    message = useMessage();
  } catch {
    message = null;
  }
  const toast = useToastStore();
  return {
    success(text: string): void {
      if (message) message.success(text);
      else toast.success(text);
    },
    error(text: string): void {
      if (message) message.error(text);
      else toast.error(text);
    },
    info(text: string): void {
      if (message) message.info(text);
      else toast.info(text);
    },
    warning(text: string): void {
      if (message) message.warning(text);
      else toast.info(text);
    },
  };
}
