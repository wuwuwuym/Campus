import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppConfigModule } from './config/app-config.module';
import { APP_CONFIG, type AppConfig } from './config/config';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { AdminAuthGuard } from './common/guards/admin-auth.guard';
import { AuthGuard } from './common/guards/auth.guard';
import { ProfileCompleteGuard } from './common/guards/profile-complete.guard';
import { CoreModule } from './common/core.module';
import { PrismaModule } from './common/prisma/prisma.module';
import { RealtimeModule } from './common/realtime/realtime.module';
import { createValidationPipe } from './common/validation';
import { HealthController } from './health.controller';
import { AdminModule } from './modules/admin/admin.module';
import { AuthModule } from './modules/auth/auth.module';
import { ChatModule } from './modules/chat/chat.module';
import { CheckinsModule } from './modules/checkins/checkins.module';
import { FollowsModule } from './modules/follows/follows.module';
import { MatchingModule } from './modules/matching/matching.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PostsModule } from './modules/posts/posts.module';
import { SchoolsModule } from './modules/schools/schools.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    AppConfigModule,
    CoreModule,
    PrismaModule,
    RealtimeModule,
    JwtModule.register({ global: true }),
    ThrottlerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => [
        { name: 'default', ttl: 60000, limit: config.throttleDefaultLimit },
      ],
    }),
    AuthModule,
    SchoolsModule,
    UploadsModule,
    NotificationsModule,
    FollowsModule,
    PostsModule,
    UsersModule,
    MatchingModule,
    ChatModule,
    CheckinsModule,
    AdminModule,
  ],
  controllers: [HealthController],
  providers: [
    // 顺序：全局限流 → 用户会话 → 资料完善 → 管理员会话
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: ProfileCompleteGuard },
    { provide: APP_GUARD, useClass: AdminAuthGuard },
    { provide: APP_PIPE, useFactory: createValidationPipe },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
