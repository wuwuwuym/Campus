import { Inject, Injectable } from '@nestjs/common';
import {
  GENDERS,
  getZodiac,
  GENDER_PREFERENCES,
  GRADES,
  HOBBIES,
  LIMITS,
  MBTI_TYPES,
  PERSONALITY_TAGS,
  type Gender,
  type GenderPreference,
  type Grade,
  type Hobby,
  type MeResponse,
  type MbtiType,
  type PersonalityTag,
  type PostListResponse,
  type ProfileView,
  type PublicProfile,
} from '@meet/shared';
import { getDateKey } from '@meet/shared';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import { CLOCK, type Clock } from '../../common/clock';
import type { RequestUser } from '../../common/auth-context';
import { ApiException, ErrorMessages, type FieldError, validationError } from '../../common/errors';
import { parseJsonStringArray, toIdentity, toProfileView, toPublicProfile } from '../../common/serializers';
import { assertNoSensitive } from '../../common/sensitive-words';
import { isExistingUploadUrl } from '../../common/upload-url';
import { PrismaService } from '../../common/prisma/prisma.service';
import { FollowsService } from '../follows/follows.service';
import { PostsService } from '../posts/posts.service';
import type { UpdatePreferencesDto } from './dto/update-preferences.dto';
import type { UpdateProfileDto } from './dto/update-profile.dto';

function codePointLength(value: string): number {
  return Array.from(value).length;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly follows: FollowsService,
    private readonly posts: PostsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async getMe(user: RequestUser): Promise<MeResponse> {
    return this.buildMe(user.id);
  }

  private async buildMe(userId: number): Promise<MeResponse> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { school: true } });
    if (!user) {
      throw new ApiException(401, 'UNAUTHENTICATED', ErrorMessages.unauthenticated);
    }
    const [profile, stats] = await Promise.all([
      this.prisma.profile.findUnique({ where: { userId } }),
      this.follows.getStats(userId),
    ]);
    return {
      user: toIdentity(user),
      profile: profile ? toProfileView(profile) : null,
      stats,
    };
  }

  /**
   * 完整提交资料（首次创建并置 onboardingCompleted=true；之后可反复编辑）。
   * 星座由服务端根据生日计算；昵称 / 简介 / 院系做敏感词校验；头像仅允许 null 或已上传的 /uploads/avatar/ 文件。
   */
  async updateProfile(user: RequestUser, dto: UpdateProfileDto): Promise<MeResponse> {
    const errors: FieldError[] = [];
    const todayKey = getDateKey(this.clock(), this.config.timezone);

    const nickname = typeof dto.nickname === 'string' ? dto.nickname.trim() : '';
    if (codePointLength(nickname) < LIMITS.nicknameMin || codePointLength(nickname) > LIMITS.nicknameMax) {
      errors.push({ field: 'nickname', message: '昵称需为 2–12 个字符' });
    } else if (/[\u0000-\u001F\u007F\u2028\u2029]/.test(nickname)) {
      errors.push({ field: 'nickname', message: '昵称不能包含换行或控制字符' });
    }

    const genderValid = typeof dto.gender === 'string' && (GENDERS as readonly string[]).includes(dto.gender);
    if (!genderValid) {
      errors.push({ field: 'gender', message: '请选择性别' });
    }

    let zodiac: string | null = null;
    const birthDate = typeof dto.birthDate === 'string' ? dto.birthDate.trim() : '';
    try {
      zodiac = getZodiac(birthDate);
    } catch {
      errors.push({ field: 'birthDate', message: '出生日期不是有效日期' });
    }
    if (birthDate > todayKey && /^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      errors.push({ field: 'birthDate', message: '出生日期不能晚于今天' });
    }

    const mbtiValid = typeof dto.mbti === 'string' && (MBTI_TYPES as readonly string[]).includes(dto.mbti);
    if (!mbtiValid) {
      errors.push({ field: 'mbti', message: '请选择 MBTI 类型' });
    }

    const personalityTags = Array.isArray(dto.personalityTags) ? dto.personalityTags : [];
    if (
      personalityTags.length < LIMITS.personalityTagsMin ||
      personalityTags.length > LIMITS.personalityTagsMax
    ) {
      errors.push({ field: 'personalityTags', message: '性格标签需选择 2–6 个' });
    } else if (
      personalityTags.some((tag) => !(PERSONALITY_TAGS as readonly string[]).includes(tag)) ||
      new Set(personalityTags).size !== personalityTags.length
    ) {
      errors.push({ field: 'personalityTags', message: '性格标签需互不重复且来自预设列表' });
    }

    const hobbies = Array.isArray(dto.hobbies) ? dto.hobbies : [];
    if (hobbies.length < LIMITS.hobbiesMin || hobbies.length > LIMITS.hobbiesMax) {
      errors.push({ field: 'hobbies', message: '爱好需选择 3–8 个' });
    } else if (
      hobbies.some((hobby) => !(HOBBIES as readonly string[]).includes(hobby)) ||
      new Set(hobbies).size !== hobbies.length
    ) {
      errors.push({ field: 'hobbies', message: '爱好需互不重复且来自预设列表' });
    }

    let avatarUrl: string | null = null;
    if (dto.avatarUrl !== undefined && dto.avatarUrl !== null && dto.avatarUrl !== '') {
      if (typeof dto.avatarUrl !== 'string' || !isExistingUploadUrl(dto.avatarUrl, 'avatar', this.config.uploadDir)) {
        errors.push({ field: 'avatarUrl', message: '头像地址无效，请重新上传' });
      } else {
        avatarUrl = dto.avatarUrl;
      }
    }

    const bio = typeof dto.bio === 'string' ? dto.bio.trim() : '';
    if (codePointLength(bio) > LIMITS.bioMax) {
      errors.push({ field: 'bio', message: '简介最多 160 个字符' });
    }

    let major: string | null = null;
    if (dto.major !== undefined && dto.major !== null) {
      if (typeof dto.major !== 'string') {
        errors.push({ field: 'major', message: '院系格式不正确' });
      } else {
        const trimmedMajor = dto.major.trim();
        if (trimmedMajor.length > 0) {
          if (codePointLength(trimmedMajor) > LIMITS.majorMax) {
            errors.push({ field: 'major', message: '院系最多 20 个字符' });
          } else {
            major = trimmedMajor;
          }
        }
      }
    }

    let grade: Grade | null = null;
    if (dto.grade !== undefined && dto.grade !== null) {
      if (!(GRADES as readonly string[]).includes(dto.grade)) {
        errors.push({ field: 'grade', message: '年级不正确' });
      } else {
        grade = dto.grade;
      }
    }

    const preferredGenderValid =
      typeof dto.preferredGender === 'string' && (GENDER_PREFERENCES as readonly string[]).includes(dto.preferredGender);
    if (!preferredGenderValid) {
      errors.push({ field: 'preferredGender', message: '请选择期望认识的性别' });
    }

    if (errors.length > 0) {
      throw validationError('提交的资料有误，请检查后重试', errors);
    }

    // 敏感词（昵称、简介、院系）；命中返回 400 SENSITIVE_CONTENT + details.field
    assertNoSensitive(nickname, 'nickname');
    assertNoSensitive(bio, 'bio');
    assertNoSensitive(major ?? '', 'major');

    const profileData = {
      nickname,
      avatarUrl,
      gender: dto.gender as Gender,
      birthDate,
      zodiac: zodiac as string,
      mbti: dto.mbti as MbtiType,
      personalityTagsJson: JSON.stringify(personalityTags as PersonalityTag[]),
      hobbiesJson: JSON.stringify(hobbies as Hobby[]),
      bio,
      major,
      grade,
      preferredGender: dto.preferredGender as GenderPreference,
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.profile.upsert({
        where: { userId: user.id },
        create: { userId: user.id, ...profileData },
        update: profileData,
      });
      await tx.user.update({ where: { id: user.id }, data: { onboardingCompleted: true } });
    });
    return this.buildMe(user.id);
  }

  async updatePreferences(user: RequestUser, dto: UpdatePreferencesDto): Promise<MeResponse> {
    const profile = await this.prisma.profile.findUnique({ where: { userId: user.id } });
    if (!profile) {
      throw new ApiException(403, 'PROFILE_INCOMPLETE', ErrorMessages.profileIncomplete);
    }
    await this.prisma.profile.update({
      where: { userId: user.id },
      data: { preferredGender: dto.preferredGender },
    });
    return this.buildMe(user.id);
  }

  async getPublicProfile(viewer: RequestUser, targetId: number): Promise<PublicProfile> {
    const target = await this.prisma.user.findUnique({
      where: { id: targetId },
      include: { profile: true, school: true },
    });
    if (!target || target.status !== 'ACTIVE' || !target.onboardingCompleted || !target.profile) {
      throw new ApiException(404, 'NOT_FOUND', '该用户不存在或暂不可见');
    }
    const [stats, relationship] = await Promise.all([
      this.follows.getStats(target.id),
      this.follows.getPublicRelationship(viewer.id, target.id),
    ]);
    return toPublicProfile(
      { user: target, profile: target.profile, school: target.school },
      stats,
      relationship,
    );
  }

  async listUserPosts(viewer: RequestUser, targetId: number, query: { cursor?: unknown; limit?: unknown }): Promise<PostListResponse> {
    return this.posts.listUserPosts(viewer.id, targetId, query);
  }
}

export type { ProfileView };
