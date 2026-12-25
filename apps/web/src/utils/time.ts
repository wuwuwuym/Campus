/** 时间格式化：所有展示按浏览器本地时区；非法输入返回空串。 */

const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

function pad2(value: number): string {
  return value < 10 ? '0' + String(value) : String(value);
}

function toDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** 本地日期差（今天 - 目标，整天）。 */
function localDayDiff(target: Date, now: Date): number {
  return Math.round((startOfLocalDay(now) - startOfLocalDay(target)) / DAY);
}

/** HH:mm（本地时间） */
export function formatClockTime(input: string | number | Date | null | undefined): string {
  const d = toDate(input);
  if (!d) return '';
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

/** YYYY-MM-DD HH:mm（本地时间） */
export function formatDateTime(input: string | number | Date | null | undefined): string {
  const d = toDate(input);
  if (!d) return '';
  return (
    d.getFullYear() +
    '-' +
    pad2(d.getMonth() + 1) +
    '-' +
    pad2(d.getDate()) +
    ' ' +
    pad2(d.getHours()) +
    ':' +
    pad2(d.getMinutes())
  );
}

/** YYYY-MM-DD（本地时间） */
export function formatDateOnly(input: string | number | Date | null | undefined): string {
  const d = toDate(input);
  if (!d) return '';
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

/** 相对时间：「刚刚」「10 分钟前」「3 小时前」「昨天 21:30」「12-24 18:00」「2025-12-24 18:00」 */
export function formatRelativeTime(
  input: string | number | Date | null | undefined,
  now: number | Date = Date.now(),
): string {
  const d = toDate(input);
  if (!d) return '';
  const nowDate = now instanceof Date ? now : new Date(now);
  const diff = nowDate.getTime() - d.getTime();
  if (diff < 0) {
    if (diff > -MINUTE) return '刚刚';
    return formatDateTime(d);
  }
  if (diff < MINUTE) return '刚刚';
  if (diff < HOUR) return Math.floor(diff / MINUTE) + ' 分钟前';
  const dayDiff = localDayDiff(d, nowDate);
  if (dayDiff === 0) return Math.floor(diff / HOUR) + ' 小时前';
  if (dayDiff === 1) return '昨天 ' + formatClockTime(d);
  if (d.getFullYear() === nowDate.getFullYear()) {
    return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + formatClockTime(d);
  }
  return formatDateTime(d);
}

/** 聊天气泡日期分隔：「今天」「昨天」「M月D日」「YYYY年M月D日」 */
export function formatChatDay(
  input: string | number | Date | null | undefined,
  now: number | Date = Date.now(),
): string {
  const d = toDate(input);
  if (!d) return '';
  const nowDate = now instanceof Date ? now : new Date(now);
  const dayDiff = localDayDiff(d, nowDate);
  if (dayDiff === 0) return '今天';
  if (dayDiff === 1) return '昨天';
  if (d.getFullYear() === nowDate.getFullYear()) {
    return String(d.getMonth() + 1) + '月' + String(d.getDate()) + '日';
  }
  return String(d.getFullYear()) + '年' + String(d.getMonth() + 1) + '月' + String(d.getDate()) + '日';
}

/** 加入日期：「2026年12月25日」 */
export function formatJoinedDate(input: string | number | Date | null | undefined): string {
  const d = toDate(input);
  if (!d) return '';
  return d.getFullYear() + '年' + String(d.getMonth() + 1) + '月' + String(d.getDate()) + '日';
}

/** 打卡 / 消息发送的简短本地时间：HH:mm */
export function formatMessageTime(input: string | number | Date | null | undefined): string {
  return formatClockTime(input);
}

export function isSameLocalDay(
  a: string | number | Date,
  b: string | number | Date,
): boolean {
  const da = toDate(a);
  const db = toDate(b);
  if (!da || !db) return false;
  return startOfLocalDay(da) === startOfLocalDay(db);
}
