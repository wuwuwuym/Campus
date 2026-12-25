import fs from 'node:fs';
import path from 'node:path';
import { ApiException } from './errors';

const API_DIR = path.resolve(__dirname, '..', '..');
const WORDS_FILE = path.join(API_DIR, 'src', 'content', 'sensitive-words.txt');

let cachedWords: string[] | null = null;

/**
 * 敏感词归一化：NFKC 全半角归一、转小写、去除空白与常见分隔符（含零宽字符）。
 * 关键词与待检文本使用同一归一化函数，再作子串匹配。
 */
export function normalizeForSensitive(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u200b-\u200f\u2028\u2029\ufeff]+/g, '')
    .replace(/[\-_.,，。、;；:：!！?？'"“”‘’~@#$%^&*()+={}\[\]|\\/<>《》【】·・—–]/g, '');
}

export function loadSensitiveWords(force = false): string[] {
  if (cachedWords && !force) {
    return cachedWords;
  }
  let raw = '';
  try {
    raw = fs.readFileSync(WORDS_FILE, 'utf8');
  } catch {
    raw = '';
  }
  const words = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
    .map((line) => normalizeForSensitive(line))
    .filter((word) => word.length > 0);
  cachedWords = Array.from(new Set(words));
  return cachedWords;
}

/** 返回命中的关键词（供单元测试与日志排查使用；不得返回给客户端）；未命中返回 null。 */
export function findSensitiveWord(text: string): string | null {
  if (!text) {
    return null;
  }
  const normalized = normalizeForSensitive(text);
  if (!normalized) {
    return null;
  }
  for (const word of loadSensitiveWords()) {
    if (normalized.includes(word)) {
      return word;
    }
  }
  return null;
}

export function containsSensitiveWord(text: string): boolean {
  return findSensitiveWord(text) !== null;
}

/** 命中敏感词时抛出 400 SENSITIVE_CONTENT（details.field 指明字段，不泄露词表）。 */
export function assertNoSensitive(text: string | null | undefined, field: string): void {
  if (text && containsSensitiveWord(text)) {
    throw new ApiException(400, 'SENSITIVE_CONTENT', '内容包含不适合发布的信息，请修改后再试', { field });
  }
}

export function resetSensitiveWordsCacheForTest(): void {
  cachedWords = null;
}
