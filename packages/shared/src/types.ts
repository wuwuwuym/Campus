import type {
  AchievementAccent,
  AchievementCardKey,
  ChatMessageType,
  Gender,
  GenderPreference,
  Grade,
  Hobby,
  MatchDimension,
  MatchMode,
  MbtiType,
  NotificationType,
  PersonalityTag,
  PostMediaType,
  ReportAction,
  ReportReason,
  ReportStatus,
  ReportTargetType,
  UploadPurpose,
  UserStatus,
  ZodiacSign,
} from './constants';

export interface ApiErrorDetails {
  [key: string]: unknown;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetails;
  };
}

export interface HealthResponse {
  status: 'ok';
}

export interface School {
  id: number;
  code: string;
  name: string;
}

export interface SchoolSummary {
  id: number;
  name: string;
}

export interface RegisterInput {
  schoolId: number;
  studentNo: string;
  password: string;
}

export interface LoginInput {
  schoolId: number;
  studentNo: string;
  password: string;
}

export interface Identity {
  id: number;
  school: School;
  studentNo: string;
  status: UserStatus;
  onboardingCompleted: boolean;
}

export interface AuthResponse {
  user: Identity;
}

export interface UserStats {
  followingCount: number;
  followerCount: number;
  mutualCount: number;
}

export interface Relationship {
  isFollowing: boolean;
  isFollowedBy: boolean;
  isMutual: boolean;
}

export interface PublicRelationship extends Relationship {
  isSelf: boolean;
}

export interface ProfileView {
  nickname: string;
  avatarUrl: string | null;
  gender: Gender;
  birthDate: string;
  zodiac: ZodiacSign;
  mbti: MbtiType;
  personalityTags: PersonalityTag[];
  hobbies: Hobby[];
  bio: string;
  major: string | null;
  grade: Grade | null;
  preferredGender: GenderPreference;
}

export interface ProfileUpdateInput {
  nickname: string;
  avatarUrl?: string | null;
  gender: Gender;
  birthDate: string;
  mbti: MbtiType;
  personalityTags: PersonalityTag[];
  hobbies: Hobby[];
  bio?: string;
  major?: string | null;
  grade?: Grade | null;
  preferredGender: GenderPreference;
}

export interface UpdatePreferencesInput {
  preferredGender: GenderPreference;
}

export interface MeResponse {
  user: Identity;
  profile: ProfileView | null;
  stats: UserStats;
}

export interface PublicProfile {
  id: number;
  nickname: string;
  avatarUrl: string | null;
  school: SchoolSummary;
  gender: Gender;
  zodiac: ZodiacSign;
  mbti: MbtiType;
  personalityTags: PersonalityTag[];
  hobbies: Hobby[];
  bio: string;
  major: string | null;
  grade: Grade | null;
  joinedAt: string;
  stats: UserStats;
  relationship: PublicRelationship;
}

export interface UserSummary {
  id: number;
  nickname: string;
  avatarUrl: string | null;
  school: SchoolSummary;
  mbti: MbtiType;
}

export interface FollowListItem {
  user: PublicProfile;
  since: string;
}

export interface FollowListResponse {
  items: FollowListItem[];
}

export type MatchCriteria = Record<MatchDimension, MatchMode>;

export interface DrawInput {
  criteria: MatchCriteria;
}

export interface CompatibilityProfile {
  mbti: MbtiType;
  zodiac: ZodiacSign;
  personalityTags: string[];
  hobbies: string[];
}

export interface ComplementPair {
  mine: string;
  theirs: string;
}

export interface CompatibilityDimensions {
  mbti: number;
  zodiac: number;
  personality: number;
  hobby: number;
}

export interface CompatibilityHighlights {
  sharedHobbies: string[];
  sharedPersonalityTags: string[];
  complementaryPairs: ComplementPair[];
}

export interface CompatibilityBreakdown {
  total: number;
  dimensions: CompatibilityDimensions;
  highlights: CompatibilityHighlights;
}

export interface MatchDrawView {
  id: number;
  createdAt: string;
  criteria: MatchCriteria;
  compatibility: CompatibilityBreakdown;
  target: PublicProfile;
}

export interface MatchDrawResponse {
  draw: MatchDrawView;
}

export interface MatchHistoryResponse {
  items: MatchDrawView[];
}

export interface NotificationActor {
  id: number;
  nickname: string;
  avatarUrl: string | null;
}

export interface NotificationView {
  id: number;
  type: NotificationType;
  actor: NotificationActor | null;
  postId: number | null;
  commentId: number | null;
  message: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsResponse {
  items: NotificationView[];
  unreadCount: number;
  nextCursor: string | null;
}

export interface UnreadCountResponse {
  unreadCount: number;
}

export interface ConversationLastMessage {
  id: number;
  senderId: number;
  type: ChatMessageType;
  textPreview: string;
  imageUrl: string | null;
  createdAt: string;
}

export interface ConversationView {
  peer: UserSummary;
  mutual: boolean;
  mutualSince: string | null;
  lastMessage: ConversationLastMessage | null;
  unreadCount: number;
  readOnly: boolean;
  lastActivityAt: string;
}

export interface ConversationsResponse {
  items: ConversationView[];
  totalUnread: number;
}

export interface MessageView {
  id: number;
  senderId: number;
  receiverId: number;
  type: ChatMessageType;
  text: string | null;
  imageUrl: string | null;
  createdAt: string;
}

export interface MessageHistoryResponse {
  peer: UserSummary;
  mutual: boolean;
  readOnly: boolean;
  messages: MessageView[];
  hasMore: boolean;
  nextBefore: number | null;
}

export type SendMessageInput =
  | { type: 'TEXT'; text: string }
  | { type: 'IMAGE'; imageUrl: string };

export interface SendMessageResponse {
  message: MessageView;
}

export interface MilestoneProgress {
  milestone: number;
  title: string;
  remaining: number;
}

export interface CheckinToday {
  bothMessagedToday: boolean;
  checkedInToday: boolean;
  checkedInBy: number | null;
}

export interface CheckinPairView extends CheckinToday {
  mutual: boolean;
  totalCheckins: number;
  nextMilestone: MilestoneProgress | null;
  unlockedMilestones: number[];
}

export interface CheckinFriendView {
  user: PublicProfile;
  mutualSince: string;
  today: CheckinToday;
  totalCheckins: number;
  nextMilestone: MilestoneProgress | null;
  unlockedMilestones: number[];
}

export interface CheckinFriendsResponse {
  items: CheckinFriendView[];
}

export interface AchievementPartner {
  id: number;
  nickname: string;
  avatarUrl: string | null;
  pairKey: string;
  unlockedAt: string;
}

export interface AchievementCardView {
  key: AchievementCardKey;
  threshold: number;
  title: string;
  subtitle: string;
  description: string;
  accent: AchievementAccent;
  unlocked: boolean;
  unlockedAt: string | null;
  partners: AchievementPartner[];
}

export interface AchievementsResponse {
  cards: AchievementCardView[];
}

export interface CheckinPostResponse {
  alreadyCheckedIn: boolean;
  totalCheckins: number;
  newlyUnlocked: AchievementCardView[];
  pair: CheckinPairView;
}

export interface PostMediaInput {
  type: PostMediaType;
  url: string;
}

export interface PostMediaView {
  type: PostMediaType;
  url: string;
}

export interface QuotedPostView {
  id: number;
  author: UserSummary;
  content: string;
  media: PostMediaView[];
  createdAt: string;
}

export interface PostView {
  id: number;
  author: UserSummary;
  content: string;
  media: PostMediaView[];
  quoted: QuotedPostView | null;
  quotedUnavailable: boolean;
  repostOfId: number | null;
  createdAt: string;
  likeCount: number;
  commentCount: number;
  repostCount: number;
  likedByMe: boolean;
  followedByMe: boolean;
  isOwn: boolean;
}

export interface PostListResponse {
  items: PostView[];
  nextCursor: string | null;
}

export interface CreatePostInput {
  content?: string;
  media?: PostMediaInput[];
}

export interface RepostInput {
  content?: string;
}

export interface CommentView {
  id: number;
  author: UserSummary;
  content: string;
  createdAt: string;
  isOwn: boolean;
  canDelete: boolean;
}

export interface CommentsResponse {
  items: CommentView[];
  total: number;
  nextCursor: string | null;
}

export interface CreateCommentInput {
  content: string;
}

export interface LikeResponse {
  liked: boolean;
  likeCount: number;
}

export interface DeleteResponse {
  removed: true;
}

export interface ReportInput {
  targetType: ReportTargetType;
  targetId: number;
  reason: ReportReason;
  detail?: string;
}

export interface ReportResponse {
  id: number;
}

export interface UploadResult {
  url: string;
  purpose: UploadPurpose;
  type: 'IMAGE' | 'VIDEO';
  size: number;
}

export interface AdminIdentity {
  id: number;
  username: string;
}

export interface AdminAuthResponse {
  admin: AdminIdentity;
}

export interface AdminLoginInput {
  username: string;
  password: string;
}

export interface AdminStats {
  users: { total: number; active: number; disabled: number; onboarded: number };
  schools: number;
  whitelist: { total: number; used: number; unused: number };
  posts: { total: number; active: number; removed: number };
  comments: { total: number; active: number; removed: number };
  reports: { pending: number; resolved: number };
  matches: number;
  checkins: number;
  achievements: number;
}

export interface AdminSchool {
  id: number;
  code: string;
  name: string;
  whitelistCount: number;
  usedCount: number;
  createdAt?: string;
}

export interface AdminSchoolCreateInput {
  code: string;
  name: string;
}

export interface AdminWhitelistItem {
  id: number;
  school: School;
  studentNo: string;
  note: string | null;
  used: boolean;
  usedBy: { id: number; nickname: string | null } | null;
  createdAt: string;
}

export interface AdminWhitelistCreateInput {
  schoolId: number;
  studentNo: string;
  note?: string;
}

export interface AdminWhitelistImportInput {
  csv: string;
}

export interface AdminWhitelistImportError {
  line: number;
  studentNo?: string;
  message: string;
}

export interface AdminWhitelistImportResult {
  imported: number;
  skipped: number;
  errors: AdminWhitelistImportError[];
  totalDataRows: number;
}

export interface AdminUserItem {
  id: number;
  nickname: string | null;
  avatarUrl: string | null;
  school: School;
  studentNo: string;
  gender: Gender | null;
  mbti: MbtiType | null;
  status: UserStatus;
  onboardingCompleted: boolean;
  createdAt: string;
}

export interface AdminUserStatusUpdateInput {
  status: UserStatus;
}

export interface AdminReportTargetSnapshot {
  kind: ReportTargetType;
  id: number;
  postId: number;
  content: string;
  author: { id: number; nickname: string | null } | null;
  status: 'ACTIVE' | 'REMOVED';
  postStatus: 'ACTIVE' | 'REMOVED' | null;
  mediaCount: number;
}

export interface AdminReportItem {
  id: number;
  reporter: { id: number; nickname: string | null };
  targetType: ReportTargetType;
  targetId: number;
  reason: ReportReason;
  detail: string | null;
  status: ReportStatus;
  action: ReportAction | null;
  resolutionNote: string | null;
  handledByAdminId: number | null;
  handledAt: string | null;
  createdAt: string;
  target: AdminReportTargetSnapshot | null;
}

export interface AdminReportResolveInput {
  action: ReportAction;
  note?: string;
}

export interface AdminPaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type AdminWhitelistListResponse = AdminPaginatedResponse<AdminWhitelistItem>;
export type AdminUserListResponse = AdminPaginatedResponse<AdminUserItem>;
export type AdminReportListResponse = AdminPaginatedResponse<AdminReportItem>;
