<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { HeartHandshake, Sparkles } from 'lucide-vue-next';
import PageHeader from '@/components/common/PageHeader.vue';
import MeetButton from '@/components/common/MeetButton.vue';
import EmptyArt from '@/components/brand/EmptyArt.vue';
import ConversationList from '@/components/chat/ConversationList.vue';
import ChatWindow from '@/components/chat/ChatWindow.vue';
import { useAuthStore } from '@/stores/auth';
import { useChatStore } from '@/stores/chat';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const chat = useChatStore();

const peerId = computed<number | null>(() => {
  const raw = route.params.peerId;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === undefined || value === null || value === '') return null;
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
});

const myId = computed(() => auth.user?.id ?? null);
const subtitle = computed(() =>
  chat.totalUnread > 0
    ? '有 ' + chat.totalUnread + ' 条未读消息在等你；互关后可聊天、登记每日打卡'
    : '只与互关搭子可聊；取消关注后历史消息变为只读',
);

async function selectPeer(id: number): Promise<void> {
  if (id === peerId.value) return;
  await router.push('/messages/' + id);
}

function goFriends(): void {
  void router.push('/friends');
}

function goMatch(): void {
  void router.push('/match');
}

function retryConversations(): void {
  void chat.fetchConversations();
}

onMounted(() => {
  void chat.ensureConversations();
});
</script>

<template>
  <div class="page messages-page">
    <PageHeader title="消息" eyebrow="私聊 · 只与互关搭子可聊" :subtitle="subtitle">
      <template #actions>
        <MeetButton variant="outline" size="sm" @click="goFriends">
          <HeartHandshake :size="15" aria-hidden="true" /> 搭子与成就
        </MeetButton>
      </template>
    </PageHeader>

    <div class="messages-layout">
      <ConversationList
        :conversations="chat.conversations"
        :active-peer-id="peerId"
        :my-id="myId"
        :loading="chat.conversationsLoading"
        :loaded="chat.conversationsLoaded"
        :error="chat.conversationsError"
        :total-unread="chat.totalUnread"
        @select="selectPeer"
        @retry="retryConversations"
        @go-friends="goFriends"
      />

      <div class="messages-right">
        <ChatWindow v-if="peerId !== null" :peer-id="peerId" />

        <section v-else class="card chat-guide" aria-label="聊天引导">
          <EmptyArt variant="chat" :width="160" />
          <p class="chat-guide__title">选一位搭子，开始聊天吧</p>
          <p class="chat-guide__desc">
            互相关注的同学会出现在左侧会话列表里；还没有搭子的话，去扭蛋或搭子页认识新朋友。
          </p>
          <div class="chat-guide__actions">
            <MeetButton variant="primary" @click="goFriends">
              <HeartHandshake :size="15" aria-hidden="true" /> 去搭子页
            </MeetButton>
            <MeetButton variant="outline" @click="goMatch">
              <Sparkles :size="15" aria-hidden="true" /> 去缘分扭蛋
            </MeetButton>
          </div>
          <p class="chat-guide__note">
            想认识新朋友？先扭一颗缘分蛋，再关注合拍的同学，互关后就能开聊啦。
          </p>
        </section>
      </div>
    </div>
  </div>
</template>
