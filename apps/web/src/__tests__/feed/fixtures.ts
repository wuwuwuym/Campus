import type {
  AchievementCardView,
  CommentView,
  PostView,
  QuotedPostView,
  UserSummary,
} from '@meet/shared';
import { ACHIEVEMENT_CARDS } from '@meet/shared';

/** 动态卡片与详情 / 评论测试共用的数据夹具（不依赖真实 API）。 */
export function makeUser(overrides: Partial<UserSummary> = {}): UserSummary {
  return {
    id: 2,
    nickname: '周予安',
    avatarUrl: null,
    school: { id: 2, name: '星屿大学' },
    mbti: 'INFP',
    ...overrides,
  };
}

export function makeQuoted(overrides: Partial<QuotedPostView> = {}): QuotedPostView {
  return {
    id: 100,
    author: makeUser({ id: 3, nickname: '陈一诺', school: { id: 1, name: '青禾大学' } }),
    content: '图书馆四楼靠窗的位置，今天日落很好看。',
    media: [],
    createdAt: new Date(Date.now() - 3600_000).toISOString(),
    ...overrides,
  };
}

export function makePost(overrides: Partial<PostView> = {}): PostView {
  return {
    id: 1,
    author: makeUser(),
    content: '今天在操场跑了五圈，风很舒服。',
    media: [],
    quoted: null,
    quotedUnavailable: false,
    repostOfId: null,
    createdAt: new Date(Date.now() - 10 * 60_000).toISOString(),
    likeCount: 3,
    commentCount: 2,
    repostCount: 0,
    likedByMe: false,
    followedByMe: false,
    isOwn: false,
    ...overrides,
  };
}

export function makeComment(overrides: Partial<CommentView> = {}): CommentView {
  return {
    id: 50,
    author: makeUser({ id: 5, nickname: '林小满', school: { id: 1, name: '青禾大学' } }),
    content: '好巧，我也常去操场！',
    createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    isOwn: false,
    canDelete: false,
    ...overrides,
  };
}

export function makeAchievementCards(
  unlockedKeys: string[] = ['first-meet', 'tacit-bubble'],
): AchievementCardView[] {
  return ACHIEVEMENT_CARDS.map((card) => {
    const unlocked = unlockedKeys.includes(card.key);
    return {
      key: card.key,
      threshold: card.threshold,
      title: card.title,
      subtitle: card.subtitle,
      description: card.description,
      accent: card.accent,
      unlocked,
      unlockedAt: unlocked ? '2026-12-20T10:00:00.000Z' : null,
      partners: unlocked
        ? [{ id: 3, nickname: '陈一诺', avatarUrl: null, pairKey: 'pair-1', unlockedAt: '2026-12-20T10:00:00.000Z' }]
        : [],
    };
  });
}
