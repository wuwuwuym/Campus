import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = path.join(rootDir, 'apps', 'api');
const envExamplePath = path.join(apiDir, '.env.example');
const envPath = path.join(apiDir, '.env');
const dbPath = path.join(rootDir, 'data', 'meet.db');

function run(command, args, cwd = rootDir) {
  console.log('> ' + command + ' ' + args.join(' '));
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

if (!existsSync(envExamplePath)) {
  console.error('未找到 apps/api/.env.example；请确认仓库完整。');
  process.exit(1);
}

mkdirSync(path.join(rootDir, 'data'), { recursive: true });
mkdirSync(path.join(rootDir, 'data', 'uploads'), { recursive: true });

if (!existsSync(envPath)) {
  copyFileSync(envExamplePath, envPath);
  console.log('已生成 apps/api/.env（来自 .env.example）。');
} else {
  console.log('已存在 apps/api/.env，保留现有配置。');
}

const enginesDir = path.join(rootDir, 'node_modules', '@prisma', 'engines');
const hasQueryEngine = existsSync(enginesDir) && readdirSync(enginesDir).some((name) => name.startsWith('query_engine-'));
if (!hasQueryEngine) {
  const postinstall = path.join(enginesDir, 'scripts', 'postinstall.js');
  if (existsSync(postinstall)) {
    console.log('检测到 Prisma 查询引擎缺失，直接执行 engines postinstall...');
    run('node', [postinstall]);
  } else {
    console.warn('未找到 Prisma engines postinstall 脚本；prisma generate 可能会失败。');
  }
}

run('pnpm', ['build:shared']);
run('pnpm', ['--filter', '@meet/api', 'prisma:generate']);

if (existsSync(dbPath)) {
  console.log('检测到 data/meet.db，跳过数据库重置。需要重建演示数据时运行 pnpm db:reset。');
} else {
  run('pnpm', ['db:reset']);
}

console.log('初始化完成。运行 pnpm dev 启动开发环境（http://localhost:5174；如被占用可用 MEET_WEB_PORT 覆盖）。');
