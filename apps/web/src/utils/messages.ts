import type { MessageView } from '@meet/shared';

/** 合并消息并按 id 升序去重（保留已有对象引用，避免列表抖动）。 */
export function mergeMessages(
  existing: readonly MessageView[],
  incoming: readonly MessageView[],
): MessageView[] {
  const map = new Map<number, MessageView>();
  for (const message of existing) map.set(message.id, message);
  for (const message of incoming) {
    if (!map.has(message.id)) map.set(message.id, message);
  }
  return [...map.values()].sort((a, b) => {
    if (a.id !== b.id) return a.id - b.id;
    return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
  });
}

/** 页面是否可见（隐藏时新消息保留未读，待恢复可见/进入会话时补调已读）。 */
export function isDocumentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden';
}

/** 会话列表最后一条消息的摘要文案：文本原文；图片为 [图片]。 */
export function textPreviewOfMessage(
  message: Pick<MessageView, 'type' | 'text' | 'imageUrl'>,
): string {
  return message.type === 'IMAGE' ? '[图片]' : (message.text ?? '');
}

/** 计算与某个 peer 的消息所属对端（用于 socket 事件）。 */
export function peerIdForMessage(message: MessageView, myId: number): number {
  return message.senderId === myId ? message.receiverId : message.senderId;
}
