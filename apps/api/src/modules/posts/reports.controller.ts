import { Body, Controller, Post } from '@nestjs/common';
import type { ReportResponse } from '@meet/shared';
import { CurrentUser } from '../../common/decorators';
import type { RequestUser } from '../../common/auth-context';
import { CreateReportDto } from './dto/report.dto';
import { PostsService } from './posts.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly posts: PostsService) {}

  @Post()
  async create(@CurrentUser() user: RequestUser, @Body() dto: CreateReportDto): Promise<ReportResponse> {
    return this.posts.createReport(user, dto);
  }
}
