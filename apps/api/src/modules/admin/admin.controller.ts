import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type {
  AdminPaginatedResponse,
  AdminReportItem,
  AdminReportListResponse,
  AdminSchool,
  AdminStats,
  AdminUserItem,
  AdminUserListResponse,
  AdminWhitelistImportResult,
  AdminWhitelistItem,
  AdminWhitelistListResponse,
} from '@meet/shared';
import { AdminOnly, CurrentAdmin } from '../../common/decorators';
import type { RequestAdmin } from '../../common/auth-context';
import { AdminService } from './admin.service';
import { CreateSchoolDto } from './dto/create-school.dto';
import { CreateWhitelistDto } from './dto/create-whitelist.dto';
import { ImportWhitelistDto } from './dto/import-whitelist.dto';
import { ResolveReportDto } from './dto/resolve-report.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';

@Controller('admin')
@AdminOnly()
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('stats')
  async stats(): Promise<AdminStats> {
    return this.admin.getStats();
  }

  @Get('schools')
  async schools(): Promise<{ items: AdminSchool[] }> {
    return { items: await this.admin.listSchools() };
  }

  @Post('schools')
  async createSchool(@Body() dto: CreateSchoolDto): Promise<AdminSchool> {
    return this.admin.createSchool(dto);
  }

  @Get('whitelist')
  async whitelist(
    @Query('schoolId') schoolId?: unknown,
    @Query('query') query?: unknown,
    @Query('usage') usage?: unknown,
    @Query('page') page?: unknown,
    @Query('pageSize') pageSize?: unknown,
  ): Promise<AdminWhitelistListResponse> {
    return this.admin.listWhitelist({ schoolId, query, usage, page, pageSize });
  }

  @Post('whitelist')
  async createWhitelist(@Body() dto: CreateWhitelistDto): Promise<AdminWhitelistItem> {
    return this.admin.createWhitelist(dto);
  }

  @Post('whitelist/import')
  @HttpCode(200)
  async importWhitelist(@Body() dto: ImportWhitelistDto): Promise<AdminWhitelistImportResult> {
    return this.admin.importWhitelist(dto);
  }

  @Delete('whitelist/:id')
  async deleteWhitelist(@Param('id', ParseIntPipe) id: number): Promise<{ removed: true }> {
    return this.admin.deleteWhitelist(id);
  }

  @Get('users')
  async users(
    @Query('query') query?: unknown,
    @Query('status') status?: unknown,
    @Query('schoolId') schoolId?: unknown,
    @Query('page') page?: unknown,
    @Query('pageSize') pageSize?: unknown,
  ): Promise<AdminUserListResponse> {
    return this.admin.listUsers({ query, status, schoolId, page, pageSize });
  }

  @Patch('users/:id/status')
  async updateUserStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserStatusDto,
  ): Promise<AdminUserItem> {
    return this.admin.updateUserStatus(id, dto.status);
  }

  @Get('reports')
  async reports(
    @Query('status') status?: unknown,
    @Query('page') page?: unknown,
    @Query('pageSize') pageSize?: unknown,
  ): Promise<AdminReportListResponse> {
    return this.admin.listReports({ status, page, pageSize });
  }

  @Post('reports/:id/resolve')
  @HttpCode(200)
  async resolveReport(
    @CurrentAdmin() admin: RequestAdmin,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ResolveReportDto,
  ): Promise<AdminReportItem> {
    return this.admin.resolveReport(admin, id, dto);
  }
}

export type { AdminPaginatedResponse };
