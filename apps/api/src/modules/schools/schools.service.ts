import { Injectable } from '@nestjs/common';
import type { School } from '@meet/shared';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class SchoolsService {
  constructor(private readonly prisma: PrismaService) {}

  async listPublic(): Promise<School[]> {
    return this.prisma.school.findMany({
      orderBy: { id: 'asc' },
      select: { id: true, code: true, name: true },
    });
  }
}
