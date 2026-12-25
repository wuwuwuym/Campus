import { reactive, ref } from 'vue';
import { defineStore } from 'pinia';
import type {
  AchievementCardView,
  CheckinFriendView,
  CheckinPostResponse,
  FollowListItem,
  Relationship,
} from '@meet/shared';
import * as checkinsApi from '@/api/checkins';
import * as followsApi from '@/api/follows';
import { ApiError, normalizeApiError } from '@/api/errors';

export type SocialTabKey = 'friends' | 'following' | 'followers' | 'achievements';

function emptyFlags(): Record<SocialTabKey, boolean> {
  return { friends: false, following: false, followers: false, achievements: false };
}

/**
 * 搭子 / 关注 / 粉丝 / 成就墙数据源。
 * 提供互关关系的本地覆盖（供动态卡三态使用）：follow/unfollow 后写入，
 * 若搭子列表已加载则自动刷新。
 */
export const useSocialStore = defineStore('social', () => {
  const friends = ref<CheckinFriendView[]>([]);
  const following = ref<FollowListItem[]>([]);
  const followers = ref<FollowListItem[]>([]);
  const achievements = ref<AchievementCardView[]>([]);

  const loading = reactive<Record<SocialTabKey, boolean>>(emptyFlags());
  const loaded = reactive<Record<SocialTabKey, boolean>>(emptyFlags());
  const errors = reactive<Record<SocialTabKey, ApiError | null>>({
    friends: null,
    following: null,
    followers: null,
    achievements: null,
  });
  const seq: Record<SocialTabKey, number> = {
    friends: 0,
    following: 0,
    followers: 0,
    achievements: 0,
  };

  /** 互关覆盖：true 表示确认互关，false 表示确认非互关；未记录时回退搭子列表。 */
  const mutualOverrides = reactive(new Map<number, boolean>());
  const checkinPending = ref<number | null>(null);
  const followPending = ref<number | null>(null);

  function setRelationshipHint(userId: number, relationship: Relationship | null): void {
    if (relationship === null) {
      mutualOverrides.delete(userId);
    } else {
      mutualOverrides.set(userId, Boolean(relationship.isMutual));
    }
  }

  /** 是否与某位用户互关：优先本地覆盖，其次已加载的搭子列表。 */
  function isMutualWith(userId: number): boolean {
    const hint = mutualOverrides.get(userId);
    if (hint !== undefined) return hint;
    return friends.value.some((card) => card.user.id === userId);
  }

  async function loadFriends(options: { force?: boolean } = {}): Promise<void> {
    if (loading.friends) return;
    if (loaded.friends && !options.force) return;
    const run = ++seq.friends;
    loading.friends = true;
    errors.friends = null;
    try {
      const res = await checkinsApi.fetchCheckinFriends();
      if (run !== seq.friends) return;
      friends.value = res.items ?? [];
      loaded.friends = true;
    } catch (e) {
      if (run !== seq.friends) return;
      errors.friends = normalizeApiError(e);
    } finally {
      if (run === seq.friends) loading.friends = false;
    }
  }

  async function loadFollowing(options: { force?: boolean } = {}): Promise<void> {
    if (loading.following) return;
    if (loaded.following && !options.force) return;
    const run = ++seq.following;
    loading.following = true;
    errors.following = null;
    try {
      const res = await followsApi.fetchFollowingList();
      if (run !== seq.following) return;
      following.value = res.items ?? [];
      loaded.following = true;
    } catch (e) {
      if (run !== seq.following) return;
      errors.following = normalizeApiError(e);
    } finally {
      if (run === seq.following) loading.following = false;
    }
  }

  async function loadFollowers(options: { force?: boolean } = {}): Promise<void> {
    if (loading.followers) return;
    if (loaded.followers && !options.force) return;
    const run = ++seq.followers;
    loading.followers = true;
    errors.followers = null;
    try {
      const res = await followsApi.fetchFollowersList();
      if (run !== seq.followers) return;
      followers.value = res.items ?? [];
      loaded.followers = true;
    } catch (e) {
      if (run !== seq.followers) return;
      errors.followers = normalizeApiError(e);
    } finally {
      if (run === seq.followers) loading.followers = false;
    }
  }

  async function loadAchievements(options: { force?: boolean } = {}): Promise<void> {
    if (loading.achievements) return;
    if (loaded.achievements && !options.force) return;
    const run = ++seq.achievements;
    loading.achievements = true;
    errors.achievements = null;
    try {
      const res = await checkinsApi.fetchAchievementCards();
      if (run !== seq.achievements) return;
      achievements.value = res.cards ?? [];
      loaded.achievements = true;
    } catch (e) {
      if (run !== seq.achievements) return;
      errors.achievements = normalizeApiError(e);
    } finally {
      if (run === seq.achievements) loading.achievements = false;
    }
  }

  async function loadTab(tab: SocialTabKey, options: { force?: boolean } = {}): Promise<void> {
    switch (tab) {
      case 'friends':
        await loadFriends(options);
        break;
      case 'following':
        await loadFollowing(options);
        break;
      case 'followers':
        await loadFollowers(options);
        break;
      case 'achievements':
        await loadAchievements(options);
        break;
    }
  }

  /** 刷新所有已加载过的列表（忽略失败：各列表自行记录错误）。 */
  async function refreshLoaded(): Promise<void> {
    const tasks: Promise<void>[] = [];
    if (loaded.friends || loading.friends) tasks.push(loadFriends({ force: true }));
    if (loaded.following || loading.following) tasks.push(loadFollowing({ force: true }));
    if (loaded.followers || loading.followers) tasks.push(loadFollowers({ force: true }));
    if (loaded.achievements || loading.achievements) tasks.push(loadAchievements({ force: true }));
    if (tasks.length > 0) await Promise.all(tasks);
  }

  /** 关注用户（幂等）；成功后写入互关覆盖并刷新已加载列表。 */
  async function follow(userId: number): Promise<Relationship> {
    const relationship = await followsApi.followUser(userId);
    setRelationshipHint(userId, relationship);
    await refreshLoaded();
    return relationship;
  }

  /** 取关用户（幂等）；成功后写入互关覆盖并刷新已加载列表。 */
  async function unfollow(userId: number): Promise<Relationship> {
    const relationship = await followsApi.unfollowUser(userId);
    setRelationshipHint(userId, relationship);
    await refreshLoaded();
    return relationship;
  }

  /**
   * 登记今日打卡：成功后乐观更新搭子卡、刷新已加载的搭子 / 成就列表。
   * 解锁弹层由调用方依据 newlyUnlocked 触发。
   */
  async function checkin(peerId: number): Promise<CheckinPostResponse> {
    if (checkinPending.value === peerId) {
      throw new ApiError('REQUEST_CANCELLED', '打卡正在登记中，请稍候', 0);
    }
    checkinPending.value = peerId;
    try {
      const res = await checkinsApi.registerCheckin(peerId);
      if (res?.pair) {
        const card = friends.value.find((entry) => entry.user.id === peerId);
        if (card) {
          card.today = {
            bothMessagedToday: res.pair.bothMessagedToday,
            checkedInToday: res.pair.checkedInToday,
            checkedInBy: res.pair.checkedInBy,
          };
          card.totalCheckins = res.pair.totalCheckins;
          card.nextMilestone = res.pair.nextMilestone;
          card.unlockedMilestones = res.pair.unlockedMilestones;
        }
      }
      await refreshLoaded();
      return res;
    } finally {
      checkinPending.value = null;
    }
  }

  function resetLocal(): void {
    seq.friends += 1;
    seq.following += 1;
    seq.followers += 1;
    seq.achievements += 1;
    friends.value = [];
    following.value = [];
    followers.value = [];
    achievements.value = [];
    for (const key of ['friends', 'following', 'followers', 'achievements'] as const) {
      loading[key] = false;
      loaded[key] = false;
      errors[key] = null;
    }
    mutualOverrides.clear();
    checkinPending.value = null;
    followPending.value = null;
  }

  return {
    friends,
    following,
    followers,
    achievements,
    loading,
    loaded,
    errors,
    checkinPending,
    followPending,
    mutualOverrides,
    setRelationshipHint,
    isMutualWith,
    loadFriends,
    loadFollowing,
    loadFollowers,
    loadAchievements,
    loadTab,
    refreshLoaded,
    follow,
    unfollow,
    checkin,
    resetLocal,
  };
});
