import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/decorators';
import { SchoolsService } from './schools.service';

@Controller('schools')
export class SchoolsController {
  constructor(private readonly schools: SchoolsService) {}

  @Get()
  @Public()
  async list(): Promise<{ items: Array<{ id: number; code: string; name: string }> }> {
    return { items: await this.schools.listPublic() };
  }
}
