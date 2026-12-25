import axios from 'axios';
import type { AxiosInstance, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';
import { ApiError, normalizeApiError } from './errors';
import type { ApiErrorDetails } from './errors';

declare module 'axios' {
  export interface AxiosRequestConfig<D = any> {
    /** 跳过全局 401 / 403 会话处理（登录、注册、auth/me 等预期失败的请求） */
    skipAuthHandling?: boolean;
  }
}

export interface ApiErrorHandlers {
  /** 任意需登录请求返回 401 UNAUTHENTICATED（或会话失效） */
  onUnauthorized?: (error: ApiError) => void;
  /** 403 ACCOUNT_DISABLED：提示并登出 */
  onAccountDisabled?: (error: ApiError) => void;
  /** 403 PROFILE_INCOMPLETE：回到资料引导 */
  onProfileIncomplete?: (error: ApiError) => void;
}

let errorHandlers: ApiErrorHandlers = {};

/** 由应用入口（services/bridge.ts）注册全局错误处理，避免 API 层依赖 router / stores。 */
export function registerApiErrorHandlers(next: ApiErrorHandlers): void {
  errorHandlers = { ...errorHandlers, ...next };
}

export function resetApiErrorHandlers(): void {
  errorHandlers = {};
}

export const API_BASE_URL = '/api';

/** 统一 Axios 实例：同源 Cookie、JSON、默认 20s 超时。 */
export const http: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 20000,
  headers: { Accept: 'application/json' },
});

function handleErrorForGlobal(error: unknown): ApiError {
  const apiError = normalizeApiError(error);
  const config = (error as { config?: InternalAxiosRequestConfig & { skipAuthHandling?: boolean } } | null)?.config;
  if (!config?.skipAuthHandling) {
    if (apiError.status === 401 && apiError.code === 'UNAUTHENTICATED') {
      errorHandlers.onUnauthorized?.(apiError);
    } else if (apiError.status === 403 && apiError.code === 'ACCOUNT_DISABLED') {
      errorHandlers.onAccountDisabled?.(apiError);
    } else if (apiError.status === 403 && apiError.code === 'PROFILE_INCOMPLETE') {
      errorHandlers.onProfileIncomplete?.(apiError);
    }
  }
  return apiError;
}

http.interceptors.response.use(
  (response) => response,
  (error: unknown) => Promise.reject(handleErrorForGlobal(error)),
);

/** 发起请求并返回响应体；所有错误统一为 ApiError。 */
export async function request<T>(config: AxiosRequestConfig): Promise<T> {
  try {
    const response = await http.request<T>(config);
    return response.data;
  } catch (error) {
    // 响应拦截器已把 Axios 错误归一化为 ApiError 并按 skipAuthHandling 处理过全局动作；
    // 这里必须原样抛出，否则二次处理会丢失 skipAuthHandling 标记并误触发 onUnauthorized。
    if (error instanceof ApiError) throw error;
    // 仅在请求配置阶段等非拦截器路径抛出的原始错误上兜底。
    throw handleErrorForGlobal(error);
  }
}

export { ApiError, normalizeApiError };
export type { ApiErrorDetails };
