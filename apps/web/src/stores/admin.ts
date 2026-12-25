import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { AdminIdentity, AdminLoginInput } from '@meet/shared';
import * as adminApi from '@/api/admin';

/**
 * 管理员会话（独立 Cookie meet_admin_session，与用户会话互不通用）。
 * - ensureAdmin 供路由守卫校验会话（401 / 网络失败视为未登录，不触发用户侧登出）
 * - login / logout 维护管理员身份；logout 总是清空本地身份
 * - 列表 / 表单数据由各管理页自行持有；dataRevision 用于通知概览页数据已变化
 */
export const useAdminStore = defineStore('admin', () => {
  const admin = ref<AdminIdentity | null>(null);
  const checked = ref(false);
  const loading = ref(false);
  /** 管理数据变更版本：学校 / 白名单 / 用户 / 举报处理成功后自增，概览页监听刷新。 */
  const dataRevision = ref(0);
  let pending: Promise<boolean> | null = null;
  /** 会话代次：登出 / 重置后让在途的 ensureAdmin 结果失效，避免旧响应写回。 */
  let epoch = 0;

  const isAuthenticated = computed(() => admin.value !== null);
  const adminName = computed(() => admin.value?.username ?? '');

  async function ensureAdmin(force = false): Promise<boolean> {
    if (checked.value && !force) return admin.value !== null;
    if (pending) return pending;
    const myEpoch = epoch;
    pending = (async () => {
      loading.value = true;
      try {
        const res = await adminApi.fetchAdminMe();
        if (myEpoch !== epoch) return admin.value !== null;
        admin.value = res.admin;
        return true;
      } catch {
        // 401 UNAUTHENTICATED / 网络失败均视为未登录；管理员 Cookie 独立，不触碰用户会话
        if (myEpoch === epoch) admin.value = null;
        return false;
      } finally {
        if (myEpoch === epoch) {
          checked.value = true;
          loading.value = false;
          pending = null;
        }
      }
    })();
    return pending;
  }

  /** 管理员登录：成功后写入身份；失败抛出 ApiError（INVALID_CREDENTIALS / RATE_LIMITED 等）。 */
  async function login(input: AdminLoginInput): Promise<AdminIdentity> {
    loading.value = true;
    try {
      const res = await adminApi.adminLogin(input);
      epoch += 1;
      admin.value = res.admin;
      checked.value = true;
      pending = null;
      return res.admin;
    } finally {
      loading.value = false;
    }
  }

  /** 管理员登出：调用接口并清空本地身份（接口失败也视为登出成功）。 */
  async function logout(): Promise<void> {
    try {
      await adminApi.adminLogout();
    } catch {
      // 会话已失效也视为登出成功
    }
    resetLocal();
  }

  /** 清空本地管理员状态（401 / 登出 / 守卫跳转）；不触碰用户会话与其他 store。 */
  function resetLocal(): void {
    epoch += 1;
    admin.value = null;
    checked.value = true;
    loading.value = false;
    pending = null;
  }

  /** 标记管理数据已变更（概览页据此刷新统计与待处理列表）。 */
  function markDataChanged(): void {
    dataRevision.value += 1;
  }

  return {
    admin,
    checked,
    loading,
    dataRevision,
    isAuthenticated,
    adminName,
    ensureAdmin,
    login,
    logout,
    resetLocal,
    markDataChanged,
  };
});
