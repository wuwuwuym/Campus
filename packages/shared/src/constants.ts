export const MBTI_TYPES = [
  'INTJ', 'INTP', 'ENTJ', 'ENTP', 'INFJ', 'INFP', 'ENFJ', 'ENFP',
  'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ', 'ISTP', 'ISFP', 'ESTP', 'ESFP',
] as const;
export type MbtiType = (typeof MBTI_TYPES)[number];

export const ZODIAC_SIGNS = [
  'ARIES', 'TAURUS', 'GEMINI', 'CANCER', 'LEO', 'VIRGO',
  'LIBRA', 'SCORPIO', 'SAGITTARIUS', 'CAPRICORN', 'AQUARIUS', 'PISCES',
] as const;
export type ZodiacSign = (typeof ZODIAC_SIGNS)[number];

export const ZODIAC_LABELS: Record<ZodiacSign, string> = {
  ARIES: '白羊座',
  TAURUS: '金牛座',
  GEMINI: '双子座',
  CANCER: '巨蟹座',
  LEO: '狮子座',
  VIRGO: '处女座',
  LIBRA: '天秤座',
  SCORPIO: '天蝎座',
  SAGITTARIUS: '射手座',
  CAPRICORN: '摩羯座',
  AQUARIUS: '水瓶座',
  PISCES: '双鱼座',
};

export type ZodiacElement = 'FIRE' | 'EARTH' | 'AIR' | 'WATER';

export const ZODIAC_SIGN_ELEMENTS: Record<ZodiacSign, ZodiacElement> = {
  ARIES: 'FIRE',
  LEO: 'FIRE',
  SAGITTARIUS: 'FIRE',
  TAURUS: 'EARTH',
  VIRGO: 'EARTH',
  CAPRICORN: 'EARTH',
  GEMINI: 'AIR',
  LIBRA: 'AIR',
  AQUARIUS: 'AIR',
  CANCER: 'WATER',
  SCORPIO: 'WATER',
  PISCES: 'WATER',
};

export const ZODIAC_ELEMENT_LABELS: Record<ZodiacElement, string> = {
  FIRE: '火象',
  EARTH: '土象',
  AIR: '风象',
  WATER: '水象',
};

/** 相生配对元素：火↔风、土↔水（其余不同元素为不相生） */
export const ZODIAC_PAIRED_ELEMENTS: Record<ZodiacElement, ZodiacElement> = {
  FIRE: 'AIR',
  AIR: 'FIRE',
  EARTH: 'WATER',
  WATER: 'EARTH',
};

export const PERSONALITY_TAGS = [
  '慢热', '外向', '理性', '感性', '计划控', '随性', '直球', '细腻',
  '安静', '热情', '好奇', '松弛', '认真', '幽默', '独立', '体贴',
] as const;
export type PersonalityTag = (typeof PERSONALITY_TAGS)[number];

export const PERSONALITY_COMPLEMENTS: ReadonlyArray<readonly [PersonalityTag, PersonalityTag]> = [
  ['慢热', '外向'],
  ['理性', '感性'],
  ['计划控', '随性'],
  ['直球', '细腻'],
  ['安静', '热情'],
  ['独立', '体贴'],
];

export const HOBBIES = [
  '音乐', '电影', '阅读', '摄影', '绘画', '手作', '咖啡', '美食',
  '旅行', '露营', '徒步', '跑步', '健身', '篮球', '羽毛球', '乒乓球',
  '滑板', '舞蹈', '唱歌', '游戏', '动漫', '桌游', '编程', '宠物',
  '追星', '志愿', '瑜伽', '骑行',
] as const;
export type Hobby = (typeof HOBBIES)[number];

export const GENDERS = ['MALE', 'FEMALE'] as const;
export type Gender = (typeof GENDERS)[number];
export const GENDER_LABELS: Record<Gender, string> = { MALE: '男', FEMALE: '女' };

export const GENDER_PREFERENCES = ['SAME', 'OPPOSITE', 'ANY'] as const;
export type GenderPreference = (typeof GENDER_PREFERENCES)[number];
export const GENDER_PREFERENCE_LABELS: Record<GenderPreference, string> = {
  SAME: '同性',
  OPPOSITE: '异性',
  ANY: '不限',
};

export const GRADES = ['FRESHMAN', 'SOPHOMORE', 'JUNIOR', 'SENIOR', 'GRADUATE'] as const;
export type Grade = (typeof GRADES)[number];
export const GRADE_LABELS: Record<Grade, string> = {
  FRESHMAN: '大一',
  SOPHOMORE: '大二',
  JUNIOR: '大三',
  SENIOR: '大四',
  GRADUATE: '研究生',
};

export const USER_STATUSES = ['ACTIVE', 'DISABLED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const MATCH_DIMENSIONS = ['mbti', 'zodiac', 'personality', 'hobby'] as const;
export type MatchDimension = (typeof MATCH_DIMENSIONS)[number];
export const MATCH_DIMENSION_LABELS: Record<MatchDimension, string> = {
  mbti: 'MBTI',
  zodiac: '星座',
  personality: '性格',
  hobby: '爱好',
};

export const MATCH_MODES = ['IGNORE', 'PREFER', 'REQUIRE'] as const;
export type MatchMode = (typeof MATCH_MODES)[number];
export const MATCH_MODE_LABELS: Record<MatchMode, string> = {
  IGNORE: '不限',
  PREFER: '优先',
  REQUIRE: '必须',
};

export const MATCH_PRESET_KEYS = ['perfect', 'easy', 'random'] as const;
export type MatchPresetKey = (typeof MATCH_PRESET_KEYS)[number];

export const MATCH_PRESETS = {
  perfect: {
    key: 'perfect',
    label: '完全契合',
    description: '四项都设为必须，只遇见全部达标的同学',
    criteria: { mbti: 'REQUIRE', zodiac: 'REQUIRE', personality: 'REQUIRE', hobby: 'REQUIRE' },
  },
  easy: {
    key: 'easy',
    label: '轻松优先',
    description: '四项都优先考虑，聊得来的人更容易被抽中',
    criteria: { mbti: 'PREFER', zodiac: 'PREFER', personality: 'PREFER', hobby: 'PREFER' },
  },
  random: {
    key: 'random',
    label: '缘分随机',
    description: '不限任何条件，把相遇交给随机',
    criteria: { mbti: 'IGNORE', zodiac: 'IGNORE', personality: 'IGNORE', hobby: 'IGNORE' },
  },
} as const satisfies Record<
  MatchPresetKey,
  {
    key: MatchPresetKey;
    label: string;
    description: string;
    criteria: Record<MatchDimension, MatchMode>;
  }
>;

export const REPORT_TARGET_TYPES = ['POST', 'COMMENT'] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_REASONS = [
  { value: 'SPAM', label: '垃圾广告' },
  { value: 'HARASSMENT', label: '骚扰攻击' },
  { value: 'SEXUAL', label: '色情低俗' },
  { value: 'ILLEGAL', label: '违法违规' },
  { value: 'FAKE', label: '虚假信息' },
  { value: 'OTHER', label: '其他' },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]['value'];
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  SPAM: '垃圾广告',
  HARASSMENT: '骚扰攻击',
  SEXUAL: '色情低俗',
  ILLEGAL: '违法违规',
  FAKE: '虚假信息',
  OTHER: '其他',
};

export const REPORT_STATUSES = ['PENDING', 'RESOLVED'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];
export const REPORT_ACTIONS = ['REMOVE_CONTENT', 'DISMISS'] as const;
export type ReportAction = (typeof REPORT_ACTIONS)[number];

export const NOTIFICATION_TYPES = [
  'FOLLOW',
  'MUTUAL_FOLLOW',
  'LIKE',
  'COMMENT',
  'REPOST',
  'ACHIEVEMENT',
  'REPORT_RESULT',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const ACHIEVEMENT_CARDS = [
  {
    key: 'first-meet',
    threshold: 3,
    title: '同频初遇',
    subtitle: '故事刚刚冒泡',
    description: '和 TA 累计打卡 3 次，第一次同频被认真记下。',
    accent: 'coral',
  },
  {
    key: 'tacit-bubble',
    threshold: 7,
    title: '默契冒泡',
    subtitle: '聊着聊着就懂',
    description: '累计打卡 7 次，默契开始咕嘟咕嘟冒泡。',
    accent: 'mint',
  },
  {
    key: 'heartbeat-bubble',
    threshold: 15,
    title: '心动气泡',
    subtitle: '日常有了期待',
    description: '累计打卡 15 次，每一次分享都冒起心动泡泡。',
    accent: 'butter',
  },
  {
    key: 'together-planet',
    threshold: 30,
    title: '长伴星球',
    subtitle: '搭子变成长久陪伴',
    description: '累计打卡 30 次，你们拥有了一颗共同的小星球。',
    accent: 'lilac',
  },
] as const;
export type AchievementCard = (typeof ACHIEVEMENT_CARDS)[number];
export type AchievementCardKey = AchievementCard['key'];
export type AchievementAccent = AchievementCard['accent'];

export const POST_MEDIA_TYPES = ['IMAGE', 'VIDEO'] as const;
export type PostMediaType = (typeof POST_MEDIA_TYPES)[number];

export const CHAT_MESSAGE_TYPES = ['TEXT', 'IMAGE'] as const;
export type ChatMessageType = (typeof CHAT_MESSAGE_TYPES)[number];

export const UPLOAD_PURPOSES = ['avatar', 'post-image', 'post-video', 'chat-image'] as const;
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

export const DEFAULT_TIMEZONE = 'Asia/Shanghai';

export const REQUIRE_THRESHOLDS: Record<MatchDimension, number> = {
  mbti: 75,
  zodiac: 85,
  personality: 60,
  hobby: 60,
};

export const OVERALL_WEIGHTS: Record<MatchDimension, number> = {
  mbti: 0.30,
  zodiac: 0.15,
  personality: 0.25,
  hobby: 0.30,
};

export const LIMITS = {
  nicknameMin: 2,
  nicknameMax: 12,
  bioMax: 160,
  majorMax: 20,
  personalityTagsMin: 2,
  personalityTagsMax: 6,
  hobbiesMin: 3,
  hobbiesMax: 8,
  postContentMax: 1000,
  repostContentMax: 300,
  commentMax: 300,
  chatTextMax: 500,
  whitelistNoteMax: 50,
  reportDetailMax: 200,
  resolutionNoteMax: 200,
  postImagesMax: 9,
  postVideosMax: 1,
  videoMaxDurationSeconds: 60,
  matchExcludeRecentCount: 5,
  matchHistoryDefault: 10,
  matchHistoryMax: 20,
  feedDefaultLimit: 10,
  feedMaxLimit: 20,
  commentsDefaultLimit: 20,
  commentsMaxLimit: 50,
  notificationsDefaultLimit: 20,
  notificationsMaxLimit: 50,
  chatMessagesDefaultLimit: 30,
  chatMessagesMaxLimit: 50,
  adminPageSizeDefault: 20,
  adminPageSizeMax: 100,
  csvMaxDataRows: 1000,
  passwordMin: 8,
  passwordMax: 72,
  studentNoMin: 4,
  studentNoMax: 20,
  schoolCodeMin: 2,
  schoolCodeMax: 6,
  schoolNameMin: 2,
  schoolNameMax: 20,
  avatarMaxBytes: 2 * 1024 * 1024,
  postImageMaxBytes: 5 * 1024 * 1024,
  chatImageMaxBytes: 5 * 1024 * 1024,
  postVideoMaxBytes: 50 * 1024 * 1024,
} as const;
