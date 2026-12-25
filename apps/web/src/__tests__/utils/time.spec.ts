import { describe, expect, it } from 'vitest';
import {
  formatChatDay,
  formatClockTime,
  formatDateOnly,
  formatDateTime,
  formatJoinedDate,
  formatMessageTime,
  formatRelativeTime,
  isSameLocalDay,
} from '@/utils/time';

// 使用本地时间构造，避免依赖运行环境时区
const NOW = new Date(2026, 11, 25, 18, 30, 0); // 2026-12-25 18:30 本地时间

describe('时间格式化（本地时区）', () => {
  it('formatClockTime / formatMessageTime：HH:mm', () => {
    expect(formatClockTime(new Date(2026, 11, 25, 9, 5))).toBe('09:05');
    expect(formatClockTime(new Date(2026, 11, 25, 21, 30))).toBe('21:30');
    expect(formatMessageTime(new Date(2026, 0, 2, 0, 0))).toBe('00:00');
    expect(formatClockTime('not-a-date')).toBe('');
    expect(formatClockTime(null)).toBe('');
  });

  it('formatDateTime：YYYY-MM-DD HH:mm', () => {
    expect(formatDateTime(new Date(2026, 11, 25, 9, 5))).toBe('2026-12-25 09:05');
    expect(formatDateTime(new Date(2025, 0, 1, 23, 59))).toBe('2025-01-01 23:59');
    expect(formatDateTime(undefined)).toBe('');
  });

  it('formatDateOnly：YYYY-MM-DD', () => {
    expect(formatDateOnly(new Date(2026, 11, 25, 23, 59, 59))).toBe('2026-12-25');
    expect(formatDateOnly(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(formatDateOnly(NaN)).toBe('');
  });

  it('formatRelativeTime：刚刚 / 分钟前 / 小时前 / 昨天 HH:mm / MM-DD HH:mm / 跨年', () => {
    expect(formatRelativeTime(new Date(NOW.getTime() - 20 * 1000), NOW)).toBe('刚刚');
    expect(formatRelativeTime(new Date(NOW.getTime() + 10 * 1000), NOW)).toBe('刚刚');
    expect(formatRelativeTime(new Date(NOW.getTime() - 10 * 60 * 1000), NOW)).toBe('10 分钟前');
    expect(formatRelativeTime(new Date(NOW.getTime() - 59 * 60 * 1000), NOW)).toBe('59 分钟前');
    expect(formatRelativeTime(new Date(NOW.getTime() - 3 * 60 * 60 * 1000), NOW)).toBe('3 小时前');
    // 昨天 21:30
    expect(formatRelativeTime(new Date(2026, 11, 24, 21, 30), NOW)).toBe('昨天 21:30');
    // 同一年更早日期：MM-DD HH:mm
    expect(formatRelativeTime(new Date(2026, 11, 20, 18, 0), NOW)).toBe('12-20 18:00');
    expect(formatRelativeTime(new Date(2026, 0, 1, 8, 5), NOW)).toBe('01-01 08:05');
    // 去年：YYYY-MM-DD HH:mm
    expect(formatRelativeTime(new Date(2025, 11, 24, 18, 0), NOW)).toBe('2025-12-24 18:00');
    // 未来较远：直接展示日期时间
    expect(formatRelativeTime(new Date(2026, 11, 26, 9, 0), NOW)).toBe('2026-12-26 09:00');
    expect(formatRelativeTime('bad', NOW)).toBe('');
  });

  it('formatChatDay：今天 / 昨天 / M月D日 / YYYY年M月D日', () => {
    expect(formatChatDay(new Date(2026, 11, 25, 0, 0), NOW)).toBe('今天');
    expect(formatChatDay(new Date(2026, 11, 25, 23, 59), NOW)).toBe('今天');
    expect(formatChatDay(new Date(2026, 11, 24, 23, 59), NOW)).toBe('昨天');
    expect(formatChatDay(new Date(2026, 11, 20, 12, 0), NOW)).toBe('12月20日');
    expect(formatChatDay(new Date(2025, 11, 24, 12, 0), NOW)).toBe('2025年12月24日');
    expect(formatChatDay(null, NOW)).toBe('');
  });

  it('formatJoinedDate：YYYY年M月D日', () => {
    expect(formatJoinedDate(new Date(2026, 0, 5, 10, 0))).toBe('2026年1月5日');
    expect(formatJoinedDate('2026-12-25T10:00:00.000Z')).toMatch(/^2026年12月2[56]日$/);
  });

  it('isSameLocalDay：按本地日历日判断', () => {
    expect(isSameLocalDay(new Date(2026, 11, 25, 0, 0), new Date(2026, 11, 25, 23, 59))).toBe(true);
    expect(isSameLocalDay(new Date(2026, 11, 25, 23, 59), new Date(2026, 11, 26, 0, 0))).toBe(false);
    expect(isSameLocalDay('bad', NOW)).toBe(false);
  });
});
