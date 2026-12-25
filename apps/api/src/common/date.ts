import { getDateKey } from '@meet/shared';

export interface DayRange {
  dateKey: string;
  start: Date;
  end: Date;
}

/**
 * 计算某一时刻在指定时区下的「当天」区间 [start, end)（UTC Date）与日期键。
 * 使用 Intl 获取该时区当前偏移，适用于常见时区（含 Asia/Shanghai）；
 * 不处理夏令时切换日的 23/25 小时边界（本项目默认时区无 DST）。
 */
export function getDayRangeUtc(date: Date, timeZone: string): DayRange {
  const dateKey = getDateKey(date, timeZone);
  const parts = dateKey.split('-').map((part) => Number.parseInt(part, 10));
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const formatted = formatter.formatToParts(date);
  const pick = (type: string): number => {
    const found = formatted.find((part) => part.type === type);
    return found ? Number.parseInt(found.value, 10) : 0;
  };
  const localHour = pick('hour');
  const localMinute = pick('minute');
  const localSecond = pick('second');
  const localAsUtc = Date.UTC(year, month - 1, day, localHour, localMinute, localSecond, 0);
  const actualToSecond = Math.floor(date.getTime() / 1000) * 1000;
  const offsetMs = localAsUtc - actualToSecond;
  const startMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0) - offsetMs;
  return {
    dateKey,
    start: new Date(startMs),
    end: new Date(startMs + 24 * 60 * 60 * 1000),
  };
}
