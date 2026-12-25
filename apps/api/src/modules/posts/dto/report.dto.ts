import { IsIn, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { REPORT_REASONS, REPORT_TARGET_TYPES, type ReportReason, type ReportTargetType } from '@meet/shared';

const REASON_VALUES = REPORT_REASONS.map((item) => item.value);

export class CreateReportDto {
  @IsIn(REPORT_TARGET_TYPES, { message: '举报对象类型不正确' })
  targetType!: ReportTargetType;

  @IsInt({ message: '举报对象不正确' })
  @Min(1, { message: '举报对象不正确' })
  targetId!: number;

  @IsIn(REASON_VALUES, { message: '请选择举报原因' })
  reason!: ReportReason;

  @IsOptional()
  @IsString({ message: '补充说明格式不正确' })
  detail?: string;
}
