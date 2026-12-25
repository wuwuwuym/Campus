import type {
  AchievementsResponse,
  CheckinFriendsResponse,
  CheckinPairView,
  CheckinPostResponse,
} from '@meet/shared';
import { request } from './client';

/** GET /api/checkins/friends —— 搭子打卡状态列表。 */
export function fetchCheckinFriends(): Promise<CheckinFriendsResponse> {
  return request<CheckinFriendsResponse>({ method: 'GET', url: '/checkins/friends' });
}

/** GET /api/checkins/pair/:peerId —— 与某位用户的打卡状态与进度（非互关也可读历史）。 */
export function fetchCheckinPair(peerId: number): Promise<CheckinPairView> {
  return request<CheckinPairView>({ method: 'GET', url: '/checkins/pair/' + peerId });
}

/** POST /api/checkins/:peerId —— 登记今日打卡（新登记 201；已登记幂等 200）。 */
export function registerCheckin(peerId: number): Promise<CheckinPostResponse> {
  return request<CheckinPostResponse>({
    method: 'POST',
    url: '/checkins/' + peerId,
  });
}

/** GET /api/achievements —— 成就墙 4 张卡与解锁伙伴。 */
export function fetchAchievementCards(): Promise<AchievementsResponse> {
  return request<AchievementsResponse>({ method: 'GET', url: '/achievements' });
}
