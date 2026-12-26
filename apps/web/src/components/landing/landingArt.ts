/**
 * 落地页示例头像兜底映射。
 * 头像与插画全部来自本地 public/landing；若 Vite 开发服务器因模块缓存拿到旧版 landingData
 * （缺少 avatar 字段），消费方按示例编号回退，避免示例卡 / 手账内页出现空 src 头像。
 */
export const SAMPLE_AVATARS: Readonly<Record<string, string>> = {
  '01': '/landing/avatar-lin.png',
  '02': '/landing/avatar-jiang.png',
  '03': '/landing/avatar-shen.png',
};

export const SAMPLE_AVATAR_FALLBACK = '/landing/avatar-lin.png';

export function sampleAvatar(sample: { no?: string; avatar?: string }): string {
  return sample.avatar || (sample.no ? SAMPLE_AVATARS[sample.no] : undefined) || SAMPLE_AVATAR_FALLBACK;
}
