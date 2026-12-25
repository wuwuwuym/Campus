import type { MbtiType } from '@meet/shared';

/** MBTI 16 型的中文趣味别称（仅作手账式展示，不做心理诊断）。 */
export const MBTI_NICKNAMES: Record<MbtiType, string> = {
  INTJ: '建筑师',
  INTP: '逻辑学家',
  ENTJ: '指挥官',
  ENTP: '辩论家',
  INFJ: '提倡者',
  INFP: '调停者',
  ENFJ: '主人公',
  ENFP: '竞选者',
  ISTJ: '物流师',
  ISFJ: '守卫者',
  ESTJ: '总经理',
  ESFJ: '执政官',
  ISTP: '鉴赏家',
  ISFP: '探险家',
  ESTP: '企业家',
  ESFP: '表演者',
};

export const MBTI_DIMENSIONS = [
  { pair: 'E / I', label: '能量来源', left: 'E 外向', right: 'I 内向' },
  { pair: 'S / N', label: '信息偏好', left: 'S 实感', right: 'N 直觉' },
  { pair: 'T / F', label: '决策方式', left: 'T 思考', right: 'F 情感' },
  { pair: 'J / P', label: '生活节奏', left: 'J 计划', right: 'P 随性' },
] as const;
