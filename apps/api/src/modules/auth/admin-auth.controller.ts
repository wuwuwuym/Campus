import { Body, Controller, Get, HttpCode, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { AdminAuthResponse } from '@meet/shared';
import { AdminOnly, CurrentAdmin, Public } from '../../common/decorators';
import type { RequestAdmin } from '../../common/auth-context';
import { AuthService } from './auth.service';
import { AdminLoginDto } from './dto/admin-login.dto';

@Controller('admin/auth')
export class AdminAuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('login')
  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async login(@Body() dto: AdminLoginDto, @Res({ passthrough: true }) res: Response): Promise<AdminAuthResponse> {
    return this.auth.adminLogin(dto, res);
  }

  @Post('logout')
  @AdminOnly()
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response): void {
    this.auth.adminLogout(res);
  }

  @Get('me')
  @AdminOnly()
  me(@CurrentAdmin() admin: RequestAdmin): AdminAuthResponse {
    return { admin: { id: admin.id, username: admin.username } };
  }
}
