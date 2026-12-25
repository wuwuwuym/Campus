import { Inject, Injectable } from '@nestjs/common';
import type { ChatMessage, Prisma, Profile, School, User } from '@prisma/client';
import {
  buildPairKey,
  LIMITS,
  type ChatMessageType,
  type ConversationView,
  type ConversationsResponse,
  type MessageHistoryResponse,
  type MessageView,
  type SendMessageResponse,
  type UnreadCountResponse,
} from '@meet/shared';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import { CLOCK, type Clock } from '../../common/clock';
import type { RequestUser } from '../../common/auth-context';
import { ApiException, ErrorMessages, fieldError, validationError } from '../../common/errors';
import { parseLimit, parseOptionalInt } from '../../common/pagination';
import { isPrismaErrorCode } from '../../common/prisma-errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { toUserSummary } from '../../common/serializers';
import { isExistingUploadUrl } from '../../common/upload-url';
import { FollowsService } from '../follows/follows.service';
import { RealtimeService } from '../../common/realtime/realtime.service';
import type { SendMessageDto } from './dto/send-message.dto';

const PEER_AVAILABLE: Prisma.UserWhereInput = {
  status: 'ACTIVE',
  onboardingCompleted: true,
  profile: { isNot: null },
};

type PeerWithProfile = User & { profile: Profile; school: School };

function codePointLength(value: string): number {
  return Array.from(value).length;
}

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly follows: FollowsService,
    private readonly realtime: RealtimeService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private toMessageView(row: ChatMessage): MessageView {
    return {
      id: row.id,
      senderId: row.senderId,
      receiverId: row.receiverId,
      type: row.type as ChatMessageType,
      text: row.text ?? null,
      imageUrl: row.imageUrl ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async getAvailablePeer(peerId: number): Promise<PeerWithProfile> {
    const peer = await this.prisma.user.findUnique({
      where: { id: peerId },
      include: { profile: true, school: true },
    });
    if (!peer || peer.status !== 'ACTIVE' || !peer.onboardingCompleted || !peer.profile) {
      throw new ApiException(404, 'NOT_FOUND', '对方不存在或暂不可见');
    }
    return peer as PeerWithProfile;
  }

  /**
   * 可访问会话集合：互关且可用的好友（含空会话）+ 有消息历史的非互关可用用户（只读）。
   */
  private async loadAccessiblePeers(viewerId: number): Promise<{
    peerIds: number[];
    mutualSet: Set<number>;
    mutualSince: Map<number, string>;
    peers: Map<number, PeerWithProfile>;
  }> {
    const entries = await this.follows.getMutualFriendEntries(viewerId);
    const mutualSince = new Map<number, string>();
    const mutualSet = new Set<number>();
    for (const entry of entries) {
      mutualSet.add(entry.target.id);
      mutualSince.set(entry.target.id, entry.mutualSince);
    }
    const messagePeers = await this.prisma.chatMessage.findMany({
      where: { OR: [{ senderId: viewerId }, { receiverId: viewerId }] },
      select: { senderId: true, receiverId: true },
    });
    const otherIds = new Set<number>();
    for (const message of messagePeers) {
      const other = message.senderId === viewerId ? message.receiverId : message.senderId;
      if (other !== viewerId) {
        otherIds.add(other);
      }
    }
    const historyOnlyIds = Array.from(otherIds).filter((id) => !mutualSet.has(id));
    const peerIds = new Set<number>(mutualSet);
    if (historyOnlyIds.length > 0) {
      const available = await this.prisma.user.findMany({
        where: { id: { in: historyOnlyIds }, ...PEER_AVAILABLE },
        select: { id: true },
      });
      for (const user of available) {
        peerIds.add(user.id);
      }
    }
    const idList = Array.from(peerIds);
    const peers = new Map<number, PeerWithProfile>();
    if (idList.length > 0) {
      const rows = await this.prisma.user.findMany({
        where: { id: { in: idList }, ...PEER_AVAILABLE },
        include: { profile: true, school: true },
      });
      for (const row of rows) {
        peers.set(row.id, row as PeerWithProfile);
      }
    }
    return { peerIds: Array.from(peers.keys()), mutualSet, mutualSince, peers };
  }

  async getConversations(viewerId: number): Promise<ConversationsResponse> {
    const { peerIds, mutualSet, mutualSince, peers } = await this.loadAccessiblePeers(viewerId);
    if (peerIds.length === 0) {
      return { items: [], totalUnread: 0 };
    }
    const pairKeys = peerIds.map((peerId) => buildPairKey(viewerId, peerId));
    const [messageRows, readRows, unreadRows] = await Promise.all([
      this.prisma.chatMessage.findMany({
        where: { pairKey: { in: pairKeys } },
        orderBy: { id: 'desc' },
        select: { id: true, senderId: true, receiverId: true, pairKey: true, type: true, text: true, imageUrl: true, createdAt: true },
      }),
      this.prisma.chatReadState.findMany({ where: { userId: viewerId, peerId: { in: peerIds } } }),
      this.prisma.chatMessage.findMany({
        where: { receiverId: viewerId, senderId: { in: peerIds } },
        select: { id: true, senderId: true },
      }),
    ]);
    const lastByPair = new Map<string, ChatMessage>();
    for (const row of messageRows) {
      if (!lastByPair.has(row.pairKey)) {
        lastByPair.set(row.pairKey, row as ChatMessage);
      }
    }
    const readMap = new Map(readRows.map((row) => [row.peerId, row.lastReadMessageId]));
    const unreadByPeer = new Map<number, number>();
    for (const row of unreadRows) {
      if (row.id > (readMap.get(row.senderId) ?? 0)) {
        unreadByPeer.set(row.senderId, (unreadByPeer.get(row.senderId) ?? 0) + 1);
      }
    }
    const items: ConversationView[] = [];
    for (const peerId of peerIds) {
      const peer = peers.get(peerId);
      if (!peer) {
        continue;
      }
      const pairKey = buildPairKey(viewerId, peerId);
      const mutual = mutualSet.has(peerId);
      const since = mutual ? mutualSince.get(peerId) ?? null : null;
      const last = lastByPair.get(pairKey) ?? null;
      const lastMessage = last
        ? {
            id: last.id,
            senderId: last.senderId,
            type: last.type as ChatMessageType,
            textPreview: last.type === 'TEXT' ? last.text ?? '' : '[图片]',
            imageUrl: last.type === 'IMAGE' ? last.imageUrl ?? null : null,
            createdAt: last.createdAt.toISOString(),
          }
        : null;
      const lastActivityAt = last ? last.createdAt.toISOString() : since ?? new Date(0).toISOString();
      items.push({
        peer: toUserSummary(peer, peer.profile, peer.school),
        mutual,
        mutualSince: since,
        lastMessage,
        unreadCount: unreadByPeer.get(peerId) ?? 0,
        readOnly: !mutual,
        lastActivityAt,
      });
    }
    items.sort((a, b) => (a.lastActivityAt < b.lastActivityAt ? 1 : a.lastActivityAt > b.lastActivityAt ? -1 : 0));
    const totalUnread = items.reduce((sum, item) => sum + item.unreadCount, 0);
    return { items, totalUnread };
  }

  async getUnreadCount(viewerId: number): Promise<UnreadCountResponse> {
    const { peerIds } = await this.loadAccessiblePeers(viewerId);
    if (peerIds.length === 0) {
      return { unreadCount: 0 };
    }
    const [readRows, unreadRows] = await Promise.all([
      this.prisma.chatReadState.findMany({ where: { userId: viewerId, peerId: { in: peerIds } } }),
      this.prisma.chatMessage.findMany({
        where: { receiverId: viewerId, senderId: { in: peerIds } },
        select: { id: true, senderId: true },
      }),
    ]);
    const readMap = new Map(readRows.map((row) => [row.peerId, row.lastReadMessageId]));
    let unreadCount = 0;
    for (const row of unreadRows) {
      if (row.id > (readMap.get(row.senderId) ?? 0)) {
        unreadCount += 1;
      }
    }
    return { unreadCount };
  }

  async getMessages(
    viewerId: number,
    peerId: number,
    beforeRaw: unknown,
    limitRaw: unknown,
  ): Promise<MessageHistoryResponse> {
    const peer = await this.getAvailablePeer(peerId);
    const pairKey = buildPairKey(viewerId, peerId);
    const mutual = await this.follows.areMutual(viewerId, peerId);
    const hasHistory = (await this.prisma.chatMessage.count({ where: { pairKey } })) > 0;
    if (!mutual && !hasHistory) {
      throw new ApiException(403, 'NOT_MUTUAL', '你们还没有互相关注，暂时不能查看聊天');
    }
    const limit = parseLimit(limitRaw, LIMITS.chatMessagesDefaultLimit, LIMITS.chatMessagesMaxLimit);
    const before = parseOptionalInt(beforeRaw, 'before');
    if (before !== undefined && before < 1) {
      throw fieldError('before', '分页参数无效');
    }
    const rows = await this.prisma.chatMessage.findMany({
      where: { pairKey, ...(before !== undefined ? { id: { lt: before } } : {}) },
      orderBy: { id: 'desc' },
      take: limit + 1,
    });
    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit);
    const messages = pageRows
      .slice()
      .reverse()
      .map((row) => this.toMessageView(row));
    const oldest = messages[0];
    return {
      peer: toUserSummary(peer, peer.profile, peer.school),
      mutual,
      readOnly: !mutual,
      messages,
      hasMore,
      nextBefore: hasMore && oldest ? oldest.id : null,
    };
  }

  async sendMessage(viewer: RequestUser, peerId: number, dto: SendMessageDto): Promise<SendMessageResponse> {
    const peer = await this.getAvailablePeer(peerId);
    const mutual = await this.follows.areMutual(viewer.id, peerId);
    if (!mutual) {
      throw new ApiException(403, 'NOT_MUTUAL', '你们还没有互相关注，暂时不能发送消息');
    }
    let text: string | null = null;
    let imageUrl: string | null = null;
    if (dto.type === 'TEXT') {
      if (dto.imageUrl !== undefined && dto.imageUrl !== null) {
        throw validationError('文本消息不能附带图片', [{ field: 'imageUrl', message: '文本消息不能附带图片' }]);
      }
      if (typeof dto.text !== 'string') {
        throw fieldError('text', '请输入消息内容');
      }
      const trimmed = dto.text.trim();
      if (trimmed.length === 0) {
        throw fieldError('text', '消息内容不能为空');
      }
      if (codePointLength(trimmed) > LIMITS.chatTextMax) {
        throw fieldError('text', '消息最多 500 个字符');
      }
      text = trimmed;
    } else {
      if (dto.text !== undefined && dto.text !== null && dto.text !== '') {
        throw validationError('图片消息不能附带文字', [{ field: 'text', message: '图片消息不能附带文字' }]);
      }
      if (typeof dto.imageUrl !== 'string' || !isExistingUploadUrl(dto.imageUrl, 'chat-image', this.config.uploadDir)) {
        throw fieldError('imageUrl', '图片消息地址无效，请重新上传');
      }
      imageUrl = dto.imageUrl;
    }
    const created = await this.prisma.chatMessage.create({
      data: {
        senderId: viewer.id,
        receiverId: peer.id,
        pairKey: buildPairKey(viewer.id, peer.id),
        type: dto.type,
        text,
        imageUrl,
        createdAt: this.clock(),
      },
    });
    const message = this.toMessageView(created);
    this.realtime.emitToUsers([viewer.id, peer.id], 'chat:message', { message });
    return { message };
  }

  /**
   * 标记对某对端的已读：lastReadMessageId 取当前 pairKey 最大消息 id，只增不减（幂等）。
   * 返回当前用户全部可访问会话的聊天未读总数（与 GET /chat/unread-count 一致）。
   */
  async markRead(viewerId: number, peerId: number): Promise<UnreadCountResponse> {
    await this.getAvailablePeer(peerId);
    const pairKey = buildPairKey(viewerId, peerId);
    const mutual = await this.follows.areMutual(viewerId, peerId);
    const hasHistory = (await this.prisma.chatMessage.count({ where: { pairKey } })) > 0;
    if (!mutual && !hasHistory) {
      throw new ApiException(403, 'NOT_MUTUAL', '你们还没有互相关注，暂时不能查看聊天');
    }
    const aggregate = await this.prisma.chatMessage.aggregate({ where: { pairKey }, _max: { id: true } });
    const maxId = aggregate._max.id ?? 0;
    const existing = await this.prisma.chatReadState.findUnique({
      where: { userId_peerId: { userId: viewerId, peerId } },
    });
    if (!existing) {
      try {
        await this.prisma.chatReadState.create({
          data: { userId: viewerId, peerId, lastReadMessageId: maxId },
        });
      } catch (error) {
        if (!isPrismaErrorCode(error, 'P2002')) {
          throw error;
        }
        await this.prisma.chatReadState.update({
          where: { userId_peerId: { userId: viewerId, peerId } },
          data: { lastReadMessageId: maxId },
        });
      }
    } else if (maxId > existing.lastReadMessageId) {
      await this.prisma.chatReadState.update({
        where: { id: existing.id },
        data: { lastReadMessageId: maxId },
      });
    }
    return this.getUnreadCount(viewerId);
  }
}
