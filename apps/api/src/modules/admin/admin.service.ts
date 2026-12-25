import { Inject, Injectable } from '@nestjs/common';
import type { Notification, Prisma } from '@prisma/client';
import {
  LIMITS,
  type AdminPaginatedResponse,
  type AdminReportItem,
  type AdminReportTargetSnapshot,
  type AdminSchool,
  type AdminStats,
  type AdminUserItem,
  type AdminWhitelistImportError,
  type AdminWhitelistImportResult,
  type AdminWhitelistItem,
  type Gender,
  type MbtiType,
  type ReportAction,
  type ReportStatus,
  type ReportTargetType,
  type UserStatus,
} from '@meet/shared';
import { CLOCK, type Clock } from '../../common/clock';
import type { RequestAdmin } from '../../common/auth-context';
import { ApiException, ErrorMessages, fieldError, validationError } from '../../common/errors';
import { parseEnumQuery, parsePageParams, parsePositiveIntOrThrow } from '../../common/pagination';
import { isPrismaErrorCode } from '../../common/prisma-errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeService } from '../../common/realtime/realtime.service';
import { NotificationsService } from '../notifications/notifications.service';
import { parseCsvRecords } from './csv';
import type { CreateSchoolDto } from './dto/create-school.dto';
import type { CreateWhitelistDto } from './dto/create-whitelist.dto';
import type { ImportWhitelistDto } from './dto/import-whitelist.dto';
import type { ResolveReportDto } from './dto/resolve-report.dto';

function codePointLength(value: string): number {
  return Array.from(value).length;
}

export interface AdminListQuery {
  schoolId?: unknown;
  query?: unknown;
  usage?: unknown;
  status?: unknown;
  page?: unknown;
  pageSize?: unknown;
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  // ---------- 概览 ----------

  async getStats(): Promise<AdminStats> {
    const [
      userTotal,
      userActive,
      userDisabled,
      userOnboarded,
      schoolCount,
      whitelistRows,
      users,
      postTotal,
      postActive,
      commentTotal,
      commentActive,
      reportPending,
      reportResolved,
      matches,
      checkins,
      achievements,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { status: 'ACTIVE' } }),
      this.prisma.user.count({ where: { status: 'DISABLED' } }),
      this.prisma.user.count({ where: { onboardingCompleted: true } }),
      this.prisma.school.count(),
      this.prisma.studentWhitelist.findMany({ select: { schoolId: true, studentNo: true } }),
      this.prisma.user.findMany({ select: { schoolId: true, studentNo: true } }),
      this.prisma.post.count(),
      this.prisma.post.count({ where: { status: 'ACTIVE' } }),
      this.prisma.comment.count(),
      this.prisma.comment.count({ where: { status: 'ACTIVE' } }),
      this.prisma.report.count({ where: { status: 'PENDING' } }),
      this.prisma.report.count({ where: { status: 'RESOLVED' } }),
      this.prisma.matchDraw.count(),
      this.prisma.checkin.count(),
      this.prisma.friendshipAchievement.count(),
    ]);
    const userKeys = new Set(users.map((user) => user.schoolId + ':' + user.studentNo));
    let usedWhitelist = 0;
    for (const row of whitelistRows) {
      if (userKeys.has(row.schoolId + ':' + row.studentNo)) {
        usedWhitelist += 1;
      }
    }
    return {
      users: { total: userTotal, active: userActive, disabled: userDisabled, onboarded: userOnboarded },
      schools: schoolCount,
      whitelist: { total: whitelistRows.length, used: usedWhitelist, unused: whitelistRows.length - usedWhitelist },
      posts: { total: postTotal, active: postActive, removed: postTotal - postActive },
      comments: { total: commentTotal, active: commentActive, removed: commentTotal - commentActive },
      reports: { pending: reportPending, resolved: reportResolved },
      matches,
      checkins,
      achievements,
    };
  }

  // ---------- 学校 ----------

  async listSchools(): Promise<AdminSchool[]> {
    const [schools, whitelists, users] = await Promise.all([
      this.prisma.school.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.studentWhitelist.findMany({ select: { schoolId: true, studentNo: true } }),
      this.prisma.user.findMany({ select: { schoolId: true, studentNo: true } }),
    ]);
    const userKeys = new Set(users.map((user) => user.schoolId + ':' + user.studentNo));
    const counts = new Map<number, { total: number; used: number }>();
    for (const row of whitelists) {
      const entry = counts.get(row.schoolId) ?? { total: 0, used: 0 };
      entry.total += 1;
      if (userKeys.has(row.schoolId + ':' + row.studentNo)) {
        entry.used += 1;
      }
      counts.set(row.schoolId, entry);
    }
    return schools.map((school) => ({
      id: school.id,
      code: school.code,
      name: school.name,
      whitelistCount: counts.get(school.id)?.total ?? 0,
      usedCount: counts.get(school.id)?.used ?? 0,
      createdAt: school.createdAt.toISOString(),
    }));
  }

  async createSchool(dto: CreateSchoolDto): Promise<AdminSchool> {
    const existingByCode = await this.prisma.school.findUnique({ where: { code: dto.code }, select: { id: true } });
    if (existingByCode) {
      throw new ApiException(409, 'SCHOOL_DUPLICATE', '学校编码已存在，请更换');
    }
    const existingByName = await this.prisma.school.findUnique({ where: { name: dto.name }, select: { id: true } });
    if (existingByName) {
      throw new ApiException(409, 'SCHOOL_DUPLICATE', '学校名称已存在，请更换');
    }
    try {
      const created = await this.prisma.school.create({
        data: { code: dto.code, name: dto.name, createdAt: this.clock() },
      });
      return {
        id: created.id,
        code: created.code,
        name: created.name,
        whitelistCount: 0,
        usedCount: 0,
        createdAt: created.createdAt.toISOString(),
      };
    } catch (error) {
      if (isPrismaErrorCode(error, 'P2002')) {
        throw new ApiException(409, 'SCHOOL_DUPLICATE', '学校编码或名称已存在，请更换');
      }
      throw error;
    }
  }

  // ---------- 白名单 ----------

  private async buildWhitelistItems(rows: Array<{ id: number; schoolId: number; studentNo: string; note: string | null; createdAt: Date; school: { id: number; code: string; name: string } }>): Promise<AdminWhitelistItem[]> {
    if (rows.length === 0) {
      return [];
    }
    const schoolIds = Array.from(new Set(rows.map((row) => row.schoolId)));
    const studentNos = Array.from(new Set(rows.map((row) => row.studentNo)));
    const users = await this.prisma.user.findMany({
      where: { schoolId: { in: schoolIds }, studentNo: { in: studentNos } },
      select: { id: true, schoolId: true, studentNo: true, profile: { select: { nickname: true } } },
    });
    const userMap = new Map(users.map((user) => [user.schoolId + ':' + user.studentNo, user]));
    return rows.map((row) => {
      const user = userMap.get(row.schoolId + ':' + row.studentNo);
      return {
        id: row.id,
        school: { id: row.school.id, code: row.school.code, name: row.school.name },
        studentNo: row.studentNo,
        note: row.note ?? null,
        used: user !== undefined,
        usedBy: user ? { id: user.id, nickname: user.profile?.nickname ?? null } : null,
        createdAt: row.createdAt.toISOString(),
      };
    });
  }

  async listWhitelist(query: AdminListQuery): Promise<AdminPaginatedResponse<AdminWhitelistItem>> {
    const { page, pageSize } = parsePageParams(
      { page: query.page, pageSize: query.pageSize },
      LIMITS.adminPageSizeDefault,
      LIMITS.adminPageSizeMax,
    );
    const usage = parseEnumQuery(query.usage, ['all', 'unused', 'used'] as const, 'usage', 'all');
    let schoolId: number | undefined;
    if (query.schoolId !== undefined && query.schoolId !== '') {
      schoolId = parsePositiveIntOrThrow(query.schoolId, 'schoolId');
    }
    const keyword = typeof query.query === 'string' ? query.query.trim() : '';
    const where: Prisma.StudentWhitelistWhereInput = {
      ...(schoolId !== undefined ? { schoolId } : {}),
      ...(keyword.length > 0
        ? { OR: [{ studentNo: { contains: keyword.toUpperCase() } }, { note: { contains: keyword } }] }
        : {}),
    };
    // used 是派生字段（是否存在同校同学号的用户），先全量取候选再筛选 / 分页（演示规模足够小）
    const rows = await this.prisma.studentWhitelist.findMany({
      where,
      include: { school: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const allItems = await this.buildWhitelistItems(rows);
    const filtered = usage === 'all' ? allItems : allItems.filter((item) => (usage === 'used' ? item.used : !item.used));
    const total = filtered.length;
    const start = (page - 1) * pageSize;
    return { items: filtered.slice(start, start + pageSize), total, page, pageSize };
  }

  async createWhitelist(dto: CreateWhitelistDto): Promise<AdminWhitelistItem> {
    const school = await this.prisma.school.findUnique({ where: { id: dto.schoolId } });
    if (!school) {
      throw fieldError('schoolId', '学校不存在，请重新选择');
    }
    let note: string | null = null;
    if (typeof dto.note === 'string') {
      const trimmed = dto.note.trim();
      if (trimmed.length > 0) {
        if (codePointLength(trimmed) > LIMITS.whitelistNoteMax) {
          throw fieldError('note', '备注最多 50 个字符');
        }
        note = trimmed;
      }
    }
    const existing = await this.prisma.studentWhitelist.findUnique({
      where: { schoolId_studentNo: { schoolId: school.id, studentNo: dto.studentNo } },
      select: { id: true },
    });
    if (existing) {
      throw new ApiException(409, 'WHITELIST_DUPLICATE', '该学号已在该校白名单中');
    }
    try {
      const created = await this.prisma.studentWhitelist.create({
        data: { schoolId: school.id, studentNo: dto.studentNo, note, createdAt: this.clock() },
        include: { school: true },
      });
      const [item] = await this.buildWhitelistItems([created]);
      return item;
    } catch (error) {
      if (isPrismaErrorCode(error, 'P2002')) {
        throw new ApiException(409, 'WHITELIST_DUPLICATE', '该学号已在该校白名单中');
      }
      throw error;
    }
  }

  /**
   * CSV 导入：可选表头（schoolCode,studentNo,note）、双引号与转义、跳过空行；
   * 最多 1000 条数据行；数据库或本批更早行已存在计入 skipped；其余行级错误记入 errors（不阻断好的行）。
   */
  async importWhitelist(dto: ImportWhitelistDto): Promise<AdminWhitelistImportResult> {
    const records = parseCsvRecords(dto.csv ?? '');
    let hasHeader = false;
    if (records.length > 0) {
      const first = records[0].fields.map((value) => value.trim().toLowerCase());
      if (first.length >= 2 && first[0] === 'schoolcode' && first[1] === 'studentno') {
        hasHeader = true;
      }
    }
    const dataRecords = hasHeader ? records.slice(1) : records;
    if (dataRecords.length > LIMITS.csvMaxDataRows) {
      throw validationError('CSV 最多导入 1000 条数据行', [{ field: 'csv', message: '最多 1000 条数据行' }]);
    }
    if (dataRecords.length > 0 && typeof dto.csv === 'string' && dto.csv.length > 900 * 1024) {
      throw validationError('CSV 内容过大，请分批导入', [{ field: 'csv', message: 'CSV 内容过大' }]);
    }
    const schools = await this.prisma.school.findMany({ select: { id: true, code: true } });
    const schoolByCode = new Map(schools.map((school) => [school.code.toUpperCase(), school.id]));
    const existingRows = await this.prisma.studentWhitelist.findMany({ select: { schoolId: true, studentNo: true } });
    const existingKeys = new Set(existingRows.map((row) => row.schoolId + ':' + row.studentNo));
    let imported = 0;
    let skipped = 0;
    const errors: AdminWhitelistImportError[] = [];

    for (const record of dataRecords) {
      const fields = record.fields;
      const rawStudentNo = (fields[1] ?? '').trim();
      const studentNo = rawStudentNo.replace(/\s+/g, '').toUpperCase();
      if (fields.length < 2 || fields.length > 3) {
        errors.push({ line: record.line, studentNo: studentNo || undefined, message: '列数不正确，应为 schoolCode,studentNo,note 三列' });
        continue;
      }
      const schoolCode = (fields[0] ?? '').trim().replace(/\s+/g, '').toUpperCase();
      if (!/^[A-Z0-9]{2,6}$/.test(schoolCode)) {
        errors.push({ line: record.line, studentNo: studentNo || undefined, message: '学校编码应为 2–6 位字母或数字' });
        continue;
      }
      const schoolId = schoolByCode.get(schoolCode);
      if (schoolId === undefined) {
        errors.push({ line: record.line, studentNo: studentNo || undefined, message: '学校编码不存在：' + schoolCode });
        continue;
      }
      if (!/^[A-Z0-9]{4,20}$/.test(studentNo)) {
        errors.push({ line: record.line, studentNo: studentNo || undefined, message: '学号应为 4–20 位字母或数字' });
        continue;
      }
      const noteRaw = fields.length >= 3 ? (fields[2] ?? '').trim() : '';
      if (codePointLength(noteRaw) > LIMITS.whitelistNoteMax) {
        errors.push({ line: record.line, studentNo, message: '备注最多 50 个字符' });
        continue;
      }
      const key = schoolId + ':' + studentNo;
      if (existingKeys.has(key)) {
        skipped += 1;
        continue;
      }
      try {
        await this.prisma.studentWhitelist.create({
          data: { schoolId, studentNo, note: noteRaw.length > 0 ? noteRaw : null, createdAt: this.clock() },
        });
        existingKeys.add(key);
        imported += 1;
      } catch (error) {
        if (isPrismaErrorCode(error, 'P2002')) {
          existingKeys.add(key);
          skipped += 1;
        } else {
          throw error;
        }
      }
    }
    return { imported, skipped, errors, totalDataRows: dataRecords.length };
  }

  async deleteWhitelist(id: number): Promise<{ removed: true }> {
    const row = await this.prisma.studentWhitelist.findUnique({ where: { id } });
    if (!row) {
      throw new ApiException(404, 'NOT_FOUND', '白名单记录不存在');
    }
    const user = await this.prisma.user.findUnique({
      where: { schoolId_studentNo: { schoolId: row.schoolId, studentNo: row.studentNo } },
      select: { id: true },
    });
    if (user) {
      throw new ApiException(409, 'WHITELIST_IN_USE', '该学号已绑定用户，不能删除');
    }
    try {
      await this.prisma.studentWhitelist.delete({ where: { id } });
    } catch (error) {
      if (isPrismaErrorCode(error, 'P2025')) {
        throw new ApiException(404, 'NOT_FOUND', '白名单记录不存在');
      }
      throw error;
    }
    return { removed: true };
  }

  // ---------- 用户 ----------

  private toAdminUserItem(user: {
    id: number;
    studentNo: string;
    status: string;
    onboardingCompleted: boolean;
    createdAt: Date;
    school: { id: number; code: string; name: string };
    profile: { nickname: string; avatarUrl: string | null; gender: string; mbti: string } | null;
  }): AdminUserItem {
    return {
      id: user.id,
      nickname: user.profile?.nickname ?? null,
      avatarUrl: user.profile?.avatarUrl ?? null,
      school: { id: user.school.id, code: user.school.code, name: user.school.name },
      studentNo: user.studentNo,
      gender: (user.profile?.gender ?? null) as Gender | null,
      mbti: (user.profile?.mbti ?? null) as MbtiType | null,
      status: user.status as UserStatus,
      onboardingCompleted: user.onboardingCompleted,
      createdAt: user.createdAt.toISOString(),
    };
  }

  async listUsers(query: AdminListQuery): Promise<AdminPaginatedResponse<AdminUserItem>> {
    const { page, pageSize } = parsePageParams(
      { page: query.page, pageSize: query.pageSize },
      LIMITS.adminPageSizeDefault,
      LIMITS.adminPageSizeMax,
    );
    const status = query.status !== undefined && query.status !== ''
      ? parseEnumQuery(query.status, ['ACTIVE', 'DISABLED'] as const, 'status')
      : undefined;
    let schoolId: number | undefined;
    if (query.schoolId !== undefined && query.schoolId !== '') {
      schoolId = parsePositiveIntOrThrow(query.schoolId, 'schoolId');
    }
    const keyword = typeof query.query === 'string' ? query.query.trim() : '';
    const where: Prisma.UserWhereInput = {
      ...(status ? { status } : {}),
      ...(schoolId !== undefined ? { schoolId } : {}),
      ...(keyword.length > 0
        ? {
            OR: [
              { studentNo: { contains: keyword.toUpperCase() } },
              { school: { name: { contains: keyword } } },
              { school: { code: { contains: keyword.toUpperCase() } } },
              { profile: { is: { nickname: { contains: keyword } } } },
            ],
          }
        : {}),
    };
    const total = await this.prisma.user.count({ where });
    const rows = await this.prisma.user.findMany({
      where,
      include: { school: true, profile: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return { items: rows.map((row) => this.toAdminUserItem(row)), total, page, pageSize };
  }

  async updateUserStatus(userId: number, status: UserStatus): Promise<AdminUserItem> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, status: true } });
    if (!user) {
      throw new ApiException(404, 'NOT_FOUND', '用户不存在');
    }
    if (user.status !== status) {
      await this.prisma.user.update({ where: { id: userId }, data: { status } });
    }
    if (status === 'DISABLED') {
      this.realtime.disconnectUser(userId);
    }
    const updated = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { school: true, profile: true },
    });
    if (!updated) {
      throw new ApiException(404, 'NOT_FOUND', '用户不存在');
    }
    return this.toAdminUserItem(updated);
  }

  // ---------- 举报 ----------

  private async buildReportTarget(report: { targetType: string; targetId: number }): Promise<AdminReportTargetSnapshot | null> {
    if (report.targetType === 'POST') {
      const post = await this.prisma.post.findUnique({
        where: { id: report.targetId },
        include: { author: { include: { profile: true } }, media: { select: { id: true } } },
      });
      if (!post) {
        return null;
      }
      return {
        kind: 'POST',
        id: post.id,
        postId: post.id,
        content: post.content,
        author: { id: post.authorId, nickname: post.author.profile?.nickname ?? null },
        status: post.status as 'ACTIVE' | 'REMOVED',
        postStatus: post.status as 'ACTIVE' | 'REMOVED',
        mediaCount: post.media.length,
      };
    }
    if (report.targetType === 'COMMENT') {
      const comment = await this.prisma.comment.findUnique({
        where: { id: report.targetId },
        include: { author: { include: { profile: true } }, post: { select: { id: true, status: true } } },
      });
      if (!comment) {
        return null;
      }
      return {
        kind: 'COMMENT',
        id: comment.id,
        postId: comment.postId,
        content: comment.content,
        author: { id: comment.authorId, nickname: comment.author.profile?.nickname ?? null },
        status: comment.status as 'ACTIVE' | 'REMOVED',
        postStatus: comment.post ? (comment.post.status as 'ACTIVE' | 'REMOVED') : null,
        mediaCount: 0,
      };
    }
    return null;
  }

  private async toAdminReportItem(report: {
    id: number;
    reporterId: number;
    targetType: string;
    targetId: number;
    reason: string;
    detail: string | null;
    status: string;
    action: string | null;
    resolutionNote: string | null;
    handledByAdminId: number | null;
    handledAt: Date | null;
    createdAt: Date;
  }): Promise<AdminReportItem> {
    const reporter = await this.prisma.user.findUnique({
      where: { id: report.reporterId },
      include: { profile: { select: { nickname: true } } },
    });
    return {
      id: report.id,
      reporter: { id: report.reporterId, nickname: reporter?.profile?.nickname ?? null },
      targetType: report.targetType as ReportTargetType,
      targetId: report.targetId,
      reason: report.reason as AdminReportItem['reason'],
      detail: report.detail ?? null,
      status: report.status as ReportStatus,
      action: (report.action ?? null) as ReportAction | null,
      resolutionNote: report.resolutionNote ?? null,
      handledByAdminId: report.handledByAdminId ?? null,
      handledAt: report.handledAt ? report.handledAt.toISOString() : null,
      createdAt: report.createdAt.toISOString(),
      target: await this.buildReportTarget(report),
    };
  }

  async listReports(query: AdminListQuery): Promise<AdminPaginatedResponse<AdminReportItem>> {
    const { page, pageSize } = parsePageParams(
      { page: query.page, pageSize: query.pageSize },
      LIMITS.adminPageSizeDefault,
      LIMITS.adminPageSizeMax,
    );
    const status = query.status !== undefined && query.status !== ''
      ? parseEnumQuery(query.status, ['PENDING', 'RESOLVED', 'ALL'] as const, 'status', 'PENDING')
      : 'PENDING';
    const where: Prisma.ReportWhereInput = status === 'ALL' ? {} : { status };
    const total = await this.prisma.report.count({ where });
    const rows = await this.prisma.report.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    const items: AdminReportItem[] = [];
    for (const row of rows) {
      items.push(await this.toAdminReportItem(row));
    }
    return { items, total, page, pageSize };
  }

  /**
   * 处理举报：仅 PENDING 可处理（否则 409 REPORT_ALREADY_HANDLED）；
   * REMOVE_CONTENT 下架目标（已删除 / 已下架仍可处理）并清理相关未读通知；DISMISS 不改动目标；
   * 两种操作都记录处理信息并给举报人创建 REPORT_RESULT 通知（举报人不存在则跳过；被禁用仍保留记录）。
   */
  async resolveReport(admin: RequestAdmin, reportId: number, dto: ResolveReportDto): Promise<AdminReportItem> {
    const note = typeof dto.note === 'string' ? dto.note.trim() : '';
    if (codePointLength(note) > LIMITS.resolutionNoteMax) {
      throw fieldError('note', '处理备注最多 200 个字符');
    }
    const resolutionNote = note.length > 0 ? note : null;
    const report = await this.prisma.report.findUnique({ where: { id: reportId } });
    if (!report) {
      throw new ApiException(404, 'NOT_FOUND', '举报不存在');
    }
    if (report.status !== 'PENDING') {
      throw new ApiException(409, 'REPORT_ALREADY_HANDLED', '该举报已处理，请刷新列表');
    }
    const now = this.clock();
    const idempotentConflict = (): never => {
      throw new ApiException(409, 'REPORT_ALREADY_HANDLED', '该举报已处理，请刷新列表');
    };
    let notificationRow: Notification | null = null;
    try {
      notificationRow = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.report.updateMany({
          where: { id: reportId, status: 'PENDING' },
          data: {
            status: 'RESOLVED',
            action: dto.action,
            resolutionNote,
            handledByAdminId: admin.id,
            handledAt: now,
          },
        });
        if (claimed.count === 0) {
          return idempotentConflict();
        }
        if (dto.action === 'REMOVE_CONTENT') {
          if (report.targetType === 'POST') {
            const post = await tx.post.findUnique({
              where: { id: report.targetId },
              select: { id: true, status: true },
            });
            if (post && post.status === 'ACTIVE') {
              await tx.post.update({
                where: { id: post.id },
                data: {
                  status: 'REMOVED',
                  removedAt: now,
                  removedByAdminId: admin.id,
                  removalReason: resolutionNote ?? '被举报内容经管理员审核后下架',
                },
              });
            }
            await tx.notification.deleteMany({
              where: { postId: report.targetId, type: { in: ['LIKE', 'COMMENT', 'REPOST'] }, readAt: null },
            });
          } else if (report.targetType === 'COMMENT') {
            const comment = await tx.comment.findUnique({
              where: { id: report.targetId },
              select: { id: true, status: true },
            });
            if (comment && comment.status === 'ACTIVE') {
              await tx.comment.update({
                where: { id: comment.id },
                data: { status: 'REMOVED', removedAt: now, removedByAdminId: admin.id },
              });
            }
            await tx.notification.deleteMany({
              where: { commentId: report.targetId, type: 'COMMENT', readAt: null },
            });
          }
        }
        const reporter = await tx.user.findUnique({ where: { id: report.reporterId }, select: { id: true } });
        if (!reporter) {
          return null;
        }
        const message = dto.action === 'REMOVE_CONTENT'
          ? '你的举报已处理，相关内容已下架'
          : '你的举报已审核，暂未发现违规';
        return tx.notification.create({
          data: {
            userId: report.reporterId,
            type: 'REPORT_RESULT',
            actorId: null,
            postId: null,
            commentId: null,
            message,
            readAt: null,
            createdAt: now,
          },
        });
      });
    } catch (error) {
      if (error instanceof ApiException) {
        throw error;
      }
      if (isPrismaErrorCode(error, 'P2025')) {
        throw new ApiException(409, 'REPORT_ALREADY_HANDLED', '该举报已处理，请刷新列表');
      }
      throw error;
    }
    if (notificationRow) {
      await this.notifications.pushNotification(notificationRow);
    }
    const updated = await this.prisma.report.findUnique({ where: { id: reportId } });
    if (!updated) {
      throw new ApiException(404, 'NOT_FOUND', '举报不存在');
    }
    return this.toAdminReportItem(updated);
  }
}

export { ErrorMessages };
