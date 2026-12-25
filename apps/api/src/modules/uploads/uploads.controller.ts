import { Body, Controller, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { LIMITS, type UploadResult } from '@meet/shared';
import { AllowIncompleteProfile, CurrentUser } from '../../common/decorators';
import type { RequestUser } from '../../common/auth-context';
import { UploadsService, type UploadedFileData } from './uploads.service';

@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  /**
   * multipart：file + purpose。
   * 允许未完善资料访问（purpose=avatar 放行；其余在服务层返回 403 PROFILE_INCOMPLETE）。
   * 请求体总上限按最大用途（视频 50MB）由 Multer 接收，具体用途上限在服务层校验。
   */
  @Post()
  @AllowIncompleteProfile()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: LIMITS.postVideoMaxBytes, files: 1 } }))
  async upload(
    @CurrentUser() user: RequestUser,
    @Body('purpose') purpose: unknown,
    @UploadedFile() file?: UploadedFileData,
  ): Promise<UploadResult> {
    return this.uploads.upload(user, purpose, file);
  }
}
