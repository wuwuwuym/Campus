import type {
  MatchCriteria,
  MatchDrawResponse,
  MatchHistoryResponse,
} from '@meet/shared';
import { compactParams } from './params';
import { request } from './client';

/** POST /api/matching/draw —— 按条件抽取一颗扭蛋；无候选返回 422 NO_MATCH_CANDIDATES。 */
export function drawMatch(criteria: MatchCriteria): Promise<MatchDrawResponse> {
  return request<MatchDrawResponse>({
    method: 'POST',
    url: '/matching/draw',
    data: { criteria },
    timeout: 20000,
  });
}

/** GET /api/matching/history?limit=10 —— 最近扭蛋记录（只含当前可用目标）。 */
export function fetchMatchHistory(limit = 10): Promise<MatchHistoryResponse> {
  return request<MatchHistoryResponse>({
    method: 'GET',
    url: '/matching/history',
    params: compactParams({ limit }),
  });
}
