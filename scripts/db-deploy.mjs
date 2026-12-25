import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbPath = path.join(rootDir, 'data', 'meet.db');
const sqlPath = path.join(rootDir, 'apps', 'api', 'prisma', 'schema.sql');

if (!existsSync(sqlPath)) {
  console.error('未找到 apps/api/prisma/schema.sql；无法初始化 SQLite 结构。');
  process.exit(1);
}

mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
try {
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(readFileSync(sqlPath, 'utf8'));
  console.log('SQLite 结构已应用到 ' + dbPath);
} finally {
  db.close();
}
