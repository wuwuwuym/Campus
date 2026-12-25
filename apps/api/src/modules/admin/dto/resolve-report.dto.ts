import { IsIn, IsOptional, IsString } from 'class-validator';
import { REPORT_ACTIONS, type ReportAction } from '@meet/shared';

export class ResolveReportDto {
  @IsIn(REPORT_ACTIONS, { message: '处理动作不正确' })
  action!: ReportAction;

  @IsOptional()
  @IsString({ message: '处理备注格式不正确' })
  note?: string;
}
