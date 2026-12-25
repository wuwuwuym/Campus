import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';
import {
  GENDERS,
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
  type MbtiType,
  type PersonalityTag,
} from '@meet/shared';

export class UpdateProfileDto {
  @IsString({ message: '请输入昵称' })
  nickname!: string;

  @IsOptional()
  @IsString({ message: '头像地址格式不正确' })
  avatarUrl?: string | null;

  @IsIn(GENDERS, { message: '请选择性别' })
  gender!: Gender;

  @IsString({ message: '请选择出生日期' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '出生日期格式不正确' })
  birthDate!: string;

  @IsIn(MBTI_TYPES, { message: '请选择 MBTI 类型' })
  mbti!: MbtiType;

  @IsArray({ message: '请选择性格标签' })
  @ArrayMinSize(LIMITS.personalityTagsMin, { message: '性格标签需选择 2–6 个' })
  @ArrayMaxSize(LIMITS.personalityTagsMax, { message: '性格标签需选择 2–6 个' })
  @IsIn(PERSONALITY_TAGS, { each: true, message: '性格标签不正确' })
  personalityTags!: PersonalityTag[];

  @IsArray({ message: '请选择爱好' })
  @ArrayMinSize(LIMITS.hobbiesMin, { message: '爱好需选择 3–8 个' })
  @ArrayMaxSize(LIMITS.hobbiesMax, { message: '爱好需选择 3–8 个' })
  @IsIn(HOBBIES, { each: true, message: '爱好标签不正确' })
  hobbies!: Hobby[];

  @IsOptional()
  @IsString({ message: '简介格式不正确' })
  bio?: string;

  @IsOptional()
  @IsString({ message: '院系格式不正确' })
  major?: string | null;

  @IsOptional()
  @IsIn(GRADES, { message: '年级不正确' })
  grade?: Grade | null;

  @IsIn(GENDER_PREFERENCES, { message: '请选择期望认识的性别' })
  preferredGender!: GenderPreference;
}
