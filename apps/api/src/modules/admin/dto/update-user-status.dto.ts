import { IsIn } from 'class-validator';
import { USER_STATUSES, type UserStatus } from '@meet/shared';

export class UpdateUserStatusDto {
  @IsIn(USER_STATUSES, { message: '用户状态不正确' })
  status!: UserStatus;
}
