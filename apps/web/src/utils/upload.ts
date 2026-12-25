import { LIMITS } from '@meet/shared';

export interface UploadCandidate {
  name?: string;
  type: string;
  size: number;
}

function mbLabel(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return (Number.isInteger(mb) ? String(mb) : mb.toFixed(1)) + 'MB';
}

export interface ImageRule {
  maxBytes: number;
  allowGif: boolean;
  label: string;
}

const BASE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const GIF_TYPE = 'image/gif';

export function validateImageFile(file: UploadCandidate, rule: ImageRule): string | null {
  const allowed = rule.allowGif ? [...BASE_IMAGE_TYPES, GIF_TYPE] : BASE_IMAGE_TYPES;
  if (!allowed.includes((file.type || '').toLowerCase())) {
    const formats = rule.allowGif ? 'JPG、PNG、GIF、WebP' : 'JPG、PNG、WebP';
    return rule.label + '仅支持 ' + formats + ' 格式，请换一张图片';
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return '这个文件好像是空的，请重新选择';
  }
  if (file.size > rule.maxBytes) {
    return rule.label + '不能超过 ' + mbLabel(rule.maxBytes) + '（当前约 ' + mbLabel(file.size) + '）';
  }
  return null;
}

/** 头像：JPEG / PNG / WebP，≤ 2MB（GIF 不支持）。 */
export function validateAvatarFile(file: UploadCandidate): string | null {
  return validateImageFile(file, {
    maxBytes: LIMITS.avatarMaxBytes,
    allowGif: false,
    label: '头像',
  });
}

/** 动态图片：JPEG / PNG / WebP / GIF，单张 ≤ 5MB。 */
export function validatePostImageFile(file: UploadCandidate): string | null {
  return validateImageFile(file, {
    maxBytes: LIMITS.postImageMaxBytes,
    allowGif: true,
    label: '动态图片',
  });
}

/** 聊天图片：JPEG / PNG / WebP / GIF，≤ 5MB。 */
export function validateChatImageFile(file: UploadCandidate): string | null {
  return validateImageFile(file, {
    maxBytes: LIMITS.chatImageMaxBytes,
    allowGif: true,
    label: '聊天图片',
  });
}

/** 动态视频：MP4 / WebM，≤ 50MB。时长由 readVideoDuration 读取后校验。 */
export function validatePostVideoFile(file: UploadCandidate): string | null {
  const type = (file.type || '').toLowerCase();
  if (type !== 'video/mp4' && type !== 'video/webm') {
    return '视频仅支持 MP4 或 WebM 格式，请换一个视频';
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return '这个文件好像是空的，请重新选择';
  }
  if (file.size > LIMITS.postVideoMaxBytes) {
    return '视频不能超过 ' + mbLabel(LIMITS.postVideoMaxBytes) + '（当前约 ' + mbLabel(file.size) + '）';
  }
  return null;
}

/** 视频时长校验（秒）；上限 60 秒（前端校验，服务端只校验类型与大小）。 */
export function validateVideoDuration(seconds: number): string | null {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return '无法读取视频时长，请换一个视频再试';
  }
  if (seconds > LIMITS.videoMaxDurationSeconds) {
    return (
      '视频时长需在 ' +
      LIMITS.videoMaxDurationSeconds +
      ' 秒以内（当前约 ' +
      Math.round(seconds) +
      ' 秒），请裁剪后再上传'
    );
  }
  return null;
}

/** 读取本地视频时长（秒）；依赖浏览器 video 元数据。 */
export function readVideoDuration(file: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
      reject(new Error('当前环境不支持读取视频时长'));
      return;
    }
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      video.removeAttribute('src');
      try {
        video.load();
      } catch {
        /* noop */
      }
      URL.revokeObjectURL(url);
    };
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn();
    };
    video.preload = 'metadata';
    video.muted = true;
    video.onloadedmetadata = () => {
      const duration = video.duration;
      if (Number.isFinite(duration) && duration > 0) {
        finish(() => resolve(duration));
      } else {
        finish(() => reject(new Error('无法读取视频时长')));
      }
    };
    video.onerror = () => finish(() => reject(new Error('无法读取视频时长')));
    timer = setTimeout(() => finish(() => reject(new Error('读取视频时长超时'))), 8000);
    video.src = url;
  });
}
