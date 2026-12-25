/**
 * 种子数据校验测试（隔离 SQLite + 临时上传目录）。
 *
 * 隔离约定：
 * - 临时目录建在 os.tmpdir()，SQLite 文件由 node:sqlite 应用 apps/api/prisma/schema.sql 后交给 Prisma Client；
 * - 上传文件只写入临时 uploads；绝不读写 data/meet.db 与 data/uploads；
 * - 结束时断开 Prisma 并删除临时目录。
 * 不依赖 API 测试 helper，也不读取 apps/api/.env（显式传入时区与演示密码）。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import {
  GENDERS,
  GENDER_PREFERENCES,
  GRADES,
  HOBBIES,
  MATCH_PRESETS,
  MBTI_TYPES,
  PERSONALITY_TAGS,
  ZODIAC_SIGNS,
  bothAcceptGenders,
  buildPairKey,
  computeCompatibility,
  getDateKey,
  getNextMilestone,
  getZodiac,
  meetsRequirements,
  type CompatibilityBreakdown,
  type CompatibilityProfile,
  type Gender,
  type GenderPreference,
  type MatchCriteria,
} from '@meet/shared';
import {
  DEFAULT_DEMO_ADMIN_PASSWORD,
  DEFAULT_DEMO_ADMIN_USERNAME,
  DEFAULT_DEMO_USER_PASSWORD,
  REPORT_RESULT_MESSAGES,
  seedDemoData,
  shiftDateKey,
  type SeedSummary,
} from '../prisma/seed';

jest.setTimeout(180_000);

const API_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(API_DIR, '..', '..');
const REAL_DATA_DIR = path.join(REPO_ROOT, 'data');
const REAL_UPLOAD_DIR = path.join(REAL_DATA_DIR, 'uploads');
const SCHEMA_SQL_PATH = path.join(API_DIR, 'prisma', 'schema.sql');
const SEED_ASSETS_DIR = path.join(API_DIR, 'prisma', 'seed-assets');

const TZ = 'Asia/Shanghai';
const USER_PASSWORD = 'Meet@123456';
const ADMIN_USERNAME = 'admin';
const ADMIN_PASSWORD = 'MeetAdmin@123456';

const EXPECTED_SCHOOLS = [
  { code: 'QH', name: '青禾大学' },
  { code: 'LJ', name: '临江大学' },
  { code: 'XY', name: '星屿大学' },
  { code: 'YL', name: '云麓大学' },
];

const ACCOUNT_NUMBERS = {
  main: '20230101',
  chen: '20230201',
  zhou: '20230301',
  su: '20230102',
  gu: '20230104',
  wenYining: '20230105',
  shenZhiyao: '20230103',
  shenXinghui: '20230305',
  xuQinghuan: '20230401',
  jiangNian: '20230403',
  baiRuoxi: '20230203',
  tangKexin: '20230205',
  wenYan: '20230307',
  luZhixing: '20230402',
  xieYunshen: '20230406',
  heQinghe: '20230208',
  baiLu: '20230407',
  fuSinian: '20230304',
  qinLang: '20230404',
  banXia: '20230405',
  luShian: '20230106',
  jiangYubai: '20230108',
  fu: '20230304',
} as const;

type UserWithProfile = Prisma.UserGetPayload<{ include: { profile: true; school: true } }>;

function pad2(value: number): string {
  return value < 10 ? '0' + String(value) : String(value);
}

function profileOf(user: { profile: { mbti: string; zodiac: string; personalityTagsJson: string; hobbiesJson: string } | null }): CompatibilityProfile {
  const profile = user.profile;
  if (!profile) {
    throw new Error('缺少资料');
  }
  return {
    mbti: profile.mbti as CompatibilityProfile['mbti'],
    zodiac: profile.zodiac as CompatibilityProfile['zodiac'],
    personalityTags: JSON.parse(profile.personalityTagsJson) as string[],
    hobbies: JSON.parse(profile.hobbiesJson) as string[],
  };
}

function sameSet<T>(actual: Iterable<T>, expected: Iterable<T>): boolean {
  const a = new Set(actual);
  const b = new Set(expected);
  if (a.size !== b.size) {
    return false;
  }
  for (const item of b) {
    if (!a.has(item)) {
      return false;
    }
  }
  return true;
}

describe('演示种子数据（隔离 SQLite，不触碰 data/meet.db 与 data/uploads）', () => {
  let tempRoot: string;
  let dbPath: string;
  let uploadDir: string;
  let prisma: PrismaClient;
  let summary: SeedSummary;
  let users: UserWithProfile[] = [];
  let byStudentNo = new Map<string, UserWithProfile>();
  let byId = new Map<number, UserWithProfile>();
  let generatedAtMs = 0;

  async function reloadUsers(): Promise<void> {
    users = await prisma.user.findMany({
      include: { profile: true, school: true },
      orderBy: { id: 'asc' },
    });
    byStudentNo = new Map(users.map((user) => [user.studentNo, user]));
    byId = new Map(users.map((user) => [user.id, user]));
  }

  async function unreadFor(userId: number, peerId: number): Promise<number> {
    const pairKey = buildPairKey(userId, peerId);
    const state = await prisma.chatReadState.findUnique({
      where: { userId_peerId: { userId, peerId } },
    });
    return prisma.chatMessage.count({
      where: { pairKey, receiverId: userId, id: { gt: state?.lastReadMessageId ?? 0 } },
    });
  }

  function countByType(list: Array<{ type: string }>): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const item of list) {
      counts[item.type] = (counts[item.type] ?? 0) + 1;
    }
    return counts;
  }

  beforeAll(async () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'meet-seed-spec-'));
    dbPath = path.join(tempRoot, 'seed-test.db');
    uploadDir = path.join(tempRoot, 'uploads');
    fs.mkdirSync(uploadDir, { recursive: true });

    const schema = fs.readFileSync(SCHEMA_SQL_PATH, 'utf8');
    const db = new DatabaseSync(dbPath);
    try {
      db.exec('PRAGMA foreign_keys = ON;');
      db.exec(schema);
    } finally {
      db.close();
    }

    prisma = new PrismaClient({
      datasources: { db: { url: 'file:' + dbPath.replace(/\\/g, '/') } },
    });
    await prisma.$connect();

    summary = await seedDemoData({
      prisma,
      uploadDir,
      sourceSeedAssetsDir: SEED_ASSETS_DIR,
      userPassword: USER_PASSWORD,
      adminUsername: ADMIN_USERNAME,
      adminPassword: ADMIN_PASSWORD,
      timeZone: TZ,
      logger: () => undefined,
    });
    generatedAtMs = Date.parse(summary.generatedAt);
    await reloadUsers();
  });

  afterAll(async () => {
    try {
      if (prisma) {
        await prisma.$disconnect();
      }
    } finally {
      if (tempRoot && fs.existsSync(tempRoot)) {
        fs.rmSync(tempRoot, { recursive: true, force: true });
      }
    }
  });

  it('测试隔离：临时库与临时上传目录均位于系统临时目录，不在仓库 data/ 下', () => {
    const tmpRoot = path.resolve(os.tmpdir());
    expect(path.resolve(dbPath).startsWith(tmpRoot)).toBe(true);
    expect(path.resolve(uploadDir).startsWith(tmpRoot)).toBe(true);
    expect(path.resolve(dbPath).startsWith(path.resolve(REAL_DATA_DIR) + path.sep)).toBe(false);
    expect(path.resolve(uploadDir).startsWith(path.resolve(REAL_DATA_DIR) + path.sep)).toBe(false);
    expect(path.resolve(uploadDir)).not.toBe(path.resolve(REAL_UPLOAD_DIR));
    // 跨盘符时 path.relative 会返回绝对路径，这里以「不在真实 data 目录下」为准
    expect(path.resolve(dbPath).startsWith(path.resolve(REAL_DATA_DIR) + path.sep)).toBe(false);
    expect(path.resolve(uploadDir).startsWith(path.resolve(REAL_DATA_DIR) + path.sep)).toBe(false);
    expect(summary.uploadDir).toBe(path.resolve(uploadDir));
    expect(fs.existsSync(dbPath)).toBe(true);
  });

  it('种子默认常量与规格一致（演示密码 / 管理员 / 举报结果文案）', () => {
    expect(DEFAULT_DEMO_USER_PASSWORD).toBe('Meet@123456');
    expect(DEFAULT_DEMO_ADMIN_USERNAME).toBe('admin');
    expect(DEFAULT_DEMO_ADMIN_PASSWORD).toBe('MeetAdmin@123456');
    expect(REPORT_RESULT_MESSAGES.REMOVE_CONTENT).toBe('你的举报已处理，相关内容已下架');
    expect(REPORT_RESULT_MESSAGES.DISMISS).toBe('你的举报已审核，暂未发现违规');
    expect(summary.timeZone).toBe(TZ);
    expect(summary.todayKey).toBe(getDateKey(new Date(summary.generatedAt), TZ));
    expect(summary.mainUser).toMatchObject({ schoolCode: 'QH', studentNo: '20230101', nickname: '林小满' });
    expect(summary.keyUsers.chenYinuo).toMatchObject({ schoolCode: 'LJ', studentNo: '20230201', nickname: '陈一诺' });
    expect(summary.keyUsers.zhouYuan).toMatchObject({ schoolCode: 'XY', studentNo: '20230301', nickname: '周予安' });
    expect(summary.admin.username).toBe('admin');
  });

  it('4 所学校：QH 青禾大学 / LJ 临江大学 / XY 星屿大学 / YL 云麓大学', async () => {
    const schools = await prisma.school.findMany({ orderBy: { id: 'asc' } });
    expect(schools.map((school) => ({ code: school.code, name: school.name }))).toEqual(EXPECTED_SCHOOLS);
    expect(summary.counts.schools).toBe(4);
  });

  it('32 个用户（每校 8 个），资料完整、密码为 bcrypt(DEMO_USER_PASSWORD)、全部 ACTIVE 且已完善引导', async () => {
    expect(users).toHaveLength(32);
    expect(summary.counts.users).toBe(32);
    for (const school of EXPECTED_SCHOOLS) {
      const count = users.filter((user) => user.school.code === school.code).length;
      expect(count).toBe(8);
    }
    const nicknames = new Set<string>();
    const avatarCounts = new Map<string, number>();
    for (const user of users) {
      expect(user.status).toBe('ACTIVE');
      expect(user.onboardingCompleted).toBe(true);
      expect(user.passwordHash).not.toBe(USER_PASSWORD);
      expect(user.passwordHash.startsWith('$2')).toBe(true);
      // eslint-disable-next-line no-await-in-loop
      expect(await bcrypt.compare(USER_PASSWORD, user.passwordHash)).toBe(true);

      const p = user.profile;
      if (!p) {
        throw new Error('用户缺少 Profile：' + user.studentNo);
      }
      const nicknameLength = Array.from(p.nickname).length;
      expect(nicknameLength).toBeGreaterThanOrEqual(2);
      expect(nicknameLength).toBeLessThanOrEqual(12);
      nicknames.add(p.nickname);
      expect(GENDERS).toContain(p.gender);
      expect(GENDER_PREFERENCES).toContain(p.preferredGender);
      expect(p.birthDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(p.birthDate + 'T00:00:00Z').getTime()).toBeLessThan(generatedAtMs);
      expect(getZodiac(p.birthDate)).toBe(p.zodiac);
      expect(ZODIAC_SIGNS).toContain(p.zodiac);
      expect(MBTI_TYPES).toContain(p.mbti);

      const tags = JSON.parse(p.personalityTagsJson) as string[];
      expect(Array.isArray(tags)).toBe(true);
      expect(tags.length).toBeGreaterThanOrEqual(2);
      expect(tags.length).toBeLessThanOrEqual(6);
      expect(new Set(tags).size).toBe(tags.length);
      for (const tag of tags) {
        expect(PERSONALITY_TAGS).toContain(tag);
      }

      const hobbies = JSON.parse(p.hobbiesJson) as string[];
      expect(Array.isArray(hobbies)).toBe(true);
      expect(hobbies.length).toBeGreaterThanOrEqual(3);
      expect(hobbies.length).toBeLessThanOrEqual(8);
      expect(new Set(hobbies).size).toBe(hobbies.length);
      for (const hobby of hobbies) {
        expect(HOBBIES).toContain(hobby);
      }

      expect(Array.from(p.bio).length).toBeLessThanOrEqual(160);
      expect(p.major).toBeTruthy();
      expect(Array.from(p.major ?? '').length).toBeLessThanOrEqual(20);
      expect(GRADES).toContain(p.grade);

      expect(p.avatarUrl).toMatch(/^\/uploads\/avatar\/seed-avatar-(0[1-9]|1[0-6])\.png$/);
      avatarCounts.set(p.avatarUrl as string, (avatarCounts.get(p.avatarUrl as string) ?? 0) + 1);
    }
    expect(nicknames.size).toBe(32);

    // 头像 16 个循环映射（每个头像恰好 2 人）
    expect(avatarCounts.size).toBe(16);
    for (let n = 1; n <= 16; n += 1) {
      const url = '/uploads/avatar/seed-avatar-' + pad2(n) + '.png';
      expect(avatarCounts.get(url)).toBe(2);
    }

    // 覆盖 16 种 MBTI 与 12 星座
    const mbtis = new Set(users.map((user) => user.profile?.mbti));
    expect(mbtis.size).toBe(16);
    for (const mbti of MBTI_TYPES) {
      expect(mbtis.has(mbti)).toBe(true);
    }
    const zodiacs = new Set(users.map((user) => user.profile?.zodiac));
    expect(zodiacs.size).toBe(12);
    for (const zodiac of ZODIAC_SIGNS) {
      expect(zodiacs.has(zodiac)).toBe(true);
    }

    // 性别与偏好分布：两性与三档偏好均出现
    expect(sameSet(users.map((user) => user.profile?.gender), GENDERS)).toBe(true);
    expect(sameSet(users.map((user) => user.profile?.preferredGender), GENDER_PREFERENCES)).toBe(true);
  });

  it('主账号与关键搭子：林小满（QH 20230101）、陈一诺（LJ 20230201）、周予安（XY 20230301）及双向性别条件', () => {
    const main = byStudentNo.get(ACCOUNT_NUMBERS.main);
    const chen = byStudentNo.get(ACCOUNT_NUMBERS.chen);
    const zhou = byStudentNo.get(ACCOUNT_NUMBERS.zhou);
    if (!main || !chen || !zhou || !main.profile || !chen.profile || !zhou.profile) {
      throw new Error('缺少主账号或关键搭子');
    }
    expect(main.school.code).toBe('QH');
    expect(main.profile.nickname).toBe('林小满');
    expect(main.profile.gender).toBe('FEMALE');
    expect(main.profile.preferredGender).toBe('ANY');
    expect(main.profile.mbti).toBe('ENFP');
    expect(main.profile.zodiac).toBe('TAURUS');
    expect(main.profile.birthDate).toBe('2004-05-18');
    expect(main.profile.avatarUrl).toBe('/uploads/avatar/seed-avatar-01.png');

    expect(chen.school.code).toBe('LJ');
    expect(chen.profile.nickname).toBe('陈一诺');
    expect(chen.profile.gender).toBe('FEMALE');
    expect(chen.profile.preferredGender).toBe('ANY');

    expect(zhou.school.code).toBe('XY');
    expect(zhou.profile.nickname).toBe('周予安');
    expect(zhou.profile.gender).toBe('MALE');
    expect(zhou.profile.preferredGender).toBe('ANY');

    // 双向性别偏好：主账号（ANY）与陈/周互相接受
    const mainGender = { gender: main.profile.gender as Gender, preferredGender: main.profile.preferredGender as GenderPreference };
    const chenGender = { gender: chen.profile.gender as Gender, preferredGender: chen.profile.preferredGender as GenderPreference };
    const zhouGender = { gender: zhou.profile.gender as Gender, preferredGender: zhou.profile.preferredGender as GenderPreference };
    expect(bothAcceptGenders(mainGender, chenGender)).toBe(true);
    expect(bothAcceptGenders(mainGender, zhouGender)).toBe(true);
    expect(summary.mainUser.id).toBe(main.id);
    expect(summary.keyUsers.chenYinuo.id).toBe(chen.id);
    expect(summary.keyUsers.zhouYuan.id).toBe(zhou.id);
  });

  it('白名单：32 个已使用学号 + 12 个未使用学号（每校 20239001/2/3）；管理员仅 admin', async () => {
    const whitelist = await prisma.studentWhitelist.findMany({
      include: { school: true },
      orderBy: { id: 'asc' },
    });
    expect(whitelist).toHaveLength(44);
    expect(summary.counts.whitelistTotal).toBe(44);
    expect(summary.counts.whitelistUsed).toBe(32);
    expect(summary.counts.whitelistUnused).toBe(12);

    const userKeys = new Set(users.map((user) => user.schoolId + ':' + user.studentNo));
    const usedRows = whitelist.filter((row) => userKeys.has(row.schoolId + ':' + row.studentNo));
    const unusedRows = whitelist.filter((row) => !userKeys.has(row.schoolId + ':' + row.studentNo));
    expect(usedRows).toHaveLength(32);
    expect(unusedRows).toHaveLength(12);
    // 每个用户的学号都在所属学校白名单中
    for (const user of users) {
      expect(userKeys.has(user.schoolId + ':' + user.studentNo)).toBe(true);
      expect(usedRows.some((row) => row.schoolId === user.schoolId && row.studentNo === user.studentNo)).toBe(true);
    }
    // 每校 3 个未使用学号
    const schools = await prisma.school.findMany();
    for (const school of EXPECTED_SCHOOLS) {
      const schoolRow = schools.find((item) => item.code === school.code);
      if (!schoolRow) {
        throw new Error('缺少学校 ' + school.code);
      }
      const numbers = unusedRows
        .filter((row) => row.schoolId === schoolRow.id)
        .map((row) => row.studentNo)
        .sort();
      expect(numbers).toEqual(['20239001', '20239002', '20239003']);
    }
    for (const row of unusedRows) {
      expect(row.note).toBeTruthy();
      expect(Array.from(row.note ?? '').length).toBeLessThanOrEqual(50);
    }

    const admins = await prisma.admin.findMany();
    expect(admins).toHaveLength(1);
    expect(admins[0].username).toBe(ADMIN_USERNAME);
    expect(admins[0].passwordHash.startsWith('$2')).toBe(true);
    expect(await bcrypt.compare(ADMIN_PASSWORD, admins[0].passwordHash)).toBe(true);
    expect(summary.admin).toMatchObject({ id: admins[0].id, username: 'admin' });
  });

  it('关注关系：主↔陈、主↔周互关；主单向关注苏晚晴/顾星河；温以宁/沈星回单向关注主；其余用户间互关与单向合理', async () => {
    const main = byStudentNo.get(ACCOUNT_NUMBERS.main);
    const chen = byStudentNo.get(ACCOUNT_NUMBERS.chen);
    const zhou = byStudentNo.get(ACCOUNT_NUMBERS.zhou);
    const su = byStudentNo.get(ACCOUNT_NUMBERS.su);
    const gu = byStudentNo.get(ACCOUNT_NUMBERS.gu);
    const wen = byStudentNo.get(ACCOUNT_NUMBERS.wenYining);
    const shenXinghui = byStudentNo.get(ACCOUNT_NUMBERS.shenXinghui);
    const baiRuoxi = byStudentNo.get(ACCOUNT_NUMBERS.baiRuoxi);
    const xuQinghuan = byStudentNo.get(ACCOUNT_NUMBERS.xuQinghuan);
    const jiangNian = byStudentNo.get(ACCOUNT_NUMBERS.jiangNian);
    const xieYunshen = byStudentNo.get(ACCOUNT_NUMBERS.xieYunshen);
    const luZhixing = byStudentNo.get(ACCOUNT_NUMBERS.luZhixing);
    const fuSinian = byStudentNo.get(ACCOUNT_NUMBERS.fuSinian);
    const wenYan = byStudentNo.get(ACCOUNT_NUMBERS.wenYan);
    const luShian = byStudentNo.get(ACCOUNT_NUMBERS.luShian);
    const jiangYubai = byStudentNo.get(ACCOUNT_NUMBERS.jiangYubai);
    const shenZhiyao = byStudentNo.get(ACCOUNT_NUMBERS.shenZhiyao);
    const all = [main, chen, zhou, su, gu, wen, shenXinghui, baiRuoxi, xuQinghuan, jiangNian, xieYunshen, luZhixing, fuSinian, wenYan, luShian, jiangYubai, shenZhiyao];
    if (all.some((item) => !item)) {
      throw new Error('缺少关注关系相关用户');
    }
    const ids = (item: UserWithProfile | undefined): number => {
      if (!item) {
        throw new Error('缺少用户');
      }
      return item.id;
    };
    const mainId = ids(main);
    const follows = await prisma.follow.findMany({ orderBy: { id: 'asc' } });
    expect(follows).toHaveLength(32);
    expect(summary.counts.follows).toBe(32);
    expect(follows.some((follow) => follow.followerId === follow.followingId)).toBe(false);
    const followSet = new Set(follows.map((follow) => follow.followerId + '->' + follow.followingId));
    const hasFollow = (from: number, to: number): boolean => followSet.has(from + '->' + to);

    // 主↔陈、主↔周互关
    for (const peer of [ids(chen), ids(zhou)]) {
      expect(hasFollow(mainId, peer)).toBe(true);
      expect(hasFollow(peer, mainId)).toBe(true);
    }
    // 主单向关注苏晚晴、顾星河（非互关）
    for (const peer of [ids(su), ids(gu)]) {
      expect(hasFollow(mainId, peer)).toBe(true);
      expect(hasFollow(peer, mainId)).toBe(false);
    }
    // 温以宁、沈星回单向关注主（主未回关）
    for (const peer of [ids(wen), ids(shenXinghui)]) {
      expect(hasFollow(peer, mainId)).toBe(true);
      expect(hasFollow(mainId, peer)).toBe(false);
    }
    // 主账号没有预先关注所有候选：仅关注 4 人（陈、周、苏、顾）
    const mainFollowing = follows.filter((follow) => follow.followerId === mainId).map((follow) => follow.followingId).sort((a, b) => a - b);
    const mainFollowers = follows.filter((follow) => follow.followingId === mainId).map((follow) => follow.followerId).sort((a, b) => a - b);
    expect(mainFollowing).toEqual([ids(chen), ids(zhou), ids(su), ids(gu)].sort((a, b) => a - b));
    expect(mainFollowers).toEqual([ids(chen), ids(zhou), ids(wen), ids(shenXinghui)].sort((a, b) => a - b));
    expect(mainFollowing).toHaveLength(4);
    expect(mainFollowers).toHaveLength(4);
    expect(mainFollowing.length).toBeLessThan(31);

    // 其余用户间互关
    expect(hasFollow(ids(chen), ids(baiRuoxi))).toBe(true);
    expect(hasFollow(ids(baiRuoxi), ids(chen))).toBe(true);
    expect(hasFollow(ids(zhou), ids(shenXinghui))).toBe(true);
    expect(hasFollow(ids(shenXinghui), ids(zhou))).toBe(true);
    expect(hasFollow(ids(fuSinian), ids(wenYan))).toBe(true);
    expect(hasFollow(ids(wenYan), ids(fuSinian))).toBe(true);
    expect(hasFollow(ids(xuQinghuan), ids(jiangNian))).toBe(true);
    expect(hasFollow(ids(jiangNian), ids(xuQinghuan))).toBe(true);
    expect(hasFollow(ids(luZhixing), ids(xieYunshen))).toBe(true);
    expect(hasFollow(ids(xieYunshen), ids(luZhixing))).toBe(true);
    expect(hasFollow(ids(luShian), ids(jiangYubai))).toBe(true);
    expect(hasFollow(ids(jiangYubai), ids(luShian))).toBe(true);
    // 沈知遥 → 苏晚晴为单向（苏未回关）
    expect(hasFollow(ids(shenZhiyao), ids(su))).toBe(true);
    expect(hasFollow(ids(su), ids(shenZhiyao))).toBe(false);
    // 互关对数：9 对（18 条）；其余 14 条为单向
    const pairKeys = new Set(follows.map((follow) => buildPairKey(follow.followerId, follow.followingId)));
    let mutualPairCount = 0;
    for (const pairKey of pairKeys) {
      const [lowRaw, highRaw] = pairKey.split(':');
      const low = Number(lowRaw);
      const high = Number(highRaw);
      if (hasFollow(low, high) && hasFollow(high, low)) {
        mutualPairCount += 1;
      }
    }
    expect(mutualPairCount).toBe(9);
  });

  it('打卡历史：主+陈 7 次（过去 7 天，非今天，解锁 3/7 里程碑 同频初遇/默契冒泡）；主+周 2 次（过去 2 天，无成就）；无今日打卡', async () => {
    const main = byStudentNo.get(ACCOUNT_NUMBERS.main);
    const chen = byStudentNo.get(ACCOUNT_NUMBERS.chen);
    const zhou = byStudentNo.get(ACCOUNT_NUMBERS.zhou);
    if (!main || !chen || !zhou) {
      throw new Error('缺少主账号或关键搭子');
    }
    const todayKey = summary.todayKey;
    const nowTodayKey = getDateKey(new Date(), TZ);
    expect([nowTodayKey, shiftDateKey(nowTodayKey, -1)]).toContain(todayKey);
    const dayKey = (daysAgo: number): string => shiftDateKey(todayKey, -daysAgo);

    const mainChenKey = buildPairKey(main.id, chen.id);
    const mainZhouKey = buildPairKey(main.id, zhou.id);

    const allCheckins = await prisma.checkin.findMany({ orderBy: [{ date: 'asc' }, { id: 'asc' }] });
    expect(allCheckins).toHaveLength(9);
    expect(summary.counts.checkins).toBe(9);
    expect(allCheckins.filter((checkin) => checkin.date === todayKey)).toHaveLength(0);
    expect(allCheckins.filter((checkin) => checkin.date === nowTodayKey)).toHaveLength(0);

    // 主+陈
    const mainChen = allCheckins.filter((checkin) => checkin.pairKey === mainChenKey);
    expect(mainChen).toHaveLength(7);
    expect(mainChen.map((checkin) => checkin.date)).toEqual([7, 6, 5, 4, 3, 2, 1].map((daysAgo) => dayKey(daysAgo)));
    for (const checkin of mainChen) {
      expect(checkin.userAId).toBe(Math.min(main.id, chen.id));
      expect(checkin.userBId).toBe(Math.max(main.id, chen.id));
      expect(checkin.registeredById).toBe(chen.id);
      expect(getDateKey(checkin.createdAt, TZ)).toBe(checkin.date);
      expect(checkin.createdAt.getTime()).toBeLessThanOrEqual(generatedAtMs);
    }

    // 主+周
    const mainZhou = allCheckins.filter((checkin) => checkin.pairKey === mainZhouKey);
    expect(mainZhou).toHaveLength(2);
    expect(mainZhou.map((checkin) => checkin.date)).toEqual([2, 1].map((daysAgo) => dayKey(daysAgo)));
    for (const checkin of mainZhou) {
      expect(checkin.userAId).toBe(Math.min(main.id, zhou.id));
      expect(checkin.userBId).toBe(Math.max(main.id, zhou.id));
      expect(checkin.registeredById).toBe(zhou.id);
      expect(getDateKey(checkin.createdAt, TZ)).toBe(checkin.date);
    }
    // 其他用户没有打卡记录
    expect(allCheckins.filter((checkin) => checkin.pairKey !== mainChenKey && checkin.pairKey !== mainZhouKey)).toHaveLength(0);

    // 成就：仅主+陈的 3 与 7；unlockedAt = 第 3 次与第 7 次打卡日期
    const achievements = await prisma.friendshipAchievement.findMany({ orderBy: { milestone: 'asc' } });
    expect(achievements).toHaveLength(2);
    expect(summary.counts.achievements).toBe(2);
    for (const achievement of achievements) {
      expect(achievement.pairKey).toBe(mainChenKey);
      expect(achievement.userAId).toBe(Math.min(main.id, chen.id));
      expect(achievement.userBId).toBe(Math.max(main.id, chen.id));
      expect(achievement.unlockedAt.getTime()).toBeLessThanOrEqual(generatedAtMs);
    }
    expect(achievements.map((achievement) => achievement.milestone)).toEqual([3, 7]);
    const milestone3 = achievements.find((achievement) => achievement.milestone === 3);
    const milestone7 = achievements.find((achievement) => achievement.milestone === 7);
    if (!milestone3 || !milestone7) {
      throw new Error('缺少成就里程碑');
    }
    expect(getDateKey(milestone3.unlockedAt, TZ)).toBe(dayKey(5));
    expect(getDateKey(milestone7.unlockedAt, TZ)).toBe(dayKey(1));
    // unlockedAt 与第 3 / 第 7 次打卡同日期（同刻）
    expect(milestone3.unlockedAt.getTime()).toBe(mainChen[2].createdAt.getTime());
    expect(milestone7.unlockedAt.getTime()).toBe(mainChen[6].createdAt.getTime());
    // 主+周无成就；任何低于门槛的里程碑都不存在
    expect(achievements.some((achievement) => achievement.pairKey === mainZhouKey)).toBe(false);

    // 下一里程碑（shared 规则）：主+陈（7 次）→ 15 次「心动气泡」；主+周（2 次）→ 3 次「同频初遇」
    const nextMainChen = getNextMilestone(mainChen.length);
    expect(nextMainChen).toMatchObject({ key: 'heartbeat-bubble', threshold: 15, title: '心动气泡' });
    const nextMainZhou = getNextMilestone(mainZhou.length);
    expect(nextMainZhou).toMatchObject({ key: 'first-meet', threshold: 3, title: '同频初遇' });
  });

  it('私聊：主↔陈昨日 3 条来自陈的未读消息（主无已读状态或 lastRead=0）；主↔周前日已读（双方 lastRead=最大消息 id）；今日无任何消息、无今日打卡', async () => {
    const main = byStudentNo.get(ACCOUNT_NUMBERS.main);
    const chen = byStudentNo.get(ACCOUNT_NUMBERS.chen);
    const zhou = byStudentNo.get(ACCOUNT_NUMBERS.zhou);
    const baiRuoxi = byStudentNo.get(ACCOUNT_NUMBERS.baiRuoxi);
    if (!main || !chen || !zhou || !baiRuoxi) {
      throw new Error('缺少聊天相关用户');
    }
    const todayKey = summary.todayKey;
    const nowTodayKey = getDateKey(new Date(), TZ);
    const dayKey = (daysAgo: number): string => shiftDateKey(todayKey, -daysAgo);

    const messages = await prisma.chatMessage.findMany({ orderBy: { id: 'asc' } });
    expect(messages).toHaveLength(23);
    expect(summary.counts.chatMessages).toBe(23);
    // 全部消息均为历史消息，且不在今天（避免误触发今日打卡资格）
    for (const message of messages) {
      const key = getDateKey(message.createdAt, TZ);
      expect(key).not.toBe(todayKey);
      expect(key).not.toBe(nowTodayKey);
      expect(message.createdAt.getTime()).toBeLessThanOrEqual(generatedAtMs);
      expect(message.pairKey).toBe(buildPairKey(message.senderId, message.receiverId));
      expect(message.type).toBe('TEXT');
      expect(message.text).toBeTruthy();
      expect(Array.from(message.text ?? '').length).toBeLessThanOrEqual(500);
      expect(message.imageUrl).toBeNull();
    }

    const mainChenKey = buildPairKey(main.id, chen.id);
    const mainZhouKey = buildPairKey(main.id, zhou.id);
    const mainChenMessages = messages.filter((message) => message.pairKey === mainChenKey);
    const mainZhouMessages = messages.filter((message) => message.pairKey === mainZhouKey);
    expect(mainChenMessages).toHaveLength(5);
    expect(mainZhouMessages).toHaveLength(4);

    // 主↔陈：昨日消息；陈→主 3 条；主未读，陈已读
    expect(mainChenMessages.every((message) => getDateKey(message.createdAt, TZ) === dayKey(1))).toBe(true);
    const fromChen = mainChenMessages.filter((message) => message.senderId === chen.id && message.receiverId === main.id);
    expect(fromChen).toHaveLength(3);
    expect(mainChenMessages.filter((message) => message.senderId === main.id && message.receiverId === chen.id)).toHaveLength(2);

    const mainReadChen = await prisma.chatReadState.findUnique({
      where: { userId_peerId: { userId: main.id, peerId: chen.id } },
    });
    expect(mainReadChen === null || mainReadChen.lastReadMessageId === 0).toBe(true);
    expect(await unreadFor(main.id, chen.id)).toBe(3);
    const chenReadMain = await prisma.chatReadState.findUnique({
      where: { userId_peerId: { userId: chen.id, peerId: main.id } },
    });
    if (!chenReadMain) {
      throw new Error('陈一诺缺少对主账号的已读状态');
    }
    expect(chenReadMain.lastReadMessageId).toBe(Math.max(...mainChenMessages.map((message) => message.id)));
    expect(chenReadMain.updatedAt.getTime()).toBeLessThanOrEqual(generatedAtMs);
    expect(await unreadFor(chen.id, main.id)).toBe(0);

    // 主↔周：前日消息；双方已读（lastRead = 最大消息 id）
    expect(mainZhouMessages.every((message) => getDateKey(message.createdAt, TZ) === dayKey(2))).toBe(true);
    const maxMainZhouId = Math.max(...mainZhouMessages.map((message) => message.id));
    const mainReadZhou = await prisma.chatReadState.findUnique({
      where: { userId_peerId: { userId: main.id, peerId: zhou.id } },
    });
    const zhouReadMain = await prisma.chatReadState.findUnique({
      where: { userId_peerId: { userId: zhou.id, peerId: main.id } },
    });
    if (!mainReadZhou || !zhouReadMain) {
      throw new Error('主↔周缺少已读状态');
    }
    expect(mainReadZhou.lastReadMessageId).toBe(maxMainZhouId);
    expect(zhouReadMain.lastReadMessageId).toBe(maxMainZhouId);
    expect(await unreadFor(main.id, zhou.id)).toBe(0);
    expect(await unreadFor(zhou.id, main.id)).toBe(0);

    // 其他用户间历史消息（白若溪对陈一诺有 2 条未读）；主账号总聊天未读 = 3
    expect(await unreadFor(baiRuoxi.id, chen.id)).toBe(2);
    expect(await unreadFor(chen.id, baiRuoxi.id)).toBe(0);
    const mainUnreadChat = await unreadFor(main.id, chen.id) + await unreadFor(main.id, zhou.id);
    expect(mainUnreadChat).toBe(3);
    // 其他聊天对全部已读（除白若溪外无未读）
    const readStates = await prisma.chatReadState.findMany();
    expect(readStates).toHaveLength(14);
    expect(summary.counts.chatReadStates).toBe(14);
    expect(readStates.some((state) => state.userId === main.id && state.peerId === chen.id)).toBe(false);
    for (const state of readStates) {
      const pairKey = buildPairKey(state.userId, state.peerId);
      const pairMessages = messages.filter((message) => message.pairKey === pairKey);
      expect(state.lastReadMessageId).toBe(Math.max(...pairMessages.map((message) => message.id)));
      expect(state.updatedAt.getTime()).toBeLessThanOrEqual(generatedAtMs);
    }
  });

  it('动态：15 条原创（14 ACTIVE + 1 REMOVED）+ 4 条 ACTIVE 引用转发；覆盖纯文字/1/2/3/4/6 图/视频；1 条引用已下架原创（quotedUnavailable 条件）', async () => {
    const main = byStudentNo.get(ACCOUNT_NUMBERS.main);
    if (!main) {
      throw new Error('缺少主账号');
    }
    const posts = await prisma.post.findMany({
      include: { media: { orderBy: { sortOrder: 'asc' } }, author: { include: { school: true, profile: true } } },
      orderBy: { id: 'asc' },
    });
    expect(posts).toHaveLength(19);
    expect(summary.counts.posts).toBe(19);

    const originals = posts.filter((post) => post.repostOfId === null);
    const reposts = posts.filter((post) => post.repostOfId !== null);
    expect(originals).toHaveLength(15);
    expect(reposts).toHaveLength(4);
    expect(summary.counts.originals).toBe(15);
    expect(summary.counts.reposts).toBe(4);
    expect(originals.filter((post) => post.status === 'ACTIVE')).toHaveLength(14);
    expect(originals.filter((post) => post.status === 'REMOVED')).toHaveLength(1);
    expect(summary.counts.activeOriginals).toBe(14);
    expect(summary.counts.removedOriginals).toBe(1);
    expect(reposts.every((post) => post.status === 'ACTIVE')).toBe(true);
    expect(summary.counts.activeReposts).toBe(4);

    // 所有动态的时间、作者与内容约束
    for (const post of posts) {
      expect(post.createdAt.getTime()).toBeLessThanOrEqual(generatedAtMs);
      expect(post.author.status).toBe('ACTIVE');
      expect(post.author.onboardingCompleted).toBe(true);
      expect(post.author.profile).not.toBeNull();
      expect(Array.from(post.content).length).toBeLessThanOrEqual(post.repostOfId === null ? 1000 : 300);
      expect(post.content.trim().length).toBeGreaterThan(0);
    }
    // 四校作者均有动态；主账号与搭子均有动态
    expect(sameSet(posts.map((post) => post.author.school.code), EXPECTED_SCHOOLS.map((school) => school.code))).toBe(true);
    expect(posts.some((post) => post.authorId === main.id)).toBe(true);
    expect(posts.filter((post) => post.authorId === main.id && post.repostOfId === null && post.status === 'ACTIVE').length).toBeGreaterThanOrEqual(1);

    // 原创媒体形态覆盖
    const signature = (media: Array<{ type: string }>): string => {
      if (media.length === 0) {
        return 'TEXT';
      }
      if (media.some((item) => item.type === 'VIDEO')) {
        return 'VIDEO:' + media.length;
      }
      return 'IMAGE:' + media.length;
    };
    const activeOriginalSignatures = new Set(
      originals.filter((post) => post.status === 'ACTIVE').map((post) => signature(post.media)),
    );
    expect(sameSet(activeOriginalSignatures, ['TEXT', 'IMAGE:1', 'IMAGE:2', 'IMAGE:3', 'IMAGE:4', 'IMAGE:6', 'VIDEO:1'])).toBe(true);
    // 引用转发不带媒体
    for (const repost of reposts) {
      expect(repost.media).toHaveLength(0);
    }

    // 媒体 URL 合法、文件存在于临时 uploads
    const allMedia = posts.flatMap((post) => post.media);
    expect(allMedia).toHaveLength(26);
    expect(summary.counts.postMedia).toBe(26);
    expect(allMedia.filter((media) => media.type === 'VIDEO')).toHaveLength(1);
    expect(allMedia.filter((media) => media.type === 'IMAGE')).toHaveLength(25);
    const imageUrls = new Set<string>();
    for (const post of posts) {
      post.media.forEach((media, index) => {
        expect(media.sortOrder).toBe(index);
        if (media.type === 'VIDEO') {
          expect(media.url).toBe('/uploads/post-video/seed-campus.mp4');
        } else {
          expect(media.url).toMatch(/^\/uploads\/post-image\/seed-post-(0[1-8])\.jpg$/);
          imageUrls.add(media.url);
        }
        const relative = media.url.replace(/^\/uploads\//, '');
        const filePath = path.join(uploadDir, relative);
        expect(fs.existsSync(filePath)).toBe(true);
        expect(fs.statSync(filePath).size).toBeGreaterThan(0);
      });
    }
    expect(imageUrls.size).toBe(8);

    // 被下架的原创：REMOVED + 管理员信息；其作者不是主账号；无媒体/点赞/评论残留
    const removedOriginals = originals.filter((post) => post.status === 'REMOVED');
    expect(removedOriginals).toHaveLength(1);
    const removedPost = removedOriginals[0];
    expect(removedPost.authorId).not.toBe(main.id);
    expect(removedPost.removedAt).not.toBeNull();
    expect(removedPost.removedByAdminId).toBe(summary.admin.id);
    expect(removedPost.removalReason).toBeTruthy();
    expect(removedPost.media).toHaveLength(0);
    expect((removedPost.removedAt as Date).getTime()).toBeLessThanOrEqual(generatedAtMs);
    expect(await prisma.postLike.count({ where: { postId: removedPost.id } })).toBe(0);
    expect(await prisma.comment.count({ where: { postId: removedPost.id } })).toBe(0);
    for (const original of originals.filter((post) => post.status === 'ACTIVE')) {
      expect(original.removedAt).toBeNull();
      expect(original.removedByAdminId).toBeNull();
      expect(original.removalReason).toBeNull();
    }

    // 引用转发：恰好 1 条指向 REMOVED 原创（API quotedUnavailable 条件），其余指向 ACTIVE 原创
    const removedId = removedPost.id;
    const quotingRemoved = reposts.filter((repost) => repost.repostOfId === removedId);
    expect(quotingRemoved).toHaveLength(1);
    expect(quotingRemoved[0].status).toBe('ACTIVE');
    const others = reposts.filter((repost) => repost.repostOfId !== removedId);
    expect(others).toHaveLength(3);
    for (const repost of others) {
      const target = originals.find((post) => post.id === repost.repostOfId);
      expect(target).toBeDefined();
      expect(target?.status).toBe('ACTIVE');
    }
    // 原动态的 repostCount 由直接引用转发派生（无冗余计数）：P1 被 2 条转发、P2 被 1 条、REMOVED 被 1 条
    const repostsByTarget = new Map<number, number>();
    for (const repost of reposts) {
      repostsByTarget.set(repost.repostOfId as number, (repostsByTarget.get(repost.repostOfId as number) ?? 0) + 1);
    }
    expect(Math.max(...repostsByTarget.values())).toBe(2);
    expect(repostsByTarget.get(removedId)).toBe(1);

    // 主账号动态 P1：3 图；被陈一诺/周予安/苏晚晴/沈知遥点赞，被周予安/陈一诺/苏晚晴评论（用于未读通知与互动演示）
    const mainOriginal = originals.find((post) => post.authorId === main.id && post.status === 'ACTIVE' && post.media.length === 3);
    if (!mainOriginal) {
      throw new Error('缺少主账号 3 图动态');
    }
    const likesOnMain = await prisma.postLike.findMany({ where: { postId: mainOriginal.id } });
    const commentsOnMain = await prisma.comment.findMany({ where: { postId: mainOriginal.id, status: 'ACTIVE' } });
    expect(likesOnMain).toHaveLength(4);
    expect(commentsOnMain).toHaveLength(3);
    const chen = byStudentNo.get(ACCOUNT_NUMBERS.chen);
    const zhou = byStudentNo.get(ACCOUNT_NUMBERS.zhou);
    if (!chen || !zhou) {
      throw new Error('缺少搭子');
    }
    expect(likesOnMain.map((like) => like.userId).sort((a, b) => a - b)).toContain(chen.id);
    expect(likesOnMain.map((like) => like.userId).sort((a, b) => a - b)).toContain(zhou.id);
    expect(commentsOnMain.map((comment) => comment.authorId)).toContain(chen.id);
    expect(commentsOnMain.map((comment) => comment.authorId)).toContain(zhou.id);

    // 点赞/评论总量（种子分布）
    expect(await prisma.postLike.count()).toBe(54);
    expect(summary.counts.likes).toBe(54);
    expect(await prisma.comment.count()).toBe(38);
    expect(summary.counts.comments).toBe(38);
    const allComments = await prisma.comment.findMany({ orderBy: { id: 'asc' } });
    for (const comment of allComments) {
      expect(comment.status).toBe('ACTIVE');
      expect(Array.from(comment.content).length).toBeGreaterThanOrEqual(1);
      expect(Array.from(comment.content).length).toBeLessThanOrEqual(300);
      expect(comment.createdAt.getTime()).toBeLessThanOrEqual(generatedAtMs);
      const post = posts.find((item) => item.id === comment.postId);
      expect(post).toBeDefined();
      expect(post?.status).toBe('ACTIVE');
      expect(comment.authorId).not.toBe(post?.authorId);
    }
    const allLikes = await prisma.postLike.findMany();
    for (const like of allLikes) {
      expect(like.createdAt.getTime()).toBeLessThanOrEqual(generatedAtMs);
      const post = posts.find((item) => item.id === like.postId);
      expect(post).toBeDefined();
      expect(post?.status).toBe('ACTIVE');
      expect(like.userId).not.toBe(post?.authorId);
    }
  });

  it('举报：2 条 PENDING（1 动态、1 评论，目标 ACTIVE 且非主账号内容）+ 1 条 RESOLVED（REMOVE_CONTENT，管理员处理，举报人收到 REPORT_RESULT）', async () => {
    const main = byStudentNo.get(ACCOUNT_NUMBERS.main);
    const baiRuoxi = byStudentNo.get(ACCOUNT_NUMBERS.baiRuoxi);
    const xuQinghuan = byStudentNo.get(ACCOUNT_NUMBERS.xuQinghuan);
    const jiangNian = byStudentNo.get(ACCOUNT_NUMBERS.jiangNian);
    if (!main || !baiRuoxi || !xuQinghuan || !jiangNian) {
      throw new Error('缺少举报相关用户');
    }
    const reports = await prisma.report.findMany({ orderBy: { id: 'asc' } });
    expect(reports).toHaveLength(3);
    expect(summary.counts.pendingReports).toBe(2);
    expect(summary.counts.resolvedReports).toBe(1);
    expect(reports.filter((report) => report.status === 'PENDING')).toHaveLength(2);
    expect(reports.filter((report) => report.status === 'RESOLVED')).toHaveLength(1);
    // 同一举报人对同一目标只有一条
    expect(new Set(reports.map((report) => report.reporterId + ':' + report.targetType + ':' + report.targetId)).size).toBe(3);

    const pending = reports.filter((report) => report.status === 'PENDING');
    const pendingPostReport = pending.find((report) => report.targetType === 'POST');
    const pendingCommentReport = pending.find((report) => report.targetType === 'COMMENT');
    if (!pendingPostReport || !pendingCommentReport) {
      throw new Error('缺少待处理举报（动态 / 评论）');
    }
    for (const report of pending) {
      expect(report.action).toBeNull();
      expect(report.handledByAdminId).toBeNull();
      expect(report.handledAt).toBeNull();
      expect(report.reporterId).not.toBe(main.id);
      expect(report.createdAt.getTime()).toBeLessThanOrEqual(generatedAtMs);
    }
    // 待处理动态举报：目标为 ACTIVE 动态，作者非主账号
    const pendingPost = await prisma.post.findUnique({ where: { id: pendingPostReport.targetId } });
    expect(pendingPost).not.toBeNull();
    expect(pendingPost?.status).toBe('ACTIVE');
    expect(pendingPost?.authorId).not.toBe(main.id);
    // 待处理评论举报：目标为 ACTIVE 评论、所属动态 ACTIVE、评论作者非主账号
    const pendingComment = await prisma.comment.findUnique({ where: { id: pendingCommentReport.targetId } });
    expect(pendingComment).not.toBeNull();
    expect(pendingComment?.status).toBe('ACTIVE');
    expect(pendingComment?.authorId).not.toBe(main.id);
    const pendingCommentPost = pendingComment ? await prisma.post.findUnique({ where: { id: pendingComment.postId } }) : null;
    expect(pendingCommentPost?.status).toBe('ACTIVE');
    expect(pendingCommentPost?.authorId).not.toBe(main.id);

    // 已处理举报：REMOVE_CONTENT 目标为已下架动态；管理员 admin；备注与时间齐全
    const resolved = reports.filter((report) => report.status === 'RESOLVED')[0];
    expect(resolved.action).toBe('REMOVE_CONTENT');
    expect(resolved.handledByAdminId).toBe(summary.admin.id);
    expect(resolved.handledAt).not.toBeNull();
    expect(resolved.resolutionNote).toBeTruthy();
    expect(Array.from(resolved.resolutionNote ?? '').length).toBeLessThanOrEqual(200);
    expect(resolved.detail).toBeTruthy();
    expect(Array.from(resolved.detail ?? '').length).toBeLessThanOrEqual(200);
    expect(resolved.createdAt.getTime()).toBeLessThanOrEqual((resolved.handledAt as Date).getTime());
    expect((resolved.handledAt as Date).getTime()).toBeLessThanOrEqual(generatedAtMs);
    expect(resolved.reporterId).toBe(baiRuoxi.id);
    const resolvedTarget = await prisma.post.findUnique({ where: { id: resolved.targetId } });
    expect(resolvedTarget?.status).toBe('REMOVED');
    expect(resolvedTarget?.removedByAdminId).toBe(summary.admin.id);
    expect(resolvedTarget?.removedAt?.getTime()).toBe((resolved.handledAt as Date).getTime());
    expect(resolvedTarget?.removalReason).toBe(resolved.resolutionNote);

    // 举报目标不得是主账号自己的内容（待处理目标作者已断言非主；已处理目标作者也非主）
    expect(resolvedTarget?.authorId).not.toBe(main.id);

    // REPORT_RESULT：仅给已处理举报的举报人；actor=null；message 按规格；待处理举报人没有结果通知
    const reportResults = await prisma.notification.findMany({ where: { type: 'REPORT_RESULT' } });
    expect(reportResults).toHaveLength(1);
    const result = reportResults[0];
    expect(result.userId).toBe(baiRuoxi.id);
    expect(result.actorId).toBeNull();
    expect(result.postId).toBeNull();
    expect(result.commentId).toBeNull();
    expect(result.message).toBe('你的举报已处理，相关内容已下架');
    expect(result.message).toBe(REPORT_RESULT_MESSAGES.REMOVE_CONTENT);
    expect(result.createdAt.getTime()).toBe((resolved.handledAt as Date).getTime());
    expect(result.readAt).not.toBeNull();
    const pendingReporters = new Set(pending.map((report) => report.reporterId));
    expect(reportResults.some((notification) => pendingReporters.has(notification.userId))).toBe(false);
    // 待处理举报的举报人（许清欢、姜念）不因待处理举报收到通知
    expect(await prisma.notification.count({ where: { userId: xuQinghuan.id, type: 'REPORT_RESULT' } })).toBe(0);
    expect(await prisma.notification.count({ where: { userId: jiangNian.id, type: 'REPORT_RESULT' } })).toBe(0);
  });

  it('通知：主账号 9 未读 / 6 已读（关注、互关、点赞、评论、引用转发、成就）；其他用户有通知；ACHIEVEMENT 与成就/搭子/文案一致；关系与关联字段自洽', async () => {
    const main = byStudentNo.get(ACCOUNT_NUMBERS.main);
    const chen = byStudentNo.get(ACCOUNT_NUMBERS.chen);
    const zhou = byStudentNo.get(ACCOUNT_NUMBERS.zhou);
    const baiRuoxi = byStudentNo.get(ACCOUNT_NUMBERS.baiRuoxi);
    if (!main || !chen || !zhou || !baiRuoxi) {
      throw new Error('缺少通知相关用户');
    }
    const notifications = await prisma.notification.findMany({ orderBy: { id: 'asc' } });
    expect(notifications).toHaveLength(130);
    expect(summary.counts.notifications).toBe(130);
    expect(summary.counts.mainUnreadNotifications).toBe(9);

    const posts = await prisma.post.findMany({ include: { media: true } });
    const comments = await prisma.comment.findMany();
    const postsById = new Map(posts.map((post) => [post.id, post]));
    const commentsById = new Map(comments.map((comment) => [comment.id, comment]));
    const userIds = new Set(users.map((user) => user.id));
    const removedPostId = posts.find((post) => post.status === 'REMOVED')?.id;

    for (const notification of notifications) {
      expect(notification.createdAt.getTime()).toBeLessThanOrEqual(generatedAtMs);
      if (notification.actorId !== null) {
        expect(userIds.has(notification.actorId)).toBe(true);
      }
      if (notification.readAt !== null) {
        expect(notification.readAt.getTime()).toBeGreaterThanOrEqual(notification.createdAt.getTime());
        expect(notification.readAt.getTime()).toBeLessThanOrEqual(generatedAtMs);
      }
      if (notification.postId !== null) {
        expect(notification.postId).not.toBe(removedPostId);
        expect(postsById.has(notification.postId)).toBe(true);
      }
      if (notification.commentId !== null) {
        expect(commentsById.has(notification.commentId)).toBe(true);
      }
      switch (notification.type) {
        case 'FOLLOW':
        case 'MUTUAL_FOLLOW': {
          expect(notification.actorId).not.toBeNull();
          expect(notification.postId).toBeNull();
          expect(notification.commentId).toBeNull();
          expect(notification.message).toBeNull();
          expect(notification.actorId).not.toBe(notification.userId);
          break;
        }
        case 'LIKE': {
          expect(notification.actorId).not.toBeNull();
          expect(notification.postId).not.toBeNull();
          expect(notification.commentId).toBeNull();
          expect(notification.message).toBeNull();
          break;
        }
        case 'COMMENT': {
          expect(notification.actorId).not.toBeNull();
          expect(notification.postId).not.toBeNull();
          expect(notification.commentId).not.toBeNull();
          expect(notification.message).toBeNull();
          const comment = commentsById.get(notification.commentId as number);
          expect(comment?.postId).toBe(notification.postId);
          break;
        }
        case 'REPOST': {
          expect(notification.actorId).not.toBeNull();
          expect(notification.postId).not.toBeNull();
          expect(notification.commentId).toBeNull();
          expect(notification.message).toBeNull();
          const post = postsById.get(notification.postId as number);
          expect(post?.repostOfId).not.toBeNull();
          break;
        }
        case 'ACHIEVEMENT': {
          expect(notification.actorId).not.toBeNull();
          expect(notification.postId).toBeNull();
          expect(notification.commentId).toBeNull();
          expect(notification.message).toMatch(/^你们解锁了成就卡片「.+」$/);
          break;
        }
        case 'REPORT_RESULT': {
          expect(notification.actorId).toBeNull();
          expect(notification.postId).toBeNull();
          expect(notification.commentId).toBeNull();
          expect(notification.message).not.toBeNull();
          break;
        }
        default:
          throw new Error('未知通知类型：' + notification.type);
      }
    }

    // 主账号：9 未读 / 6 已读
    const mainNotifications = notifications.filter((notification) => notification.userId === main.id);
    const mainUnread = mainNotifications.filter((notification) => notification.readAt === null);
    const mainRead = mainNotifications.filter((notification) => notification.readAt !== null);
    expect(mainUnread).toHaveLength(9);
    expect(mainRead).toHaveLength(6);
    expect(countByType(mainUnread)).toEqual({
      MUTUAL_FOLLOW: 1,
      FOLLOW: 2,
      ACHIEVEMENT: 1,
      LIKE: 2,
      COMMENT: 2,
      REPOST: 1,
    });
    expect(countByType(mainRead)).toEqual({
      MUTUAL_FOLLOW: 1,
      ACHIEVEMENT: 1,
      LIKE: 2,
      COMMENT: 1,
      REPOST: 1,
    });
    // 主账号未读来源：周予安互关、温以宁/沈星回关注、陈一诺成就、陈/周点赞、周/陈评论、陈引用转发
    const unreadActors = new Set(mainUnread.map((notification) => notification.actorId));
    expect(unreadActors.has(zhou.id)).toBe(true);
    expect(unreadActors.has(chen.id)).toBe(true);
    expect(unreadActors.has(byStudentNo.get(ACCOUNT_NUMBERS.wenYining)!.id)).toBe(true);
    expect(unreadActors.has(byStudentNo.get(ACCOUNT_NUMBERS.shenXinghui)!.id)).toBe(true);
    const mainUnreadFollow = mainUnread.filter((notification) => notification.type === 'FOLLOW').map((notification) => notification.actorId);
    expect(sameSet(mainUnreadFollow, [byStudentNo.get(ACCOUNT_NUMBERS.wenYining)!.id, byStudentNo.get(ACCOUNT_NUMBERS.shenXinghui)!.id])).toBe(true);
    const mainUnreadMutual = mainUnread.filter((notification) => notification.type === 'MUTUAL_FOLLOW');
    expect(mainUnreadMutual).toHaveLength(1);
    expect(mainUnreadMutual[0].actorId).toBe(zhou.id);
    const mainReadMutual = mainRead.filter((notification) => notification.type === 'MUTUAL_FOLLOW');
    expect(mainReadMutual).toHaveLength(1);
    expect(mainReadMutual[0].actorId).toBe(chen.id);

    // ACHIEVEMENT：恰好 2 条，均给主账号，actor 为陈一诺；文案含卡片标题，解锁时间与成就一致
    const achievementNotifications = notifications.filter((notification) => notification.type === 'ACHIEVEMENT');
    expect(achievementNotifications).toHaveLength(2);
    const achievements = await prisma.friendshipAchievement.findMany({ orderBy: { milestone: 'asc' } });
    const achievementByMilestone = new Map(achievements.map((achievement) => [achievement.milestone, achievement]));
    const milestone3 = achievementByMilestone.get(3);
    const milestone7 = achievementByMilestone.get(7);
    if (!milestone3 || !milestone7) {
      throw new Error('缺少成就记录');
    }
    for (const notification of achievementNotifications) {
      expect(notification.userId).toBe(main.id);
      expect(notification.actorId).toBe(chen.id);
      expect(notification.postId).toBeNull();
      expect(notification.commentId).toBeNull();
    }
    const ach3 = achievementNotifications.find((notification) => notification.message?.includes('同频初遇'));
    const ach7 = achievementNotifications.find((notification) => notification.message?.includes('默契冒泡'));
    if (!ach3 || !ach7) {
      throw new Error('缺少成就通知文案');
    }
    expect(ach3.message).toBe('你们解锁了成就卡片「同频初遇」');
    expect(ach7.message).toBe('你们解锁了成就卡片「默契冒泡」');
    expect(getDateKey(ach3.createdAt, TZ)).toBe(getDateKey(milestone3.unlockedAt, TZ));
    expect(getDateKey(ach7.createdAt, TZ)).toBe(getDateKey(milestone7.unlockedAt, TZ));
    expect(ach3.readAt).not.toBeNull();
    expect(ach7.readAt).toBeNull();

    // 其他用户：有通知，且部分有未读；陈一诺、周予安各有 1 条未读
    const distinctRecipients = new Set(notifications.map((notification) => notification.userId));
    expect(distinctRecipients.size).toBe(24);
    expect(distinctRecipients.size).toBeGreaterThanOrEqual(20);
    for (const user of [chen, zhou]) {
      const own = notifications.filter((notification) => notification.userId === user.id);
      expect(own.length).toBeGreaterThanOrEqual(1);
      expect(own.filter((notification) => notification.readAt === null)).toHaveLength(1);
    }
    expect(notifications.filter((notification) => notification.userId === baiRuoxi.id && notification.type === 'REPORT_RESULT')).toHaveLength(1);
    // 非主账号的未读通知总数 > 0（多个用户有未读）
    expect(notifications.filter((notification) => notification.userId !== main.id && notification.readAt === null).length).toBeGreaterThanOrEqual(10);
  });

  it('候选覆盖：主账号在四个单项 REQUIRE 与四项 REQUIRE（完全契合）下各至少 1 个候选；软排除（关注 + 最近 5 次扭蛋）后仍可抽到候选', async () => {
    const main = byStudentNo.get(ACCOUNT_NUMBERS.main);
    if (!main || !main.profile) {
      throw new Error('缺少主账号');
    }
    const viewer = profileOf(main);
    const mainGender = { gender: main.profile.gender as Gender, preferredGender: main.profile.preferredGender as GenderPreference };
    const others = users.filter((user) => user.id !== main.id && user.onboardingCompleted && user.profile);
    // 主账号 ANY + 所有候选偏好组合均接受 FEMALE 主账号 → 硬条件池（性别过滤后）为其余 31 人
    const eligible = others.filter((user) => {
      const candidateProfile = user.profile;
      if (!candidateProfile) {
        return false;
      }
      return bothAcceptGenders(mainGender, {
        gender: candidateProfile.gender as Gender,
        preferredGender: candidateProfile.preferredGender as GenderPreference,
      });
    });
    expect(eligible).toHaveLength(31);

    const hardCandidates = (criteria: MatchCriteria): UserWithProfile[] =>
      eligible.filter((candidate) => meetsRequirements(criteria, computeCompatibility(viewer, profileOf(candidate))));

    const dims = ['mbti', 'zodiac', 'personality', 'hobby'] as const;
    const base: MatchCriteria = { mbti: 'IGNORE', zodiac: 'IGNORE', personality: 'IGNORE', hobby: 'IGNORE' };
    for (const dim of dims) {
      const criteria: MatchCriteria = { ...base, [dim]: 'REQUIRE' };
      const candidates = hardCandidates(criteria);
      expect(candidates.length).toBeGreaterThanOrEqual(1);
    }

    // 完全契合 = 四项 REQUIRE
    const fullCriteria: MatchCriteria = { mbti: 'REQUIRE', zodiac: 'REQUIRE', personality: 'REQUIRE', hobby: 'REQUIRE' };
    const fullCandidates = hardCandidates(fullCriteria);
    expect(fullCandidates.length).toBeGreaterThanOrEqual(1);
    const fullNumbers = new Set(fullCandidates.map((candidate) => candidate.studentNo));
    // 数据设计：沈知遥、江晚吟、苏木、叶知秋（以及已关注的陈一诺）满足四项必须
    for (const number of ['20230103', '20230303', '20230308', '20230306']) {
      expect(fullNumbers.has(number)).toBe(true);
    }
    expect(fullNumbers.has(ACCOUNT_NUMBERS.chen)).toBe(true);

    // 软排除 = 主账号已关注 ∪ 最近 5 次扭蛋 targetId
    const follows = await prisma.follow.findMany({ where: { followerId: main.id } });
    const followedIds = new Set(follows.map((follow) => follow.followingId));
    expect(sameSet(followedIds, [
      byStudentNo.get(ACCOUNT_NUMBERS.chen)!.id,
      byStudentNo.get(ACCOUNT_NUMBERS.zhou)!.id,
      byStudentNo.get(ACCOUNT_NUMBERS.su)!.id,
      byStudentNo.get(ACCOUNT_NUMBERS.gu)!.id,
    ])).toBe(true);
    const recentDraws = await prisma.matchDraw.findMany({
      where: { userId: main.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 5,
    });
    expect(recentDraws).toHaveLength(1);
    const excluded = new Set<number>([...followedIds, ...recentDraws.map((draw) => draw.targetId)]);
    expect(excluded.size).toBe(5);

    // 完全契合：软排除后仍非空，且至少保留沈知遥、江晚吟（非关注、非最近扭蛋）
    const remainingFull = fullCandidates.filter((candidate) => !excluded.has(candidate.id));
    expect(remainingFull.length).toBeGreaterThanOrEqual(1);
    const remainingNumbers = new Set(remainingFull.map((candidate) => candidate.studentNo));
    expect(remainingNumbers.has('20230103')).toBe(true);
    expect(remainingNumbers.has('20230303')).toBe(true);
    // 各单项必须：软排除后仍非空（软排除只影响优先，不导致无结果）
    for (const dim of dims) {
      const criteria: MatchCriteria = { ...base, [dim]: 'REQUIRE' };
      const remaining = hardCandidates(criteria).filter((candidate) => !excluded.has(candidate.id));
      expect(remaining.length).toBeGreaterThanOrEqual(1);
    }
    // 回退语义可演示：已关注的陈一诺仍在硬条件池中（软排除不影响硬条件资格）
    expect(fullCandidates.some((candidate) => candidate.id === byStudentNo.get(ACCOUNT_NUMBERS.chen)!.id)).toBe(true);
  });

  it('扭蛋历史（可选种子）：主账号恰 1 条 MatchDraw → 贺清和（easy 预设、快照兼容度自洽、非互关）', async () => {
    const main = byStudentNo.get(ACCOUNT_NUMBERS.main);
    const he = byStudentNo.get(ACCOUNT_NUMBERS.heQinghe);
    if (!main || !he) {
      throw new Error('缺少主账号或扭蛋目标');
    }
    expect(he.profile?.nickname).toBe('贺清和');
    expect(he.school.code).toBe('LJ');
    const draws = await prisma.matchDraw.findMany({ orderBy: { id: 'asc' } });
    expect(draws).toHaveLength(1);
    expect(summary.counts.matchDraws).toBe(1);
    const draw = draws[0];
    expect(draw.userId).toBe(main.id);
    expect(draw.targetId).toBe(he.id);
    expect(draw.createdAt.getTime()).toBeLessThanOrEqual(generatedAtMs);
    const criteria = JSON.parse(draw.criteriaJson) as MatchCriteria;
    expect(criteria).toEqual({
      mbti: MATCH_PRESETS.easy.criteria.mbti,
      zodiac: MATCH_PRESETS.easy.criteria.zodiac,
      personality: MATCH_PRESETS.easy.criteria.personality,
      hobby: MATCH_PRESETS.easy.criteria.hobby,
    });
    expect(criteria).toEqual({ mbti: 'PREFER', zodiac: 'PREFER', personality: 'PREFER', hobby: 'PREFER' });
    const breakdown = JSON.parse(draw.breakdownJson) as CompatibilityBreakdown;
    const expectedBreakdown = computeCompatibility(profileOf(main), profileOf(he));
    expect(breakdown).toEqual(expectedBreakdown);
    expect(draw.compatibility).toBe(expectedBreakdown.total);
    expect(draw.compatibility).toBeGreaterThanOrEqual(0);
    expect(draw.compatibility).toBeLessThanOrEqual(100);
    // 目标当前可用（ACTIVE + 已完善 + 有资料）——历史列表可展示
    expect(he.status).toBe('ACTIVE');
    expect(he.onboardingCompleted).toBe(true);
    expect(he.profile).not.toBeNull();
    // 主账号与贺清和非互关（不预先关注所有候选）
    const [low, high] = [Math.min(main.id, he.id), Math.max(main.id, he.id)];
    expect(await prisma.follow.count({ where: { followerId: low, followingId: high } })).toBe(0);
    expect(await prisma.follow.count({ where: { followerId: high, followingId: low } })).toBe(0);
  });

  it('种子媒体：16 头像、8 配图、1 视频已复制到临时 uploads，数据库引用与文件一一对应；不向 data/uploads 写入', () => {
    const expectedFiles = [
      ...Array.from({ length: 16 }, (_, index) => path.join('avatar', 'seed-avatar-' + pad2(index + 1) + '.png')),
      ...Array.from({ length: 8 }, (_, index) => path.join('post-image', 'seed-post-' + pad2(index + 1) + '.jpg')),
      path.join('post-video', 'seed-campus.mp4'),
    ];
    expect(expectedFiles).toHaveLength(25);
    expect(summary.counts.mediaFiles).toBe(25);
    for (const relative of expectedFiles) {
      const target = path.join(uploadDir, relative);
      expect(fs.existsSync(target)).toBe(true);
      expect(fs.statSync(target).size).toBeGreaterThan(0);
      // 临时上传目录位于系统临时目录，不在仓库 data/uploads
      expect(path.resolve(target).startsWith(path.resolve(uploadDir) + path.sep)).toBe(true);
      expect(path.resolve(target).startsWith(path.resolve(REAL_UPLOAD_DIR) + path.sep)).toBe(false);
    }
    // 与 seed-assets 源文件大小一致（逐字节复制）
    const sourceFor = (relative: string): string => {
      if (relative.startsWith('avatar' + path.sep)) {
        return path.join(SEED_ASSETS_DIR, 'avatars', path.basename(relative).replace('seed-avatar-', 'avatar-'));
      }
      if (relative.startsWith('post-image' + path.sep)) {
        return path.join(SEED_ASSETS_DIR, 'posts', path.basename(relative));
      }
      return path.join(SEED_ASSETS_DIR, 'video', path.basename(relative));
    };
    for (const relative of expectedFiles) {
      expect(fs.statSync(path.join(uploadDir, relative)).size).toBe(fs.statSync(sourceFor(relative)).size);
    }
    // 数据库中的头像 URL 全部可在临时 uploads 找到
    for (const user of users) {
      const url = user.profile?.avatarUrl ?? '';
      const filePath = path.join(uploadDir, url.replace(/^\/uploads\//, ''));
      expect(fs.existsSync(filePath)).toBe(true);
    }
  });

  it('全部种子时间不晚于基准时间（无未来时间）；今日无打卡、今日无消息', async () => {
    const future = (date: Date | null | undefined): boolean => date instanceof Date && date.getTime() > generatedAtMs;
    const [schools, admins, whitelist, profiles, follows, reads, checkins, achievements, posts, media, likes, comments, reports, notifications, draws] = await Promise.all([
      prisma.school.findMany(),
      prisma.admin.findMany(),
      prisma.studentWhitelist.findMany(),
      prisma.profile.findMany(),
      prisma.follow.findMany(),
      prisma.chatReadState.findMany(),
      prisma.checkin.findMany(),
      prisma.friendshipAchievement.findMany(),
      prisma.post.findMany(),
      prisma.postMedia.findMany(),
      prisma.postLike.findMany(),
      prisma.comment.findMany(),
      prisma.report.findMany(),
      prisma.notification.findMany(),
      prisma.matchDraw.findMany(),
    ]);
    expect(schools.filter((row) => future(row.createdAt))).toHaveLength(0);
    expect(admins.filter((row) => future(row.createdAt))).toHaveLength(0);
    expect(whitelist.filter((row) => future(row.createdAt))).toHaveLength(0);
    expect(profiles.filter((row) => future(row.updatedAt))).toHaveLength(0);
    expect(users.filter((user) => future(user.createdAt) || future(user.updatedAt))).toHaveLength(0);
    expect(follows.filter((row) => future(row.createdAt))).toHaveLength(0);
    expect(reads.filter((row) => future(row.updatedAt))).toHaveLength(0);
    expect(checkins.filter((row) => future(row.createdAt))).toHaveLength(0);
    expect(achievements.filter((row) => future(row.unlockedAt))).toHaveLength(0);
    expect(posts.filter((row) => future(row.createdAt) || future(row.removedAt))).toHaveLength(0);
    expect(media.filter((row) => future(row.createdAt))).toHaveLength(0);
    expect(likes.filter((row) => future(row.createdAt))).toHaveLength(0);
    expect(comments.filter((row) => future(row.createdAt) || future(row.removedAt))).toHaveLength(0);
    expect(reports.filter((row) => future(row.createdAt) || future(row.handledAt))).toHaveLength(0);
    expect(notifications.filter((row) => future(row.createdAt) || future(row.readAt))).toHaveLength(0);
    expect(draws.filter((row) => future(row.createdAt))).toHaveLength(0);

    const nowTodayKey = getDateKey(new Date(), TZ);
    expect(checkins.filter((row) => row.date === nowTodayKey)).toHaveLength(0);
    const messages = await prisma.chatMessage.findMany();
    expect(messages.filter((row) => getDateKey(row.createdAt, TZ) === nowTodayKey)).toHaveLength(0);
    // 今日无任何主账号参与的打卡/消息（今日打卡资格需重新互聊）
    const main = byStudentNo.get(ACCOUNT_NUMBERS.main);
    if (!main) {
      throw new Error('缺少主账号');
    }
    const mainPairKeys = new Set(users.filter((user) => user.id !== main.id).map((user) => buildPairKey(main.id, user.id)));
    expect(checkins.filter((row) => row.date === nowTodayKey && mainPairKeys.has(row.pairKey))).toHaveLength(0);
    expect(messages.filter((row) => row.pairKey !== undefined && mainPairKeys.has(row.pairKey) && getDateKey(row.createdAt, TZ) === nowTodayKey)).toHaveLength(0);
  });

  it('汇总计数与数据库一致', async () => {
    const counts = {
      schools: await prisma.school.count(),
      users: await prisma.user.count(),
      whitelistTotal: await prisma.studentWhitelist.count(),
      whitelistUsed: await prisma.user.count(),
      whitelistUnused: (await prisma.studentWhitelist.count()) - (await prisma.user.count()),
      follows: await prisma.follow.count(),
      chatMessages: await prisma.chatMessage.count(),
      chatReadStates: await prisma.chatReadState.count(),
      checkins: await prisma.checkin.count(),
      achievements: await prisma.friendshipAchievement.count(),
      posts: await prisma.post.count(),
      originals: await prisma.post.count({ where: { repostOfId: null } }),
      activeOriginals: await prisma.post.count({ where: { repostOfId: null, status: 'ACTIVE' } }),
      removedOriginals: await prisma.post.count({ where: { repostOfId: null, status: 'REMOVED' } }),
      reposts: await prisma.post.count({ where: { repostOfId: { not: null } } }),
      activeReposts: await prisma.post.count({ where: { repostOfId: { not: null }, status: 'ACTIVE' } }),
      postMedia: await prisma.postMedia.count(),
      likes: await prisma.postLike.count(),
      comments: await prisma.comment.count(),
      pendingReports: await prisma.report.count({ where: { status: 'PENDING' } }),
      resolvedReports: await prisma.report.count({ where: { status: 'RESOLVED' } }),
      notifications: await prisma.notification.count(),
      mainUnreadNotifications: await prisma.notification.count({ where: { userId: byStudentNo.get(ACCOUNT_NUMBERS.main)!.id, readAt: null } }),
      matchDraws: await prisma.matchDraw.count(),
      mediaFiles: 25,
    };
    expect(summary.counts).toEqual(counts);
    expect(counts).toMatchObject({
      schools: 4,
      users: 32,
      whitelistTotal: 44,
      whitelistUsed: 32,
      whitelistUnused: 12,
      follows: 32,
      chatMessages: 23,
      chatReadStates: 14,
      checkins: 9,
      achievements: 2,
      posts: 19,
      originals: 15,
      activeOriginals: 14,
      removedOriginals: 1,
      reposts: 4,
      activeReposts: 4,
      postMedia: 26,
      likes: 54,
      comments: 38,
      pendingReports: 2,
      resolvedReports: 1,
      notifications: 130,
      mainUnreadNotifications: 9,
      matchDraws: 1,
      mediaFiles: 25,
    });
  });

  it('可重复执行：再次 seed 清空业务表并重建，计数不变；只清理旧 seed- 媒体、保留用户上传文件', async () => {
    const beforeCounts = { ...summary.counts };
    const staleSeedFile = path.join(uploadDir, 'avatar', 'seed-avatar-99.png');
    const keepUserFile = path.join(uploadDir, 'avatar', 'user-custom.png');
    const keepPostImage = path.join(uploadDir, 'post-image', 'user-photo.jpg');
    fs.writeFileSync(staleSeedFile, 'stale-seed-file', 'utf8');
    fs.writeFileSync(keepUserFile, 'keep-user-file', 'utf8');
    fs.writeFileSync(keepPostImage, 'keep-user-photo', 'utf8');
    try {
      const second = await seedDemoData({
        prisma,
        uploadDir,
        sourceSeedAssetsDir: SEED_ASSETS_DIR,
        userPassword: USER_PASSWORD,
        adminUsername: ADMIN_USERNAME,
        adminPassword: ADMIN_PASSWORD,
        timeZone: TZ,
        logger: () => undefined,
      });
      expect(second.counts).toEqual(beforeCounts);
      // 二次 seed 后主账号仍存在且摘要指向新行
      expect(second.mainUser.id).toBeGreaterThan(0);
      // 旧 seed- 文件被清理；用户文件保留
      expect(fs.existsSync(staleSeedFile)).toBe(false);
      expect(fs.existsSync(keepUserFile)).toBe(true);
      expect(fs.readFileSync(keepUserFile, 'utf8')).toBe('keep-user-file');
      expect(fs.existsSync(keepPostImage)).toBe(true);
      // 新 seed 媒体文件仍在
      expect(fs.existsSync(path.join(uploadDir, 'avatar', 'seed-avatar-01.png'))).toBe(true);
      expect(fs.existsSync(path.join(uploadDir, 'post-image', 'seed-post-08.jpg'))).toBe(true);
      expect(fs.existsSync(path.join(uploadDir, 'post-video', 'seed-campus.mp4'))).toBe(true);

      // 重建后关键数据仍成立（ID 允许变化）
      await reloadUsers();
      expect(users).toHaveLength(32);
      const mainAgain = byStudentNo.get(ACCOUNT_NUMBERS.main);
      const chenAgain = byStudentNo.get(ACCOUNT_NUMBERS.chen);
      const zhouAgain = byStudentNo.get(ACCOUNT_NUMBERS.zhou);
      if (!mainAgain || !chenAgain || !zhouAgain) {
        throw new Error('二次 seed 后缺少关键账号');
      }
      expect(second.mainUser.id).toBe(mainAgain.id);
      expect(mainAgain.profile?.nickname).toBe('林小满');
      expect(second.keyUsers.chenYinuo.id).toBe(chenAgain.id);
      expect(second.keyUsers.zhouYuan.id).toBe(zhouAgain.id);
      expect(await bcrypt.compare(USER_PASSWORD, mainAgain.passwordHash)).toBe(true);
      expect(await unreadFor(mainAgain.id, chenAgain.id)).toBe(3);
      expect(await unreadFor(mainAgain.id, zhouAgain.id)).toBe(0);
      expect(await prisma.checkin.count({ where: { pairKey: buildPairKey(mainAgain.id, chenAgain.id) } })).toBe(7);
      expect(await prisma.checkin.count({ where: { pairKey: buildPairKey(mainAgain.id, zhouAgain.id) } })).toBe(2);
      expect(await prisma.friendshipAchievement.count()).toBe(2);
      expect(await prisma.post.count()).toBe(19);
      expect(await prisma.report.count()).toBe(3);
      expect(await prisma.notification.count()).toBe(130);
      expect(await prisma.matchDraw.count()).toBe(1);
      expect(second.admin.username).toBe('admin');
      expect(await prisma.admin.count()).toBe(1);
    } finally {
      fs.rmSync(keepUserFile, { force: true });
      fs.rmSync(keepPostImage, { force: true });
    }
  });
});
