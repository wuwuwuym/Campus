import { IsIn } from 'class-validator';
import { GENDER_PREFERENCES, type GenderPreference } from '@meet/shared';

export class UpdatePreferencesDto {
  @IsIn(GENDER_PREFERENCES, { message: '请选择期望认识的性别' })
  preferredGender!: GenderPreference;
}
