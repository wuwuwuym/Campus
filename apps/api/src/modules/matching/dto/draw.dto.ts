import { Type } from 'class-transformer';
import { IsDefined, IsIn, IsObject, ValidateNested } from 'class-validator';
import { MATCH_MODES, type MatchMode } from '@meet/shared';

export class MatchCriteriaDto {
  @IsIn(MATCH_MODES, { message: 'MBTI 条件模式不正确' })
  mbti!: MatchMode;

  @IsIn(MATCH_MODES, { message: '星座条件模式不正确' })
  zodiac!: MatchMode;

  @IsIn(MATCH_MODES, { message: '性格条件模式不正确' })
  personality!: MatchMode;

  @IsIn(MATCH_MODES, { message: '爱好条件模式不正确' })
  hobby!: MatchMode;
}

export class DrawDto {
  @IsDefined({ message: '请提供匹配条件' })
  @IsObject({ message: '匹配条件格式不正确' })
  @ValidateNested()
  @Type(() => MatchCriteriaDto)
  criteria!: MatchCriteriaDto;
}
