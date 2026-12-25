import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Put,
  Query,
} from '@nestjs/common';
import type { MeResponse, PostListResponse, PublicProfile } from '@meet/shared';
import { AllowIncompleteProfile, CurrentUser } from '../../common/decorators';
import type { RequestUser } from '../../common/auth-context';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @AllowIncompleteProfile()
  async me(@CurrentUser() user: RequestUser): Promise<MeResponse> {
    return this.users.getMe(user);
  }

  @Put('me/profile')
  @AllowIncompleteProfile()
  async updateProfile(@CurrentUser() user: RequestUser, @Body() dto: UpdateProfileDto): Promise<MeResponse> {
    return this.users.updateProfile(user, dto);
  }

  @Patch('me/preferences')
  async updatePreferences(
    @CurrentUser() user: RequestUser,
    @Body() dto: UpdatePreferencesDto,
  ): Promise<MeResponse> {
    return this.users.updatePreferences(user, dto);
  }

  @Get(':id')
  async publicProfile(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<PublicProfile> {
    return this.users.getPublicProfile(user, id);
  }

  @Get(':id/posts')
  async userPosts(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseIntPipe) id: number,
    @Query('cursor') cursor?: unknown,
    @Query('limit') limit?: unknown,
  ): Promise<PostListResponse> {
    return this.users.listUserPosts(user, id, { cursor, limit });
  }
}
