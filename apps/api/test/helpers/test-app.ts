import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/bootstrap';
import { CLOCK, type Clock } from '../../src/common/clock';
import { PrismaService } from '../../src/common/prisma/prisma.service';
import { MATCH_RNG, type Rng } from '../../src/modules/matching/matching.rng';

export const TEST_JWT_SECRET = 'test-jwt-secret-meet';
export const TEST_ADMIN_JWT_SECRET = 'test-admin-jwt-secret-meet';

/** 仓库根目录（apps/api/test/helpers -> 4 级上溯）。 */
export const ROOT_DIR = path.resolve(__dirname, '..', '..', '..', '..');
const SCHEMA_SQL = path.join(ROOT_DIR, 'apps', 'api', 'prisma', 'schema.sql');
const TEST_DATA_DIR = path.join(ROOT_DIR, 'data', 'test');

type EnvKey =
  | 'DATABASE_URL'
  | 'UPLOAD_DIR'
  | 'WEB_DIST_DIR'
  | 'APP_TIMEZONE'
  | 'COOKIE_SECURE'
  | 'JWT_SECRET'
  | 'ADMIN_JWT_SECRET'
  | 'THROTTLE_DEFAULT_LIMIT';

export interface TestAppOptions {
  rng?: Rng;
  clock?: Clock;
  env?: Partial<Record<EnvKey, string>>;
}

export interface TestApp {
  app: NestExpressApplication;
  prisma: PrismaService;
  workDir: string;
  dbPath: string;
  uploadDir: string;
  close: () => Promise<void>;
}

/**
 * 隔离测试应用：独立 SQLite（data/test/run-xxx/test.db，由 node:sqlite 应用 schema.sql）
 * + 独立临时 uploads 目录；不读写 data/meet.db 与 data/uploads；关闭时清理并恢复环境变量。
 */
export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  fs.mkdirSync(TEST_DATA_DIR, { recursive: true });
  const workDir = fs.mkdtempSync(path.join(TEST_DATA_DIR, 'run-'));
  const dbPath = path.join(workDir, 'test.db');
  const uploadDir = path.join(workDir, 'uploads');
  fs.mkdirSync(uploadDir, { recursive: true });
  const sqlite = new DatabaseSync(dbPath);
  try {
    sqlite.exec('PRAGMA foreign_keys = ON;');
    sqlite.exec(fs.readFileSync(SCHEMA_SQL, 'utf8'));
  } finally {
    sqlite.close();
  }

  const previousEnv = new Map<string, string | undefined>();
  const setEnv = (key: string, value: string): void => {
    if (!previousEnv.has(key)) {
      previousEnv.set(key, process.env[key]);
    }
    process.env[key] = value;
  };
  setEnv('DATABASE_URL', 'file:' + dbPath.replace(/\\/g, '/'));
  setEnv('UPLOAD_DIR', uploadDir);
  setEnv('WEB_DIST_DIR', path.join(workDir, 'web-dist-not-built'));
  setEnv('APP_TIMEZONE', 'Asia/Shanghai');
  setEnv('COOKIE_SECURE', 'false');
  setEnv('JWT_SECRET', TEST_JWT_SECRET);
  setEnv('ADMIN_JWT_SECRET', TEST_ADMIN_JWT_SECRET);
  // 默认放宽全局限流（供各业务用例使用）；限流用例通过 env 单独覆盖。
  setEnv('THROTTLE_DEFAULT_LIMIT', '10000');
  if (options.env) {
    for (const [key, value] of Object.entries(options.env)) {
      if (typeof value === 'string') {
        setEnv(key, value);
      }
    }
  }

  let builder = Test.createTestingModule({ imports: [AppModule] });
  if (options.rng) {
    builder = builder.overrideProvider(MATCH_RNG).useValue(options.rng);
  }
  if (options.clock) {
    builder = builder.overrideProvider(CLOCK).useValue(options.clock);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false, logger: false });
  configureApp(app);
  await app.init();
  const prisma = app.get(PrismaService);

  return {
    app,
    prisma,
    workDir,
    dbPath,
    uploadDir,
    close: async () => {
      try {
        await app.close();
      } finally {
        for (const [key, value] of previousEnv) {
          if (value === undefined) {
            delete process.env[key];
          } else {
            process.env[key] = value;
          }
        }
        try {
          fs.rmSync(workDir, { recursive: true, force: true });
        } catch {
          // 清理失败不阻断测试
        }
      }
    },
  };
}
