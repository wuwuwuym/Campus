import { Controller, Get } from '@nestjs/common';
import type { AchievementsResponse } from '@meet/shared';
import { CurrentUser } from '../../common/decorators';
import type { RequestUser } from '../../common/auth-context';
import { CheckinsService } from './checkins.service';

@Controller('achievements')
export class AchievementsController {
  constructor(private readonly checkins: CheckinsService) {}

  @Get()
  async list(@CurrentUser() user: RequestUser): Promise<AchievementsResponse> {
    return { cards: await this.checkins.getAchievementCards(user.id) };
  }
}
