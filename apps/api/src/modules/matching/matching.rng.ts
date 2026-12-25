export type Rng = () => number;

/** 加权随机注入点：默认 Math.random；测试通过 overrideProvider(MATCH_RNG) 注入可预测序列。 */
export const MATCH_RNG = 'MATCH_RNG';
