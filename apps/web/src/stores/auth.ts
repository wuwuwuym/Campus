import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type {
  GenderPreference,
  Identity,
  LoginInput,
  MeResponse,
  ProfileUpdateInput,
  ProfileView,
  RegisterInput,
  UserStats,
} from '@meet/shared';
import * as authApi from '@/api/auth';
import * as usersApi from '@/api/users';

const EMPTY_STATS: UserStats = { followingCount: 0, followerCount: 0, mutualCount: 0 };

function emptyStats(): UserStats {
  return { ...EMPTY_STATS };
}

/**
 * 用户会话与本人资料。
 * - 启动/守卫通过 ensureLoaded 调 GET /auth/me（401 视为访客）
 * - 登录/注册成功后拉取 /users/me 得到完整资料；失败时仍保留身份
 * - 资料提交与偏好切换返回 MeResponse，直接回填
 */
export const useAuthStore = defineStore('auth', () => {
  const user = ref<Identity | null>(null);
  const profile = ref<ProfileView | null>(null);
  const stats = ref<UserStats>(emptyStats());
  const loaded = ref(false);
  const loading = ref(false);
  let pending: Promise<void> | null = null;

  const isLoggedIn = computed(() => user.value !== null);
  /** 资料完善标记来自身份；profile 正常应同时存在。 */
  const onboardingCompleted = computed(() => user.value?.onboardingCompleted === true);
  const userId = computed(() => user.value?.id ?? null);

  function applyMe(res: MeResponse): void {
    user.value = res.user;
    profile.value = res.profile ?? null;
    stats.value = res.stats ? { ...res.stats } : emptyStats();
  }

  function resetLocal(): void {
    user.value = null;
    profile.value = null;
    stats.value = emptyStats();
    loaded.value = true;
    loading.value = false;
    pending = null;
  }

  async function loadOverviewSilently(): Promise<void> {
    try {
      applyMe(await usersApi.fetchMeOverview());
    } catch {
      // 资料获取失败不改变登录态；页面会对 profile 为空做兜底
    }
  }

  async function fetchMe(): Promise<void> {
    loading.value = true;
    try {
      const res = await authApi.fetchIdentity();
      user.value = res.user;
      if (res.user.onboardingCompleted) {
        await loadOverviewSilently();
      } else {
        profile.value = null;
        stats.value = emptyStats();
      }
    } catch {
      user.value = null;
      profile.value = null;
      stats.value = emptyStats();
    } finally {
      loaded.value = true;
      loading.value = false;
    }
  }

  /** 守卫调用：首次加载会话；并发调用共享同一个请求。 */
  function ensureLoaded(force = false): Promise<void> {
    if (loaded.value && !force) return Promise.resolve();
    if (pending) return pending;
    pending = fetchMe().finally(() => {
      pending = null;
    });
    return pending;
  }

  async function adoptAuthResponse(res: { user: Identity }): Promise<Identity> {
    user.value = res.user;
    loaded.value = true;
    profile.value = null;
    stats.value = emptyStats();
    if (res.user.onboardingCompleted) {
      await loadOverviewSilently();
    }
    return res.user;
  }

  async function login(input: LoginInput): Promise<Identity> {
    const res = await authApi.login(input);
    return adoptAuthResponse(res);
  }

  async function register(input: RegisterInput): Promise<Identity> {
    const res = await authApi.register(input);
    return adoptAuthResponse(res);
  }

  async function logout(): Promise<void> {
    try {
      await authApi.logout();
    } catch {
      // 会话已失效也视为登出成功
    }
    resetLocal();
  }

  /** 重新拉取本人资料与统计（例如关注变化后）。 */
  async function refreshOverview(): Promise<void> {
    if (!user.value) return;
    applyMe(await usersApi.fetchMeOverview());
  }

  /** 提交资料（首次完成引导或编辑）；返回最新 MeResponse 并回填。 */
  async function updateProfile(input: ProfileUpdateInput): Promise<MeResponse> {
    const res = await usersApi.updateMyProfile(input);
    applyMe(res);
    return res;
  }

  /** 切换期望认识的性别（即时保存）；返回最新 MeResponse 并回填。 */
  async function updatePreferences(preferredGender: GenderPreference): Promise<MeResponse> {
    const res = await usersApi.updateMyPreferences({ preferredGender });
    applyMe(res);
    return res;
  }

  return {
    user,
    profile,
    stats,
    loaded,
    loading,
    isLoggedIn,
    onboardingCompleted,
    userId,
    ensureLoaded,
    fetchMe,
    login,
    register,
    logout,
    resetLocal,
    refreshOverview,
    updateProfile,
    updatePreferences,
  };
});
