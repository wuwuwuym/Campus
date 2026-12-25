import { Controller, Delete, Param, ParseIntPipe } from '@nestjs/common';
import type { DeleteResponse } from '@meet/shared';
import { CurrentUser } from '../../common/decorators';
import type { RequestUser } from '../../common/auth-context';
import { PostsService } from './posts.service';

@Controller('comments')
export class CommentsController {
  constructor(private readonly posts: PostsService) {}

  @Delete(':id')
  async remove(@CurrentUser() user: RequestUser, @Param('id', ParseIntPipe) id: number): Promise<DeleteResponse> {
    return this.posts.deleteComment(user, id);
  }
}
