import fs from 'node:fs';
import { Inject, Injectable } from '@nestjs/common';
import type { Comment, Post, PostMedia, Prisma, Profile, School, User } from '@prisma/client';
import {
  LIMITS,
  REPORT_TARGET_TYPES,
  type CommentView,
  type CommentsResponse,
  type CreateCommentInput,
  type CreatePostInput,
  type DeleteResponse,
  type LikeResponse,
  type MatchCriteria,
  type PostMediaType,
  type PostView,
  type QuotedPostView,
  type ReportInput,
  type ReportResponse,
  type ReportTargetType,
  type UploadPurpose,
} from '@meet/shared';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import { CLOCK, type Clock } from '../../common/clock';
import type { RequestUser } from '../../common/auth-context';
import { buildCursorWhere, decodeCursor, encodeCursor } from '../../common/cursor';
import { ApiException, ErrorMessages, fieldError, validationError } from '../../common/errors';
import { parseEnumQuery, parseLimit } from '../../common/pagination';
import { isPrismaErrorCode } from '../../common/prisma-errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { assertNoSensitive } from '../../common/sensitive-words';
import { parseJsonStringArray, toUserSummary } from '../../common/serializers';
import { mediaKindOfExt, parseUploadUrl, resolveUploadFile } from '../../common/upload-url';
import { FollowsService } from '../follows/follows.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { CreateCommentDto } from './dto/comment.dto';
import type { CreatePostDto } from './dto/create-post.dto';
import type { CreateReportDto } from './dto/report.dto';
import type { RepostDto } from './dto/repost.dto';

type AuthorWithProfile = User & { profile: Profile | null; school: School };
type PostWithAuthor = Post & { author: AuthorWithProfile };
type VisiblePost = Post & { author: User & { profile: Profile; school: School } };

const POST_AUTHOR_AVAILABLE: Prisma.UserWhereInput = {
  status: 'ACTIVE',
  onboardingCompleted: true,
  profile: { isNot: null },
};

const COMMENT_VISIBLE: Prisma.CommentWhereInput = {
  status: 'ACTIVE',
  author: { status: 'ACTIVE', profile: { isNot: null } },
};

function mediaInvalid(message: string): ApiException {
  return new ApiException(400, 'MEDIA_INVALID', message, { field: 'media' });
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

export interface ListPostsOptions {
  scope?: unknown;
  cursor?: unknown;
  limit?: unknown;
}

@Injectable()
export class PostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly follows: FollowsService,
    private readonly notifications: NotificationsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  // ---------- 读取与序列化 ----------

  private async findVisiblePost(id: number): Promise<VisiblePost | null> {
    const post = await this.prisma.post.findUnique({
      where: { id },
      include: { author: { include: { profile: true, school: true } } },
    });
    if (!post || post.status !== 'ACTIVE') {
      return null;
    }
    const author = post.author;
    if (author.status !== 'ACTIVE' || !author.onboardingCompleted || !author.profile) {
      return null;
    }
    return post as unknown as VisiblePost;
  }

  private assertMediaFiles(media: Array<{ type: PostMediaType; url: string }>): void {
    for (const item of media) {
      const parsed = parseUploadUrl(item.url);
      if (!parsed) {
        throw mediaInvalid('媒体地址不合法，请重新上传');
      }
      const expectedPurpose: UploadPurpose = item.type === 'IMAGE' ? 'post-image' : 'post-video';
      if (parsed.purpose !== expectedPurpose) {
        throw mediaInvalid('媒体类型与上传用途不匹配');
      }
      if (mediaKindOfExt(parsed.ext) !== item.type) {
        throw mediaInvalid('媒体类型与文件不匹配');
      }
      try {
        if (!fs.statSync(resolveUploadFile(this.config.uploadDir, parsed)).isFile()) {
          throw mediaInvalid('媒体文件不存在，请重新上传');
        }
      } catch (error) {
        if (error instanceof ApiException) {
          throw error;
        }
        throw mediaInvalid('媒体文件不存在，请重新上传');
      }
    }
  }

  private validatePostMedia(media: Array<{ type: PostMediaType; url: string }>): void {
    if (media.length === 0) {
      return;
    }
    const imageCount = media.filter((item) => item.type === 'IMAGE').length;
    const videoCount = media.filter((item) => item.type === 'VIDEO').length;
    if (imageCount > 0 && videoCount > 0) {
      throw mediaInvalid('图片和视频不能混用');
    }
    if (videoCount > 0 && (videoCount !== 1 || media.length !== 1)) {
      throw mediaInvalid('每条动态最多只能上传 1 条短视频');
    }
    if (imageCount > LIMITS.postImagesMax) {
      throw mediaInvalid('每条动态最多上传 9 张图片');
    }
    this.assertMediaFiles(media);
  }

  /** 批量构建 PostView：引用快照、计数、点赞 / 关注状态均实时推导。 */
  async buildPostViews(viewerId: number, posts: PostWithAuthor[]): Promise<PostView[]> {
    if (posts.length === 0) {
      return [];
    }
    const postIds = posts.map((post) => post.id);
    const quotedIds = Array.from(
      new Set(posts.map((post) => post.repostOfId).filter((id): id is number => typeof id === 'number')),
    );
    const followingSet = await this.follows.getFollowingIdSet(viewerId);
    const [mediaRows, likeRows, commentRows, repostRows, myLikeRows, quotedPosts] = await Promise.all([
      this.prisma.postMedia.findMany({
        where: { postId: { in: postIds } },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.postLike.findMany({
        where: { postId: { in: postIds }, user: { status: 'ACTIVE' } },
        select: { postId: true },
      }),
      this.prisma.comment.findMany({
        where: { postId: { in: postIds }, ...COMMENT_VISIBLE },
        select: { postId: true },
      }),
      this.prisma.post.findMany({
        where: { repostOfId: { in: postIds }, status: 'ACTIVE', author: { status: 'ACTIVE' } },
        select: { repostOfId: true },
      }),
      this.prisma.postLike.findMany({
        where: { postId: { in: postIds }, userId: viewerId },
        select: { postId: true },
      }),
      quotedIds.length > 0
        ? this.prisma.post.findMany({
            where: { id: { in: quotedIds } },
            include: {
              author: { include: { profile: true, school: true } },
              media: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] },
            },
          })
        : Promise.resolve([]),
    ]);

    const mediaByPost = new Map<number, Array<{ type: PostMediaType; url: string }>>();
    for (const row of mediaRows) {
      const list = mediaByPost.get(row.postId) ?? [];
      list.push({ type: row.type as PostMediaType, url: row.url });
      mediaByPost.set(row.postId, list);
    }
    const likeCounts = new Map<number, number>();
    for (const row of likeRows) {
      likeCounts.set(row.postId, (likeCounts.get(row.postId) ?? 0) + 1);
    }
    const commentCounts = new Map<number, number>();
    for (const row of commentRows) {
      commentCounts.set(row.postId, (commentCounts.get(row.postId) ?? 0) + 1);
    }
    const repostCounts = new Map<number, number>();
    for (const row of repostRows) {
      if (row.repostOfId !== null) {
        repostCounts.set(row.repostOfId, (repostCounts.get(row.repostOfId) ?? 0) + 1);
      }
    }
    const myLikes = new Set(myLikeRows.map((row) => row.postId));

    const quotedMap = new Map<number, QuotedPostView>();
    for (const quoted of quotedPosts) {
      const author = quoted.author;
      if (quoted.status !== 'ACTIVE' || author.status !== 'ACTIVE' || !author.onboardingCompleted || !author.profile) {
        continue;
      }
      quotedMap.set(quoted.id, {
        id: quoted.id,
        author: toUserSummary(author, author.profile, author.school),
        content: quoted.content,
        media: quoted.media.map((item) => ({ type: item.type as PostMediaType, url: item.url })),
        createdAt: quoted.createdAt.toISOString(),
      });
    }

    return posts.map((post) => {
      const author = post.author;
      const hasProfile = author.profile !== null;
      const quoted = post.repostOfId !== null ? quotedMap.get(post.repostOfId) ?? null : null;
      return {
        id: post.id,
        author: hasProfile
          ? toUserSummary(author, author.profile as Profile, author.school)
          : { id: author.id, nickname: '', avatarUrl: null, school: { id: author.school.id, name: author.school.name }, mbti: 'INFP' as PostView['author']['mbti'] },
        content: post.content,
        media: mediaByPost.get(post.id) ?? [],
        quoted,
        quotedUnavailable: post.repostOfId !== null && quoted === null,
        repostOfId: post.repostOfId ?? null,
        createdAt: post.createdAt.toISOString(),
        likeCount: likeCounts.get(post.id) ?? 0,
        commentCount: commentCounts.get(post.id) ?? 0,
        repostCount: repostCounts.get(post.id) ?? 0,
        likedByMe: myLikes.has(post.id),
        followedByMe: post.authorId !== viewerId && followingSet.has(post.authorId),
        isOwn: post.authorId === viewerId,
      };
    });
  }

  private async loadPostForView(id: number): Promise<PostView> {
    const post = await this.prisma.post.findUnique({
      where: { id },
      include: { author: { include: { profile: true, school: true } } },
    });
    if (!post) {
      throw new ApiException(404, 'NOT_FOUND', '动态不存在或已被删除');
    }
    const views = await this.buildPostViews(post.authorId, [post as unknown as PostWithAuthor]);
    return views[0];
  }

  // ---------- 信息流 / 详情 ----------

  async listFeed(viewer: RequestUser, options: ListPostsOptions): Promise<{ items: PostView[]; nextCursor: string | null }> {
    const scope = parseEnumQuery(options.scope, ['school', 'all'] as const, 'scope', 'school');
    const limit = parseLimit(options.limit, LIMITS.feedDefaultLimit, LIMITS.feedMaxLimit);
    const cursorRaw = options.cursor;
    if (cursorRaw !== undefined && cursorRaw !== '' && typeof cursorRaw !== 'string') {
      throw validationError('分页参数无效', [{ field: 'cursor', message: 'cursor 无效' }]);
    }
    const cursor = typeof cursorRaw === 'string' && cursorRaw.length > 0 ? decodeCursor(cursorRaw) : undefined;
    const authorWhere: Prisma.UserWhereInput = {
      ...POST_AUTHOR_AVAILABLE,
      ...(scope === 'school' ? { schoolId: viewer.schoolId } : {}),
    };
    const where: Prisma.PostWhereInput = {
      status: 'ACTIVE',
      author: authorWhere,
      ...(cursor ? buildCursorWhere(cursor) : {}),
    };
    const rows = await this.prisma.post.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: { author: { include: { profile: true, school: true } } },
    });
    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit).filter((row) => row.author.profile !== null);
    const items = await this.buildPostViews(viewer.id, pageRows as unknown as PostWithAuthor[]);
    const last = pageRows[pageRows.length - 1];
    return {
      items,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  async listUserPosts(viewerId: number, targetId: number, options: ListPostsOptions): Promise<{ items: PostView[]; nextCursor: string | null }> {
    const target = await this.prisma.user.findUnique({
      where: { id: targetId },
      include: { profile: true },
    });
    if (!target || target.status !== 'ACTIVE' || !target.onboardingCompleted || !target.profile) {
      throw new ApiException(404, 'NOT_FOUND', '该用户不存在或暂不可见');
    }
    const limit = parseLimit(options.limit, LIMITS.feedDefaultLimit, LIMITS.feedMaxLimit);
    const cursorRaw = options.cursor;
    if (cursorRaw !== undefined && cursorRaw !== '' && typeof cursorRaw !== 'string') {
      throw validationError('分页参数无效', [{ field: 'cursor', message: 'cursor 无效' }]);
    }
    const cursor = typeof cursorRaw === 'string' && cursorRaw.length > 0 ? decodeCursor(cursorRaw) : undefined;
    const where: Prisma.PostWhereInput = {
      status: 'ACTIVE',
      authorId: targetId,
      ...(cursor ? buildCursorWhere(cursor) : {}),
    };
    const rows = await this.prisma.post.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: { author: { include: { profile: true, school: true } } },
    });
    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit).filter((row) => row.author.profile !== null);
    const items = await this.buildPostViews(viewerId, pageRows as unknown as PostWithAuthor[]);
    const last = pageRows[pageRows.length - 1];
    return {
      items,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  async getPost(viewer: RequestUser, postId: number): Promise<PostView> {
    const visible = await this.findVisiblePost(postId);
    if (!visible) {
      throw new ApiException(404, 'NOT_FOUND', '动态不存在或已被删除');
    }
    const views = await this.buildPostViews(viewer.id, [visible as unknown as PostWithAuthor]);
    return views[0];
  }

  // ---------- 发布 / 引用转发 / 删除 ----------

  async createPost(viewer: RequestUser, dto: CreatePostDto): Promise<PostView> {
    const content = typeof dto.content === 'string' ? dto.content.trim() : '';
    if (codePointLength(content) > LIMITS.postContentMax) {
      throw fieldError('content', '动态正文最多 1000 个字符');
    }
    const rawMedia = Array.isArray(dto.media) ? dto.media : [];
    if (rawMedia.length > LIMITS.postImagesMax) {
      throw mediaInvalid('每条动态最多上传 9 张图片或 1 条短视频');
    }
    this.validatePostMedia(rawMedia.map((item) => ({ type: item.type, url: item.url })));
    if (content.length === 0 && rawMedia.length === 0) {
      throw validationError('写点什么，或添加图片 / 视频再发布吧', [
        { field: 'content', message: '正文与媒体不能同时为空' },
      ]);
    }
    if (content.length > 0) {
      assertNoSensitive(content, 'content');
    }
    const now = this.clock();
    const created = await this.prisma.post.create({
      data: {
        authorId: viewer.id,
        content,
        repostOfId: null,
        status: 'ACTIVE',
        createdAt: now,
        media: {
          create: rawMedia.map((item, index) => ({
            type: item.type,
            url: item.url,
            sortOrder: index,
            createdAt: now,
          })),
        },
      },
      include: { author: { include: { profile: true, school: true } } },
    });
    const views = await this.buildPostViews(viewer.id, [created as unknown as PostWithAuthor]);
    return views[0];
  }

  async repost(viewer: RequestUser, targetId: number, dto: RepostDto): Promise<PostView> {
    const target = await this.findVisiblePost(targetId);
    if (!target || target.repostOfId !== null) {
      throw new ApiException(404, 'NOT_FOUND', '原动态不存在或不可转发');
    }
    const rawMedia = dto.media;
    if (rawMedia !== undefined && rawMedia !== null) {
      if (!Array.isArray(rawMedia) || rawMedia.length > 0) {
        throw mediaInvalid('引用转发不能携带媒体');
      }
    }
    const content = typeof dto.content === 'string' ? dto.content.trim() : '';
    if (codePointLength(content) > LIMITS.repostContentMax) {
      throw fieldError('content', '转发语最多 300 个字符');
    }
    if (content.length > 0) {
      assertNoSensitive(content, 'content');
    }
    const now = this.clock();
    const created = await this.prisma.post.create({
      data: {
        authorId: viewer.id,
        content,
        repostOfId: target.id,
        status: 'ACTIVE',
        createdAt: now,
      },
      include: { author: { include: { profile: true, school: true } } },
    });
    if (target.authorId !== viewer.id) {
      await this.notifications.create({
        userId: target.authorId,
        type: 'REPOST',
        actorId: viewer.id,
        postId: created.id,
      });
    }
    const views = await this.buildPostViews(viewer.id, [created as unknown as PostWithAuthor]);
    return views[0];
  }

  async deletePost(viewer: RequestUser, postId: number): Promise<DeleteResponse> {
    const post = await this.prisma.post.findUnique({ where: { id: postId }, select: { id: true, authorId: true, status: true } });
    if (!post || post.status !== 'ACTIVE') {
      throw new ApiException(404, 'NOT_FOUND', '动态不存在或已被删除');
    }
    if (post.authorId !== viewer.id) {
      throw new ApiException(403, 'FORBIDDEN', '只能删除自己发布的动态');
    }
    await this.prisma.post.update({
      where: { id: post.id },
      data: { status: 'REMOVED', removedAt: this.clock() },
    });
    await this.notifications.clearPostUnread(post.id);
    return { removed: true };
  }

  // ---------- 点赞 ----------

  async like(viewer: RequestUser, postId: number): Promise<LikeResponse> {
    const post = await this.findVisiblePost(postId);
    if (!post) {
      throw new ApiException(404, 'NOT_FOUND', '动态不存在或已被删除');
    }
    let created = false;
    try {
      await this.prisma.postLike.create({
        data: { postId, userId: viewer.id, createdAt: this.clock() },
      });
      created = true;
    } catch (error) {
      if (!isPrismaErrorCode(error, 'P2002')) {
        throw error;
      }
    }
    if (created && post.authorId !== viewer.id) {
      await this.notifications.create({
        userId: post.authorId,
        type: 'LIKE',
        actorId: viewer.id,
        postId,
      });
    }
    const likeCount = await this.prisma.postLike.count({ where: { postId, user: { status: 'ACTIVE' } } });
    return { liked: true, likeCount };
  }

  async unlike(viewer: RequestUser, postId: number): Promise<LikeResponse> {
    const post = await this.findVisiblePost(postId);
    if (!post) {
      throw new ApiException(404, 'NOT_FOUND', '动态不存在或已被删除');
    }
    await this.prisma.postLike.deleteMany({ where: { postId, userId: viewer.id } });
    await this.notifications.clearLikeUnread(postId, viewer.id);
    const likeCount = await this.prisma.postLike.count({ where: { postId, user: { status: 'ACTIVE' } } });
    return { liked: false, likeCount };
  }

  // ---------- 评论 ----------

  private toCommentView(comment: Comment & { author: User & { profile: Profile | null; school: School } }, viewerId: number, postAuthorId: number): CommentView {
    const isOwn = comment.authorId === viewerId;
    return {
      id: comment.id,
      author: comment.author.profile
        ? toUserSummary(comment.author, comment.author.profile, comment.author.school)
        : {
            id: comment.author.id,
            nickname: '',
            avatarUrl: null,
            school: { id: comment.author.school.id, name: comment.author.school.name },
            mbti: 'INFP' as CommentView['author']['mbti'],
          },
      content: comment.content,
      createdAt: comment.createdAt.toISOString(),
      isOwn,
      canDelete: isOwn || postAuthorId === viewerId,
    };
  }

  async createComment(viewer: RequestUser, postId: number, dto: CreateCommentDto): Promise<CommentView> {
    const post = await this.findVisiblePost(postId);
    if (!post) {
      throw new ApiException(404, 'NOT_FOUND', '动态不存在或已被删除');
    }
    const content = typeof dto.content === 'string' ? dto.content.trim() : '';
    if (content.length === 0) {
      throw fieldError('content', '评论内容不能为空');
    }
    if (codePointLength(content) > LIMITS.commentMax) {
      throw fieldError('content', '评论最多 300 个字符');
    }
    assertNoSensitive(content, 'content');
    const comment = await this.prisma.comment.create({
      data: { postId, authorId: viewer.id, content, status: 'ACTIVE', createdAt: this.clock() },
      include: { author: { include: { profile: true, school: true } } },
    });
    if (post.authorId !== viewer.id) {
      await this.notifications.create({
        userId: post.authorId,
        type: 'COMMENT',
        actorId: viewer.id,
        postId,
        commentId: comment.id,
      });
    }
    return this.toCommentView(comment, viewer.id, post.authorId);
  }

  async listComments(viewer: RequestUser, postId: number, cursorRaw: unknown, limitRaw: unknown): Promise<CommentsResponse> {
    const post = await this.findVisiblePost(postId);
    if (!post) {
      throw new ApiException(404, 'NOT_FOUND', '动态不存在或已被删除');
    }
    const limit = parseLimit(limitRaw, LIMITS.commentsDefaultLimit, LIMITS.commentsMaxLimit);
    if (cursorRaw !== undefined && cursorRaw !== '' && typeof cursorRaw !== 'string') {
      throw validationError('分页参数无效', [{ field: 'cursor', message: 'cursor 无效' }]);
    }
    const cursor = typeof cursorRaw === 'string' && cursorRaw.length > 0 ? decodeCursor(cursorRaw) : undefined;
    const baseWhere: Prisma.CommentWhereInput = { postId, ...COMMENT_VISIBLE };
    const total = await this.prisma.comment.count({ where: baseWhere });
    const rows = await this.prisma.comment.findMany({
      where: { ...baseWhere, ...(cursor ? buildCursorWhere(cursor) : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: { author: { include: { profile: true, school: true } } },
    });
    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit);
    const items = pageRows.map((row) => this.toCommentView(row, viewer.id, post.authorId));
    const last = pageRows[pageRows.length - 1];
    return {
      items,
      total,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  async deleteComment(viewer: RequestUser, commentId: number): Promise<DeleteResponse> {
    const comment = await this.prisma.comment.findUnique({
      where: { id: commentId },
      include: { post: { select: { id: true, authorId: true, status: true } } },
    });
    if (!comment || comment.status !== 'ACTIVE' || !comment.post || comment.post.status !== 'ACTIVE') {
      throw new ApiException(404, 'NOT_FOUND', '评论不存在或已被删除');
    }
    if (comment.authorId !== viewer.id && comment.post.authorId !== viewer.id) {
      throw new ApiException(403, 'FORBIDDEN', '只能删除自己的评论或自己动态下的评论');
    }
    await this.prisma.comment.update({
      where: { id: comment.id },
      data: { status: 'REMOVED', removedAt: this.clock() },
    });
    await this.notifications.clearCommentUnread(comment.id);
    return { removed: true };
  }

  // ---------- 举报 ----------

  async createReport(viewer: RequestUser, dto: CreateReportDto): Promise<ReportResponse> {
    const targetType = dto.targetType as ReportTargetType;
    if (!(REPORT_TARGET_TYPES as readonly string[]).includes(targetType)) {
      throw fieldError('targetType', '举报对象类型不正确');
    }
    if (targetType === 'POST') {
      const post = await this.findVisiblePost(dto.targetId);
      if (!post) {
        throw new ApiException(404, 'NOT_FOUND', '被举报的内容不存在或暂不可见');
      }
    } else {
      const comment = await this.prisma.comment.findUnique({
        where: { id: dto.targetId },
        include: { author: { select: { status: true } } },
      });
      if (!comment || comment.status !== 'ACTIVE' || comment.author.status !== 'ACTIVE') {
        throw new ApiException(404, 'NOT_FOUND', '被举报的内容不存在或暂不可见');
      }
      const post = await this.findVisiblePost(comment.postId);
      if (!post) {
        throw new ApiException(404, 'NOT_FOUND', '被举报的内容不存在或暂不可见');
      }
    }
    let detail: string | null = null;
    if (typeof dto.detail === 'string') {
      const trimmed = dto.detail.trim();
      if (trimmed.length > 0) {
        if (codePointLength(trimmed) > LIMITS.reportDetailMax) {
          throw fieldError('detail', '补充说明最多 200 个字符');
        }
        detail = trimmed;
      }
    }
    const existing = await this.prisma.report.findUnique({
      where: { reporterId_targetType_targetId: { reporterId: viewer.id, targetType, targetId: dto.targetId } },
      select: { id: true },
    });
    if (existing) {
      throw new ApiException(409, 'REPORT_DUPLICATE', '你已经举报过这条内容了，管理员会尽快处理');
    }
    try {
      const created = await this.prisma.report.create({
        data: {
          reporterId: viewer.id,
          targetType,
          targetId: dto.targetId,
          reason: dto.reason,
          detail,
          status: 'PENDING',
          action: null,
          resolutionNote: null,
          handledByAdminId: null,
          handledAt: null,
          createdAt: this.clock(),
        },
        select: { id: true },
      });
      return { id: created.id };
    } catch (error) {
      if (isPrismaErrorCode(error, 'P2002')) {
        throw new ApiException(409, 'REPORT_DUPLICATE', '你已经举报过这条内容了，管理员会尽快处理');
      }
      throw error;
    }
  }
}

export type { MatchCriteria };
