import type { AuthResponse, Identity, LoginInput, RegisterInput, School } from '@meet/shared';
import { request } from './client';

/** GET /api/schools —— 公开学校列表（兼容 { items } 与数组两种包装）。 */
export async function fetchSchools(): Promise<School[]> {
  const res = await request<School[] | { items: School[] }>({
    method: 'GET',
    url: '/schools',
    skipAuthHandling: true,
    timeout: 12000,
  });
  if (Array.isArray(res)) return res;
  return Array.isArray(res?.items) ? res.items : [];
}

/** POST /api/auth/register —— 注册成功即登录（201）。 */
export function register(input: RegisterInput): Promise<AuthResponse> {
  return request<AuthResponse>({
    method: 'POST',
    url: '/auth/register',
    data: input,
    skipAuthHandling: true,
  });
}

/** POST /api/auth/login —— 登录失败返回 401 INVALID_CREDENTIALS（由页面处理）。 */
export function login(input: LoginInput): Promise<AuthResponse> {
  return request<AuthResponse>({
    method: 'POST',
    url: '/auth/login',
    data: input,
    skipAuthHandling: true,
  });
}

/** POST /api/auth/logout —— 清除会话 Cookie（204）。 */
export function logout(): Promise<void> {
  return request<void>({
    method: 'POST',
    url: '/auth/logout',
    skipAuthHandling: true,
    timeout: 8000,
  });
}

/** GET /api/auth/me —— 当前身份（未登录 401 由守卫作为访客处理）。 */
export function fetchIdentity(): Promise<AuthResponse> {
  return request<AuthResponse>({
    method: 'GET',
    url: '/auth/me',
    skipAuthHandling: true,
    timeout: 12000,
  });
}

export type { Identity };
