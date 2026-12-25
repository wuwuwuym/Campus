import { Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';
import type { FollowListResponse, Relationship } from '@meet/shared';
import { CurrentUser } from '../../common/decorators';
import type { RequestUser } from '../../common/auth-context';
import { FollowsService } from './follows.service';

@Controller('follows')
export class FollowsController {
  constructor(private readonly follows: FollowsService) {}

  @Post(':userId')
  @HttpCode(200)
  async follow(@CurrentUser() user: RequestUser, @Param('userId', ParseIntPipe) userId: number): Promise<Relationship> {
    return this.follows.follow(user, userId);
  }

  @Delete(':userId')
  async unfollow(@CurrentUser() user: RequestUser, @Param('userId', ParseIntPipe) userId: number): Promise<Relationship> {
    return this.follows.unfollow(user, userId);
  }

  @Get('friends')
  async friends(@CurrentUser() user: RequestUser): Promise<FollowListResponse> {
    return { items: await this.follows.listFriends(user.id) };
  }

  @Get('following')
  async following(@CurrentUser() user: RequestUser): Promise<FollowListResponse> {
    return { items: await this.follows.listFollowing(user.id) };
  }

  @Get('followers')
  async followers(@CurrentUser() user: RequestUser): Promise<FollowListResponse> {
    return { items: await this.follows.listFollowers(user.id) };
  }
}
