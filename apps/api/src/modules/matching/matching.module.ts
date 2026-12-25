import { Module } from '@nestjs/common';
import { FollowsModule } from '../follows/follows.module';
import { MatchingController } from './matching.controller';
import { MATCH_RNG } from './matching.rng';
import { MatchingService } from './matching.service';

@Module({
  imports: [FollowsModule],
  controllers: [MatchingController],
  providers: [MatchingService, { provide: MATCH_RNG, useValue: Math.random }],
  exports: [MATCH_RNG],
})
export class MatchingModule {}
