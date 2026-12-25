import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(rootDir, 'data');
const uploadsDir = path.join(dataDir, 'uploads');
const dbFiles = ['meet.db', 'meet.db-journal', 'meet.db-wal', 'meet.db-shm'];

for (const file of dbFiles) {
  const target = path.join(dataDir, file);
  if (existsSync(target)) {
    rmSync(target, { force: true });
    console.log('已删除 ' + target);
  }
}

if (existsSync(uploadsDir)) {
  rmSync(uploadsDir, { recursive: true, force: true });
}
mkdirSync(uploadsDir, { recursive: true });
console.log('已清空 data/uploads（演示媒体将在 seed 时重建）。');
console.log('请随后执行：pnpm --filter @meet/api db:reset');
