import path from 'node:path';
import dotenv from 'dotenv';

/**
 * 运行时配置。所有路径均解析为绝对路径，避免依赖进程工作目录。
 * apps/api/.env 由 dotenv 在每次 loadConfig 时加载（不覆盖已存在的 process.env，
 * 便于测试用环境变量覆盖 DATABASE_URL / UPLOAD_DIR）。
 */
export interface AppConfig {
  port: number;
  apiDir: string;
  dataDir: string;
  databaseUrl: string;
  databaseFile: string;
  uploadDir: string;
  webDistDir: string;
  timezone: string;
  cookieSecure: boolean;
  jwtSecret: string;
  adminJwtSecret: string;
  throttleDefaultLimit: number;
  nodeEnv: string;
}

export const APP_CONFIG = 'APP_CONFIG';

function apiDirectory(): string {
  // src/config/config.ts -> apps/api；dist/config/config.js -> apps/api
  return path.resolve(__dirname, '..', '..');
}

function resolveFromApiDir(apiDir: string, value: string): string {
  return path.isAbsolute(value) ? path.resolve(value) : path.resolve(apiDir, value);
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) {
    return fallback;
  }
  const value = Number.parseInt(raw, 10);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export function loadConfig(): AppConfig {
  const apiDir = apiDirectory();
  // .env 位于 apps/api/.env；测试中已设置的 process.env 优先。
  dotenv.config({ path: path.join(apiDir, '.env') });
  const env = process.env;

  const dataDir = path.resolve(apiDir, '..', '..', 'data');
  const rawDatabaseUrl = env.DATABASE_URL && env.DATABASE_URL.trim().length > 0
    ? env.DATABASE_URL.trim()
    : 'file:../../../data/meet.db';
  const withoutScheme = rawDatabaseUrl.startsWith('file:')
    ? rawDatabaseUrl.slice('file:'.length)
    : rawDatabaseUrl;
  let databaseFile: string;
  if (path.isAbsolute(withoutScheme) || /^[A-Za-z]:[\\/]/.test(withoutScheme)) {
    databaseFile = path.resolve(withoutScheme);
  } else {
    // 与 Prisma 约定一致：相对 schema.prisma 所在目录（apps/api/prisma）解析。
    databaseFile = path.resolve(apiDir, 'prisma', withoutScheme);
  }
  const databaseUrl = 'file:' + databaseFile.replace(/\\/g, '/');

  const uploadDir = resolveFromApiDir(apiDir, env.UPLOAD_DIR && env.UPLOAD_DIR.trim().length > 0 ? env.UPLOAD_DIR.trim() : '../../data/uploads');
  const webDistDir = resolveFromApiDir(apiDir, env.WEB_DIST_DIR && env.WEB_DIST_DIR.trim().length > 0 ? env.WEB_DIST_DIR.trim() : '../web/dist');

  return {
    port: parsePositiveInt(env.PORT, 3000),
    apiDir,
    dataDir,
    databaseUrl,
    databaseFile,
    uploadDir,
    webDistDir,
    timezone: env.APP_TIMEZONE && env.APP_TIMEZONE.trim().length > 0 ? env.APP_TIMEZONE.trim() : 'Asia/Shanghai',
    cookieSecure: env.COOKIE_SECURE === 'true',
    jwtSecret: env.JWT_SECRET && env.JWT_SECRET.length > 0 ? env.JWT_SECRET : 'meet-local-dev-jwt-secret-change-before-sharing',
    adminJwtSecret: env.ADMIN_JWT_SECRET && env.ADMIN_JWT_SECRET.length > 0 ? env.ADMIN_JWT_SECRET : 'meet-local-dev-admin-jwt-secret-change-before-sharing',
    // 仅用于测试压测/限流验证；默认遵循规格 300 次/分钟。
    throttleDefaultLimit: parsePositiveInt(env.THROTTLE_DEFAULT_LIMIT, 300),
    nodeEnv: env.NODE_ENV ?? 'development',
  };
}
