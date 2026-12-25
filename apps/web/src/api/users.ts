import type {
  MeResponse,
  PostListResponse,
  ProfileUpdateInput,
  PublicProfile,
  UpdatePreferencesInput,
} from '@meet/shared';
import { compactParams } from './params';
import { request } from './client';

/** GET /api/users/me —— 本人完整资料与统计（允许未完善；profile 可为 null）。 */
export function fetchMeOverview(): Promise<MeResponse> {
  return request<MeResponse>({
    method: 'GET',
    url: '/users/me',
    skipAuthHandling: true,
    timeout: 15000,
  });
}

/** PUT /api/users/me/profile —— 首次提交完成引导；返回 MeResponse。 */
export function updateMyProfile(input: ProfileUpdateInput): Promise<MeResponse> {
  return request<MeResponse>({
    method: 'PUT',
    url: '/users/me/profile',
    data: input,
  });
}

/** PATCH /api/users/me/preferences —— 即时保存性别偏好；返回 MeResponse。 */
export function updateMyPreferences(input: UpdatePreferencesInput): Promise<MeResponse> {
  return request<MeResponse>({
    method: 'PATCH',
    url: '/users/me/preferences',
    data: input,
  });
}

/** GET /api/users/:id —— 公开主页资料（含关系与统计）。 */
export function fetchPublicProfile(userId: number): Promise<PublicProfile> {
  return request<PublicProfile>({
    method: 'GET',
    url: '/users/' + userId,
  });
}

/** GET /api/users/:id/posts —— 该用户动态（cursor 分页，最新优先）。 */
export function fetchUserPosts(
  userId: number,
  params: { cursor?: string | null; limit?: number } = {},
): Promise<PostListResponse> {
  return request<PostListResponse>({
    method: 'GET',
    url: '/users/' + userId + '/posts',
    params: compactParams({ cursor: params.cursor ?? undefined, limit: params.limit }),
  });
}
