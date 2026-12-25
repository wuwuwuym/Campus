import type { UploadPurpose, UploadResult } from '@meet/shared';
import { request } from './client';

export interface UploadOptions {
  /** 0–100 上传进度 */
  onProgress?: (percent: number) => void;
}

/**
 * POST /api/uploads（multipart：file + purpose）→ { url, purpose, type, size }。
 * 不手动设置 Content-Type，交给浏览器生成 boundary；视频上传放宽超时。
 */
export function uploadFile(
  file: File | Blob,
  purpose: UploadPurpose,
  options: UploadOptions = {},
): Promise<UploadResult> {
  const form = new FormData();
  form.append('file', file);
  form.append('purpose', purpose);
  return request<UploadResult>({
    method: 'POST',
    url: '/uploads',
    data: form,
    timeout: 180000,
    onUploadProgress: (event) => {
      if (!options.onProgress) return;
      const total = typeof event.total === 'number' && event.total > 0 ? event.total : 0;
      if (total > 0) {
        options.onProgress(Math.max(0, Math.min(100, Math.round((event.loaded / total) * 100))));
      }
    },
  });
}
