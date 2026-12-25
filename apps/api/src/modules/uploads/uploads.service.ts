import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import { UPLOAD_PURPOSES, type UploadPurpose, type UploadResult } from '@meet/shared';
import { APP_CONFIG, type AppConfig } from '../../config/config';
import type { RequestUser } from '../../common/auth-context';
import { ApiException, ErrorMessages, fieldError } from '../../common/errors';
import { detectForPurpose, MAX_BYTES_BY_PURPOSE } from '../../common/file-type';

/** 上传文件的必要字段（Multer memoryStorage 结果；避免依赖全局 Express.Multer 命名空间）。 */
export interface UploadedFileData {
  buffer: Buffer;
  size: number;
  originalname?: string;
  mimetype?: string;
}

export function isUploadPurpose(value: unknown): value is UploadPurpose {
  return typeof value === 'string' && (UPLOAD_PURPOSES as readonly string[]).includes(value);
}

const PURPOSE_LABELS: Record<UploadPurpose, string> = {
  avatar: '头像',
  'post-image': '动态图片',
  'post-video': '动态视频',
  'chat-image': '聊天图片',
};

@Injectable()
export class UploadsService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  /**
   * 校验 purpose / 权限 / 文件大小 / 文件头后写入 {uploadDir}/{purpose}/{uuid}.{ext}。
   * 不使用原始文件名与原始路径；扩展名由识别结果决定。
   */
  async upload(user: RequestUser, purposeRaw: unknown, file: UploadedFileData | undefined): Promise<UploadResult> {
    if (!isUploadPurpose(purposeRaw)) {
      throw fieldError('purpose', '上传用途不正确');
    }
    const purpose = purposeRaw;
    if (purpose !== 'avatar' && !user.onboardingCompleted) {
      throw new ApiException(403, 'PROFILE_INCOMPLETE', ErrorMessages.profileIncomplete);
    }
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw fieldError('file', '请选择要上传的文件');
    }
    const maxBytes = MAX_BYTES_BY_PURPOSE[purpose];
    if (file.size > maxBytes || file.buffer.length > maxBytes) {
      throw new ApiException(413, 'UPLOAD_TOO_LARGE', PURPOSE_LABELS[purpose] + '大小超过限制（最大 ' + Math.floor(maxBytes / (1024 * 1024)) + 'MB）');
    }
    const detected = detectForPurpose(file.buffer, purpose);
    if (!detected) {
      throw new ApiException(400, 'UPLOAD_INVALID_TYPE', '文件类型不受支持，请更换文件', { field: 'file' });
    }
    const dir = path.join(this.config.uploadDir, purpose);
    const fileName = randomUUID() + '.' + detected.ext;
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, fileName), file.buffer);
    return {
      url: '/uploads/' + purpose + '/' + fileName,
      purpose,
      type: detected.kind,
      size: file.buffer.length,
    };
  }
}
