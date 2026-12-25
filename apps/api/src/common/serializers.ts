import type {
  Gender,
  GenderPreference,
  Grade,
  Hobby,
  Identity,
  MbtiType,
  PersonalityTag,
  ProfileView,
  PublicProfile,
  PublicRelationship,
  UserStats,
  UserStatus,
  UserSummary,
  ZodiacSign,
} from '@meet/shared';
import type { Profile, School, User } from '@prisma/client';

export function parseJsonStringArray(json: string | null | undefined): string[] {
  if (!json) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

export function toIdentity(user: User & { school: School }): Identity {
  return {
    id: user.id,
    school: { id: user.school.id, code: user.school.code, name: user.school.name },
    studentNo: user.studentNo,
    status: user.status as UserStatus,
    onboardingCompleted: user.onboardingCompleted,
  };
}

export function toProfileView(profile: Profile): ProfileView {
  return {
    nickname: profile.nickname,
    avatarUrl: profile.avatarUrl ?? null,
    gender: profile.gender as Gender,
    birthDate: profile.birthDate,
    zodiac: profile.zodiac as ZodiacSign,
    mbti: profile.mbti as MbtiType,
    personalityTags: parseJsonStringArray(profile.personalityTagsJson) as PersonalityTag[],
    hobbies: parseJsonStringArray(profile.hobbiesJson) as Hobby[],
    bio: profile.bio ?? '',
    major: profile.major ?? null,
    grade: (profile.grade ?? null) as Grade | null,
    preferredGender: profile.preferredGender as GenderPreference,
  };
}

export function toUserSummary(
  user: { id: number },
  profile: Pick<Profile, 'nickname' | 'avatarUrl' | 'mbti'>,
  school: { id: number; name: string },
): UserSummary {
  return {
    id: user.id,
    nickname: profile.nickname,
    avatarUrl: profile.avatarUrl ?? null,
    school: { id: school.id, name: school.name },
    mbti: profile.mbti as MbtiType,
  };
}

export interface PublicProfileSource {
  user: User;
  profile: Profile;
  school: School;
}

export function toPublicProfile(
  source: PublicProfileSource,
  stats: UserStats,
  relationship: PublicRelationship,
): PublicProfile {
  const { user, profile, school } = source;
  return {
    id: user.id,
    nickname: profile.nickname,
    avatarUrl: profile.avatarUrl ?? null,
    school: { id: school.id, name: school.name },
    gender: profile.gender as Gender,
    zodiac: profile.zodiac as ZodiacSign,
    mbti: profile.mbti as MbtiType,
    personalityTags: parseJsonStringArray(profile.personalityTagsJson) as PersonalityTag[],
    hobbies: parseJsonStringArray(profile.hobbiesJson) as Hobby[],
    bio: profile.bio ?? '',
    major: profile.major ?? null,
    grade: (profile.grade ?? null) as Grade | null,
    joinedAt: user.createdAt.toISOString(),
    stats,
    relationship,
  };
}
