import { Module } from '@nestjs/common';
import { FollowsModule } from '../follows/follows.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AchievementsController } from './achievements.controller';
import { CheckinsController } from './checkins.controller';
import { CheckinsService } from './checkins.service';

@Module({
  imports: [FollowsModule, NotificationsModule],
  controllers: [CheckinsController, AchievementsController],
  providers: [CheckinsService],
  exports: [CheckinsService],
})
export class CheckinsModule {}
