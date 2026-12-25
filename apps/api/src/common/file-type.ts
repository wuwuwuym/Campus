import { LIMITS, type UploadPurpose } from '@meet/shared';

export type DetectedMediaType = 'JPEG' | 'PNG' | 'WEBP' | 'GIF' | 'MP4' | 'WEBM';
export type DetectedMediaKind = 'IMAGE' | 'VIDEO';
export type DetectedExtension = 'jpg' | 'png' | 'webp' | 'gif' | 'mp4' | 'webm';

export interface DetectedFile {
  kind: DetectedMediaKind;
  type: DetectedMediaType;
  ext: DetectedExtension;
}

function ascii(buffer: Buffer, start: number, length: number): string {
  return buffer.subarray(start, start + length).toString('latin1');
}

/**
 * 按文件头魔数识别类型（不信任扩展名与 Content-Type）。
 * 支持 JPEG / PNG / WebP / GIF / MP4 / WebM；无法识别返回 null。
 */
export function detectFileType(buffer: Buffer): DetectedFile | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 3) {
    return null;
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { kind: 'IMAGE', type: 'JPEG', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { kind: 'IMAGE', type: 'PNG', ext: 'png' };
  }
  // GIF: GIF87a / GIF89a
  if (buffer.length >= 6) {
    const sig = ascii(buffer, 0, 6);
    if (sig === 'GIF87a' || sig === 'GIF89a') {
      return { kind: 'IMAGE', type: 'GIF', ext: 'gif' };
    }
  }
  // WebP: RIFF....WEBP
  if (buffer.length >= 12 && ascii(buffer, 0, 4) === 'RIFF' && ascii(buffer, 8, 4) === 'WEBP') {
    return { kind: 'IMAGE', type: 'WEBP', ext: 'webp' };
  }
  // MP4: ....ftyp
  if (buffer.length >= 12 && ascii(buffer, 4, 4) === 'ftyp') {
    return { kind: 'VIDEO', type: 'MP4', ext: 'mp4' };
  }
  // WebM: EBML 头 1A 45 DF A3，且头部包含 webm Doctype
  if (buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    const head = ascii(buffer, 0, Math.min(buffer.length, 128)).toLowerCase();
    if (head.includes('webm')) {
      return { kind: 'VIDEO', type: 'WEBM', ext: 'webm' };
    }
  }
  return null;
}

/** 各上传用途允许的文件头类型（规格 4.7）。 */
export const ALLOWED_TYPES_BY_PURPOSE: Record<UploadPurpose, DetectedMediaType[]> = {
  avatar: ['JPEG', 'PNG', 'WEBP'],
  'post-image': ['JPEG', 'PNG', 'WEBP', 'GIF'],
  'post-video': ['MP4', 'WEBM'],
  'chat-image': ['JPEG', 'PNG', 'WEBP', 'GIF'],
};

/** 各上传用途大小上限（字节）。 */
export const MAX_BYTES_BY_PURPOSE: Record<UploadPurpose, number> = {
  avatar: LIMITS.avatarMaxBytes,
  'post-image': LIMITS.postImageMaxBytes,
  'post-video': LIMITS.postVideoMaxBytes,
  'chat-image': LIMITS.chatImageMaxBytes,
};

/** 识别文件头并校验该用途是否允许；不允许返回 null。 */
export function detectForPurpose(buffer: Buffer, purpose: UploadPurpose): DetectedFile | null {
  const detected = detectFileType(buffer);
  if (!detected) {
    return null;
  }
  return ALLOWED_TYPES_BY_PURPOSE[purpose].includes(detected.type) ? detected : null;
}
