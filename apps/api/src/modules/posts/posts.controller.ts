import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import type { CommentsResponse, DeleteResponse, LikeResponse, PostListResponse, PostView } from '@meet/shared';
import { CurrentUser } from '../../common/decorators';
import type { RequestUser } from '../../common/auth-context';
import { CreateCommentDto } from './dto/comment.dto';
import { CreatePostDto } from './dto/create-post.dto';
import { RepostDto } from './dto/repost.dto';
import { PostsService } from './posts.service';

@Controller('posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Post()
  async create(@CurrentUser() user: RequestUser, @Body() dto: CreatePostDto): Promise<PostView> {
    return this.posts.createPost(user, dto);
  }

  @Get()
  async list(
    @CurrentUser() user: RequestUser,
    @Query('scope') scope?: unknown,
    @Query('cursor') cursor?: unknown,
    @Query('limit') limit?: unknown,
  ): Promise<PostListResponse> {
    return this.posts.listFeed(user, { scope, cursor, limit });
  }

  @Get(':id')
  async detail(@CurrentUser() user: RequestUser, @Param('id', ParseIntPipe) id: number): Promise<PostView> {
    return this.posts.getPost(user, id);
  }

  @Delete(':id')
  async remove(@CurrentUser() user: RequestUser, @Param('id', ParseIntPipe) id: number): Promise<DeleteResponse> {
    return this.posts.deletePost(user, id);
  }

  @Post(':id/repost')
  async repost(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RepostDto,
  ): Promise<PostView> {
    return this.posts.repost(user, id, dto);
  }

  @Post(':id/like')
  @HttpCode(200)
  async like(@CurrentUser() user: RequestUser, @Param('id', ParseIntPipe) id: number): Promise<LikeResponse> {
    return this.posts.like(user, id);
  }

  @Delete(':id/like')
  async unlike(@CurrentUser() user: RequestUser, @Param('id', ParseIntPipe) id: number): Promise<LikeResponse> {
    return this.posts.unlike(user, id);
  }

  @Get(':id/comments')
  async listComments(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseIntPipe) id: number,
    @Query('cursor') cursor?: unknown,
    @Query('limit') limit?: unknown,
  ): Promise<CommentsResponse> {
    return this.posts.listComments(user, id, cursor, limit);
  }

  @Post(':id/comments')
  async createComment(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateCommentDto,
  ) {
    return this.posts.createComment(user, id, dto);
  }
}
