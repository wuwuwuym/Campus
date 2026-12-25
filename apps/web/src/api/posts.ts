import type {
  CommentView,
  CommentsResponse,
  CreateCommentInput,
  CreatePostInput,
  DeleteResponse,
  LikeResponse,
  PostListResponse,
  PostView,
  RepostInput,
  ReportInput,
  ReportResponse,
} from '@meet/shared';
import { compactParams } from './params';
import { request } from './client';

export type FeedScope = 'school' | 'all';

export interface FeedQuery {
  scope?: FeedScope;
  cursor?: string | null;
  limit?: number;
}

/** GET /api/posts?scope=school|all&cursor=&limit= —— 信息流（默认同校圈，limit 默认 10 / 最大 20）。 */
export function fetchFeed(query: FeedQuery = {}): Promise<PostListResponse> {
  return request<PostListResponse>({
    method: 'GET',
    url: '/posts',
    params: compactParams({
      scope: query.scope,
      cursor: query.cursor ?? undefined,
      limit: query.limit,
    }),
  });
}

/** GET /api/posts/:id —— 动态详情。 */
export function fetchPost(postId: number): Promise<PostView> {
  return request<PostView>({ method: 'GET', url: '/posts/' + postId });
}

/** POST /api/posts —— 发布原创动态（文字 / 图片 1–9 / 视频 1），201。 */
export function createPost(input: CreatePostInput): Promise<PostView> {
  return request<PostView>({ method: 'POST', url: '/posts', data: input });
}

/** DELETE /api/posts/:id —— 作者软删除动态；返回 { removed: true }。 */
export function deletePost(postId: number): Promise<DeleteResponse> {
  return request<DeleteResponse>({ method: 'DELETE', url: '/posts/' + postId });
}

/** POST /api/posts/:id/repost —— 引用转发原创（content 0–300，无媒体），201。 */
export function repostPost(postId: number, input: RepostInput = {}): Promise<PostView> {
  return request<PostView>({
    method: 'POST',
    url: '/posts/' + postId + '/repost',
    data: { content: input.content ?? '' },
  });
}

/** POST /api/posts/:id/like —— 点赞（幂等）→ { liked, likeCount }。 */
export function likePost(postId: number): Promise<LikeResponse> {
  return request<LikeResponse>({ method: 'POST', url: '/posts/' + postId + '/like' });
}

/** DELETE /api/posts/:id/like —— 取消点赞（幂等）→ { liked, likeCount }。 */
export function unlikePost(postId: number): Promise<LikeResponse> {
  return request<LikeResponse>({ method: 'DELETE', url: '/posts/' + postId + '/like' });
}

/** GET /api/posts/:id/comments?cursor=&limit= —— 评论列表（最新优先）。 */
export function fetchComments(
  postId: number,
  query: { cursor?: string | null; limit?: number } = {},
): Promise<CommentsResponse> {
  return request<CommentsResponse>({
    method: 'GET',
    url: '/posts/' + postId + '/comments',
    params: compactParams({ cursor: query.cursor ?? undefined, limit: query.limit }),
  });
}

/** POST /api/posts/:id/comments —— 发表评论（1–300 字符），201。 */
export function createComment(postId: number, input: CreateCommentInput): Promise<CommentView> {
  return request<CommentView>({
    method: 'POST',
    url: '/posts/' + postId + '/comments',
    data: input,
  });
}

/** DELETE /api/comments/:id —— 评论作者或动态作者删除评论；返回 { removed: true }。 */
export function deleteComment(commentId: number): Promise<DeleteResponse> {
  return request<DeleteResponse>({ method: 'DELETE', url: '/comments/' + commentId });
}

/** POST /api/reports —— 举报动态或评论；返回 { id }。重复举报 409 REPORT_DUPLICATE。 */
export function createReport(input: ReportInput): Promise<ReportResponse> {
  return request<ReportResponse>({ method: 'POST', url: '/reports', data: input });
}
