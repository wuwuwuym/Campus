import type { Response } from 'express';

export const USER_COOKIE = 'meet_session';
export const ADMIN_COOKIE = 'meet_admin_session';
export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function baseOptions(secure: boolean): {
  httpOnly: boolean;
  sameSite: 'lax';
  path: string;
  secure: boolean;
} {
  return { httpOnly: true, sameSite: 'lax', path: '/', secure };
}

export function setSessionCookie(res: Response, name: string, token: string, secure: boolean): void {
  res.cookie(name, token, { ...baseOptions(secure), maxAge: SESSION_MAX_AGE_MS });
}

export function clearSessionCookie(res: Response, name: string, secure: boolean): void {
  res.clearCookie(name, baseOptions(secure));
}

/** 解析原始 Cookie 请求头（用于 Socket.IO 握手；不依赖 cookie-parser 中间件）。 */
export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) {
    return result;
  }
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) {
      continue;
    }
    const key = part.slice(0, index).trim();
    if (!key) {
      continue;
    }
    let value = part.slice(index + 1).trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.slice(1, -1);
    }
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}
