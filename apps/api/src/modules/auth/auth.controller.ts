import { Body, Controller, Get, HttpCode, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { AuthResponse } from '@meet/shared';
import { AllowIncompleteProfile, CurrentUser, Public } from '../../common/decorators';
import { toIdentity } from '../../common/serializers';
import type { RequestUser } from '../../common/auth-context';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

const AUTH_RATE_LIMIT = { default: { limit: 10, ttl: 60000 } };

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @Public()
  @Throttle(AUTH_RATE_LIMIT)
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) res: Response): Promise<AuthResponse> {
    return this.auth.register(dto, res);
  }

  @Post('login')
  @Public()
  @HttpCode(200)
  @Throttle(AUTH_RATE_LIMIT)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response): Promise<AuthResponse> {
    return this.auth.login(dto, res);
  }

  @Post('logout')
  @Public()
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response): void {
    this.auth.logout(res);
  }

  @Get('me')
  @AllowIncompleteProfile()
  me(@CurrentUser() user: RequestUser): AuthResponse {
    return { user: toIdentity(user) };
  }
}
