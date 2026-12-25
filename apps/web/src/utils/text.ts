/** 文本与字符工具（按 Unicode 码点计数，避免 emoji 被算成 2 个字符）。 */

export function codePointLength(text: string | null | undefined): number {
  if (!text) return 0;
  return Array.from(text).length;
}

/** 按码点截断到 max 个字符；超出时追加省略号（省略号不计入 max）。 */
export function truncateCodePoints(text: string, max: number, ellipsis = '…'): string {
  const points = Array.from(text ?? '');
  if (points.length <= max) return text ?? '';
  return points.slice(0, Math.max(0, max)).join('') + ellipsis;
}

/** 摘要：折叠空白并截断（用于通知摘要、引用卡等）。 */
export function excerpt(text: string | null | undefined, max = 80): string {
  const normalized = (text ?? '').replace(/\s+/g, ' ').trim();
  return truncateCodePoints(normalized, max);
}

/** 学号规范化：去空白并转大写。 */
export function normalizeStudentNo(raw: string): string {
  return (raw ?? '').replace(/\s+/g, '').toUpperCase();
}

/** 学校编码规范化：去空白并转大写。 */
export function normalizeSchoolCode(raw: string): string {
  return (raw ?? '').replace(/\s+/g, '').toUpperCase();
}

export function isBlank(value: string | null | undefined): boolean {
  return !value || value.trim().length === 0;
}

export const AVATAR_TONES = ['coral', 'mint', 'butter', 'lilac', 'bubble'] as const;
export type AvatarTone = (typeof AVATAR_TONES)[number];

/** 根据 id / 字符串稳定挑选一个头像底色。 */
export function avatarTone(seed: number | string | null | undefined): AvatarTone {
  if (seed === null || seed === undefined) return 'lilac';
  let n = 0;
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    n = Math.abs(Math.trunc(seed));
  } else {
    const s = String(seed);
    for (let i = 0; i < s.length; i += 1) n = (n * 31 + s.charCodeAt(i)) % 9973;
  }
  return AVATAR_TONES[n % AVATAR_TONES.length];
}

/** 默认头像文案：取昵称前 1–2 个码点，无昵称时用「觅」。 */
export function initialsOf(nickname: string | null | undefined): string {
  const trimmed = (nickname ?? '').trim();
  if (!trimmed) return '觅';
  const points = Array.from(trimmed);
  return points.slice(0, points.length >= 2 ? 2 : 1).join('').toUpperCase();
}

/** 展示用昵称（未设置时给出占位文案）。 */
export function displayNickname(nickname: string | null | undefined, fallback = '新同学'): string {
  const trimmed = (nickname ?? '').trim();
  return trimmed || fallback;
}

/** 统计换行数，用于动态正文折叠判断。 */
export function countLines(text: string | null | undefined): number {
  if (!text) return 0;
  return text.split(/\r?\n/).length;
}

/** 密码强度检查项（与规格 8–72 位、含字母与数字一致）。 */
export function passwordChecks(password: string): { length: boolean; letter: boolean; digit: boolean } {
  const points = codePointLength(password);
  return {
    length: points >= 8 && points <= 72,
    letter: /[A-Za-z]/.test(password),
    digit: /\d/.test(password),
  };
}
