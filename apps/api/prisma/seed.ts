/**
 * 觅特meet 演示种子脚本。
 *
 * 用法（apps/api 目录）：pnpm db:seed
 * 环境变量来自 apps/api/.env（仅作为主脚本运行时读取；被测试 import 时不会读取 .env / 连接数据库）：
 *   DATABASE_URL / UPLOAD_DIR / APP_TIMEZONE / DEMO_USER_PASSWORD / DEMO_ADMIN_USERNAME / DEMO_ADMIN_PASSWORD
 *
 * 设计（规格第 11 节、实施计划 Task 5）：
 *   - 4 所学校（青禾大学 QH 主演示学校、临江大学 LJ、星屿大学 XY、云麓大学 YL）；32 个用户（每校 8 个）；
 *   - 全部用户资料完整、onboardingCompleted=true；覆盖 16 种 MBTI、12 星座；密码统一 bcrypt(DEMO_USER_PASSWORD)；
 *   - 主账号：青禾大学 20230101 林小满（FEMALE / ANY）；关键搭子：临江大学 20230201 陈一诺、星屿大学 20230301 周予安；
 *   - 主↔陈互关且 7 次历史打卡（解锁「同频初遇」「默契冒泡」）；主↔周互关且 2 次历史打卡（无成就，适合演示今日互聊后第 3 次解锁）；
 *   - 主↔陈昨日 3 条来自陈的未读消息；主↔周前日已读消息；所有消息/打卡/成就均不在今天；
 *   - 15 条原创动态（14 ACTIVE + 1 REMOVED）+ 4 条 ACTIVE 引用转发（其中 1 条引用 REMOVED 原创 → quotedUnavailable）；
 *   - 2 条 PENDING 举报（1 动态、1 评论）+ 1 条 RESOLVED 举报（REMOVE_CONTENT，举报人收到 REPORT_RESULT 通知）；
 *   - 通知、点赞、评论、引用转发均围绕上述数据自洽；主账号有未读通知与未读聊天，共 1 条扭蛋历史（目标 贺清和）。
 *
 * 破坏性：执行会清空全部业务表、移除 uploads 中旧的 seed-* 媒体文件并重建演示数据；不会删除非 seed 文件。
 * 可重复执行：清空业务表 + 清理旧 seed 文件后重建；ID 会因自增序列继续增长，演示逻辑不依赖固定 ID。
 */
import path from 'node:path';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import {
  ACHIEVEMENT_CARDS,
  MATCH_PRESETS,
  buildPairKey,
  computeCompatibility,
  getDateKey,
  getZodiac,
  type CompatibilityBreakdown,
  type CompatibilityProfile,
  type Gender,
  type GenderPreference,
  type Grade,
  type Hobby,
  type MatchCriteria,
  type MbtiType,
  type NotificationType,
  type PersonalityTag,
  type ReportAction,
} from '@meet/shared';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export const DEFAULT_DEMO_USER_PASSWORD = 'Meet@123456';
export const DEFAULT_DEMO_ADMIN_USERNAME = 'admin';
export const DEFAULT_DEMO_ADMIN_PASSWORD = 'MeetAdmin@123456';
export const DEFAULT_SEED_TIMEZONE = 'Asia/Shanghai';
export const SEED_AVATAR_COUNT = 16;
export const SEED_POST_IMAGE_COUNT = 8;
export const SEED_VIDEO_FILE = 'seed-campus.mp4';

/** 管理员处理举报后的固定通知文案（规格 6.7）。 */
export const REPORT_RESULT_MESSAGES: Record<ReportAction, string> = {
  REMOVE_CONTENT: '你的举报已处理，相关内容已下架',
  DISMISS: '你的举报已审核，暂未发现违规',
};

export interface SeedOptions {
  /** 复用已有 PrismaClient（测试注入隔离库）；不传则主脚本按 .env 自建并在结束时断开。 */
  prisma?: PrismaClient;
  /** 上传目录（绝对路径）；不传则主脚本按 UPLOAD_DIR / 默认 data/uploads 解析。 */
  uploadDir?: string;
  /** seed-assets 源目录；默认 apps/api/prisma/seed-assets。 */
  sourceSeedAssetsDir?: string;
  /** 演示用户统一密码；默认 DEMO_USER_PASSWORD / Meet@123456。 */
  userPassword?: string;
  /** 管理员用户名 / 密码；默认 DEMO_ADMIN_USERNAME / DEMO_ADMIN_PASSWORD。 */
  adminUsername?: string;
  adminPassword?: string;
  /** 业务时区（日期键）；默认 APP_TIMEZONE / Asia/Shanghai。 */
  timeZone?: string;
  /** 基准时间（测试可注入固定时钟；默认当前时间）。 */
  now?: Date;
  /** 进度日志；默认静默（主脚本传入 console.log）。 */
  logger?: (message: string) => void;
}

export interface SeedAccountRef {
  id: number;
  schoolCode: string;
  studentNo: string;
  nickname: string;
}

export interface SeedCounts {
  schools: number;
  users: number;
  whitelistTotal: number;
  whitelistUsed: number;
  whitelistUnused: number;
  follows: number;
  chatMessages: number;
  chatReadStates: number;
  checkins: number;
  achievements: number;
  posts: number;
  originals: number;
  activeOriginals: number;
  removedOriginals: number;
  reposts: number;
  activeReposts: number;
  postMedia: number;
  likes: number;
  comments: number;
  pendingReports: number;
  resolvedReports: number;
  notifications: number;
  mainUnreadNotifications: number;
  matchDraws: number;
  mediaFiles: number;
}

export interface SeedSummary {
  generatedAt: string;
  timeZone: string;
  todayKey: string;
  uploadDir: string;
  admin: { id: number; username: string };
  mainUser: SeedAccountRef;
  keyUsers: { chenYinuo: SeedAccountRef; zhouYuan: SeedAccountRef };
  counts: SeedCounts;
}

// ---------------------------------------------------------------------------
// 时间辅助：所有相对时间基于基准时刻；日期键按业务时区（默认 Asia/Shanghai）。
// ---------------------------------------------------------------------------

function pad2(value: number): string {
  return value < 10 ? '0' + String(value) : String(value);
}

function parseDateKey(dateKey: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) {
    throw new Error('无效的日期键：' + dateKey);
  }
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

/** 将 YYYY-MM-DD 日期键平移若干天（按日历日，不涉及时区）。 */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const { year, month, day } = parseDateKey(dateKey);
  const shifted = new Date(Date.UTC(year, month - 1, day) + deltaDays * DAY_MS);
  return (
    String(shifted.getUTCFullYear()) +
    '-' +
    pad2(shifted.getUTCMonth() + 1) +
    '-' +
    pad2(shifted.getUTCDate())
  );
}

/** 指定时刻在目标时区的「本地墙钟时间（按 UTC 毫秒表示）相对 UTC 时刻」的偏移。 */
function timeZoneOffsetMs(instant: Date, timeZone: string): number {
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
  const parts = formatter.formatToParts(instant);
  const pick = (type: string): number => {
    const found = parts.find((part) => part.type === type);
    return found ? Number.parseInt(found.value, 10) : 0;
  };
  const asUtc = Date.UTC(
    pick('year'),
    pick('month') - 1,
    pick('day'),
    pick('hour'),
    pick('minute'),
    pick('second'),
  );
  const actual = Math.floor(instant.getTime() / 1000) * 1000;
  return asUtc - actual;
}

/** 目标时区某日期某时刻对应的 UTC 时刻（迭代两次以兼容常见 DST）。 */
export function localDateTimeToUtc(
  dateKey: string,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const { year, month, day } = parseDateKey(dateKey);
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let timestamp = wallAsUtc;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    timestamp = wallAsUtc - timeZoneOffsetMs(new Date(timestamp), timeZone);
  }
  return new Date(timestamp);
}

// ---------------------------------------------------------------------------
// 静态演示数据：学校、用户、关注、动态、评论、点赞、聊天。
// ---------------------------------------------------------------------------

const SCHOOLS = [
  { code: 'QH', name: '青禾大学' },
  { code: 'LJ', name: '临江大学' },
  { code: 'XY', name: '星屿大学' },
  { code: 'YL', name: '云麓大学' },
] as const;

type SchoolCode = (typeof SCHOOLS)[number]['code'];

interface UserSeed {
  key: string;
  school: SchoolCode;
  studentNo: string;
  nickname: string;
  gender: Gender;
  preferredGender: GenderPreference;
  birthDate: string;
  mbti: MbtiType;
  personalityTags: PersonalityTag[];
  hobbies: Hobby[];
  bio: string;
  major: string;
  grade: Grade;
  avatar: number;
}

/**
 * 32 个演示用户（每校 8 个，按学校连续排列）。覆盖：
 * - 16 种 MBTI：每型至少 1 人（ENFP/ISFJ 各 3 人，其余见下）；12 星座全部覆盖；
 * - 性别与偏好：FEMALE/MALE 各 16 人；偏好含 ANY / OPPOSITE / SAME，用于验证双向性别硬过滤；
 * - 主账号：linXiaoman（QH 20230101 林小满，FEMALE，ANY，ENFP 金牛座）；
 * - 关键搭子：chenYinuo（LJ 20230201 陈一诺）、zhouYuan（XY 20230301 周予安）；
 * - 头像：16 张头像循环映射，每人恰好复用一张（主=01、陈=09、周=10）。
 */
const SEED_USERS: UserSeed[] = [
  // ---- 青禾大学 QH ----
  {
    key: 'linXiaoman',
    school: 'QH',
    studentNo: '20230101',
    nickname: '林小满',
    gender: 'FEMALE',
    preferredGender: 'ANY',
    birthDate: '2004-05-18',
    mbti: 'ENFP',
    personalityTags: ['热情', '好奇', '直球', '细腻', '松弛'],
    hobbies: ['音乐', '摄影', '咖啡', '旅行', '阅读', '电影'],
    bio: '傍晚爱逛校园，收集晚霞和猫。想认识一起看展、喝咖啡、聊到打烊的朋友。',
    major: '新闻传播',
    grade: 'JUNIOR',
    avatar: 1,
  },
  {
    key: 'suWanqing',
    school: 'QH',
    studentNo: '20230102',
    nickname: '苏晚晴',
    gender: 'FEMALE',
    preferredGender: 'ANY',
    birthDate: '2004-07-08',
    mbti: 'INFJ',
    personalityTags: ['细腻', '慢热', '认真', '体贴'],
    hobbies: ['阅读', '手作', '咖啡', '绘画', '音乐'],
    bio: '手账与咖啡因爱好者，慢慢记录校园里的每一件小事。',
    major: '汉语言文学',
    grade: 'JUNIOR',
    avatar: 2,
  },
  {
    key: 'shenZhiyao',
    school: 'QH',
    studentNo: '20230103',
    nickname: '沈知遥',
    gender: 'MALE',
    preferredGender: 'OPPOSITE',
    birthDate: '2003-09-10',
    mbti: 'INTP',
    personalityTags: ['理性', '安静', '好奇', '独立'],
    hobbies: ['编程', '桌游', '阅读', '咖啡'],
    bio: '白天写代码，晚上开桌游局。话不多，但聊到感兴趣的话题会停不下来。',
    major: '计算机科学',
    grade: 'SENIOR',
    avatar: 3,
  },
  {
    key: 'guXinghe',
    school: 'QH',
    studentNo: '20230104',
    nickname: '顾星河',
    gender: 'MALE',
    preferredGender: 'ANY',
    birthDate: '2004-03-05',
    mbti: 'ISFP',
    personalityTags: ['随性', '细腻', '幽默', '松弛'],
    hobbies: ['摄影', '音乐', '旅行', '电影'],
    bio: '相机不离身，喜欢在旧教学楼里等一束斜阳。周末常去 livehouse。',
    major: '视觉传达',
    grade: 'SOPHOMORE',
    avatar: 4,
  },
  {
    key: 'wenYining',
    school: 'QH',
    studentNo: '20230105',
    nickname: '温以宁',
    gender: 'FEMALE',
    preferredGender: 'SAME',
    birthDate: '2003-08-12',
    mbti: 'ESFJ',
    personalityTags: ['热情', '体贴', '认真', '外向', '幽默'],
    hobbies: ['舞蹈', '唱歌', '美食', '志愿'],
    bio: '院舞蹈队队长，热爱张罗各种聚会。希望认识能一起排练、吃饭、做志愿的伙伴。',
    major: '社会学',
    grade: 'SENIOR',
    avatar: 5,
  },
  {
    key: 'luShian',
    school: 'QH',
    studentNo: '20230106',
    nickname: '陆时安',
    gender: 'MALE',
    preferredGender: 'OPPOSITE',
    birthDate: '2003-12-30',
    mbti: 'ESTJ',
    personalityTags: ['计划控', '直球', '理性', '认真', '独立'],
    hobbies: ['健身', '篮球', '跑步', '编程'],
    bio: '作息规律，计划表精确到半小时。球场上和自习室里都欢迎来约。',
    major: '软件工程',
    grade: 'SENIOR',
    avatar: 6,
  },
  {
    key: 'xuNianyi',
    school: 'QH',
    studentNo: '20230107',
    nickname: '许念一',
    gender: 'FEMALE',
    preferredGender: 'ANY',
    birthDate: '2004-10-02',
    mbti: 'ISFJ',
    personalityTags: ['安静', '体贴', '细腻', '慢热'],
    hobbies: ['手作', '绘画', '阅读', '咖啡', '宠物'],
    bio: '在宿舍养了一盆绿植和一只小仓鼠，喜欢安静地做手工。',
    major: '应用心理',
    grade: 'JUNIOR',
    avatar: 7,
  },
  {
    key: 'jiangYubai',
    school: 'QH',
    studentNo: '20230108',
    nickname: '江予白',
    gender: 'MALE',
    preferredGender: 'ANY',
    birthDate: '2004-02-01',
    mbti: 'ENTP',
    personalityTags: ['幽默', '好奇', '随性', '直球'],
    hobbies: ['桌游', '编程', '骑行', '动漫'],
    bio: '桌游社常驻，擅长把简单游戏玩出花。骑上车就能绕城一圈。',
    major: '人工智能',
    grade: 'SOPHOMORE',
    avatar: 8,
  },
  // ---- 临江大学 LJ ----
  {
    key: 'chenYinuo',
    school: 'LJ',
    studentNo: '20230201',
    nickname: '陈一诺',
    gender: 'FEMALE',
    preferredGender: 'ANY',
    birthDate: '2004-11-05',
    mbti: 'INFP',
    personalityTags: ['细腻', '慢热', '感性', '认真'],
    hobbies: ['阅读', '摄影', '电影', '音乐', '咖啡'],
    bio: '喜欢泡在图书馆四楼，读完一本书会写很长的短评。拍照偏爱胶片色调。',
    major: '新闻传播',
    grade: 'JUNIOR',
    avatar: 9,
  },
  {
    key: 'chengYe',
    school: 'LJ',
    studentNo: '20230202',
    nickname: '程野',
    gender: 'MALE',
    preferredGender: 'OPPOSITE',
    birthDate: '2004-04-01',
    mbti: 'ESTP',
    personalityTags: ['外向', '直球', '热情', '随性'],
    hobbies: ['篮球', '滑板', '健身', '旅行'],
    bio: '球场和滑板场两点一线，说走就走的旅行爱好者。',
    major: '体育教育',
    grade: 'SOPHOMORE',
    avatar: 10,
  },
  {
    key: 'baiRuoxi',
    school: 'LJ',
    studentNo: '20230203',
    nickname: '白若溪',
    gender: 'FEMALE',
    preferredGender: 'ANY',
    birthDate: '2004-06-05',
    mbti: 'ENFJ',
    personalityTags: ['热情', '体贴', '外向', '好奇'],
    hobbies: ['唱歌', '舞蹈', '旅行', '美食'],
    bio: '社团招新舞台上的常驻主持，排练室里的气氛担当。',
    major: '音乐表演',
    grade: 'SOPHOMORE',
    avatar: 11,
  },
  {
    key: 'songTinglan',
    school: 'LJ',
    studentNo: '20230204',
    nickname: '宋听澜',
    gender: 'MALE',
    preferredGender: 'ANY',
    birthDate: '2003-05-09',
    mbti: 'ISTJ',
    personalityTags: ['认真', '计划控', '安静', '理性'],
    hobbies: ['阅读', '徒步', '摄影', '咖啡'],
    bio: '习惯把每件事列成清单，周末去山里走一走。',
    major: '历史学',
    grade: 'SENIOR',
    avatar: 12,
  },
  {
    key: 'tangKexin',
    school: 'LJ',
    studentNo: '20230205',
    nickname: '唐可心',
    gender: 'FEMALE',
    preferredGender: 'SAME',
    birthDate: '2004-12-03',
    mbti: 'ESFP',
    personalityTags: ['热情', '幽默', '随性', '直球', '松弛'],
    hobbies: ['唱歌', '舞蹈', '美食', '追星', '旅行'],
    bio: '美食社的试吃员，哪里有新店哪里就有我。',
    major: '旅游管理',
    grade: 'SOPHOMORE',
    avatar: 13,
  },
  {
    key: 'jiChen',
    school: 'LJ',
    studentNo: '20230206',
    nickname: '季宸',
    gender: 'MALE',
    preferredGender: 'OPPOSITE',
    birthDate: '2003-01-25',
    mbti: 'INTJ',
    personalityTags: ['理性', '独立', '计划控', '安静'],
    hobbies: ['编程', '阅读', '桌游', '健身'],
    bio: '目标明确，喜欢自己解决问题。偶尔也会在桌游局里认真算概率。',
    major: '金融工程',
    grade: 'SENIOR',
    avatar: 14,
  },
  {
    key: 'linZhixia',
    school: 'LJ',
    studentNo: '20230207',
    nickname: '林知夏',
    gender: 'FEMALE',
    preferredGender: 'ANY',
    birthDate: '2004-07-15',
    mbti: 'ISFP',
    personalityTags: ['细腻', '安静', '随性', '体贴'],
    hobbies: ['绘画', '摄影', '手作', '宠物', '音乐'],
    bio: '画小插画，也拍流浪猫。生活慢一点没关系。',
    major: '动物科学',
    grade: 'JUNIOR',
    avatar: 15,
  },
  {
    key: 'heQinghe',
    school: 'LJ',
    studentNo: '20230208',
    nickname: '贺清和',
    gender: 'MALE',
    preferredGender: 'ANY',
    birthDate: '2004-08-08',
    mbti: 'ENFP',
    personalityTags: ['外向', '热情', '好奇', '幽默', '松弛'],
    hobbies: ['音乐', '旅行', '摄影', '羽毛球'],
    bio: '走到哪唱到哪，羽毛球场上也不忘讲冷笑话。',
    major: '广告学',
    grade: 'SOPHOMORE',
    avatar: 16,
  },
  // ---- 星屿大学 XY ----
  {
    key: 'zhouYuan',
    school: 'XY',
    studentNo: '20230301',
    nickname: '周予安',
    gender: 'MALE',
    preferredGender: 'ANY',
    birthDate: '2004-08-01',
    mbti: 'ENFJ',
    personalityTags: ['热情', '体贴', '直球', '认真', '幽默'],
    hobbies: ['篮球', '音乐', '旅行', '摄影', '美食'],
    bio: '院篮球队的得分后卫，训练完喜欢带队友去吃夜宵。',
    major: '土木工程',
    grade: 'JUNIOR',
    avatar: 10,
  },
  {
    key: 'xiaZhi',
    school: 'XY',
    studentNo: '20230302',
    nickname: '夏栀',
    gender: 'FEMALE',
    preferredGender: 'ANY',
    birthDate: '2004-09-03',
    mbti: 'ENTJ',
    personalityTags: ['计划控', '直球', '理性', '独立'],
    hobbies: ['跑步', '阅读', '咖啡', '编程'],
    bio: '晨跑和代码我都想要。做事直接，效率至上。',
    major: '数据科学',
    grade: 'JUNIOR',
    avatar: 2,
  },
  {
    key: 'jiangWanyin',
    school: 'XY',
    studentNo: '20230303',
    nickname: '江晚吟',
    gender: 'FEMALE',
    preferredGender: 'SAME',
    birthDate: '2004-01-02',
    mbti: 'INTP',
    personalityTags: ['理性', '安静', '好奇', '随性'],
    hobbies: ['阅读', '桌游', '动漫', '编程'],
    bio: '推理小说和独立游戏爱好者，脑洞比话多。',
    major: '信息安全',
    grade: 'SOPHOMORE',
    avatar: 12,
  },
  {
    key: 'fuSinian',
    school: 'XY',
    studentNo: '20230304',
    nickname: '傅斯年',
    gender: 'MALE',
    preferredGender: 'OPPOSITE',
    birthDate: '2004-05-25',
    mbti: 'ENTP',
    personalityTags: ['幽默', '理性', '好奇', '直球'],
    hobbies: ['桌游', '篮球', '动漫', '编程'],
    bio: '嘴快心软，喜欢跟人抬杠，也喜欢组局开黑。',
    major: '电子信息',
    grade: 'SOPHOMORE',
    avatar: 3,
  },
  {
    key: 'shenXinghui',
    school: 'XY',
    studentNo: '20230305',
    nickname: '沈星回',
    gender: 'MALE',
    preferredGender: 'ANY',
    birthDate: '2004-03-01',
    mbti: 'ISFJ',
    personalityTags: ['体贴', '安静', '细腻', '认真'],
    hobbies: ['摄影', '宠物', '咖啡', '美食'],
    bio: '养了一只橘猫，手机相册里全是它和校园的夕阳。',
    major: '生物科学',
    grade: 'JUNIOR',
    avatar: 4,
  },
  {
    key: 'yeZhiqiu',
    school: 'XY',
    studentNo: '20230306',
    nickname: '叶知秋',
    gender: 'FEMALE',
    preferredGender: 'ANY',
    birthDate: '2004-11-12',
    mbti: 'ISTP',
    personalityTags: ['独立', '安静', '随性', '理性'],
    hobbies: ['滑板', '骑行', '摄影', '游戏'],
    bio: '滑板新手，摔了也要笑着起来。喜欢一个人骑车吹风。',
    major: '工业设计',
    grade: 'SOPHOMORE',
    avatar: 13,
  },
  {
    key: 'wenYan',
    school: 'XY',
    studentNo: '20230307',
    nickname: '温言',
    gender: 'MALE',
    preferredGender: 'ANY',
    birthDate: '2004-10-10',
    mbti: 'ESFJ',
    personalityTags: ['热情', '体贴', '外向', '幽默'],
    hobbies: ['羽毛球', '乒乓球', '篮球', '美食'],
    bio: '校队陪练，热心肠。食堂哪个窗口好吃问我准没错。',
    major: '市场营销',
    grade: 'SOPHOMORE',
    avatar: 5,
  },
  {
    key: 'suMu',
    school: 'XY',
    studentNo: '20230308',
    nickname: '苏木',
    gender: 'MALE',
    preferredGender: 'ANY',
    birthDate: '2004-05-02',
    mbti: 'INFP',
    personalityTags: ['感性', '细腻', '慢热', '认真'],
    hobbies: ['阅读', '绘画', '音乐', '电影'],
    bio: '写点不成章的小诗，看电影容易哭。慢热但真诚。',
    major: '汉语言文学',
    grade: 'FRESHMAN',
    avatar: 6,
  },
  // ---- 云麓大学 YL ----
  {
    key: 'xuQinghuan',
    school: 'YL',
    studentNo: '20230401',
    nickname: '许清欢',
    gender: 'FEMALE',
    preferredGender: 'ANY',
    birthDate: '2004-12-10',
    mbti: 'ENFP',
    personalityTags: ['热情', '好奇', '随性', '幽默', '松弛'],
    hobbies: ['旅行', '摄影', '音乐', '美食', '电影', '骑行'],
    bio: '云麓的银杏季收集者，喜欢在陌生城市里迷路再找到好吃的。',
    major: '旅游管理',
    grade: 'JUNIOR',
    avatar: 7,
  },
  {
    key: 'luZhixing',
    school: 'YL',
    studentNo: '20230402',
    nickname: '陆知行',
    gender: 'MALE',
    preferredGender: 'OPPOSITE',
    birthDate: '2004-04-10',
    mbti: 'ISTJ',
    personalityTags: ['认真', '计划控', '理性', '安静'],
    hobbies: ['跑步', '健身', '阅读', '编程'],
    bio: '每天早上六点半操场见，风雨无阻。最近在准备马拉松。',
    major: '计算机科学',
    grade: 'SENIOR',
    avatar: 8,
  },
  {
    key: 'jiangNian',
    school: 'YL',
    studentNo: '20230403',
    nickname: '姜念',
    gender: 'FEMALE',
    preferredGender: 'ANY',
    birthDate: '2004-07-05',
    mbti: 'INFJ',
    personalityTags: ['细腻', '体贴', '认真', '慢热'],
    hobbies: ['阅读', '手作', '绘画', '咖啡'],
    bio: '窗台上有绿植和小陶偶，喜欢慢慢做手工的下午。',
    major: '视觉传达',
    grade: 'JUNIOR',
    avatar: 14,
  },
  {
    key: 'qinLang',
    school: 'YL',
    studentNo: '20230404',
    nickname: '秦朗',
    gender: 'MALE',
    preferredGender: 'ANY',
    birthDate: '2004-08-18',
    mbti: 'ESTP',
    personalityTags: ['外向', '直球', '热情', '幽默'],
    hobbies: ['篮球', '滑板', '健身', '游戏'],
    bio: '球场常客，偶尔开黑。性格直来直去，别见怪。',
    major: '机械工程',
    grade: 'SOPHOMORE',
    avatar: 15,
  },
  {
    key: 'banXia',
    school: 'YL',
    studentNo: '20230405',
    nickname: '半夏',
    gender: 'FEMALE',
    preferredGender: 'SAME',
    birthDate: '2004-09-15',
    mbti: 'ISFJ',
    personalityTags: ['安静', '体贴', '认真', '细腻', '慢热'],
    hobbies: ['手作', '绘画', '宠物', '咖啡'],
    bio: '手工社成员，喜欢安静地做东西，也喜欢听别人讲心事。',
    major: '药学',
    grade: 'JUNIOR',
    avatar: 16,
  },
  {
    key: 'xieYunshen',
    school: 'YL',
    studentNo: '20230406',
    nickname: '谢云深',
    gender: 'MALE',
    preferredGender: 'ANY',
    birthDate: '2004-02-05',
    mbti: 'INTJ',
    personalityTags: ['理性', '独立', '计划控', '好奇'],
    hobbies: ['编程', '阅读', '桌游', '骑行'],
    bio: '写代码、读科幻、偶尔骑行。相信长期主义。',
    major: '软件工程',
    grade: 'SENIOR',
    avatar: 11,
  },
  {
    key: 'baiLu',
    school: 'YL',
    studentNo: '20230407',
    nickname: '白露',
    gender: 'FEMALE',
    preferredGender: 'ANY',
    birthDate: '2004-06-01',
    mbti: 'ESFP',
    personalityTags: ['热情', '幽默', '外向', '随性'],
    hobbies: ['唱歌', '舞蹈', '美食', '追星'],
    bio: '快乐很简单：一首歌、一顿好吃的、一场说走就走的短途。',
    major: '播音主持',
    grade: 'FRESHMAN',
    avatar: 1,
  },
  {
    key: 'peiZhi',
    school: 'YL',
    studentNo: '20230408',
    nickname: '裴之',
    gender: 'MALE',
    preferredGender: 'ANY',
    birthDate: '2004-02-25',
    mbti: 'ISTP',
    personalityTags: ['独立', '随性', '安静', '直球', '松弛'],
    hobbies: ['滑板', '骑行', '摄影', '游戏'],
    bio: '话少，手巧，滑板和修图都还行。',
    major: '工业设计',
    grade: 'SOPHOMORE',
    avatar: 9,
  },
];

/** 每校 3 个未使用学号（供注册演示）。 */
const UNUSED_STUDENT_SUFFIXES = ['20239001', '20239002', '20239003'] as const;

/**
 * 关注关系（32 条）：9 对互关（18 条）+ 14 条单向。：
 * - 主↔陈（主先关注 d8，陈回关 d7 → 主收到 MUTUAL_FOLLOW）、主↔周（主 d4、周回关 d3 → 主收到 MUTUAL_FOLLOW）；
 * - 主单向关注：苏晚晴、顾星河（各 1 条，主→对方）；单向关注主：温以宁、沈星回（各 1 条，对方→主）；
 * - 其余用户间互关/单向用于搭子、聊天与互动展示。
 */
const FOLLOW_SPECS: Array<{ follower: string; following: string; daysAgo: number; hour: number; minute?: number }> = [
  // 主账号相关
  { follower: 'linXiaoman', following: 'chenYinuo', daysAgo: 8, hour: 20, minute: 0 },
  { follower: 'chenYinuo', following: 'linXiaoman', daysAgo: 7, hour: 9, minute: 0 },
  { follower: 'linXiaoman', following: 'zhouYuan', daysAgo: 4, hour: 18, minute: 0 },
  { follower: 'zhouYuan', following: 'linXiaoman', daysAgo: 3, hour: 10, minute: 0 },
  { follower: 'linXiaoman', following: 'suWanqing', daysAgo: 2, hour: 9, minute: 0 },
  { follower: 'linXiaoman', following: 'guXinghe', daysAgo: 2, hour: 9, minute: 10 },
  { follower: 'wenYining', following: 'linXiaoman', daysAgo: 2, hour: 8, minute: 0 },
  { follower: 'shenXinghui', following: 'linXiaoman', daysAgo: 0, hour: 13, minute: 3 }, // 约 5 小时前（凌晨运行也仍为“过去”，见 followAt）
  // 青禾大学内部
  { follower: 'suWanqing', following: 'xuNianyi', daysAgo: 6, hour: 10, minute: 0 },
  { follower: 'xuNianyi', following: 'suWanqing', daysAgo: 6, hour: 11, minute: 0 },
  { follower: 'shenZhiyao', following: 'suWanqing', daysAgo: 5, hour: 9, minute: 0 },
  { follower: 'guXinghe', following: 'wenYining', daysAgo: 5, hour: 12, minute: 0 },
  { follower: 'jiangYubai', following: 'luShian', daysAgo: 4, hour: 20, minute: 0 },
  { follower: 'luShian', following: 'jiangYubai', daysAgo: 4, hour: 21, minute: 0 },
  // 临江大学内部
  { follower: 'chenYinuo', following: 'baiRuoxi', daysAgo: 6, hour: 21, minute: 0 },
  { follower: 'baiRuoxi', following: 'chenYinuo', daysAgo: 6, hour: 22, minute: 0 },
  { follower: 'chengYe', following: 'tangKexin', daysAgo: 5, hour: 14, minute: 0 },
  { follower: 'songTinglan', following: 'baiRuoxi', daysAgo: 4, hour: 9, minute: 0 },
  { follower: 'jiChen', following: 'linZhixia', daysAgo: 3, hour: 20, minute: 0 },
  { follower: 'linZhixia', following: 'tangKexin', daysAgo: 3, hour: 21, minute: 0 },
  // 星屿大学内部
  { follower: 'zhouYuan', following: 'shenXinghui', daysAgo: 4, hour: 9, minute: 0 },
  { follower: 'shenXinghui', following: 'zhouYuan', daysAgo: 4, hour: 10, minute: 0 },
  { follower: 'fuSinian', following: 'wenYan', daysAgo: 5, hour: 10, minute: 0 },
  { follower: 'wenYan', following: 'fuSinian', daysAgo: 5, hour: 11, minute: 0 },
  { follower: 'xiaZhi', following: 'jiangWanyin', daysAgo: 3, hour: 9, minute: 0 },
  { follower: 'yeZhiqiu', following: 'suMu', daysAgo: 4, hour: 15, minute: 0 },
  // 云麓大学内部
  { follower: 'xuQinghuan', following: 'jiangNian', daysAgo: 5, hour: 10, minute: 0 },
  { follower: 'jiangNian', following: 'xuQinghuan', daysAgo: 5, hour: 11, minute: 0 },
  { follower: 'luZhixing', following: 'xieYunshen', daysAgo: 4, hour: 12, minute: 0 },
  { follower: 'xieYunshen', following: 'luZhixing', daysAgo: 4, hour: 13, minute: 0 },
  { follower: 'luZhixing', following: 'banXia', daysAgo: 3, hour: 10, minute: 0 },
  { follower: 'qinLang', following: 'baiLu', daysAgo: 3, hour: 18, minute: 0 },
];

type ChatAnchor = { daysAgo: number; hour: number; minute: number };

interface ChatThreadSeed {
  key: string;
  /** 未读方：不为该用户创建 ChatReadState（未读数 = 对方发来的全部消息）。 */
  unreadFor?: string;
  messages: Array<{ from: string; to: string; text: string; anchor: ChatAnchor }>;
}

/**
 * 私聊历史（均非今天）：
 * - main-chen：昨日 19:18–19:23，陈发来 3 条，主未读；
 * - main-zhou：前日 12:10–12:15，双方已读；
 * - 其他搭子历史（陈↔白若溪：白未读 2 条；周↔沈星回、苏↔许念一、许清欢↔姜念、傅斯年↔温言、陆知行↔谢云深：双方已读）。
 * 今天没有任何消息 → 主↔陈/主↔周 今日打卡资格需重新互聊。
 */
const CHAT_THREADS: ChatThreadSeed[] = [
  {
    key: 'main-chen',
    unreadFor: 'linXiaoman',
    messages: [
      { from: 'linXiaoman', to: 'chenYinuo', text: '一诺，今天图书馆三楼靠窗的位置超舒服，下次一起去？', anchor: { daysAgo: 1, hour: 19, minute: 18 } },
      { from: 'chenYinuo', to: 'linXiaoman', text: '好呀！我正好想去找几本摄影集', anchor: { daysAgo: 1, hour: 19, minute: 20 } },
      { from: 'chenYinuo', to: 'linXiaoman', text: '对了，你上次拍的那张晚霞我看到了，好治愈', anchor: { daysAgo: 1, hour: 19, minute: 21 } },
      { from: 'linXiaoman', to: 'chenYinuo', text: '哈哈谢谢！周末天气好我们再去拍', anchor: { daysAgo: 1, hour: 19, minute: 22 } },
      { from: 'chenYinuo', to: 'linXiaoman', text: '说定啦，周末见～', anchor: { daysAgo: 1, hour: 19, minute: 23 } },
    ],
  },
  {
    key: 'main-zhou',
    messages: [
      { from: 'linXiaoman', to: 'zhouYuan', text: '予安，周末的篮球赛你参加吗？', anchor: { daysAgo: 2, hour: 12, minute: 10 } },
      { from: 'zhouYuan', to: 'linXiaoman', text: '参加呀，到时候来看？', anchor: { daysAgo: 2, hour: 12, minute: 12 } },
      { from: 'linXiaoman', to: 'zhouYuan', text: '好，我给你加油！', anchor: { daysAgo: 2, hour: 12, minute: 13 } },
      { from: 'zhouYuan', to: 'linXiaoman', text: '哈哈那说定了，打完请你喝奶茶', anchor: { daysAgo: 2, hour: 12, minute: 15 } },
    ],
  },
  {
    key: 'chen-baoruoxi',
    unreadFor: 'baiRuoxi',
    messages: [
      { from: 'chenYinuo', to: 'baiRuoxi', text: '若溪，下周社团招新你主持吗？', anchor: { daysAgo: 3, hour: 20, minute: 0 } },
      { from: 'baiRuoxi', to: 'chenYinuo', text: '对呀，你来做我的第一个观众吧', anchor: { daysAgo: 3, hour: 20, minute: 5 } },
      { from: 'chenYinuo', to: 'baiRuoxi', text: '必须的，给你捧场！', anchor: { daysAgo: 3, hour: 20, minute: 8 } },
    ],
  },
  {
    key: 'zhou-shenxinghui',
    messages: [
      { from: 'zhouYuan', to: 'shenXinghui', text: '星回，周末打球来不来？', anchor: { daysAgo: 4, hour: 9, minute: 10 } },
      { from: 'shenXinghui', to: 'zhouYuan', text: '来！我带水', anchor: { daysAgo: 4, hour: 9, minute: 12 } },
      { from: 'zhouYuan', to: 'shenXinghui', text: '好，老地方见', anchor: { daysAgo: 4, hour: 9, minute: 15 } },
    ],
  },
  {
    key: 'su-xunianyi',
    messages: [
      { from: 'suWanqing', to: 'xuNianyi', text: '念一，你上次说的手作材料在哪买的？', anchor: { daysAgo: 5, hour: 10, minute: 5 } },
      { from: 'xuNianyi', to: 'suWanqing', text: '学校东门那家小店，我发你位置', anchor: { daysAgo: 5, hour: 10, minute: 8 } },
    ],
  },
  {
    key: 'xuqinghuan-jiangnian',
    messages: [
      { from: 'xuQinghuan', to: 'jiangNian', text: '姜念，你窗台那盆绿植叫什么名字呀？', anchor: { daysAgo: 2, hour: 18, minute: 20 } },
      { from: 'jiangNian', to: 'xuQinghuan', text: '是豆瓣绿，很好养，改天送你一盆', anchor: { daysAgo: 2, hour: 18, minute: 22 } },
    ],
  },
  {
    key: 'fusinian-wenyan',
    messages: [
      { from: 'fuSinian', to: 'wenYan', text: '温言，明天羽毛球带我一个？', anchor: { daysAgo: 3, hour: 20, minute: 30 } },
      { from: 'wenYan', to: 'fuSinian', text: '没问题，七点球场见', anchor: { daysAgo: 3, hour: 20, minute: 32 } },
    ],
  },
  {
    key: 'luzhixing-xieyunshen',
    messages: [
      { from: 'xieYunshen', to: 'luZhixing', text: '今天代码跑通了吗？', anchor: { daysAgo: 2, hour: 22, minute: 20 } },
      { from: 'luZhixing', to: 'xieYunshen', text: '跑通了，明天请你喝咖啡', anchor: { daysAgo: 2, hour: 22, minute: 25 } },
    ],
  },
];

// ---------------------------------------------------------------------------
// 媒体资源路径与上传目录准备。
// ---------------------------------------------------------------------------

function avatarSeedUrl(avatarNumber: number): string {
  return '/uploads/avatar/seed-avatar-' + pad2(avatarNumber) + '.png';
}

function postImageSeedUrl(imageNumber: number): string {
  return '/uploads/post-image/seed-post-' + pad2(imageNumber) + '.jpg';
}

function postVideoSeedUrl(): string {
  return '/uploads/post-video/' + SEED_VIDEO_FILE;
}

interface SeedMediaFile {
  source: string;
  target: string;
}

function collectSeedMedia(sourceSeedAssetsDir: string): SeedMediaFile[] {
  const files: SeedMediaFile[] = [];
  for (let index = 1; index <= SEED_AVATAR_COUNT; index += 1) {
    const name = 'avatar-' + pad2(index) + '.png';
    files.push({
      source: path.join(sourceSeedAssetsDir, 'avatars', name),
      target: path.join('avatar', 'seed-avatar-' + pad2(index) + '.png'),
    });
  }
  for (let index = 1; index <= SEED_POST_IMAGE_COUNT; index += 1) {
    const name = 'seed-post-' + pad2(index) + '.jpg';
    files.push({
      source: path.join(sourceSeedAssetsDir, 'posts', name),
      target: path.join('post-image', name),
    });
  }
  files.push({
    source: path.join(sourceSeedAssetsDir, 'video', SEED_VIDEO_FILE),
    target: path.join('post-video', SEED_VIDEO_FILE),
  });
  return files;
}

/** 准备上传目录：校验源媒体齐全 → 清理旧 seed-* 文件 → 创建子目录 → 复制。 */
function prepareSeedMedia(options: {
  uploadDir: string;
  sourceSeedAssetsDir: string;
  logger: (message: string) => void;
}): { files: SeedMediaFile[]; mediaFiles: number } {
  const { uploadDir, sourceSeedAssetsDir, logger } = options;
  const files = collectSeedMedia(sourceSeedAssetsDir);
  const missing: string[] = [];
  for (const file of files) {
    if (!existsSync(file.source)) {
      missing.push(file.source);
      continue;
    }
    let size = 0;
    try {
      size = statSync(file.source).size;
    } catch {
      size = 0;
    }
    if (size <= 0) {
      missing.push(file.source + '（空文件）');
    }
  }
  if (missing.length > 0) {
    throw new Error(
      'seed-assets 缺少或损坏以下媒体文件，无法完成种子生成（请先生成演示媒体，勿伪造媒体文件）：\n- ' +
        missing.join('\n- '),
    );
  }

  const purposeDirs = ['avatar', 'post-image', 'post-video'];
  for (const purpose of purposeDirs) {
    const dir = path.join(uploadDir, purpose);
    mkdirSync(dir, { recursive: true });
    // 仅清理旧的种子文件（seed- 前缀，文件），保留上传的用户文件。
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.startsWith('seed-')) {
        rmSync(path.join(dir, entry.name), { force: true });
      }
    }
  }
  let mediaFiles = 0;
  for (const file of files) {
    const target = path.join(uploadDir, file.target);
    mkdirSync(path.dirname(target), { recursive: true });
    copyFileSync(file.source, target);
    mediaFiles += 1;
  }
  logger('媒体文件已复制到 ' + uploadDir + '（头像 ' + SEED_AVATAR_COUNT + '、配图 ' + SEED_POST_IMAGE_COUNT + '、视频 1）');
  return { files, mediaFiles };
}

// ---------------------------------------------------------------------------
// 业务数据构建（按基准时间生成全部时间戳）。
// ---------------------------------------------------------------------------

interface Runtime {
  at: (daysAgo: number, hour: number, minute?: number, extraMinutes?: number) => Date;
  ago: (minutes: number) => Date;
  todayKey: string;
}

interface BuiltPosts {
  posts: Array<{
    key: string;
    author: string;
    content: string;
    repostOf?: string;
    status: 'ACTIVE' | 'REMOVED';
    createdAt: Date;
    removedAt?: Date;
    removalReason?: string;
    media: Array<{ type: 'IMAGE' | 'VIDEO'; url: string }>;
  }>;
}

function buildPostSeeds(runtime: Runtime): BuiltPosts['posts'] {
  const { at, ago } = runtime;
  const images = (...numbers: number[]) =>
    numbers.map((number) => ({ type: 'IMAGE' as const, url: postImageSeedUrl(number) }));
  const video = [{ type: 'VIDEO' as const, url: postVideoSeedUrl() }];

  return [
    // ---- 15 条原创（P1–P14 ACTIVE；P15 已被管理员下架） ----
    {
      key: 'P1',
      author: 'linXiaoman',
      content:
        '傍晚的操场和图书馆中间，撞见一场橘粉色的晚霞，还有一只不配合镜头的橘猫。校园里的小确幸，分享给你们。',
      status: 'ACTIVE',
      createdAt: at(1, 21, 10),
      media: images(1, 2, 3),
    },
    {
      key: 'P2',
      author: 'chenYinuo',
      content:
        '图书馆四楼靠窗的位置，晚上九点以后特别安静。今天读完了一本摄影集，记了满满两页笔记。有没有人也喜欢夜里的图书馆？',
      status: 'ACTIVE',
      createdAt: at(2, 19, 0),
      media: [],
    },
    {
      key: 'P3',
      author: 'zhouYuan',
      content:
        '今天院队训练，最后十分钟连进三个球！夕阳把球场染成金色，果然运动完的晚风最舒服。',
      status: 'ACTIVE',
      createdAt: at(3, 17, 30),
      media: images(4),
    },
    {
      key: 'P4',
      author: 'suWanqing',
      content:
        '周末的手账时间：把这一周收集的咖啡杯套、票根和落叶都贴进了本子里。慢慢记录，慢慢生活。',
      status: 'ACTIVE',
      createdAt: at(4, 15, 0),
      media: images(5, 6, 7, 8),
    },
    {
      key: 'P5',
      author: 'xuQinghuan',
      content:
        '云麓的秋天是银杏味的。沿着后山走了一圈，把落在地上的叶子都拍了下来，凑成一组六宫格。',
      status: 'ACTIVE',
      createdAt: at(5, 11, 0),
      media: images(1, 2, 3, 4, 5, 6),
    },
    {
      key: 'P6',
      author: 'shenZhiyao',
      content:
        '桌游社今晚开了一局新游戏，规则看了半小时才懂，结果第一轮就赢了。理性分析有时候也是一种运气。',
      status: 'ACTIVE',
      createdAt: ago(120),
      media: [],
    },
    {
      key: 'P7',
      author: 'wenYining',
      content:
        '用手机随手剪了一段校园的傍晚，从教学楼走到食堂，路过的每一盏灯都刚刚亮起来。',
      status: 'ACTIVE',
      createdAt: ago(240),
      media: video,
    },
    {
      key: 'P8',
      author: 'baiRuoxi',
      content:
        '社团招新日的排练室，吉他、笑声和一点点跑调。第一次带队排练，紧张但很开心。',
      status: 'ACTIVE',
      createdAt: at(6, 19, 30),
      media: images(7, 2, 4),
    },
    {
      key: 'P9',
      author: 'guXinghe',
      content:
        '在旧教学楼转角等到一束斜阳，落在楼梯扶手上，像是被谁按下了暂停键。',
      status: 'ACTIVE',
      createdAt: ago(360),
      media: images(8),
    },
    {
      key: 'P10',
      author: 'luZhixing',
      content:
        '晨跑五公里打卡。六点半的操场只有零星几个人，跑到第三圈的时候天刚好亮透。',
      status: 'ACTIVE',
      createdAt: at(4, 8, 0),
      media: [],
    },
    {
      key: 'P11',
      author: 'tangKexin',
      content:
        '美食社的周末试吃会，从甜品吃到小吃，最后扶着墙走出活动室。和大家一起吃饭真的会变好吃！',
      status: 'ACTIVE',
      createdAt: at(3, 12, 30),
      media: images(1, 3, 5, 7),
    },
    {
      key: 'P12',
      author: 'xieYunshen',
      content:
        '深夜调试代码，终于把拖了一周的 bug 定位到了。原来是少写了一个等号。记录一下，提醒自己下次别熬太晚。',
      status: 'ACTIVE',
      createdAt: at(2, 21, 30),
      media: [],
    },
    {
      key: 'P13',
      author: 'jiangNian',
      content:
        '给宿舍窗台添了一盆新的绿植，还捏了一个小陶偶陪它。希望这个学期它好好长大。',
      status: 'ACTIVE',
      createdAt: at(7, 16, 0),
      media: images(6),
    },
    {
      key: 'P14',
      author: 'wenYan',
      content:
        '把老家寄来的橘子分给了同层宿舍，顺手拼了一盘。冬天的快乐，是剥橘子时满手的清香。',
      status: 'ACTIVE',
      createdAt: ago(420),
      media: images(2, 8),
    },
    {
      key: 'P15',
      author: 'qinLang',
      content:
        '校园兼职日结，动动手指就能赚零花钱，名额有限，私聊了解。',
      status: 'REMOVED',
      createdAt: at(4, 10, 0),
      removedAt: at(2, 15, 0),
      removalReason: '垃圾广告，经核实后下架',
      media: [],
    },
    // ---- 4 条 ACTIVE 引用转发（R1–R3 引用 ACTIVE 原创；R4 引用已下架原创 → quotedUnavailable） ----
    {
      key: 'R1',
      author: 'chenYinuo',
      repostOf: 'P1',
      content: '小满镜头下的校园也太温柔了，转给大家看看。',
      status: 'ACTIVE',
      createdAt: at(1, 21, 50),
      media: [],
    },
    {
      key: 'R2',
      author: 'zhouYuan',
      repostOf: 'P2',
      content: '图书馆的夜晚真的有魔力，推荐大家去四楼靠窗。',
      status: 'ACTIVE',
      createdAt: at(1, 10, 0),
      media: [],
    },
    {
      key: 'R3',
      author: 'suWanqing',
      repostOf: 'P1',
      content: '同款晚霞打卡，小满拍得真好。',
      status: 'ACTIVE',
      createdAt: at(1, 22, 10),
      media: [],
    },
    {
      key: 'R4',
      author: 'xuQinghuan',
      repostOf: 'P15',
      content: '看到这条兼职广告总觉得哪里不对，大家找兼职一定要多留个心眼。',
      status: 'ACTIVE',
      createdAt: at(3, 11, 0),
      media: [],
    },
  ];
}

interface CommentSeed {
  key: string;
  post: string;
  author: string;
  content: string;
  createdAt: Date;
}

function buildCommentSeeds(runtime: Runtime): CommentSeed[] {
  const { at, ago } = runtime;
  return [
    // P1（主账号动态）：周予安、陈一诺（未读评论）、苏晚晴（已读）
    { key: 'P1.c1', post: 'P1', author: 'zhouYuan', content: '晚霞那张也太好看了，下次带我一个！', createdAt: at(1, 21, 40) },
    { key: 'P1.c2', post: 'P1', author: 'chenYinuo', content: '猫猫好乖，想 rua', createdAt: at(1, 21, 45) },
    { key: 'P1.c3', post: 'P1', author: 'suWanqing', content: '第三张的光影绝了', createdAt: at(1, 22, 5) },
    // P2（陈一诺）
    { key: 'P2.c1', post: 'P2', author: 'linXiaoman', content: '图书馆的灯真的很有氛围，改天一起去', createdAt: at(2, 20, 35) },
    { key: 'P2.c2', post: 'P2', author: 'zhouYuan', content: '下次占座叫我', createdAt: at(2, 21, 15) },
    { key: 'P2.c3', post: 'P2', author: 'baiRuoxi', content: '我也喜欢四楼！', createdAt: at(2, 21, 20) },
    // P3（周予安）
    { key: 'P3.c1', post: 'P3', author: 'linXiaoman', content: '这个上篮帅！', createdAt: at(3, 18, 15) },
    { key: 'P3.c2', post: 'P3', author: 'shenXinghui', content: '下次训练带我一个', createdAt: at(3, 18, 25) },
    { key: 'P3.c3', post: 'P3', author: 'fuSinian', content: '可以啊，周末比赛加油', createdAt: at(3, 18, 45) },
    // P4（苏晚晴）
    { key: 'P4.c1', post: 'P4', author: 'xuNianyi', content: '排版好好看，求教程', createdAt: at(4, 16, 15) },
    { key: 'P4.c2', post: 'P4', author: 'jiangNian', content: '那家咖啡店的杯套我也留着！', createdAt: at(4, 16, 25) },
    { key: 'P4.c3', post: 'P4', author: 'baiRuoxi', content: '好治愈的手账', createdAt: at(4, 17, 5) },
    // P5（许清欢）
    { key: 'P5.c1', post: 'P5', author: 'baiLu', content: '第六张好像画报！', createdAt: at(5, 12, 10) },
    { key: 'P5.c2', post: 'P5', author: 'chenYinuo', content: '好想去云麓看银杏', createdAt: at(5, 12, 35) },
    { key: 'P5.c3', post: 'P5', author: 'jiangNian', content: '后山那条路我也常去', createdAt: at(5, 13, 5) },
    // P6（沈知遥）
    { key: 'P6.c1', post: 'P6', author: 'jiangWanyin', content: '桌游局带我一个', createdAt: ago(80) },
    { key: 'P6.c2', post: 'P6', author: 'jiangYubai', content: '下次玩德式策略，别玩毛线', createdAt: ago(70) },
    // P7（温以宁）
    { key: 'P7.c1', post: 'P7', author: 'suWanqing', content: '这个运镜好舒服', createdAt: ago(168) },
    { key: 'P7.c2', post: 'P7', author: 'linXiaoman', content: '最后那盏路灯太有氛围了', createdAt: ago(156) },
    // P8（白若溪）：傅斯年的评论 P8.c2 被举报（PENDING，未下架）
    { key: 'P8.c1', post: 'P8', author: 'chenYinuo', content: '好好听！', createdAt: at(6, 20, 5) },
    { key: 'P8.c2', post: 'P8', author: 'fuSinian', content: '一般般吧，没觉得多好听', createdAt: at(6, 20, 25) },
    { key: 'P8.c3', post: 'P8', author: 'tangKexin', content: '排练辛苦啦，正式演出加油', createdAt: at(6, 20, 30) },
    // P9（顾星河）
    { key: 'P9.c1', post: 'P9', author: 'suWanqing', content: '光影好温柔', createdAt: ago(324) },
    { key: 'P9.c2', post: 'P9', author: 'linXiaoman', content: '这张可以当壁纸了', createdAt: ago(294) },
    // P10（陆知行）
    { key: 'P10.c1', post: 'P10', author: 'xieYunshen', content: '坚持得可以，明天带我一个', createdAt: at(4, 9, 25) },
    { key: 'P10.c2', post: 'P10', author: 'qinLang', content: '五公里太狠了', createdAt: at(4, 9, 30) },
    // P11（唐可心）：被许清欢举报（PENDING）
    { key: 'P11.c1', post: 'P11', author: 'chengYe', content: '下次带我去', createdAt: at(3, 13, 5) },
    { key: 'P11.c2', post: 'P11', author: 'baiLu', content: '看饿了，求地址', createdAt: at(3, 13, 15) },
    // P12（谢云深）
    { key: 'P12.c1', post: 'P12', author: 'luZhixing', content: '经典问题，早点睡', createdAt: at(2, 22, 5) },
    { key: 'P12.c2', post: 'P12', author: 'shenZhiyao', content: '少写一个等号，太真实了', createdAt: at(2, 22, 15) },
    // P13（姜念）
    { key: 'P13.c1', post: 'P13', author: 'banXia', content: '手作好可爱', createdAt: at(7, 17, 15) },
    { key: 'P13.c2', post: 'P13', author: 'xuQinghuan', content: '窗台要变成小花园了', createdAt: at(7, 17, 5) },
    // P14（温言）
    { key: 'P14.c1', post: 'P14', author: 'xiaZhi', content: '分我一半！', createdAt: ago(354) },
    { key: 'P14.c2', post: 'P14', author: 'shenXinghui', content: '看着就好吃', createdAt: ago(324) },
    // 引用转发下的评论（R1 陈一诺转发主账号 P1；R2 周予安转发陈一诺 P2；R3 苏晚晴转发主账号 P1；R4 引用已下架 P15）
    { key: 'R1.c1', post: 'R1', author: 'suWanqing', content: '小满的镜头感真好', createdAt: at(1, 22, 0) },
    { key: 'R2.c1', post: 'R2', author: 'chenYinuo', content: '被转发得有点不好意思了哈哈', createdAt: at(1, 10, 20) },
    { key: 'R3.c1', post: 'R3', author: 'chenYinuo', content: '同款晚霞！', createdAt: at(1, 22, 20) },
    { key: 'R4.c1', post: 'R4', author: 'chenYinuo', content: '原帖怎么没了？', createdAt: at(1, 12, 15) },
  ];
}

interface LikeSeed {
  post: string;
  user: string;
  createdAt: Date;
}

function buildLikeSeeds(runtime: Runtime): LikeSeed[] {
  const { at, ago } = runtime;
  return [
    // P1（主账号动态）：陈一诺、周予安、苏晚晴、沈知遥
    { post: 'P1', user: 'chenYinuo', createdAt: at(1, 21, 20) },
    { post: 'P1', user: 'zhouYuan', createdAt: at(1, 21, 25) },
    { post: 'P1', user: 'suWanqing', createdAt: at(1, 21, 30) },
    { post: 'P1', user: 'shenZhiyao', createdAt: at(1, 21, 32) },
    // P2（陈一诺）
    { post: 'P2', user: 'linXiaoman', createdAt: at(2, 20, 30) },
    { post: 'P2', user: 'baiRuoxi', createdAt: at(2, 21, 0) },
    { post: 'P2', user: 'zhouYuan', createdAt: at(2, 21, 10) },
    // P3（周予安）
    { post: 'P3', user: 'linXiaoman', createdAt: at(3, 18, 10) },
    { post: 'P3', user: 'shenXinghui', createdAt: at(3, 18, 20) },
    { post: 'P3', user: 'fuSinian', createdAt: at(3, 18, 40) },
    // P4（苏晚晴）
    { post: 'P4', user: 'linXiaoman', createdAt: at(4, 16, 0) },
    { post: 'P4', user: 'xuNianyi', createdAt: at(4, 16, 10) },
    { post: 'P4', user: 'jiangNian', createdAt: at(4, 16, 20) },
    { post: 'P4', user: 'baiRuoxi', createdAt: at(4, 17, 0) },
    // P5（许清欢）
    { post: 'P5', user: 'baiLu', createdAt: at(5, 12, 0) },
    { post: 'P5', user: 'chenYinuo', createdAt: at(5, 12, 30) },
    { post: 'P5', user: 'jiangNian', createdAt: at(5, 13, 0) },
    { post: 'P5', user: 'linXiaoman', createdAt: at(5, 14, 0) },
    // P6（沈知遥）
    { post: 'P6', user: 'jiangWanyin', createdAt: ago(100) },
    { post: 'P6', user: 'jiangYubai', createdAt: ago(96) },
    // P7（温以宁）
    { post: 'P7', user: 'linXiaoman', createdAt: ago(180) },
    { post: 'P7', user: 'suWanqing', createdAt: ago(192) },
    { post: 'P7', user: 'guXinghe', createdAt: ago(210) },
    // P8（白若溪）
    { post: 'P8', user: 'chenYinuo', createdAt: at(6, 20, 0) },
    { post: 'P8', user: 'tangKexin', createdAt: at(6, 20, 10) },
    { post: 'P8', user: 'fuSinian', createdAt: at(6, 20, 20) },
    // P9（顾星河）
    { post: 'P9', user: 'suWanqing', createdAt: ago(330) },
    { post: 'P9', user: 'linXiaoman', createdAt: ago(300) },
    { post: 'P9', user: 'shenZhiyao', createdAt: ago(288) },
    // P10（陆知行）
    { post: 'P10', user: 'qinLang', createdAt: at(4, 9, 0) },
    { post: 'P10', user: 'xieYunshen', createdAt: at(4, 9, 20) },
    { post: 'P10', user: 'tangKexin', createdAt: at(4, 10, 0) },
    // P11（唐可心）
    { post: 'P11', user: 'chengYe', createdAt: at(3, 13, 0) },
    { post: 'P11', user: 'baiLu', createdAt: at(3, 13, 10) },
    { post: 'P11', user: 'baiRuoxi', createdAt: at(3, 13, 20) },
    // P12（谢云深）
    { post: 'P12', user: 'luZhixing', createdAt: at(2, 22, 0) },
    { post: 'P12', user: 'shenZhiyao', createdAt: at(2, 22, 10) },
    { post: 'P12', user: 'fuSinian', createdAt: at(2, 22, 20) },
    // P13（姜念）
    { post: 'P13', user: 'xuQinghuan', createdAt: at(7, 17, 0) },
    { post: 'P13', user: 'banXia', createdAt: at(7, 17, 10) },
    { post: 'P13', user: 'suWanqing', createdAt: at(7, 17, 20) },
    // P14（温言）
    { post: 'P14', user: 'xiaZhi', createdAt: ago(360) },
    { post: 'P14', user: 'fuSinian', createdAt: ago(348) },
    { post: 'P14', user: 'suMu', createdAt: ago(330) },
    // R1（陈一诺转发 P1）：主账号、苏晚晴点赞
    { post: 'R1', user: 'linXiaoman', createdAt: at(1, 21, 55) },
    { post: 'R1', user: 'suWanqing', createdAt: at(1, 22, 5) },
    // R2（周予安转发 P2）：陈一诺、白若溪、主账号点赞
    { post: 'R2', user: 'chenYinuo', createdAt: at(1, 10, 15) },
    { post: 'R2', user: 'baiRuoxi', createdAt: at(1, 10, 20) },
    { post: 'R2', user: 'linXiaoman', createdAt: at(1, 10, 30) },
    // R3（苏晚晴转发 P1）：主账号、陈一诺点赞
    { post: 'R3', user: 'linXiaoman', createdAt: at(1, 22, 15) },
    { post: 'R3', user: 'chenYinuo', createdAt: at(1, 22, 20) },
    // R4（许清欢引用已下架 P15）：白露、陈一诺、姜念点赞
    { post: 'R4', user: 'baiLu', createdAt: at(2, 10, 0) },
    { post: 'R4', user: 'chenYinuo', createdAt: at(1, 12, 0) },
    { post: 'R4', user: 'jiangNian', createdAt: at(1, 12, 10) },
  ];
}

interface NotificationSeed {
  to: string;
  type: NotificationType;
  actor?: string;
  post?: string;
  comment?: string;
  message?: string;
  createdAt: Date;
  readAt?: Date;
}

function achievementMessage(cardKey: 'first-meet' | 'tacit-bubble' | 'heartbeat-bubble' | 'together-planet'): string {
  const card = ACHIEVEMENT_CARDS.find((item) => item.key === cardKey);
  if (!card) {
    throw new Error('未知成就卡：' + cardKey);
  }
  return '你们解锁了成就卡片「' + card.title + '」';
}

/**
 * 种子通知：与关注、点赞、评论、引用转发、成就、举报处理逐条对应（仅种子实际发生过的动作）。
 * 主账号：9 条未读 + 6 条已读；陈一诺/周予安等也有若干已读/未读；REPORT_RESULT 仅给已处理举报的举报人。
 * 注意：不下发任何指向已下架动态 P15 的通知（下架时未读 LIKE/COMMENT/REPOST 会被清理）。
 */
function buildNotificationSeeds(runtime: Runtime): NotificationSeed[] {
  const { at, ago } = runtime;
  return [
    // ===== 主账号 林小满（9 未读 / 6 已读） =====
    // 未读
    { to: 'linXiaoman', type: 'MUTUAL_FOLLOW', actor: 'zhouYuan', createdAt: at(3, 10, 0) },
    { to: 'linXiaoman', type: 'FOLLOW', actor: 'wenYining', createdAt: at(2, 8, 0) },
    { to: 'linXiaoman', type: 'FOLLOW', actor: 'shenXinghui', createdAt: ago(300) },
    { to: 'linXiaoman', type: 'ACHIEVEMENT', actor: 'chenYinuo', message: achievementMessage('tacit-bubble'), createdAt: at(1, 20, 30) },
    { to: 'linXiaoman', type: 'LIKE', actor: 'chenYinuo', post: 'P1', createdAt: at(1, 21, 20) },
    { to: 'linXiaoman', type: 'LIKE', actor: 'zhouYuan', post: 'P1', createdAt: at(1, 21, 25) },
    { to: 'linXiaoman', type: 'COMMENT', actor: 'zhouYuan', post: 'P1', comment: 'P1.c1', createdAt: at(1, 21, 40) },
    { to: 'linXiaoman', type: 'COMMENT', actor: 'chenYinuo', post: 'P1', comment: 'P1.c2', createdAt: at(1, 21, 45) },
    { to: 'linXiaoman', type: 'REPOST', actor: 'chenYinuo', post: 'R1', createdAt: at(1, 21, 50) },
    // 已读
    { to: 'linXiaoman', type: 'MUTUAL_FOLLOW', actor: 'chenYinuo', createdAt: at(7, 9, 0), readAt: at(7, 10, 0) },
    { to: 'linXiaoman', type: 'ACHIEVEMENT', actor: 'chenYinuo', message: achievementMessage('first-meet'), createdAt: at(5, 20, 30), readAt: at(5, 21, 0) },
    { to: 'linXiaoman', type: 'LIKE', actor: 'suWanqing', post: 'P1', createdAt: at(1, 21, 30), readAt: at(1, 22, 0) },
    { to: 'linXiaoman', type: 'LIKE', actor: 'shenZhiyao', post: 'P1', createdAt: at(1, 21, 32), readAt: at(1, 22, 0) },
    { to: 'linXiaoman', type: 'COMMENT', actor: 'suWanqing', post: 'P1', comment: 'P1.c3', createdAt: at(1, 22, 5), readAt: at(1, 22, 10) },
    { to: 'linXiaoman', type: 'REPOST', actor: 'suWanqing', post: 'R3', createdAt: at(1, 22, 10), readAt: at(1, 22, 15) },

    // ===== 陈一诺（1 未读 / 11 已读） =====
    { to: 'chenYinuo', type: 'REPOST', actor: 'zhouYuan', post: 'R2', createdAt: at(1, 10, 0) },
    { to: 'chenYinuo', type: 'FOLLOW', actor: 'linXiaoman', createdAt: at(8, 20, 0), readAt: at(7, 9, 5) },
    { to: 'chenYinuo', type: 'MUTUAL_FOLLOW', actor: 'baiRuoxi', createdAt: at(6, 22, 0), readAt: at(6, 22, 10) },
    { to: 'chenYinuo', type: 'LIKE', actor: 'linXiaoman', post: 'P2', createdAt: at(2, 20, 30), readAt: at(2, 20, 40) },
    { to: 'chenYinuo', type: 'COMMENT', actor: 'linXiaoman', post: 'P2', comment: 'P2.c1', createdAt: at(2, 20, 35), readAt: at(2, 20, 40) },
    { to: 'chenYinuo', type: 'LIKE', actor: 'baiRuoxi', post: 'P2', createdAt: at(2, 21, 0), readAt: at(2, 21, 10) },
    { to: 'chenYinuo', type: 'LIKE', actor: 'zhouYuan', post: 'P2', createdAt: at(2, 21, 10), readAt: at(2, 21, 20) },
    { to: 'chenYinuo', type: 'COMMENT', actor: 'zhouYuan', post: 'P2', comment: 'P2.c2', createdAt: at(2, 21, 15), readAt: at(2, 21, 20) },
    { to: 'chenYinuo', type: 'COMMENT', actor: 'baiRuoxi', post: 'P2', comment: 'P2.c3', createdAt: at(2, 21, 20), readAt: at(2, 21, 25) },
    { to: 'chenYinuo', type: 'LIKE', actor: 'linXiaoman', post: 'R1', createdAt: at(1, 21, 55), readAt: at(1, 22, 0) },
    { to: 'chenYinuo', type: 'LIKE', actor: 'suWanqing', post: 'R1', createdAt: at(1, 22, 5), readAt: at(1, 22, 10) },
    { to: 'chenYinuo', type: 'COMMENT', actor: 'suWanqing', post: 'R1', comment: 'R1.c1', createdAt: at(1, 22, 0), readAt: at(1, 22, 10) },

    // ===== 周予安（1 未读 / 11 已读） =====
    { to: 'zhouYuan', type: 'COMMENT', actor: 'fuSinian', post: 'P3', comment: 'P3.c3', createdAt: at(3, 18, 45) },
    { to: 'zhouYuan', type: 'FOLLOW', actor: 'linXiaoman', createdAt: at(4, 18, 0), readAt: at(4, 18, 10) },
    { to: 'zhouYuan', type: 'MUTUAL_FOLLOW', actor: 'shenXinghui', createdAt: at(4, 10, 0), readAt: at(4, 10, 10) },
    { to: 'zhouYuan', type: 'LIKE', actor: 'linXiaoman', post: 'P3', createdAt: at(3, 18, 10), readAt: at(3, 18, 20) },
    { to: 'zhouYuan', type: 'COMMENT', actor: 'linXiaoman', post: 'P3', comment: 'P3.c1', createdAt: at(3, 18, 15), readAt: at(3, 18, 20) },
    { to: 'zhouYuan', type: 'LIKE', actor: 'shenXinghui', post: 'P3', createdAt: at(3, 18, 20), readAt: at(3, 18, 30) },
    { to: 'zhouYuan', type: 'COMMENT', actor: 'shenXinghui', post: 'P3', comment: 'P3.c2', createdAt: at(3, 18, 25), readAt: at(3, 18, 30) },
    { to: 'zhouYuan', type: 'LIKE', actor: 'fuSinian', post: 'P3', createdAt: at(3, 18, 40), readAt: at(3, 18, 50) },
    { to: 'zhouYuan', type: 'LIKE', actor: 'chenYinuo', post: 'R2', createdAt: at(1, 10, 15), readAt: at(1, 10, 20) },
    { to: 'zhouYuan', type: 'COMMENT', actor: 'chenYinuo', post: 'R2', comment: 'R2.c1', createdAt: at(1, 10, 20), readAt: at(1, 10, 25) },
    { to: 'zhouYuan', type: 'LIKE', actor: 'baiRuoxi', post: 'R2', createdAt: at(1, 10, 20), readAt: at(1, 10, 25) },
    { to: 'zhouYuan', type: 'LIKE', actor: 'linXiaoman', post: 'R2', createdAt: at(1, 10, 30), readAt: at(1, 10, 35) },

    // ===== 苏晚晴（1 未读 / 12 已读） =====
    { to: 'suWanqing', type: 'FOLLOW', actor: 'linXiaoman', createdAt: at(2, 9, 0) },
    { to: 'suWanqing', type: 'MUTUAL_FOLLOW', actor: 'xuNianyi', createdAt: at(6, 11, 0), readAt: at(6, 11, 10) },
    { to: 'suWanqing', type: 'FOLLOW', actor: 'shenZhiyao', createdAt: at(5, 9, 0), readAt: at(5, 9, 10) },
    { to: 'suWanqing', type: 'LIKE', actor: 'linXiaoman', post: 'P4', createdAt: at(4, 16, 0), readAt: at(4, 16, 10) },
    { to: 'suWanqing', type: 'LIKE', actor: 'xuNianyi', post: 'P4', createdAt: at(4, 16, 10), readAt: at(4, 16, 15) },
    { to: 'suWanqing', type: 'COMMENT', actor: 'xuNianyi', post: 'P4', comment: 'P4.c1', createdAt: at(4, 16, 15), readAt: at(4, 16, 20) },
    { to: 'suWanqing', type: 'LIKE', actor: 'jiangNian', post: 'P4', createdAt: at(4, 16, 20), readAt: at(4, 16, 25) },
    { to: 'suWanqing', type: 'COMMENT', actor: 'jiangNian', post: 'P4', comment: 'P4.c2', createdAt: at(4, 16, 25), readAt: at(4, 16, 30) },
    { to: 'suWanqing', type: 'LIKE', actor: 'baiRuoxi', post: 'P4', createdAt: at(4, 17, 0), readAt: at(4, 17, 5) },
    { to: 'suWanqing', type: 'COMMENT', actor: 'baiRuoxi', post: 'P4', comment: 'P4.c3', createdAt: at(4, 17, 5), readAt: at(4, 17, 10) },
    { to: 'suWanqing', type: 'LIKE', actor: 'linXiaoman', post: 'R3', createdAt: at(1, 22, 15), readAt: at(1, 22, 20) },
    { to: 'suWanqing', type: 'LIKE', actor: 'chenYinuo', post: 'R3', createdAt: at(1, 22, 20), readAt: at(1, 22, 25) },
    { to: 'suWanqing', type: 'COMMENT', actor: 'chenYinuo', post: 'R3', comment: 'R3.c1', createdAt: at(1, 22, 20), readAt: at(1, 22, 25) },

    // ===== 顾星河（3 未读 / 3 已读） =====
    { to: 'guXinghe', type: 'LIKE', actor: 'linXiaoman', post: 'P9', createdAt: ago(300) },
    { to: 'guXinghe', type: 'COMMENT', actor: 'linXiaoman', post: 'P9', comment: 'P9.c2', createdAt: ago(294) },
    { to: 'guXinghe', type: 'LIKE', actor: 'shenZhiyao', post: 'P9', createdAt: ago(288) },
    { to: 'guXinghe', type: 'FOLLOW', actor: 'linXiaoman', createdAt: at(2, 9, 10), readAt: at(2, 9, 20) },
    { to: 'guXinghe', type: 'LIKE', actor: 'suWanqing', post: 'P9', createdAt: ago(330), readAt: ago(324) },
    { to: 'guXinghe', type: 'COMMENT', actor: 'suWanqing', post: 'P9', comment: 'P9.c1', createdAt: ago(324), readAt: ago(320) },

    // ===== 温以宁（4 未读 / 2 已读） =====
    { to: 'wenYining', type: 'LIKE', actor: 'linXiaoman', post: 'P7', createdAt: ago(180) },
    { to: 'wenYining', type: 'COMMENT', actor: 'suWanqing', post: 'P7', comment: 'P7.c1', createdAt: ago(168) },
    { to: 'wenYining', type: 'COMMENT', actor: 'linXiaoman', post: 'P7', comment: 'P7.c2', createdAt: ago(156) },
    { to: 'wenYining', type: 'LIKE', actor: 'suWanqing', post: 'P7', createdAt: ago(192), readAt: ago(180) },
    { to: 'wenYining', type: 'LIKE', actor: 'guXinghe', post: 'P7', createdAt: ago(210), readAt: ago(204) },
    { to: 'wenYining', type: 'FOLLOW', actor: 'guXinghe', createdAt: at(5, 12, 0), readAt: at(5, 12, 10) },

    // ===== 沈知遥（2 未读 / 2 已读） =====
    { to: 'shenZhiyao', type: 'LIKE', actor: 'jiangYubai', post: 'P6', createdAt: ago(96) },
    { to: 'shenZhiyao', type: 'COMMENT', actor: 'jiangWanyin', post: 'P6', comment: 'P6.c1', createdAt: ago(80) },
    { to: 'shenZhiyao', type: 'LIKE', actor: 'jiangWanyin', post: 'P6', createdAt: ago(100), readAt: ago(90) },
    { to: 'shenZhiyao', type: 'COMMENT', actor: 'jiangYubai', post: 'P6', comment: 'P6.c2', createdAt: ago(70), readAt: ago(60) },

    // ===== 沈星回（1 已读） =====
    { to: 'shenXinghui', type: 'FOLLOW', actor: 'zhouYuan', createdAt: at(4, 9, 0), readAt: at(4, 9, 10) },

    // ===== 江晚吟（1 已读） =====
    { to: 'jiangWanyin', type: 'FOLLOW', actor: 'xiaZhi', createdAt: at(3, 9, 0), readAt: at(3, 9, 10) },

    // ===== 江予白（1 已读） =====
    { to: 'jiangYubai', type: 'MUTUAL_FOLLOW', actor: 'luShian', createdAt: at(4, 21, 0), readAt: at(4, 21, 10) },

    // ===== 陆时安（1 已读） =====
    { to: 'luShian', type: 'FOLLOW', actor: 'jiangYubai', createdAt: at(4, 20, 0), readAt: at(4, 20, 10) },

    // ===== 许念一（1 已读） =====
    { to: 'xuNianyi', type: 'FOLLOW', actor: 'suWanqing', createdAt: at(6, 10, 0), readAt: at(6, 10, 5) },

    // ===== 姜念（6 已读） =====
    { to: 'jiangNian', type: 'FOLLOW', actor: 'xuQinghuan', createdAt: at(5, 10, 0), readAt: at(5, 10, 5) },
    { to: 'jiangNian', type: 'LIKE', actor: 'xuQinghuan', post: 'P13', createdAt: at(7, 17, 0), readAt: at(7, 17, 5) },
    { to: 'jiangNian', type: 'COMMENT', actor: 'xuQinghuan', post: 'P13', comment: 'P13.c2', createdAt: at(7, 17, 5), readAt: at(7, 17, 10) },
    { to: 'jiangNian', type: 'LIKE', actor: 'banXia', post: 'P13', createdAt: at(7, 17, 10), readAt: at(7, 17, 15) },
    { to: 'jiangNian', type: 'COMMENT', actor: 'banXia', post: 'P13', comment: 'P13.c1', createdAt: at(7, 17, 15), readAt: at(7, 17, 20) },
    { to: 'jiangNian', type: 'LIKE', actor: 'suWanqing', post: 'P13', createdAt: at(7, 17, 20), readAt: at(7, 17, 25) },

    // ===== 许清欢（2 未读 / 10 已读） =====
    { to: 'xuQinghuan', type: 'LIKE', actor: 'linXiaoman', post: 'P5', createdAt: at(5, 14, 0) },
    { to: 'xuQinghuan', type: 'COMMENT', actor: 'chenYinuo', post: 'R4', comment: 'R4.c1', createdAt: at(1, 12, 15) },
    { to: 'xuQinghuan', type: 'MUTUAL_FOLLOW', actor: 'jiangNian', createdAt: at(5, 11, 0), readAt: at(5, 11, 10) },
    { to: 'xuQinghuan', type: 'LIKE', actor: 'baiLu', post: 'P5', createdAt: at(5, 12, 0), readAt: at(5, 12, 5) },
    { to: 'xuQinghuan', type: 'COMMENT', actor: 'baiLu', post: 'P5', comment: 'P5.c1', createdAt: at(5, 12, 10), readAt: at(5, 12, 15) },
    { to: 'xuQinghuan', type: 'LIKE', actor: 'chenYinuo', post: 'P5', createdAt: at(5, 12, 30), readAt: at(5, 12, 35) },
    { to: 'xuQinghuan', type: 'COMMENT', actor: 'chenYinuo', post: 'P5', comment: 'P5.c2', createdAt: at(5, 12, 35), readAt: at(5, 12, 40) },
    { to: 'xuQinghuan', type: 'LIKE', actor: 'jiangNian', post: 'P5', createdAt: at(5, 13, 0), readAt: at(5, 13, 5) },
    { to: 'xuQinghuan', type: 'COMMENT', actor: 'jiangNian', post: 'P5', comment: 'P5.c3', createdAt: at(5, 13, 5), readAt: at(5, 13, 10) },
    { to: 'xuQinghuan', type: 'LIKE', actor: 'baiLu', post: 'R4', createdAt: at(2, 10, 0), readAt: at(2, 10, 5) },
    { to: 'xuQinghuan', type: 'LIKE', actor: 'chenYinuo', post: 'R4', createdAt: at(1, 12, 0), readAt: at(1, 12, 5) },
    { to: 'xuQinghuan', type: 'LIKE', actor: 'jiangNian', post: 'R4', createdAt: at(1, 12, 10), readAt: at(1, 12, 15) },

    // ===== 白露（1 已读） =====
    { to: 'baiLu', type: 'FOLLOW', actor: 'qinLang', createdAt: at(3, 18, 0), readAt: at(3, 18, 10) },

    // ===== 白若溪（2 未读 / 7 已读，含 REPORT_RESULT 已读） =====
    { to: 'baiRuoxi', type: 'LIKE', actor: 'fuSinian', post: 'P8', createdAt: at(6, 20, 20) },
    { to: 'baiRuoxi', type: 'COMMENT', actor: 'fuSinian', post: 'P8', comment: 'P8.c2', createdAt: at(6, 20, 25) },
    { to: 'baiRuoxi', type: 'FOLLOW', actor: 'chenYinuo', createdAt: at(6, 21, 0), readAt: at(6, 21, 10) },
    { to: 'baiRuoxi', type: 'FOLLOW', actor: 'songTinglan', createdAt: at(4, 9, 0), readAt: at(4, 9, 5) },
    { to: 'baiRuoxi', type: 'LIKE', actor: 'chenYinuo', post: 'P8', createdAt: at(6, 20, 0), readAt: at(6, 20, 5) },
    { to: 'baiRuoxi', type: 'COMMENT', actor: 'chenYinuo', post: 'P8', comment: 'P8.c1', createdAt: at(6, 20, 5), readAt: at(6, 20, 10) },
    { to: 'baiRuoxi', type: 'LIKE', actor: 'tangKexin', post: 'P8', createdAt: at(6, 20, 10), readAt: at(6, 20, 15) },
    { to: 'baiRuoxi', type: 'COMMENT', actor: 'tangKexin', post: 'P8', comment: 'P8.c3', createdAt: at(6, 20, 30), readAt: at(6, 20, 35) },
    // 白若溪举报 P15（兼职广告），管理员 REMOVE_CONTENT；REPORT_RESULT 无 actor
    { to: 'baiRuoxi', type: 'REPORT_RESULT', message: REPORT_RESULT_MESSAGES.REMOVE_CONTENT, createdAt: at(2, 15, 0), readAt: at(2, 16, 0) },

    // ===== 唐可心（4 未读 / 2 已读；其中 P11 的未读会在管理员下架 P11 时被清理） =====
    { to: 'tangKexin', type: 'LIKE', actor: 'chengYe', post: 'P11', createdAt: at(3, 13, 0) },
    { to: 'tangKexin', type: 'LIKE', actor: 'baiRuoxi', post: 'P11', createdAt: at(3, 13, 20) },
    { to: 'tangKexin', type: 'COMMENT', actor: 'chengYe', post: 'P11', comment: 'P11.c1', createdAt: at(3, 13, 5) },
    { to: 'tangKexin', type: 'COMMENT', actor: 'baiLu', post: 'P11', comment: 'P11.c2', createdAt: at(3, 13, 15) },
    { to: 'tangKexin', type: 'FOLLOW', actor: 'chengYe', createdAt: at(5, 14, 0), readAt: at(5, 14, 10) },
    { to: 'tangKexin', type: 'FOLLOW', actor: 'linZhixia', createdAt: at(3, 21, 0), readAt: at(3, 21, 5) },
    { to: 'tangKexin', type: 'LIKE', actor: 'baiLu', post: 'P11', createdAt: at(3, 13, 10), readAt: at(3, 13, 15) },

    // ===== 林知夏（1 已读） =====
    { to: 'linZhixia', type: 'FOLLOW', actor: 'jiChen', createdAt: at(3, 20, 0), readAt: at(3, 20, 5) },

    // ===== 傅斯年（1 已读） =====
    { to: 'fuSinian', type: 'MUTUAL_FOLLOW', actor: 'wenYan', createdAt: at(5, 11, 0), readAt: at(5, 11, 10) },

    // ===== 温言（5 未读 / 1 已读） =====
    { to: 'wenYan', type: 'LIKE', actor: 'xiaZhi', post: 'P14', createdAt: ago(360) },
    { to: 'wenYan', type: 'LIKE', actor: 'fuSinian', post: 'P14', createdAt: ago(348) },
    { to: 'wenYan', type: 'LIKE', actor: 'suMu', post: 'P14', createdAt: ago(330) },
    { to: 'wenYan', type: 'COMMENT', actor: 'xiaZhi', post: 'P14', comment: 'P14.c1', createdAt: ago(354) },
    { to: 'wenYan', type: 'COMMENT', actor: 'shenXinghui', post: 'P14', comment: 'P14.c2', createdAt: ago(324) },
    { to: 'wenYan', type: 'FOLLOW', actor: 'fuSinian', createdAt: at(5, 10, 0), readAt: at(5, 10, 5) },

    // ===== 陆知行（1 未读 / 5 已读） =====
    { to: 'luZhixing', type: 'LIKE', actor: 'tangKexin', post: 'P10', createdAt: at(4, 10, 0) },
    { to: 'luZhixing', type: 'MUTUAL_FOLLOW', actor: 'xieYunshen', createdAt: at(4, 13, 0), readAt: at(4, 13, 10) },
    { to: 'luZhixing', type: 'LIKE', actor: 'qinLang', post: 'P10', createdAt: at(4, 9, 0), readAt: at(4, 9, 5) },
    { to: 'luZhixing', type: 'LIKE', actor: 'xieYunshen', post: 'P10', createdAt: at(4, 9, 20), readAt: at(4, 9, 25) },
    { to: 'luZhixing', type: 'COMMENT', actor: 'xieYunshen', post: 'P10', comment: 'P10.c1', createdAt: at(4, 9, 25), readAt: at(4, 9, 30) },
    { to: 'luZhixing', type: 'COMMENT', actor: 'qinLang', post: 'P10', comment: 'P10.c2', createdAt: at(4, 9, 30), readAt: at(4, 9, 35) },

    // ===== 谢云深（1 未读 / 5 已读） =====
    { to: 'xieYunshen', type: 'LIKE', actor: 'fuSinian', post: 'P12', createdAt: at(2, 22, 20) },
    { to: 'xieYunshen', type: 'FOLLOW', actor: 'luZhixing', createdAt: at(4, 12, 0), readAt: at(4, 12, 5) },
    { to: 'xieYunshen', type: 'LIKE', actor: 'luZhixing', post: 'P12', createdAt: at(2, 22, 0), readAt: at(2, 22, 5) },
    { to: 'xieYunshen', type: 'LIKE', actor: 'shenZhiyao', post: 'P12', createdAt: at(2, 22, 10), readAt: at(2, 22, 15) },
    { to: 'xieYunshen', type: 'COMMENT', actor: 'luZhixing', post: 'P12', comment: 'P12.c1', createdAt: at(2, 22, 5), readAt: at(2, 22, 10) },
    { to: 'xieYunshen', type: 'COMMENT', actor: 'shenZhiyao', post: 'P12', comment: 'P12.c2', createdAt: at(2, 22, 15), readAt: at(2, 22, 20) },

    // ===== 半夏（1 已读） =====
    { to: 'banXia', type: 'FOLLOW', actor: 'luZhixing', createdAt: at(3, 10, 0), readAt: at(3, 10, 5) },

    // ===== 苏木（1 已读） =====
    { to: 'suMu', type: 'FOLLOW', actor: 'yeZhiqiu', createdAt: at(4, 15, 0), readAt: at(4, 15, 5) },
  ];
}

// ---------------------------------------------------------------------------
// 主逻辑。
// ---------------------------------------------------------------------------

function resolveApiDir(): string {
  // apps/api/prisma/seed.ts -> apps/api
  return path.resolve(__dirname, '..');
}

/** 解析上传目录（与 src/config/config.ts 一致：相对 apps/api 或绝对路径）。 */
function resolveUploadDir(env: NodeJS.ProcessEnv, apiDir: string): string {
  const raw = env.UPLOAD_DIR && env.UPLOAD_DIR.trim().length > 0 ? env.UPLOAD_DIR.trim() : '../../data/uploads';
  return path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(apiDir, raw);
}

/** 解析 DATABASE_URL 为绝对 file: URL（相对路径按 apps/api/prisma 解析，与 Prisma 约定一致）。 */
function resolveDatabaseUrl(env: NodeJS.ProcessEnv, apiDir: string): string {
  const raw = env.DATABASE_URL && env.DATABASE_URL.trim().length > 0 ? env.DATABASE_URL.trim() : 'file:../../../data/meet.db';
  const withoutScheme = raw.startsWith('file:') ? raw.slice('file:'.length) : raw;
  const databaseFile =
    path.isAbsolute(withoutScheme) || /^[A-Za-z]:[\\/]/.test(withoutScheme)
      ? path.resolve(withoutScheme)
      : path.resolve(apiDir, 'prisma', withoutScheme);
  return 'file:' + databaseFile.replace(/\\/g, '/');
}

/** 清空全部业务表（按外键安全顺序：先子表后父表；Post 的引用转发先删再删全部）。 */
async function clearBusinessTables(tx: Prisma.TransactionClient): Promise<void> {
  await tx.notification.deleteMany();
  await tx.report.deleteMany();
  await tx.comment.deleteMany();
  await tx.postLike.deleteMany();
  await tx.postMedia.deleteMany();
  await tx.post.deleteMany({ where: { repostOfId: { not: null } } });
  await tx.post.deleteMany();
  await tx.matchDraw.deleteMany();
  await tx.chatReadState.deleteMany();
  await tx.chatMessage.deleteMany();
  await tx.checkin.deleteMany();
  await tx.friendshipAchievement.deleteMany();
  await tx.follow.deleteMany();
  await tx.profile.deleteMany();
  await tx.studentWhitelist.deleteMany();
  await tx.user.deleteMany();
  await tx.school.deleteMany();
  await tx.admin.deleteMany();
}

function toCompatibilityProfile(profile: {
  mbti: string;
  zodiac: string;
  personalityTagsJson: string;
  hobbiesJson: string;
}): CompatibilityProfile {
  return {
    mbti: profile.mbti as MbtiType,
    zodiac: profile.zodiac as CompatibilityProfile['zodiac'],
    personalityTags: JSON.parse(profile.personalityTagsJson) as string[],
    hobbies: JSON.parse(profile.hobbiesJson) as string[],
  };
}

/** 生成演示种子数据（幂等：清空业务表 + 重建）。返回摘要信息。 */
export async function seedDemoData(options: SeedOptions = {}): Promise<SeedSummary> {
  const apiDir = resolveApiDir();
  const env = process.env;
  const timeZone = options.timeZone ?? (env.APP_TIMEZONE && env.APP_TIMEZONE.trim().length > 0 ? env.APP_TIMEZONE.trim() : DEFAULT_SEED_TIMEZONE);
  const userPassword = options.userPassword ?? (env.DEMO_USER_PASSWORD && env.DEMO_USER_PASSWORD.length > 0 ? env.DEMO_USER_PASSWORD : DEFAULT_DEMO_USER_PASSWORD);
  const adminUsername = options.adminUsername ?? (env.DEMO_ADMIN_USERNAME && env.DEMO_ADMIN_USERNAME.length > 0 ? env.DEMO_ADMIN_USERNAME : DEFAULT_DEMO_ADMIN_USERNAME);
  const adminPassword = options.adminPassword ?? (env.DEMO_ADMIN_PASSWORD && env.DEMO_ADMIN_PASSWORD.length > 0 ? env.DEMO_ADMIN_PASSWORD : DEFAULT_DEMO_ADMIN_PASSWORD);
  const sourceSeedAssetsDir = options.sourceSeedAssetsDir ?? path.join(__dirname, 'seed-assets');
  const uploadDir = options.uploadDir ?? resolveUploadDir(env, apiDir);
  const log = options.logger ?? (() => undefined);
  const baseNow = options.now ? new Date(options.now) : new Date();
  if (Number.isNaN(baseNow.getTime())) {
    throw new Error('无效的 seed 基准时间（now）');
  }
  if (!Number.isInteger(SEED_USERS.length) || SEED_USERS.length !== 32) {
    throw new Error('种子用户必须为 32 个，当前为 ' + SEED_USERS.length);
  }

  const todayKey = getDateKey(baseNow, timeZone);
  const dayKey = (daysAgo: number): string => shiftDateKey(todayKey, -daysAgo);
  const at = (daysAgo: number, hour: number, minute = 0, extraMinutes = 0): Date =>
    new Date(localDateTimeToUtc(dayKey(daysAgo), hour, minute, timeZone).getTime() + extraMinutes * MINUTE_MS);
  const ago = (minutes: number): Date => new Date(baseNow.getTime() - minutes * MINUTE_MS);
  const runtime: Runtime = { at, ago, todayKey };

  // 1) 校验并复制媒体（先于数据库写入；缺文件时及时失败，不破坏现有数据）。
  log('准备演示媒体…');
  const media = prepareSeedMedia({ uploadDir, sourceSeedAssetsDir, logger: log });

  // 2) 构建时间相关数据（在事务外构建，便于快速失败）。
  const follows = FOLLOW_SPECS.map((spec) => ({
    follower: spec.follower,
    following: spec.following,
    createdAt: spec.daysAgo === 0 ? ago(300) : at(spec.daysAgo, spec.hour, spec.minute ?? 0),
  }));
  const postSeeds = buildPostSeeds(runtime);
  const commentSeeds = buildCommentSeeds(runtime);
  const likeSeeds = buildLikeSeeds(runtime);
  const notificationSeeds = buildNotificationSeeds(runtime);

  // 3) 哈希密码（所有演示用户同一密码；管理员独立密码）。
  log('计算密码哈希…');
  const userPasswordHash = await bcrypt.hash(userPassword, 10);
  const adminPasswordHash = await bcrypt.hash(adminPassword, 10);

  const prisma =
    options.prisma ??
    new PrismaClient({ datasources: { db: { url: resolveDatabaseUrl(env, apiDir) } } });
  const ownsClient = !options.prisma;

  let mediaFiles = media.mediaFiles;
  try {
    log('写入演示数据（事务）…');
    await prisma.$transaction(
      async (tx) => {
        // ---- 清空业务表 ----
        await clearBusinessTables(tx);

        // ---- 管理员 ----
        const admin = await tx.admin.create({
          data: {
            username: adminUsername,
            passwordHash: adminPasswordHash,
            createdAt: at(200, 9, 0),
          },
        });

        // ---- 学校 ----
        const schoolIds: Record<string, number> = {};
        for (const school of SCHOOLS) {
          const row = await tx.school.create({
            data: { code: school.code, name: school.name, createdAt: at(200, 9, 0) },
          });
          schoolIds[school.code] = row.id;
        }

        // ---- 白名单：32 个已使用学号 + 每校 3 个未使用学号 ----
        for (const user of SEED_USERS) {
          await tx.studentWhitelist.create({
            data: {
              schoolId: schoolIds[user.school],
              studentNo: user.studentNo,
              note: '演示账号 · ' + user.nickname,
              createdAt: at(160, 9, 0),
            },
          });
        }
        for (const school of SCHOOLS) {
          for (const studentNo of UNUSED_STUDENT_SUFFIXES) {
            await tx.studentWhitelist.create({
              data: {
                schoolId: schoolIds[school.code],
                studentNo,
                note: '注册演示预留（' + school.code + '）',
                createdAt: at(160, 9, 0),
              },
            });
          }
        }

        // ---- 用户与资料 ----
        const userIds: Record<string, number> = {};
        const userKeysByNickname = new Map<string, string>();
        SEED_USERS.forEach((user, index) => {
          if (userKeysByNickname.has(user.nickname)) {
            throw new Error('演示用户昵称重复：' + user.nickname);
          }
          userKeysByNickname.set(user.nickname, user.key);
        });
        for (let index = 0; index < SEED_USERS.length; index += 1) {
          const user = SEED_USERS[index];
          const createdAt = at(60 + index * 2, 10, 0);
          const profileUpdatedAt = new Date(createdAt.getTime() + 30 * MINUTE_MS);
          const row = await tx.user.create({
            data: {
              schoolId: schoolIds[user.school],
              studentNo: user.studentNo,
              passwordHash: userPasswordHash,
              status: 'ACTIVE',
              onboardingCompleted: true,
              createdAt,
              updatedAt: profileUpdatedAt,
              profile: {
                create: {
                  nickname: user.nickname,
                  avatarUrl: avatarSeedUrl(user.avatar),
                  gender: user.gender,
                  birthDate: user.birthDate,
                  zodiac: getZodiac(user.birthDate),
                  mbti: user.mbti,
                  personalityTagsJson: JSON.stringify(user.personalityTags),
                  hobbiesJson: JSON.stringify(user.hobbies),
                  bio: user.bio,
                  major: user.major,
                  grade: user.grade,
                  preferredGender: user.preferredGender,
                  updatedAt: profileUpdatedAt,
                },
              },
            },
          });
          userIds[user.key] = row.id;
        }

        const uid = (key: string): number => {
          const id = userIds[key];
          if (!id) {
            throw new Error('未知的种子用户 key：' + key);
          }
          return id;
        };

        // ---- 关注 ----
        for (const follow of follows) {
          await tx.follow.create({
            data: {
              followerId: uid(follow.follower),
              followingId: uid(follow.following),
              createdAt: follow.createdAt,
            },
          });
        }

        // ---- 私聊消息与已读状态 ----
        let chatMessages = 0;
        let chatReadStates = 0;
        for (const thread of CHAT_THREADS) {
          const created: Array<{ id: number; senderId: number; receiverId: number; createdAt: Date }> = [];
          for (const message of thread.messages) {
            const senderId = uid(message.from);
            const receiverId = uid(message.to);
            if (senderId === receiverId) {
              throw new Error('不能给自己发送私聊消息：' + message.from);
            }
            const createdAt = at(message.anchor.daysAgo, message.anchor.hour, message.anchor.minute);
            const row = await tx.chatMessage.create({
              data: {
                senderId,
                receiverId,
                pairKey: buildPairKey(senderId, receiverId),
                type: 'TEXT',
                text: message.text,
                imageUrl: null,
                createdAt,
              },
            });
            created.push({ id: row.id, senderId, receiverId, createdAt });
            chatMessages += 1;
          }
          if (created.length === 0) {
            continue;
          }
          const maxMessageId = created.reduce((max, item) => Math.max(max, item.id), 0);
          const lastMessageAt = created.reduce(
            (latest, item) => (item.createdAt.getTime() > latest.getTime() ? item.createdAt : latest),
            created[0].createdAt,
          );
          const participantIds = Array.from(
            new Set(created.flatMap((item) => [item.senderId, item.receiverId])),
          );
          const unreadUserId = thread.unreadFor ? uid(thread.unreadFor) : null;
          for (const participantId of participantIds) {
            if (unreadUserId !== null && participantId === unreadUserId) {
              // 未读方不写已读状态（未读数 = 对方发来的全部消息）。
              continue;
            }
            const peerId = participantIds.find((id) => id !== participantId);
            if (peerId === undefined) {
              continue;
            }
            await tx.chatReadState.create({
              data: {
                userId: participantId,
                peerId,
                lastReadMessageId: maxMessageId,
                updatedAt: new Date(lastMessageAt.getTime() + 5 * MINUTE_MS),
              },
            });
            chatReadStates += 1;
          }
        }

        // ---- 打卡与成就 ----
        const mainId = uid('linXiaoman');
        const chenId = uid('chenYinuo');
        const zhouId = uid('zhouYuan');
        const pairIds = (a: number, b: number): { pairKey: string; userAId: number; userBId: number } => {
          const [low, high] = a < b ? [a, b] : [b, a];
          return { pairKey: buildPairKey(low, high), userAId: low, userBId: high };
        };

        let checkins = 0;
        // 主↔陈：过去 7 天（d7..d1）每天 20:30，陈一诺登记；第 3 次（d5）解锁「同频初遇」，第 7 次（d1）解锁「默契冒泡」。
        const mainChenPair = pairIds(mainId, chenId);
        for (let daysAgo = 7; daysAgo >= 1; daysAgo -= 1) {
          await tx.checkin.create({
            data: {
              ...mainChenPair,
              date: dayKey(daysAgo),
              registeredById: chenId,
              createdAt: at(daysAgo, 20, 30),
            },
          });
          checkins += 1;
        }
        const mainChenAchievements: Array<{ milestone: number; unlockedAt: Date }> = [
          { milestone: 3, unlockedAt: at(5, 20, 30) },
          { milestone: 7, unlockedAt: at(1, 20, 30) },
        ];
        for (const achievement of mainChenAchievements) {
          await tx.friendshipAchievement.create({
            data: { ...mainChenPair, milestone: achievement.milestone, unlockedAt: achievement.unlockedAt },
          });
        }
        // 主↔周：前日与昨日各 1 次（19:00），周予安登记；累计 2 次、无成就（今日互聊后再打卡 → 第 3 次解锁「同频初遇」）。
        const mainZhouPair = pairIds(mainId, zhouId);
        for (let daysAgo = 2; daysAgo >= 1; daysAgo -= 1) {
          await tx.checkin.create({
            data: {
              ...mainZhouPair,
              date: dayKey(daysAgo),
              registeredById: zhouId,
              createdAt: at(daysAgo, 19, 0),
            },
          });
          checkins += 1;
        }

        // ---- 动态与媒体 ----
        const postIds: Record<string, number> = {};
        let originals = 0;
        let reposts = 0;
        let postMedia = 0;
        for (const post of postSeeds) {
          const authorId = uid(post.author);
          if (post.repostOf && post.media.length > 0) {
            throw new Error('引用转发不能携带媒体：' + post.key);
          }
          if (post.repostOf && !postIds[post.repostOf]) {
            throw new Error('引用转发的原动态不存在或尚未创建：' + post.key + ' -> ' + post.repostOf);
          }
          const row = await tx.post.create({
            data: {
              authorId,
              content: post.content,
              repostOfId: post.repostOf ? postIds[post.repostOf] : null,
              status: post.status,
              createdAt: post.createdAt,
              removedAt: post.removedAt ?? null,
              removedByAdminId: post.status === 'REMOVED' ? admin.id : null,
              removalReason: post.status === 'REMOVED' ? post.removalReason ?? null : null,
              media: {
                create: post.media.map((item, index) => ({
                  type: item.type,
                  url: item.url,
                  sortOrder: index,
                  createdAt: post.createdAt,
                })),
              },
            },
          });
          postIds[post.key] = row.id;
          if (post.repostOf) {
            reposts += 1;
          } else {
            originals += 1;
          }
          postMedia += post.media.length;
        }
        const pid = (key: string): number => {
          const id = postIds[key];
          if (!id) {
            throw new Error('未知的种子动态 key：' + key);
          }
          return id;
        };

        // ---- 评论 ----
        const commentIds: Record<string, number> = {};
        for (const comment of commentSeeds) {
          const row = await tx.comment.create({
            data: {
              postId: pid(comment.post),
              authorId: uid(comment.author),
              content: comment.content,
              status: 'ACTIVE',
              createdAt: comment.createdAt,
            },
          });
          commentIds[comment.key] = row.id;
        }
        const cid = (key: string): number => {
          const id = commentIds[key];
          if (!id) {
            throw new Error('未知的种子评论 key：' + key);
          }
          return id;
        };

        // ---- 点赞 ----
        for (const like of likeSeeds) {
          await tx.postLike.create({
            data: { postId: pid(like.post), userId: uid(like.user), createdAt: like.createdAt },
          });
        }

        // ---- 举报：2 PENDING（1 动态 P11、1 评论 P8.c2）+ 1 RESOLVED（P15，REMOVE_CONTENT） ----
        // 目标均非主账号自己的内容；PENDING 目标当前 ACTIVE。
        await tx.report.create({
          data: {
            reporterId: uid('xuQinghuan'),
            targetType: 'POST',
            targetId: pid('P11'),
            reason: 'SPAM',
            detail: '疑似商家推广，请管理员核实',
            status: 'PENDING',
            createdAt: at(2, 10, 0),
          },
        });
        await tx.report.create({
          data: {
            reporterId: uid('jiangNian'),
            targetType: 'COMMENT',
            targetId: cid('P8.c2'),
            reason: 'HARASSMENT',
            detail: '这条评论带有贬低意味，请管理员关注',
            status: 'PENDING',
            createdAt: at(5, 9, 0),
          },
        });
        await tx.report.create({
          data: {
            reporterId: uid('baiRuoxi'),
            targetType: 'POST',
            targetId: pid('P15'),
            reason: 'SPAM',
            detail: '疑似兼职广告，请管理员核实',
            status: 'RESOLVED',
            action: 'REMOVE_CONTENT',
            resolutionNote: '垃圾广告，经核实后下架',
            handledByAdminId: admin.id,
            handledAt: at(2, 15, 0),
            createdAt: at(3, 9, 0),
          },
        });

        // ---- 通知 ----
        for (const notification of notificationSeeds) {
          const postId = notification.post ? pid(notification.post) : null;
          const commentId = notification.comment ? cid(notification.comment) : null;
          if (notification.type === 'REPORT_RESULT') {
            if (notification.actor !== undefined) {
              throw new Error('REPORT_RESULT 通知不应带 actor');
            }
          }
          await tx.notification.create({
            data: {
              userId: uid(notification.to),
              type: notification.type,
              actorId: notification.actor ? uid(notification.actor) : null,
              postId,
              commentId,
              message: notification.message ?? null,
              readAt: notification.readAt ?? null,
              createdAt: notification.createdAt,
            },
          });
        }

        // ---- 扭蛋历史：主账号 1 条（easy 预设，目标 贺清和，非互关/未关注；仅用于历史展示与软排除演示） ----
        const mainUser = SEED_USERS.find((user) => user.key === 'linXiaoman');
        const heQinghe = SEED_USERS.find((user) => user.key === 'heQinghe');
        if (!mainUser || !heQinghe) {
          throw new Error('缺少主账号或扭蛋目标用户定义');
        }
        const viewerProfile = toCompatibilityProfile({
          mbti: mainUser.mbti,
          zodiac: getZodiac(mainUser.birthDate),
          personalityTagsJson: JSON.stringify(mainUser.personalityTags),
          hobbiesJson: JSON.stringify(mainUser.hobbies),
        });
        const targetProfile = toCompatibilityProfile({
          mbti: heQinghe.mbti,
          zodiac: getZodiac(heQinghe.birthDate),
          personalityTagsJson: JSON.stringify(heQinghe.personalityTags),
          hobbiesJson: JSON.stringify(heQinghe.hobbies),
        });
        const easyCriteria: MatchCriteria = {
          mbti: MATCH_PRESETS.easy.criteria.mbti,
          zodiac: MATCH_PRESETS.easy.criteria.zodiac,
          personality: MATCH_PRESETS.easy.criteria.personality,
          hobby: MATCH_PRESETS.easy.criteria.hobby,
        };
        const breakdown: CompatibilityBreakdown = computeCompatibility(viewerProfile, targetProfile);
        await tx.matchDraw.create({
          data: {
            userId: mainId,
            targetId: uid('heQinghe'),
            criteriaJson: JSON.stringify(easyCriteria),
            breakdownJson: JSON.stringify(breakdown),
            compatibility: breakdown.total,
            createdAt: at(2, 22, 30),
          },
        });
      },
      { maxWait: 60_000, timeout: 120_000 },
    );

    // 4) 汇总（以数据库实时计数为准）。
    const [
      schools,
      users,
      whitelistTotal,
      chatMessageCount,
      chatReadStateCount,
      checkinCount,
      achievementCount,
      postCount,
      originalCount,
      activeOriginalCount,
      removedOriginalCount,
      repostCount,
      activeRepostCount,
      postMediaCount,
      likeCount,
      commentCount,
      pendingReportCount,
      resolvedReportCount,
      notificationCount,
      matchDrawCount,
      mainRow,
      chenRow,
      zhouRow,
      adminRow,
    ] = await Promise.all([
      prisma.school.count(),
      prisma.user.count(),
      prisma.studentWhitelist.count(),
      prisma.chatMessage.count(),
      prisma.chatReadState.count(),
      prisma.checkin.count(),
      prisma.friendshipAchievement.count(),
      prisma.post.count(),
      prisma.post.count({ where: { repostOfId: null } }),
      prisma.post.count({ where: { repostOfId: null, status: 'ACTIVE' } }),
      prisma.post.count({ where: { repostOfId: null, status: 'REMOVED' } }),
      prisma.post.count({ where: { repostOfId: { not: null } } }),
      prisma.post.count({ where: { repostOfId: { not: null }, status: 'ACTIVE' } }),
      prisma.postMedia.count(),
      prisma.postLike.count(),
      prisma.comment.count(),
      prisma.report.count({ where: { status: 'PENDING' } }),
      prisma.report.count({ where: { status: 'RESOLVED' } }),
      prisma.notification.count(),
      prisma.matchDraw.count(),
      prisma.user.findFirstOrThrow({
        where: { studentNo: '20230101', school: { code: 'QH' } },
        include: { school: true, profile: true },
      }),
      prisma.user.findFirstOrThrow({
        where: { studentNo: '20230201', school: { code: 'LJ' } },
        include: { school: true, profile: true },
      }),
      prisma.user.findFirstOrThrow({
        where: { studentNo: '20230301', school: { code: 'XY' } },
        include: { school: true, profile: true },
      }),
      prisma.admin.findUniqueOrThrow({ where: { username: adminUsername } }),
    ]);
    const whitelistUsed = await prisma.user.count();
    const mainUnreadNotifications = await prisma.notification.count({
      where: { userId: mainRow.id, readAt: null },
    });
    const followCount = await prisma.follow.count();

    const ref = (row: typeof mainRow): SeedAccountRef => ({
      id: row.id,
      schoolCode: row.school.code,
      studentNo: row.studentNo,
      nickname: row.profile?.nickname ?? '',
    });

    const summary: SeedSummary = {
      generatedAt: baseNow.toISOString(),
      timeZone,
      todayKey,
      uploadDir,
      admin: { id: adminRow.id, username: adminRow.username },
      mainUser: ref(mainRow),
      keyUsers: { chenYinuo: ref(chenRow), zhouYuan: ref(zhouRow) },
      counts: {
        schools,
        users,
        whitelistTotal,
        whitelistUsed,
        whitelistUnused: whitelistTotal - whitelistUsed,
        follows: followCount,
        chatMessages: chatMessageCount,
        chatReadStates: chatReadStateCount,
        checkins: checkinCount,
        achievements: achievementCount,
        posts: postCount,
        originals: originalCount,
        activeOriginals: activeOriginalCount,
        removedOriginals: removedOriginalCount,
        reposts: repostCount,
        activeReposts: activeRepostCount,
        postMedia: postMediaCount,
        likes: likeCount,
        comments: commentCount,
        pendingReports: pendingReportCount,
        resolvedReports: resolvedReportCount,
        notifications: notificationCount,
        mainUnreadNotifications,
        matchDraws: matchDrawCount,
        mediaFiles,
      },
    };
    log(
      '完成：' +
        summary.counts.users +
        ' 用户 / ' +
        summary.counts.posts +
        ' 动态 / ' +
        summary.counts.checkins +
        ' 打卡 / ' +
        summary.counts.notifications +
        ' 通知；今日日期键 ' +
        summary.todayKey,
    );
    return summary;
  } finally {
    // 主脚本/未注入客户端时自建客户端，由本函数负责断开；注入的客户端由调用方管理。
    if (ownsClient) {
      await prisma.$disconnect();
    }
  }
}

async function main(): Promise<void> {
  const apiDir = resolveApiDir();
  // 仅主脚本读取 apps/api/.env；被测试 import 时不会触碰真实环境。
  dotenv.config({ path: path.join(apiDir, '.env') });
  const databaseUrl = resolveDatabaseUrl(process.env, apiDir);
  const log = (message: string): void => {
    console.log('[seed] ' + message);
  };
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    log('数据库：' + databaseUrl);
    const summary = await seedDemoData({ prisma, logger: log });
    log(
      '主账号：' +
        summary.mainUser.nickname +
        '（' +
        summary.mainUser.schoolCode +
        ' ' +
        summary.mainUser.studentNo +
        '，id=' +
        summary.mainUser.id +
        '）；管理员：' +
        summary.admin.username +
        '；未使用白名单 ' +
        summary.counts.whitelistUnused +
        ' 条；媒体 ' +
        summary.counts.mediaFiles +
        ' 个；主账号未读通知 ' +
        summary.counts.mainUnreadNotifications +
        ' 条。',
    );
    log('演示账号与推荐演示路径见 docs/demo-accounts.md（默认密码 Meet@123456，管理员 MeetAdmin@123456）。');
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('[seed] 生成演示数据失败：' + (error instanceof Error ? error.message : String(error)));
    if (error instanceof Error && error.stack) {
      console.error(error.stack);
    }
    process.exitCode = 1;
  });
}
