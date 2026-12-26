/**
 * 落地页本地示例数据：仅用于迷你扭蛋演示，不读写数据库、不调用匹配接口。
 * 标签 / 爱好取自 packages/shared 的真实词汇；昵称与头像均为虚构示例（非种子账号）。
 * 注意：avatar 字段供 HeroGacha / LandingShowcase 使用；消费方另有 landingArt.ts 兜底映射。
 */
export type SampleTone = 'coral' | 'butter' | 'mint';

export interface SampleCard {
  no: string;
  name: string;
  school: string;
  grade: string;
  mbti: string;
  zodiac: string;
  matchScore: number;
  tags: string[];
  hobbies: string[];
  note: string;
  avatar: string;
  tone: SampleTone;
}

export const SAMPLE_CARDS: readonly SampleCard[] = [
  {
    no: '01',
    name: '林见夏',
    avatar: '/landing/avatar-lin.png',
    school: '星屿大学',
    grade: '大二',
    mbti: 'INFJ',
    zodiac: '天秤座',
    matchScore: 92,
    tags: ['慢热', '细腻', '认真'],
    hobbies: ['摄影', '徒步', '音乐'],
    note: '想在晚风里，找个人一起把校园走慢一点。',
    tone: 'coral',
  },
  {
    no: '02',
    name: '江予辰',
    avatar: '/landing/avatar-jiang.png',
    school: '临江大学',
    grade: '大三',
    mbti: 'ENFP',
    zodiac: '金牛座',
    matchScore: 88,
    tags: ['直球', '幽默', '热情'],
    hobbies: ['咖啡', '唱歌', '电影'],
    note: '快乐可以很小，比如一杯热拿铁和一场好电影。',
    tone: 'butter',
  },
  {
    no: '03',
    name: '沈星晚',
    avatar: '/landing/avatar-shen.png',
    school: '青禾大学',
    grade: '大一',
    mbti: 'INFP',
    zodiac: '双鱼座',
    matchScore: 95,
    tags: ['细腻', '慢热', '独立'],
    hobbies: ['阅读', '手作', '宠物'],
    note: '把每天的小情绪，折成纸星星收进手账里。',
    tone: 'mint',
  },
] as const;
