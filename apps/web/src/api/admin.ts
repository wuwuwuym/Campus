import type { AxiosRequestConfig } from 'axios';
import type {
  AdminAuthResponse,
  AdminLoginInput,
  AdminReportItem,
  AdminReportListResponse,
  AdminReportResolveInput,
  AdminSchool,
  AdminSchoolCreateInput,
  AdminStats,
  AdminUserItem,
  AdminUserListResponse,
  AdminUserStatusUpdateInput,
  AdminWhitelistCreateInput,
  AdminWhitelistImportInput,
  AdminWhitelistImportResult,
  AdminWhitelistItem,
  AdminWhitelistListResponse,
  DeleteResponse,
  UserStatus,
} from '@meet/shared';
import { compactParams } from './params';
import { http, request } from './client';
import { defaultMessageForCode, normalizeApiError } from './errors';

export type AdminReportFilter = 'PENDING' | 'RESOLVED' | 'ALL';
export type WhitelistUsageFilter = 'all' | 'unused' | 'used';

export interface WhitelistQuery {
  schoolId?: number | null;
  query?: string;
  usage?: WhitelistUsageFilter;
  page?: number;
  pageSize?: number;
}

export interface AdminUserQuery {
  query?: string;
  status?: UserStatus | 'ALL' | '';
  schoolId?: number | null;
  page?: number;
  pageSize?: number;
}

export interface AdminReportQuery {
  status?: AdminReportFilter;
  page?: number;
  pageSize?: number;
}

/** 管理端默认分页大小（后端默认 20、最大 100）。 */
export const ADMIN_PAGE_SIZE_DEFAULT = 20;
/** 举报卡片列表每页条数（卡片信息量大，比表格少一些更易读）。 */
export const ADMIN_REPORT_PAGE_SIZE = 10;

/**
 * 管理员认证接口（登录 / 登出 / 当前身份）专用请求：
 * - 管理员 Cookie（meet_admin_session）与用户会话完全独立，401 不应触发用户侧登出；
 * - 直接使用 http.request + normalizeApiError，跳过共享 request() 的二次全局错误处理，
 *   保证「普通用户访问 /admin」不会因管理员 401 而清掉用户会话；
 * - 管理业务接口（stats / schools / whitelist / users / reports）仍走 request()，
 *   会话失效时由全局 401 处理清空 admin 并回到 /admin/login。
 */
async function adminAuthRequest<T>(config: AxiosRequestConfig): Promise<T> {
  try {
    const response = await http.request<T>({ ...config, skipAuthHandling: true });
    return response.data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

/** POST /api/admin/auth/login —— 管理员登录（写独立 Cookie），失败 401 INVALID_CREDENTIALS / 429 RATE_LIMITED。 */
export function adminLogin(input: AdminLoginInput): Promise<AdminAuthResponse> {
  return adminAuthRequest<AdminAuthResponse>({
    method: 'POST',
    url: '/admin/auth/login',
    data: input,
    timeout: 15000,
  });
}

/** POST /api/admin/auth/logout —— 清除管理员 Cookie（204）。 */
export function adminLogout(): Promise<void> {
  return adminAuthRequest<void>({
    method: 'POST',
    url: '/admin/auth/logout',
    timeout: 8000,
  });
}

/** GET /api/admin/auth/me —— 当前管理员（未登录 401，由 admin store 视为未登录）。 */
export function fetchAdminMe(): Promise<AdminAuthResponse> {
  return adminAuthRequest<AdminAuthResponse>({
    method: 'GET',
    url: '/admin/auth/me',
    timeout: 12000,
  });
}

/** GET /api/admin/stats —— 概览统计。 */
export function fetchAdminStats(): Promise<AdminStats> {
  return request<AdminStats>({ method: 'GET', url: '/admin/stats' });
}

/** GET /api/admin/schools —— 学校列表与白名单统计 { items: AdminSchool[] }。 */
export function fetchAdminSchools(): Promise<{ items: AdminSchool[] }> {
  return request<{ items: AdminSchool[] }>({ method: 'GET', url: '/admin/schools' });
}

/** POST /api/admin/schools —— 新增学校。编码 / 名称重复 409 SCHOOL_DUPLICATE。 */
export function createAdminSchool(input: AdminSchoolCreateInput): Promise<AdminSchool> {
  return request<AdminSchool>({ method: 'POST', url: '/admin/schools', data: input });
}

/** GET /api/admin/whitelist —— 白名单分页与筛选（学号 / 备注关键字、学校、使用状态）。 */
export function fetchAdminWhitelist(query: WhitelistQuery = {}): Promise<AdminWhitelistListResponse> {
  return request<AdminWhitelistListResponse>({
    method: 'GET',
    url: '/admin/whitelist',
    params: compactParams({
      schoolId: query.schoolId ?? undefined,
      query: query.query?.trim() || undefined,
      usage: query.usage && query.usage !== 'all' ? query.usage : undefined,
      page: query.page,
      pageSize: query.pageSize,
    }),
  });
}

/** POST /api/admin/whitelist —— 单条新增白名单；重复 409 WHITELIST_DUPLICATE。 */
export function createAdminWhitelist(input: AdminWhitelistCreateInput): Promise<AdminWhitelistItem> {
  return request<AdminWhitelistItem>({ method: 'POST', url: '/admin/whitelist', data: input });
}

/** POST /api/admin/whitelist/import —— CSV 文本导入 { csv }，返回逐行导入结果。 */
export function importAdminWhitelist(input: AdminWhitelistImportInput): Promise<AdminWhitelistImportResult> {
  return request<AdminWhitelistImportResult>({
    method: 'POST',
    url: '/admin/whitelist/import',
    data: { csv: input.csv },
    timeout: 60000,
  });
}

/** DELETE /api/admin/whitelist/:id —— 删除未使用白名单；已使用 409 WHITELIST_IN_USE。 */
export function deleteAdminWhitelist(id: number): Promise<DeleteResponse> {
  return request<DeleteResponse>({ method: 'DELETE', url: '/admin/whitelist/' + id });
}

/** GET /api/admin/users —— 用户分页与搜索筛选（关键词匹配昵称 / 学号 / 学校名与编码）。 */
export function fetchAdminUsers(query: AdminUserQuery = {}): Promise<AdminUserListResponse> {
  return request<AdminUserListResponse>({
    method: 'GET',
    url: '/admin/users',
    params: compactParams({
      query: query.query?.trim() || undefined,
      status: query.status && query.status !== 'ALL' ? query.status : undefined,
      schoolId: query.schoolId ?? undefined,
      page: query.page,
      pageSize: query.pageSize,
    }),
  });
}

/** PATCH /api/admin/users/:id/status —— 禁用 / 启用用户；返回最新用户摘要（幂等）。 */
export function updateAdminUserStatus(
  id: number,
  input: AdminUserStatusUpdateInput,
): Promise<AdminUserItem> {
  return request<AdminUserItem>({
    method: 'PATCH',
    url: '/admin/users/' + id + '/status',
    data: input,
  });
}

/**
 * GET /api/admin/reports —— 举报分页（管理端默认 PENDING；ALL 查看全部）。
 * 未传 status 时显式请求 PENDING，与「待处理」默认页签保持一致。
 */
export function fetchAdminReports(query: AdminReportQuery = {}): Promise<AdminReportListResponse> {
  const status: AdminReportFilter = query.status ?? 'PENDING';
  return request<AdminReportListResponse>({
    method: 'GET',
    url: '/admin/reports',
    params: compactParams({
      status,
      page: query.page,
      pageSize: query.pageSize,
    }),
  });
}

/** POST /api/admin/reports/:id/resolve —— 处理举报（下架 / 驳回）；已处理 409 REPORT_ALREADY_HANDLED。 */
export function resolveAdminReport(
  id: number,
  input: AdminReportResolveInput,
): Promise<AdminReportItem> {
  return request<AdminReportItem>({
    method: 'POST',
    url: '/admin/reports/' + id + '/resolve',
    data: input,
  });
}

/**
 * 管理后台错误文案（统一「人话」，不暴露堆栈）：
 * - 登录凭据 / 限流 / 会话失效使用管理员专用文案（避免出现「学号」等用户侧措辞）；
 * - 其余优先使用服务端业务文案（如 SCHOOL_DUPLICATE 区分编码 / 名称），无有效文案时回退到错误码默认文案。
 */
const ADMIN_ERROR_TEXT: Record<string, string> = {
  INVALID_CREDENTIALS: '管理员账号或密码不正确，请再试一次',
  RATE_LIMITED: '尝试次数过多，请稍等片刻再试',
  UNAUTHENTICATED: '管理员登录已失效，请重新登录',
  FORBIDDEN: '当前管理员会话没有执行这项操作的权限',
  NETWORK_ERROR: '网络开小差了，请检查网络连接后重试',
  TIMEOUT: '请求超时了，请稍后再试',
  REPORT_ALREADY_HANDLED: '这条举报已经被处理过了，请刷新列表查看最新状态',
  WHITELIST_DUPLICATE: '该学号已在该校白名单中，无需重复添加',
  WHITELIST_IN_USE: '该学号已绑定用户，不能删除',
  REQUEST_CANCELLED: '请求已取消',
};

export function adminErrorText(error: unknown): string {
  let apiError;
  try {
    apiError = normalizeApiError(error);
  } catch {
    return defaultMessageForCode('UNKNOWN_ERROR');
  }
  const mapped = ADMIN_ERROR_TEXT[apiError.code];
  if (mapped) return mapped;
  const generic = defaultMessageForCode('UNKNOWN_ERROR');
  const message = (apiError.message ?? '').trim();
  if (message && message !== generic) return message;
  return defaultMessageForCode(apiError.code);
}
