import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Response } from 'express';
import bcrypt from 'bcryptjs';
import type { AdminAuthResponse, AuthResponse } from '@meet/shared';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import { clearSessionCookie, ADMIN_COOKIE, setSessionCookie, USER_COOKIE } from '../../common/cookies';
import { ApiException, fieldError } from '../../common/errors';
import { toIdentity } from '../../common/serializers';
import { isPrismaErrorCode } from '../../common/prisma-errors';
import type { RequestUser } from '../../common/auth-context';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
import type { AdminLoginDto } from './dto/admin-login.dto';

const BCRYPT_ROUNDS = 10;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async register(dto: RegisterDto, res: Response): Promise<AuthResponse> {
    const { schoolId, studentNo, password } = dto;
    const school = await this.prisma.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw fieldError('schoolId', '学校不存在，请重新选择');
    }

    const existing = await this.prisma.user.findUnique({
      where: { schoolId_studentNo: { schoolId, studentNo } },
      select: { id: true },
    });
    if (existing) {
      throw new ApiException(409, 'STUDENT_ID_ALREADY_REGISTERED', '该学号已注册，可直接登录');
    }

    const whitelist = await this.prisma.studentWhitelist.findUnique({
      where: { schoolId_studentNo: { schoolId, studentNo } },
      select: { id: true },
    });
    if (!whitelist) {
      throw new ApiException(400, 'STUDENT_ID_NOT_WHITELISTED', '该学号暂未在认证名单中，请联系管理员');
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    let user;
    try {
      user = await this.prisma.user.create({
        data: { schoolId, studentNo, passwordHash, status: 'ACTIVE', onboardingCompleted: false },
        include: { school: true },
      });
    } catch (error) {
      if (isPrismaErrorCode(error, 'P2002')) {
        throw new ApiException(409, 'STUDENT_ID_ALREADY_REGISTERED', '该学号已注册，可直接登录');
      }
      throw error;
    }

    await this.issueUserSession(user.id, res);
    return { user: toIdentity(user) };
  }

  async login(dto: LoginDto, res: Response): Promise<AuthResponse> {
    const { schoolId, studentNo, password } = dto;
    const user = await this.prisma.user.findUnique({
      where: { schoolId_studentNo: { schoolId, studentNo } },
      include: { school: true },
    });
    if (!user) {
      throw new ApiException(401, 'INVALID_CREDENTIALS', '学号或密码不正确');
    }
    const matched = await bcrypt.compare(password, user.passwordHash);
    if (!matched) {
      throw new ApiException(401, 'INVALID_CREDENTIALS', '学号或密码不正确');
    }
    if (user.status !== 'ACTIVE') {
      throw new ApiException(403, 'ACCOUNT_DISABLED', '账号已被禁用，如有疑问请联系管理员');
    }
    await this.issueUserSession(user.id, res);
    return { user: toIdentity(user) };
  }

  logout(res: Response): void {
    clearSessionCookie(res, USER_COOKIE, this.config.cookieSecure);
  }

  async adminLogin(dto: AdminLoginDto, res: Response): Promise<AdminAuthResponse> {
    const admin = await this.prisma.admin.findUnique({ where: { username: dto.username } });
    if (!admin) {
      throw new ApiException(401, 'INVALID_CREDENTIALS', '用户名或密码不正确');
    }
    const matched = await bcrypt.compare(dto.password, admin.passwordHash);
    if (!matched) {
      throw new ApiException(401, 'INVALID_CREDENTIALS', '用户名或密码不正确');
    }
    const token = await this.jwt.signAsync(
      { sub: admin.id, typ: 'admin' },
      { secret: this.config.adminJwtSecret, expiresIn: '7d' },
    );
    setSessionCookie(res, ADMIN_COOKIE, token, this.config.cookieSecure);
    return { admin: { id: admin.id, username: admin.username } };
  }

  adminLogout(res: Response): void {
    clearSessionCookie(res, ADMIN_COOKIE, this.config.cookieSecure);
  }

  private async issueUserSession(userId: number, res: Response): Promise<void> {
    const token = await this.jwt.signAsync(
      { sub: userId, typ: 'user' },
      { secret: this.config.jwtSecret, expiresIn: '7d' },
    );
    setSessionCookie(res, USER_COOKIE, token, this.config.cookieSecure);
  }
}

export type { RequestUser };
