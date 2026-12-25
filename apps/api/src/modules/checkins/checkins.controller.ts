import { Controller, Get, Param, ParseIntPipe, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { CheckinFriendsResponse, CheckinPairView, CheckinPostResponse } from '@meet/shared';
import { CurrentUser } from '../../common/decorators';
import type { RequestUser } from '../../common/auth-context';
import { CheckinsService } from './checkins.service';

@Controller('checkins')
export class CheckinsController {
  constructor(private readonly checkins: CheckinsService) {}

  @Get('friends')
  async friends(@CurrentUser() user: RequestUser): Promise<CheckinFriendsResponse> {
    return { items: await this.checkins.getFriends(user.id) };
  }

  @Get('pair/:peerId')
  async pair(
    @CurrentUser() user: RequestUser,
    @Param('peerId', ParseIntPipe) peerId: number,
  ): Promise<CheckinPairView> {
    return this.checkins.getPairStatus(user.id, peerId);
  }

  /** 新登记 201；当天已有记录（含重复/并发）幂等 200。 */
  @Post(':peerId')
  async register(
    @CurrentUser() user: RequestUser,
    @Param('peerId', ParseIntPipe) peerId: number,
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.checkins.register(user, peerId);
    res.status(result.status).json(result.body);
  }
}
