import { Module } from '@nestjs/common';
import { FollowsModule } from '../follows/follows.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CommentsController } from './comments.controller';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';
import { ReportsController } from './reports.controller';

@Module({
  imports: [FollowsModule, NotificationsModule],
  controllers: [PostsController, CommentsController, ReportsController],
  providers: [PostsService],
  exports: [PostsService],
})
export class PostsModule {}
