import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import type { MatchDrawResponse, MatchHistoryResponse } from '@meet/shared';
import { CurrentUser } from '../../common/decorators';
import type { RequestUser } from '../../common/auth-context';
import { DrawDto } from './dto/draw.dto';
import { MatchingService } from './matching.service';

@Controller('matching')
export class MatchingController {
  constructor(private readonly matching: MatchingService) {}

  @Post('draw')
  @HttpCode(200)
  async draw(@CurrentUser() user: RequestUser, @Body() dto: DrawDto): Promise<MatchDrawResponse> {
    return this.matching.draw(user, dto.criteria);
  }

  @Get('history')
  async history(@CurrentUser() user: RequestUser, @Query('limit') limitRaw?: unknown): Promise<MatchHistoryResponse> {
    return this.matching.history(user.id, limitRaw);
  }
}
