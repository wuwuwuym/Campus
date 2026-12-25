import { Controller, Get } from '@nestjs/common';
import type { HealthResponse } from '@meet/shared';
import { Public } from './common/decorators';

@Controller('health')
export class HealthController {
  @Get()
  @Public()
  health(): HealthResponse {
    return { status: 'ok' };
  }
}
