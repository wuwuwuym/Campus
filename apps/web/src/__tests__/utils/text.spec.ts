import { describe, expect, it } from 'vitest';
import {
  avatarTone,
  codePointLength,
  countLines,
  displayNickname,
  excerpt,
  initialsOf,
  isBlank,
  normalizeSchoolCode,
  normalizeStudentNo,
  passwordChecks,
  truncateCodePoints,
} from '@/utils/text';

describe('文本与字符工具', () => {
  it('字符计数按 Unicode 码点：emoji 与中文各算 1 个', () => {
    expect(codePointLength('你好')).toBe(2);
    expect(codePointLength('😀😀')).toBe(2);
    expect(codePointLength('a😀中')).toBe(3);
    expect(codePointLength('')).toBe(0);
    expect(codePointLength(null)).toBe(0);
    expect(codePointLength(undefined)).toBe(0);
    // UTF-16 长度会不同，确认没有误用 .length
    expect('😀'.length).toBe(2);
    expect(codePointLength('😀')).toBe(1);
    expect(codePointLength('👨‍👩‍👧')).toBe(5);
  });

  it('truncateCodePoints 按码点截断并追加省略号', () => {
    expect(truncateCodePoints('😀😀😀', 2)).toBe('😀😀…');
    expect(truncateCodePoints('😀😀', 2)).toBe('😀😀');
    expect(truncateCodePoints('你好世界', 3, '...')).toBe('你好世...');
    expect(truncateCodePoints('你好世界', 10)).toBe('你好世界');
    expect(truncateCodePoints('abc', 0)).toBe('…');
  });

  it('excerpt 折叠空白后截断', () => {
    expect(excerpt('  你好\n\n  世界   呀  ', 4)).toBe('你好 世…');
    expect(excerpt('短句', 10)).toBe('短句');
    expect(excerpt(null)).toBe('');
  });

  it('学号 / 学校编码规范化：去空白并转大写', () => {
    expect(normalizeStudentNo(' 2023 0101 ')).toBe('20230101');
    expect(normalizeStudentNo('qh2023a')).toBe('QH2023A');
    expect(normalizeStudentNo('\t a b\n')).toBe('AB');
    expect(normalizeSchoolCode(' qh ')).toBe('QH');
    expect(normalizeStudentNo('')).toBe('');
  });

  it('isBlank 仅纯空白视为空', () => {
    expect(isBlank('')).toBe(true);
    expect(isBlank('   ')).toBe(true);
    expect(isBlank(null)).toBe(true);
    expect(isBlank('a')).toBe(false);
  });

  it('头像底色由 id / 字符串稳定生成；默认头像取前 2 个码点', () => {
    expect(avatarTone(1)).toBe(avatarTone(1));
    expect(avatarTone(6)).toBe(avatarTone(1));
    expect(avatarTone('林小满')).toBe(avatarTone('林小满'));
    expect(['coral', 'mint', 'butter', 'lilac', 'bubble']).toContain(avatarTone(3));
    expect(avatarTone(null)).toBe('lilac');
    expect(initialsOf('林小满')).toBe('林小');
    expect(initialsOf('  小满  ')).toBe('小满');
    expect(initialsOf('😀阿')).toBe('😀阿');
    expect(initialsOf('A')).toBe('A');
    expect(initialsOf('')).toBe('觅');
    expect(initialsOf(null)).toBe('觅');
    expect(displayNickname('', '新同学')).toBe('新同学');
    expect(displayNickname(' 小满 ')).toBe('小满');
  });

  it('countLines 统计行数', () => {
    expect(countLines('a\nb')).toBe(2);
    expect(countLines('a\r\nb')).toBe(2);
    expect(countLines('')).toBe(0);
    expect(countLines(null)).toBe(0);
  });

  it('密码检查：8–72 字符且同时含字母与数字', () => {
    expect(passwordChecks('Meet@123456')).toEqual({ length: true, letter: true, digit: true });
    expect(passwordChecks('short1')).toEqual({ length: false, letter: true, digit: true });
    expect(passwordChecks('abcdefgh')).toEqual({ length: true, letter: true, digit: false });
    expect(passwordChecks('12345678')).toEqual({ length: true, letter: false, digit: true });
    expect(passwordChecks('😀'.repeat(8) + 'a1')).toEqual({ length: true, letter: true, digit: true });
    expect(passwordChecks('a1' + '😀'.repeat(71))).toEqual({ length: false, letter: true, digit: true });
    expect(passwordChecks('a1' + 'x'.repeat(70))).toEqual({ length: true, letter: true, digit: true });
  });
});
