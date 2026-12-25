import bcrypt from 'bcryptjs';
import { JwtService } from '@nestjs/jwt';
import { buildPairKey, getZodiac, type Gender, type GenderPreference, type Grade, type Hobby, type MbtiType, type PersonalityTag } from '@meet/shared';
import type { PrismaClient } from '@prisma/client';
import fs from 'node:fs';
import path from 'node:path';
import { TEST_ADMIN_JWT_SECRET, TEST_JWT_SECRET } from './test-app';

const jwt = new JwtService();

export function userCookie(userId: number): string {
  const token = jwt.sign({ sub: userId, typ: 'user' }, { secret: TEST_JWT_SECRET, expiresIn: '7d' });
  return 'meet_session=' + token;
}

export function adminCookie(adminId: number): string {
  const token = jwt.sign({ sub: adminId, typ: 'admin' }, { secret: TEST_ADMIN_JWT_SECRET, expiresIn: '7d' });
  return 'meet_admin_session=' + token;
}

export function cookieHeader(cookie: string): { Cookie: string } {
  return { Cookie: cookie };
}

export interface ProfileOverrides {
  nickname?: string;
  avatarUrl?: string | null;
  gender?: Gender;
  birthDate?: string;
  mbti?: MbtiType;
  personalityTags?: PersonalityTag[];
  hobbies?: Hobby[];
  bio?: string;
  major?: string | null;
  grade?: Grade | null;
  preferredGender?: GenderPreference;
}

export const DEFAULT_PROFILE: Required<ProfileOverrides> = {
  nickname: '测试同学',
  avatarUrl: null,
  gender: 'FEMALE',
  birthDate: '2004-03-21',
  mbti: 'INFP',
  personalityTags: ['慢热', '安静', '理性', '认真'],
  hobbies: ['音乐', '电影', '阅读', '咖啡'],
  bio: '喜欢在图书馆和咖啡馆度过下午，也爱散步和拍照。',
  major: '计算机学院',
  grade: 'JUNIOR',
  preferredGender: 'ANY',
};

export interface CreateUserOptions extends ProfileOverrides {
  schoolId: number;
  studentNo: string;
  password?: string;
  status?: 'ACTIVE' | 'DISABLED';
  withProfile?: boolean;
  onboardingCompleted?: boolean;
}

export async function createUser(prisma: PrismaClient, options: CreateUserOptions) {
  const password = options.password ?? 'Meet@123456';
  const passwordHash = await bcrypt.hash(password, 4);
  const withProfile = options.withProfile !== false;
  const merged: Required<ProfileOverrides> = {
    ...DEFAULT_PROFILE,
    nickname: options.nickname ?? '同学' + options.studentNo.slice(-3),
    avatarUrl: options.avatarUrl ?? null,
    gender: options.gender ?? DEFAULT_PROFILE.gender,
    birthDate: options.birthDate ?? DEFAULT_PROFILE.birthDate,
    mbti: options.mbti ?? DEFAULT_PROFILE.mbti,
    personalityTags: options.personalityTags ?? DEFAULT_PROFILE.personalityTags,
    hobbies: options.hobbies ?? DEFAULT_PROFILE.hobbies,
    bio: options.bio ?? DEFAULT_PROFILE.bio,
    major: options.major === undefined ? DEFAULT_PROFILE.major : options.major,
    grade: options.grade === undefined ? DEFAULT_PROFILE.grade : options.grade,
    preferredGender: options.preferredGender ?? DEFAULT_PROFILE.preferredGender,
  };
  const user = await prisma.user.create({
    data: {
      schoolId: options.schoolId,
      studentNo: options.studentNo,
      passwordHash,
      status: options.status ?? 'ACTIVE',
      onboardingCompleted: options.onboardingCompleted ?? withProfile,
      ...(withProfile
        ? {
            profile: {
              create: {
                nickname: merged.nickname,
                avatarUrl: merged.avatarUrl,
                gender: merged.gender,
                birthDate: merged.birthDate,
                zodiac: getZodiac(merged.birthDate),
                mbti: merged.mbti,
                personalityTagsJson: JSON.stringify(merged.personalityTags),
                hobbiesJson: JSON.stringify(merged.hobbies),
                bio: merged.bio,
                major: merged.major,
                grade: merged.grade,
                preferredGender: merged.preferredGender,
              },
            },
          }
        : {}),
    },
    include: { profile: true, school: true },
  });
  return { user, password };
}

export async function createSchool(prisma: PrismaClient, code = 'QH', name = '青禾大学') {
  return prisma.school.create({ data: { code, name } });
}

export async function createWhitelist(prisma: PrismaClient, schoolId: number, studentNo: string, note: string | null = null) {
  return prisma.studentWhitelist.create({ data: { schoolId, studentNo, note } });
}

/** 清空全部业务表（按外键安全顺序）；用于需要完全隔离候选池的测试。 */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  const models = [
    'notification',
    'report',
    'comment',
    'postLike',
    'postMedia',
    'post',
    'friendshipAchievement',
    'checkin',
    'chatReadState',
    'chatMessage',
    'matchDraw',
    'follow',
    'profile',
    'user',
    'studentWhitelist',
    'admin',
    'school',
  ];
  const client = prisma as unknown as Record<string, { deleteMany: (args?: object) => Promise<unknown> }>;
  for (const model of models) {
    await client[model].deleteMany();
  }
}

export async function createAdmin(prisma: PrismaClient, username = 'admin', password = 'MeetAdmin@123456') {
  const passwordHash = await bcrypt.hash(password, 4);
  return prisma.admin.create({ data: { username, passwordHash } });
}

export async function makeFollow(prisma: PrismaClient, followerId: number, followingId: number, createdAt: Date = new Date()) {
  return prisma.follow.create({ data: { followerId, followingId, createdAt } });
}

export async function makeMutual(prisma: PrismaClient, userA: number, userB: number, createdAt: Date = new Date()) {
  await prisma.follow.create({ data: { followerId: userA, followingId: userB, createdAt } });
  await prisma.follow.create({ data: { followerId: userB, followingId: userA, createdAt: new Date(createdAt.getTime() + 1000) } });
}

export interface MessageFixture {
  senderId: number;
  receiverId: number;
  type?: 'TEXT' | 'IMAGE';
  text?: string | null;
  imageUrl?: string | null;
  createdAt?: Date;
}

export async function makeMessage(prisma: PrismaClient, fixture: MessageFixture) {
  const type = fixture.type ?? 'TEXT';
  return prisma.chatMessage.create({
    data: {
      senderId: fixture.senderId,
      receiverId: fixture.receiverId,
      pairKey: buildPairKey(fixture.senderId, fixture.receiverId),
      type,
      text: type === 'TEXT' ? fixture.text ?? '你好呀' : null,
      imageUrl: type === 'IMAGE' ? fixture.imageUrl ?? null : null,
      createdAt: fixture.createdAt ?? new Date(),
    },
  });
}

// ---------- 媒体文件测试夹具（只需正确文件头，服务端按魔数识别） ----------

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const GIF_HEADER = Buffer.from('GIF89a', 'ascii');
const WEBP_HEADER = Buffer.concat([Buffer.from('RIFF', 'ascii'), Buffer.from([0x24, 0x00, 0x00, 0x00]), Buffer.from('WEBP', 'ascii')]);
const MP4_HEADER = Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from('ftypisom', 'ascii')]);
const WEBM_HEADER = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from('webm', 'ascii')]);

export function pngBuffer(extra = 'test-png'): Buffer {
  return Buffer.concat([PNG_HEADER, Buffer.from(extra, 'utf8')]);
}
export function jpegBuffer(extra = 'test-jpeg'): Buffer {
  return Buffer.concat([JPEG_HEADER, Buffer.from(extra, 'utf8')]);
}
export function gifBuffer(extra = 'test-gif'): Buffer {
  return Buffer.concat([GIF_HEADER, Buffer.from(extra, 'utf8')]);
}
export function webpBuffer(extra = 'test-webp'): Buffer {
  return Buffer.concat([WEBP_HEADER, Buffer.from(extra, 'utf8')]);
}
export function mp4Buffer(extra = 'test-mp4'): Buffer {
  return Buffer.concat([MP4_HEADER, Buffer.from(extra, 'utf8')]);
}
export function webmBuffer(extra = 'test-webm'): Buffer {
  return Buffer.concat([WEBM_HEADER, Buffer.from(extra, 'utf8')]);
}
/** 伪造扩展名：内容是纯文本 / HTML，但文件名与 Content-Type 伪装成图片。 */
export function fakeImageBuffer(): Buffer {
  return Buffer.from('<html><script>alert(1)</script></html>', 'utf8');
}
export function oversized(buffer: Buffer, targetBytes: number): Buffer {
  if (buffer.length >= targetBytes) {
    return buffer;
  }
  return Buffer.concat([buffer, Buffer.alloc(targetBytes - buffer.length, 0x20)]);
}

/** 直接往临时上传目录写入文件（用于媒体校验夹具，避免每次都要走上传接口）。 */
export function writeUpload(uploadDir: string, purpose: string, fileName: string, buffer: Buffer): string {
  const dir = path.join(uploadDir, purpose);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, fileName), buffer);
  return '/uploads/' + purpose + '/' + fileName;
}
