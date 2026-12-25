import type { FollowListResponse, Relationship } from '@meet/shared';
import { request } from './client';

/** POST /api/follows/:userId —— 关注（幂等）；返回最新关系。 */
export function followUser(userId: number): Promise<Relationship> {
  return request<Relationship>({
    method: 'POST',
    url: '/follows/' + userId,
  });
}

/** DELETE /api/follows/:userId —— 取关（幂等）；返回最新关系。 */
export function unfollowUser(userId: number): Promise<Relationship> {
  return request<Relationship>({
    method: 'DELETE',
    url: '/follows/' + userId,
  });
}

/** GET /api/follows/friends —— 互关搭子列表 { items: FollowListItem[] }。 */
export function fetchFriendList(): Promise<FollowListResponse> {
  return request<FollowListResponse>({ method: 'GET', url: '/follows/friends' });
}

/** GET /api/follows/following —— 我关注的人。 */
export function fetchFollowingList(): Promise<FollowListResponse> {
  return request<FollowListResponse>({ method: 'GET', url: '/follows/following' });
}

/** GET /api/follows/followers —— 关注我的人。 */
export function fetchFollowersList(): Promise<FollowListResponse> {
  return request<FollowListResponse>({ method: 'GET', url: '/follows/followers' });
}
