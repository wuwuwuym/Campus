-- 觅特meet SQLite 结构（与 apps/api/prisma/schema.prisma 严格一致）
-- 由 scripts/db-deploy.mjs 与测试 helper 通过 node:sqlite 执行；全部语句幂等（IF NOT EXISTS）。
-- 时间字段为 UTC 存储（Prisma DateTime -> DATETIME），默认值 CURRENT_TIMESTAMP 仅作兜底；
-- 业务写入均显式提供 createdAt，避免混合时间格式。

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS "School" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "School_code_key" ON "School"("code");
CREATE UNIQUE INDEX IF NOT EXISTS "School_name_key" ON "School"("name");

CREATE TABLE IF NOT EXISTS "StudentWhitelist" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "schoolId" INTEGER NOT NULL,
  "studentNo" TEXT NOT NULL,
  "note" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudentWhitelist_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "StudentWhitelist_schoolId_studentNo_key" ON "StudentWhitelist"("schoolId", "studentNo");
CREATE INDEX IF NOT EXISTS "StudentWhitelist_schoolId_idx" ON "StudentWhitelist"("schoolId");

CREATE TABLE IF NOT EXISTS "User" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "schoolId" INTEGER NOT NULL,
  "studentNo" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "onboardingCompleted" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "User_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "User_schoolId_studentNo_key" ON "User"("schoolId", "studentNo");
CREATE INDEX IF NOT EXISTS "User_status_idx" ON "User"("status");

CREATE TABLE IF NOT EXISTS "Profile" (
  "userId" INTEGER NOT NULL PRIMARY KEY,
  "nickname" TEXT NOT NULL,
  "avatarUrl" TEXT,
  "gender" TEXT NOT NULL,
  "birthDate" TEXT NOT NULL,
  "zodiac" TEXT NOT NULL,
  "mbti" TEXT NOT NULL,
  "personalityTagsJson" TEXT NOT NULL,
  "hobbiesJson" TEXT NOT NULL,
  "bio" TEXT NOT NULL DEFAULT '',
  "major" TEXT,
  "grade" TEXT,
  "preferredGender" TEXT NOT NULL,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "Profile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Admin" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "username" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "Admin_username_key" ON "Admin"("username");

CREATE TABLE IF NOT EXISTS "Follow" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "followerId" INTEGER NOT NULL,
  "followingId" INTEGER NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Follow_followerId_fkey" FOREIGN KEY ("followerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Follow_followingId_fkey" FOREIGN KEY ("followingId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Follow_followerId_followingId_key" ON "Follow"("followerId", "followingId");
CREATE INDEX IF NOT EXISTS "Follow_followingId_idx" ON "Follow"("followingId");

CREATE TABLE IF NOT EXISTS "MatchDraw" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "userId" INTEGER NOT NULL,
  "targetId" INTEGER NOT NULL,
  "criteriaJson" TEXT NOT NULL,
  "breakdownJson" TEXT NOT NULL,
  "compatibility" INTEGER NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MatchDraw_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MatchDraw_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "MatchDraw_userId_createdAt_idx" ON "MatchDraw"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "MatchDraw_targetId_idx" ON "MatchDraw"("targetId");

CREATE TABLE IF NOT EXISTS "ChatMessage" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "senderId" INTEGER NOT NULL,
  "receiverId" INTEGER NOT NULL,
  "pairKey" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "text" TEXT,
  "imageUrl" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChatMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ChatMessage_receiverId_fkey" FOREIGN KEY ("receiverId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ChatMessage_pairKey_id_idx" ON "ChatMessage"("pairKey", "id");
CREATE INDEX IF NOT EXISTS "ChatMessage_receiverId_id_idx" ON "ChatMessage"("receiverId", "id");

CREATE TABLE IF NOT EXISTS "ChatReadState" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "userId" INTEGER NOT NULL,
  "peerId" INTEGER NOT NULL,
  "lastReadMessageId" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "ChatReadState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ChatReadState_peerId_fkey" FOREIGN KEY ("peerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "ChatReadState_userId_peerId_key" ON "ChatReadState"("userId", "peerId");

CREATE TABLE IF NOT EXISTS "Checkin" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "pairKey" TEXT NOT NULL,
  "userAId" INTEGER NOT NULL,
  "userBId" INTEGER NOT NULL,
  "date" TEXT NOT NULL,
  "registeredById" INTEGER NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Checkin_userAId_fkey" FOREIGN KEY ("userAId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Checkin_userBId_fkey" FOREIGN KEY ("userBId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Checkin_registeredById_fkey" FOREIGN KEY ("registeredById") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Checkin_pairKey_date_key" ON "Checkin"("pairKey", "date");
CREATE INDEX IF NOT EXISTS "Checkin_userAId_idx" ON "Checkin"("userAId");
CREATE INDEX IF NOT EXISTS "Checkin_userBId_idx" ON "Checkin"("userBId");

CREATE TABLE IF NOT EXISTS "FriendshipAchievement" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "pairKey" TEXT NOT NULL,
  "userAId" INTEGER NOT NULL,
  "userBId" INTEGER NOT NULL,
  "milestone" INTEGER NOT NULL,
  "unlockedAt" DATETIME NOT NULL,
  CONSTRAINT "FriendshipAchievement_userAId_fkey" FOREIGN KEY ("userAId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "FriendshipAchievement_userBId_fkey" FOREIGN KEY ("userBId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "FriendshipAchievement_pairKey_milestone_key" ON "FriendshipAchievement"("pairKey", "milestone");
CREATE INDEX IF NOT EXISTS "FriendshipAchievement_userAId_idx" ON "FriendshipAchievement"("userAId");
CREATE INDEX IF NOT EXISTS "FriendshipAchievement_userBId_idx" ON "FriendshipAchievement"("userBId");

CREATE TABLE IF NOT EXISTS "Post" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "authorId" INTEGER NOT NULL,
  "content" TEXT NOT NULL,
  "repostOfId" INTEGER,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "removedAt" DATETIME,
  "removedByAdminId" INTEGER,
  "removalReason" TEXT,
  CONSTRAINT "Post_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Post_repostOfId_fkey" FOREIGN KEY ("repostOfId") REFERENCES "Post" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Post_removedByAdminId_fkey" FOREIGN KEY ("removedByAdminId") REFERENCES "Admin" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "Post_status_createdAt_idx" ON "Post"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "Post_authorId_createdAt_idx" ON "Post"("authorId", "createdAt");
CREATE INDEX IF NOT EXISTS "Post_repostOfId_idx" ON "Post"("repostOfId");

CREATE TABLE IF NOT EXISTS "PostMedia" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "postId" INTEGER NOT NULL,
  "type" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PostMedia_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "PostMedia_postId_sortOrder_idx" ON "PostMedia"("postId", "sortOrder");

CREATE TABLE IF NOT EXISTS "PostLike" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "postId" INTEGER NOT NULL,
  "userId" INTEGER NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PostLike_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PostLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "PostLike_postId_userId_key" ON "PostLike"("postId", "userId");
CREATE INDEX IF NOT EXISTS "PostLike_userId_idx" ON "PostLike"("userId");

CREATE TABLE IF NOT EXISTS "Comment" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "postId" INTEGER NOT NULL,
  "authorId" INTEGER NOT NULL,
  "content" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "removedAt" DATETIME,
  "removedByAdminId" INTEGER,
  CONSTRAINT "Comment_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Comment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Comment_removedByAdminId_fkey" FOREIGN KEY ("removedByAdminId") REFERENCES "Admin" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "Comment_postId_status_createdAt_idx" ON "Comment"("postId", "status", "createdAt");

CREATE TABLE IF NOT EXISTS "Report" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "reporterId" INTEGER NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "detail" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "action" TEXT,
  "resolutionNote" TEXT,
  "handledByAdminId" INTEGER,
  "handledAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Report_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Report_handledByAdminId_fkey" FOREIGN KEY ("handledByAdminId") REFERENCES "Admin" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Report_reporterId_targetType_targetId_key" ON "Report"("reporterId", "targetType", "targetId");
CREATE INDEX IF NOT EXISTS "Report_status_createdAt_idx" ON "Report"("status", "createdAt");

CREATE TABLE IF NOT EXISTS "Notification" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "userId" INTEGER NOT NULL,
  "type" TEXT NOT NULL,
  "actorId" INTEGER,
  "postId" INTEGER,
  "commentId" INTEGER,
  "message" TEXT,
  "readAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "Notification_userId_readAt_createdAt_idx" ON "Notification"("userId", "readAt", "createdAt");
CREATE INDEX IF NOT EXISTS "Notification_actorId_idx" ON "Notification"("actorId");
