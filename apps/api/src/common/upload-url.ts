import fs from 'node:fs';
import path from 'node:path';
import type { UploadPurpose } from '@meet/shared';

/**
 * 上传文件 URL 规则：/uploads/{purpose}/{basename}.{ext}
 * basename 仅允许小写字母、数字、连字符（UUID 或种子 seed- 前缀），防止路径穿越。
 */
const UPLOAD_URL_PATTERN = /^\/uploads\/(avatar|post-image|post-video|chat-image)\/([a-z0-9][a-z0-9-]*)\.(jpg|png|webp|gif|mp4|webm)$/;

const EXTENSIONS_BY_PURPOSE: Record<UploadPurpose, string[]> = {
  avatar: ['jpg', 'png', 'webp'],
  'post-image': ['jpg', 'png', 'webp', 'gif'],
  'post-video': ['mp4', 'webm'],
  'chat-image': ['jpg', 'png', 'webp', 'gif'],
};

export interface ParsedUploadUrl {
  purpose: UploadPurpose;
  basename: string;
  ext: string;
  fileName: string;
}

export function parseUploadUrl(url: string): ParsedUploadUrl | null {
  if (typeof url !== 'string') {
    return null;
  }
  const matched = UPLOAD_URL_PATTERN.exec(url);
  if (!matched) {
    return null;
  }
  const purpose = matched[1] as UploadPurpose;
  const basename = matched[2];
  const ext = matched[3];
  if (!EXTENSIONS_BY_PURPOSE[purpose].includes(ext)) {
    return null;
  }
  return { purpose, basename, ext, fileName: basename + '.' + ext };
}

export function resolveUploadFile(uploadDir: string, parsed: ParsedUploadUrl): string {
  return path.join(uploadDir, parsed.purpose, parsed.fileName);
}

/** URL 合法、用途匹配且对应文件确实存在于上传目录。 */
export function isExistingUploadUrl(url: string, purpose: UploadPurpose, uploadDir: string): boolean {
  const parsed = parseUploadUrl(url);
  if (!parsed || parsed.purpose !== purpose) {
    return false;
  }
  try {
    const stat = fs.statSync(resolveUploadFile(uploadDir, parsed));
    return stat.isFile();
  } catch {
    return false;
  }
}

export function mediaKindOfExt(ext: string): 'IMAGE' | 'VIDEO' | null {
  if (ext === 'jpg' || ext === 'png' || ext === 'webp' || ext === 'gif') {
    return 'IMAGE';
  }
  if (ext === 'mp4' || ext === 'webm') {
    return 'VIDEO';
  }
  return null;
}
