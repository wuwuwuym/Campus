# 觅特meet 数据模型文档（Database）

> 实现位置：\`apps/api/prisma/schema.prisma\`（Prisma 模型）与 \`apps/api/prisma/schema.sql\`（SQLite 建表 DDL）。
> 设计依据：\`docs/superpowers/specs/2026-12-25-meet-campus-friend-platform-design.md\` 第 5、6、9 节。
> 运行数据库文件：\`data/meet.db\`（git 忽略）；上传文件在 \`data/uploads/{purpose}/\`。

## 1. 存储与工具链

| 项 | 约定 |
| --- | --- |
| 引擎 | SQLite（单文件 \`data/meet.db\`）；Prisma 6.19.3 + Node-API 查询引擎 |
| 结构来源 | \`schema.prisma\` 是模型定义源；\`schema.sql\` 是等价的 \`CREATE TABLE / INDEX IF NOT EXISTS\` DDL，供 \`scripts/db-deploy.mjs\` 与测试 helper 用 Node 内置 \`node:sqlite\` 直接执行 |
| 迁移 | **不使用 Prisma Migrate / schema-engine**（当前沙箱禁止子进程引擎）：无 \`migrations/\` 目录。初始化 = 执行 \`schema.sql\`（幂等）；重置 = 删除库文件后重新执行并 seed |
| Prisma 用法 | 仅 \`pnpm --filter @meet/api prisma:generate\`（生成 client 到根 \`node_modules\`）与运行时查询；\`PrismaService\` 通过 \`datasourceUrl\` 使用 \`DATABASE_URL\` 解析出的绝对路径 |
| 命名 | 表名 = Prisma model 名；列名 = 字段名；索引 / 唯一索引名遵循 Prisma 约定（\`Model_field_idx\` / \`Model_field_key\`） |
| 外键 | DDL 中 \`PRAGMA foreign_keys = ON\`；所有关系外键在 Prisma 与 DDL 中一致声明（见各表 \`ON DELETE\` / \`ON UPDATE\`）；\`Notification.actorId/postId/commentId\` 与 \`Report.targetId\` 为弱关联（不设外键） |
| 字符集 | UTF-8；文件名 / 文本统一 LF |
| 自增 | \`INTEGER PRIMARY KEY AUTOINCREMENT\`（对应 Prisma \`@id @default(autoincrement())\`）；重置业务表不清空 \`sqlite_sequence\`，ID 持续递增（Prisma 与 DDL 行为一致） |

> **保持同步**：修改模型时必须同时改 \`schema.prisma\` 与 \`schema.sql\`（表名、列名、类型、可空、默认值、唯一约束、索引、外键、级联动作），然后重新 \`prisma generate\` 并跑测试；\`schema.sql\` 全部语句幂等（\`IF NOT EXISTS\`），可在已有库上重复执行。

### 1.1 类型映射与默认值

| Prisma | SQLite DDL | 说明 |
| --- | --- | --- |
| \`Int\` | \`INTEGER\` | 主键 / 外键 / 计数 / 枚举序号 |
| \`String\` | \`TEXT\` | 枚举以受控字符串存储（服务端用 shared 常量与 DTO 校验） |
| \`Boolean\` | \`BOOLEAN\`（SQLite 存 0/1） | 如 \`onboardingCompleted\` |
| \`DateTime\` | \`DATETIME\` | **Prisma 实际以整数毫秒（Unix ms）写入**（如 \`1798192800123\`），不是文本时间；读取由 Prisma 转 \`Date\`。因此游标比较（\`createdAt < ?\` / \`=\`）、排序、范围查询（今日消息）均稳定；不要用原始 SQL 写入文本时间 |
| \`@default(now())\` | \`DEFAULT CURRENT_TIMESTAMP\` | Prisma 客户端在 create 时自动填入当前时间（不依赖 DB 默认）；DDL 默认仅兜底原始 SQL |
| \`@updatedAt\` | 无默认、\`NOT NULL\` | Prisma 在 create / update 时自动写入 |
| \`@default("ACTIVE")\` / \`@default(false)\` / \`@default(0)\` | \`DEFAULT 'ACTIVE'\` / \`DEFAULT false\` / \`DEFAULT 0\` | 与 Prisma 一致 |
| 可空字段 | 无 \`NOT NULL\` | 如 \`avatarUrl\`、\`repostOfId\`、\`readAt\` |
| 标签数组 | \`TEXT\`（JSON 字符串） | \`Profile.personalityTagsJson\`、\`Profile.hobbiesJson\`；API 层序列化为数组，按 shared 常量校验 |
| 快照 JSON | \`TEXT\` | \`MatchDraw.criteriaJson\`（四项条件）、\`MatchDraw.breakdownJson\`（完整 \`CompatibilityBreakdown\`：\`{ total, dimensions, highlights }\`） |

- 业务写入的 \`createdAt\` 等均显式传值（来自注入时钟 \`CLOCK\`，或 Prisma \`@default(now())\`）；测试可控制时钟验证跨日边界。
- \`updatedAt\` 由 Prisma \`@updatedAt\` 维护（User / Profile / ChatReadState）。

### 1.2 通用业务键

| 键 | 规则 |
| --- | --- |
| \`pairKey\` | \`"较小用户ID:较大用户ID"\`（如 \`"3:9"\`）；ChatMessage / ChatReadState 外的 Checkin、FriendshipAchievement 均存；用于一对用户聚合。ChatReadState 用 \`(userId, peerId)\` 直接定位 |
| \`date\`（打卡） | \`YYYY-MM-DD\`，按 \`APP_TIMEZONE\`（默认 Asia/Shanghai）由服务端时钟计算 |
| \`dateKey\` | 与消息 \`createdAt\`（UTC）比较时转为该时区当天 \`[start, end)\` UTC 区间；23:59 与 00:01 归属不同日 |
| 用户对 A/B | \`Checkin\` / \`FriendshipAchievement\` 约定 \`userAId < userBId\`（写入时取 min/max） |
| 学号 | 去空白、转大写；唯一键为 \`(schoolId, studentNo)\` |
| \`pairKey\` 与 ChatReadState | 未读数 = \`senderId=对端 AND receiverId=我 AND id > 我的 lastReadMessageId\` 的消息数；\`lastReadMessageId\` 只增不减 |

## 2. 表结构

以下每表列出：列（类型、可空、默认）、主键 / 唯一 / 索引、外键与级联、说明。所有表在 \`schema.sql\` 中均为 \`CREATE TABLE IF NOT EXISTS\`。

### 2.1 School（学校）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键 |
| code | TEXT | 否 | — | 学校编码（2–6 位大写字母数字），唯一 |
| name | TEXT | 否 | — | 学校名称（2–20 字符），唯一 |
| createdAt | DATETIME | 否 | CURRENT_TIMESTAMP | 创建时间 |

- 唯一索引：\`School_code_key(code)\`、\`School_name_key(name)\`。
- 预置 4 所虚构学校由 seed 写入；管理端可新增，不提供删除 / 改名。
- 反向关系：\`StudentWhitelist[]\`、\`User[]\`。\`User.schoolId\` 为 \`ON DELETE RESTRICT\`（有用户时不可物理删学校）；\`StudentWhitelist.schoolId\` 为 \`ON DELETE CASCADE\`。

### 2.2 StudentWhitelist（学号白名单）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键 |
| schoolId | INTEGER | 否 | — | 学校；FK → School.id（CASCADE） |
| studentNo | TEXT | 否 | — | 学号（大写，4–20 位字母数字） |
| note | TEXT | 是 | — | 备注（≤50 码点） |
| createdAt | DATETIME | 否 | CURRENT_TIMESTAMP | 创建时间 |

- 唯一：\`StudentWhitelist_schoolId_studentNo_key(schoolId, studentNo)\`；索引：\`StudentWhitelist_schoolId_idx(schoolId)\`。
- 「已使用」不落库：由是否存在同 \`(schoolId, studentNo)\` 的 \`User\` 派生；已使用的白名单不可删除（409 \`WHITELIST_IN_USE\`）。

### 2.3 User（用户登录身份与状态）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键 |
| schoolId | INTEGER | 否 | — | 学校；FK → School.id（**RESTRICT**） |
| studentNo | TEXT | 否 | — | 学号（大写） |
| passwordHash | TEXT | 否 | — | bcryptjs 哈希（cost 10）；绝不返回 |
| status | TEXT | 否 | \`'ACTIVE'\` | \`ACTIVE\` / \`DISABLED\`；禁用立即生效（每次鉴权查库），不物理删除 |
| onboardingCompleted | BOOLEAN | 否 | false | 首次提交资料后置 true；之后不回退 |
| createdAt | DATETIME | 否 | CURRENT_TIMESTAMP | 注册时间（\`joinedAt\`） |
| updatedAt | DATETIME | 否 | — | 更新时间（@updatedAt） |

- 唯一：\`User_schoolId_studentNo_key(schoolId, studentNo)\`；索引：\`User_status_idx(status)\`。
- 反向关系：profile、followsMade / followsReceived、matchDraws / matchDrawsTargeted、messagesSent / messagesReceived、readStates / readStatesAsPeer、checkinsAsA / checkinsAsB / checkinsRegistered、achievementsAsA / achievementsAsB、posts、postLikes、comments、reports、notifications。
- 禁用用户：不删除关注 / 内容 / 点赞 / 聊天 / 打卡；仅通过各查询的 \`status='ACTIVE'\` 与资料完善条件隐藏；启用后恢复。学号 / 生日 / 偏好等不进入公开资料。

### 2.4 Profile（资料，与 User 1:1）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| userId | INTEGER | 否 | — | 主键，同时 FK → User.id（CASCADE） |
| nickname | TEXT | 否 | — | 昵称（2–12 码点；敏感词校验） |
| avatarUrl | TEXT | 是 | — | \`/uploads/avatar/{file}\` 或 null |
| gender | TEXT | 否 | — | \`MALE\` / \`FEMALE\` |
| birthDate | TEXT | 否 | — | \`YYYY-MM-DD\`（私有，不公开） |
| zodiac | TEXT | 否 | — | 12 星座枚举；服务端由 birthDate 计算并保存 |
| mbti | TEXT | 否 | — | 16 型枚举 |
| personalityTagsJson | TEXT | 否 | — | JSON 数组（2–6 个 16 标签，不重复） |
| hobbiesJson | TEXT | 否 | — | JSON 数组（3–8 个 28 爱好，不重复） |
| bio | TEXT | 否 | \`''\` | 简介（≤160 码点；敏感词校验） |
| major | TEXT | 是 | — | 院系（≤20 码点；敏感词校验） |
| grade | TEXT | 是 | — | \`FRESHMAN\` / \`SOPHOMORE\` / \`JUNIOR\` / \`SENIOR\` / \`GRADUATE\` |
| preferredGender | TEXT | 否 | — | \`SAME\` / \`OPPOSITE\` / \`ANY\`（私有；双向硬过滤） |
| updatedAt | DATETIME | 否 | — | 更新时间（@updatedAt） |

- 无额外索引（主键即 userId）。未完善用户可无 Profile；存在 Profile 是公开可见 / 匹配 / 关注 / 聊天的必要条件之一。

### 2.5 Admin（管理员）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键 |
| username | TEXT | 否 | — | 唯一 |
| passwordHash | TEXT | 否 | — | bcryptjs 哈希 |
| createdAt | DATETIME | 否 | CURRENT_TIMESTAMP | 创建时间 |

- 唯一：\`Admin_username_key(username)\`。第一版仅由种子创建一个管理员；不提供后台增删改管理员。无禁用态。
- 反向关系：postsRemoved、commentsRemoved、reportsHandled（均为 \`ON DELETE SET NULL\`）。

### 2.6 Follow（关注关系）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键 |
| followerId | INTEGER | 否 | — | 关注者；FK → User.id（CASCADE） |
| followingId | INTEGER | 否 | — | 被关注者；FK → User.id（CASCADE） |
| createdAt | DATETIME | 否 | CURRENT_TIMESTAMP | 关注时间 |

- 唯一：\`Follow_followerId_followingId_key(followerId, followingId)\`；索引：\`Follow_followingId_idx(followingId)\`。
- 互关 = 两条反向记录同时存在；\`mutualSince\` 取两条 \`createdAt\` 较晚者（实时计算，不落库）。
- 取关物理删除自己的一条；关注 / 取关幂等。

### 2.7 MatchDraw（扭蛋记录）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键 |
| userId | INTEGER | 否 | — | 抽取者；FK → User.id（CASCADE） |
| targetId | INTEGER | 否 | — | 被抽中者；FK → User.id（CASCADE） |
| criteriaJson | TEXT | 否 | — | 本次条件快照 \`{"mbti","zodiac","personality","hobby"}\` |
| breakdownJson | TEXT | 否 | — | 兼容度快照 \`{ total, dimensions: { mbti, zodiac, personality, hobby }, highlights: { sharedHobbies, sharedPersonalityTags, complementaryPairs } }\` |
| compatibility | INTEGER | 否 | — | 同频指数（0–100，= breakdown.total） |
| createdAt | DATETIME | 否 | CURRENT_TIMESTAMP | 抽取时间 |

- 索引：\`MatchDraw_userId_createdAt_idx(userId, createdAt)\`、\`MatchDraw_targetId_idx(targetId)\`。
- 历史读取：按 createdAt、id 倒序；目标需当前 ACTIVE + 已完善 + 有 Profile，否则过滤；\`target\` / 关系实时，\`criteria\` / \`compatibility\` 为快照。软排除取最近 5 条（createdAt、id 倒序）的 targetId 去重。
- 无候选（422）不写入。

### 2.8 ChatMessage（私聊消息）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键；消息排序 / 未读比较 / 分页游标均用 id |
| senderId | INTEGER | 否 | — | 发送者；FK → User.id（CASCADE） |
| receiverId | INTEGER | 否 | — | 接收者；FK → User.id（CASCADE） |
| pairKey | TEXT | 否 | — | \`min:max\` 用户对键 |
| type | TEXT | 否 | — | \`TEXT\` / \`IMAGE\` |
| text | TEXT | 是 | — | TEXT 消息内容（trim 后 1–500 码点）；IMAGE 为 null |
| imageUrl | TEXT | 是 | — | IMAGE 消息的 \`/uploads/chat-image/…\`；TEXT 为 null |
| createdAt | DATETIME | 否 | CURRENT_TIMESTAMP | 发送时间（注入时钟） |

- 索引：\`ChatMessage_pairKey_id_idx(pairKey, id)\`、\`ChatMessage_receiverId_id_idx(receiverId, id)\`。
- 不设 Conversation 表：会话按 \`pairKey\` 聚合；消息只允许在互关时新增；不物理删除、不编辑。
- 今日发言判定：\`pairKey + createdAt ∈ [当日 UTC 区间)\` 且 \`senderId=我\` / \`senderId=对端\` 各有 ≥1 条（TEXT 或 IMAGE）。

### 2.9 ChatReadState（已读状态）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键 |
| userId | INTEGER | 否 | — | 已读者；FK → User.id（CASCADE） |
| peerId | INTEGER | 否 | — | 对端；FK → User.id（CASCADE） |
| lastReadMessageId | INTEGER | 否 | 0 | 已读到的最大消息 id（只增不减） |
| updatedAt | DATETIME | 否 | — | 更新时间（@updatedAt） |

- 唯一：\`ChatReadState_userId_peerId_key(userId, peerId)\`。
- 未读数 = 对端发给我的消息中 \`id > lastReadMessageId\` 的数量（仅统计当前可访问会话：互关可用好友 + 有历史的可用用户）。
- 标记已读取当前 pairKey 最大消息 id；空会话写 0；并发唯一冲突后重查更新。

### 2.10 Checkin（每日打卡记录）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键 |
| pairKey | TEXT | 否 | — | 用户对键 |
| userAId | INTEGER | 否 | — | 较小 id 用户；FK → User.id（CASCADE） |
| userBId | INTEGER | 否 | — | 较大 id 用户；FK → User.id（CASCADE） |
| date | TEXT | 否 | — | \`YYYY-MM-DD\`（APP_TIMEZONE 当天） |
| registeredById | INTEGER | 否 | — | 登记人；FK → User.id（CASCADE） |
| createdAt | DATETIME | 否 | CURRENT_TIMESTAMP | 登记时间 |

- 唯一：\`Checkin_pairKey_date_key(pairKey, date)\`（每对好友每天最多 1 条）；索引：\`Checkin_userAId_idx\`、\`Checkin_userBId_idx\`。
- 累计次数 = 该 pairKey 的 Checkin 行数（含今日）；不要求连续，漏打卡不清零；取消关注 / 重新互关不删除历史。

### 2.11 FriendshipAchievement（共享成就记录）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键 |
| pairKey | TEXT | 否 | — | 用户对键 |
| userAId | INTEGER | 否 | — | 较小 id 用户；FK → User.id（CASCADE） |
| userBId | INTEGER | 否 | — | 较大 id 用户；FK → User.id（CASCADE） |
| milestone | INTEGER | 否 | — | 3 / 7 / 15 / 30 |
| unlockedAt | DATETIME | 否 | — | 解锁时间（登记时钟） |

- 唯一：\`FriendshipAchievement_pairKey_milestone_key(pairKey, milestone)\`；索引：\`FriendshipAchievement_userAId_idx\`、\`FriendshipAchievement_userBId_idx\`。
- 双方共享（同一行）；同一用户与不同搭子可分别解锁同一里程碑；成就写入后不删除（取关 / 重新互关保留）。
- 成就墙：按 4 张固定卡（shared \`ACHIEVEMENT_CARDS\`）聚合该用户参与的 pair；\`unlockedAt\` 取最早；\`partners\` 为对端、按 \`unlockedAt\` 升序（并列按 pairKey 升序）。

### 2.12 Post（动态，含引用转发）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键 |
| authorId | INTEGER | 否 | — | 作者；FK → User.id（CASCADE） |
| content | TEXT | 否 | — | 原创正文（trim 后 0–1000 码点）或引用转发语（0–300 码点）；可为空串（纯媒体 / 空转发语） |
| repostOfId | INTEGER | 是 | — | 引用的原创 id；自关联 FK → Post.id（**SET NULL**）；仅指向 \`repostOfId IS NULL\` 的原创 |
| status | TEXT | 否 | \`'ACTIVE'\` | \`ACTIVE\` / \`REMOVED\`（软删除 / 下架） |
| createdAt | DATETIME | 否 | CURRENT_TIMESTAMP | 发布时间 |
| removedAt | DATETIME | 是 | — | 删除 / 下架时间 |
| removedByAdminId | INTEGER | 是 | — | 管理员下架时的管理员；FK → Admin.id（SET NULL） |
| removalReason | TEXT | 是 | — | 管理员下架原因（处理备注或固定文案） |

- 索引：\`Post_status_createdAt_idx(status, createdAt)\`、\`Post_authorId_createdAt_idx(authorId, createdAt)\`、\`Post_repostOfId_idx(repostOfId)\`。
- 可见性：\`status='ACTIVE'\` 且作者 ACTIVE + 已完善 + 有 Profile；feed 的 school 范围再按作者 \`schoolId\` 过滤。
- 删除（作者）或下架（管理员）置 \`REMOVED\`；引用转发保留并在读取时判 \`quotedUnavailable\`（原动态非 ACTIVE 或原作者不可用）；不重置 \`repostOfId\`（保留关联用于占位判断）。
- 计数实时推导，不冗余存储（见第 4 节）。

### 2.13 PostMedia（动态媒体）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键 |
| postId | INTEGER | 否 | — | FK → Post.id（CASCADE） |
| type | TEXT | 否 | — | \`IMAGE\` / \`VIDEO\` |
| url | TEXT | 否 | — | \`/uploads/post-image/…\` 或 \`/uploads/post-video/…\`（文件须存在） |
| sortOrder | INTEGER | 否 | — | 从 0 开始的展示顺序 |
| createdAt | DATETIME | 否 | CURRENT_TIMESTAMP | 创建时间 |

- 索引：\`PostMedia_postId_sortOrder_idx(postId, sortOrder)\`。
- 原创媒体规则：0 个；1–9 个 IMAGE；或恰好 1 个 VIDEO；不可混用；引用转发不带媒体（服务层校验，数据库不强制）。读取按 \`sortOrder ASC, id ASC\`。

### 2.14 PostLike（点赞）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键 |
| postId | INTEGER | 否 | — | FK → Post.id（CASCADE） |
| userId | INTEGER | 否 | — | 点赞用户；FK → User.id（CASCADE） |
| createdAt | DATETIME | 否 | CURRENT_TIMESTAMP | 点赞时间 |

- 唯一：\`PostLike_postId_userId_key(postId, userId)\`；索引：\`PostLike_userId_idx(userId)\`。
- 取消点赞物理删除；点赞 / 取消幂等；计数只统计用户 \`status='ACTIVE'\` 的点赞。

### 2.15 Comment（评论，扁平）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键 |
| postId | INTEGER | 否 | — | FK → Post.id（CASCADE） |
| authorId | INTEGER | 否 | — | 作者；FK → User.id（CASCADE） |
| content | TEXT | 否 | — | trim 后 1–300 码点 |
| status | TEXT | 否 | \`'ACTIVE'\` | \`ACTIVE\` / \`REMOVED\` |
| createdAt | DATETIME | 否 | CURRENT_TIMESTAMP | 评论时间 |
| removedAt | DATETIME | 是 | — | 删除 / 下架时间 |
| removedByAdminId | INTEGER | 是 | — | 管理员下架时的管理员；FK → Admin.id（SET NULL） |

- 索引：\`Comment_postId_status_createdAt_idx(postId, status, createdAt)\`。
- 可见性：\`status='ACTIVE'\` 且作者 ACTIVE + 有 Profile，且所属 Post 可见；动态删除后评论自动不可见（不级联删除数据）。
- 删除权限：评论作者或动态作者（软删除 \`REMOVED\`）；计数只统计可见评论。

### 2.16 Report（举报；多态目标）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键 |
| reporterId | INTEGER | 否 | — | 举报人；FK → User.id（CASCADE） |
| targetType | TEXT | 否 | — | \`POST\` / \`COMMENT\` |
| targetId | INTEGER | 否 | — | 目标 id（多态弱引用，**无外键**；由服务层保证目标存在） |
| reason | TEXT | 否 | — | \`SPAM\` / \`HARASSMENT\` / \`SEXUAL\` / \`ILLEGAL\` / \`FAKE\` / \`OTHER\` |
| detail | TEXT | 是 | — | 补充说明（≤200 码点） |
| status | TEXT | 否 | \`'PENDING'\` | \`PENDING\` / \`RESOLVED\` |
| action | TEXT | 是 | — | \`REMOVE_CONTENT\` / \`DISMISS\`（处理时写入） |
| resolutionNote | TEXT | 是 | — | 处理备注（≤200 码点） |
| handledByAdminId | INTEGER | 是 | — | 处理管理员；FK → Admin.id（SET NULL） |
| handledAt | DATETIME | 是 | — | 处理时间 |
| createdAt | DATETIME | 否 | CURRENT_TIMESTAMP | 举报时间 |

- 唯一：\`Report_reporterId_targetType_targetId_key(reporterId, targetType, targetId)\`（同一用户对同一目标只能一条，不论状态）；索引：\`Report_status_createdAt_idx(status, createdAt)\`。
- 目标被删除 / 下架后举报记录与处理结果保留；管理员仍可处理（不恢复内容）；目标快照实时查询，目标不存在时 \`target=null\`。

### 2.17 Notification（站内通知）

| 列 | 类型 | 可空 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| id | INTEGER | 否 | 自增 | 主键 |
| userId | INTEGER | 否 | — | 接收者；FK → User.id（CASCADE） |
| type | TEXT | 否 | — | \`FOLLOW\` / \`MUTUAL_FOLLOW\` / \`LIKE\` / \`COMMENT\` / \`REPOST\` / \`ACHIEVEMENT\` / \`REPORT_RESULT\` |
| actorId | INTEGER | 是 | — | 触发者（弱关联，无外键；读取时解析当前资料；禁用 / 不存在 / 未完善 → null）；REPORT_RESULT 为 null |
| postId | INTEGER | 是 | — | 相关动态（弱关联）；LIKE / COMMENT / REPOST（新转发动态 id）使用 |
| commentId | INTEGER | 是 | — | 相关评论（弱关联）；COMMENT 使用 |
| message | TEXT | 是 | — | 仅 ACHIEVEMENT、REPORT_RESULT 写入；其余 null |
| readAt | DATETIME | 是 | — | 已读时间；null = 未读 |
| createdAt | DATETIME | 否 | CURRENT_TIMESTAMP | 创建时间 |

- 索引：\`Notification_userId_readAt_createdAt_idx(userId, readAt, createdAt)\`、\`Notification_actorId_idx(actorId)\`。
- \`actorId / postId / commentId\` 有意不设外键（规格 5.1 / 5.3「可空弱关联」）：读取时按当前有效性解析，不因内容下架或用户禁用而删除通知。
- 未读清理（物理删除未读行，已读保留为历史）：
  - 取关：\`userId=目标, actorId=我, type IN (FOLLOW, MUTUAL_FOLLOW), readAt IS NULL\`。
  - 取消点赞：\`postId, actorId=我, type='LIKE', readAt IS NULL\`。
  - 删除 / 下架动态：\`postId=该动态, type IN (LIKE, COMMENT, REPOST), readAt IS NULL\`（按通知 \`postId\`；REPOST 的 \`postId\` 是新转发动态，故删除原动态不清 REPOST，删除转发动态时清）。
  - 删除 / 下架评论：\`commentId=该评论, type='COMMENT', readAt IS NULL\`。
  - ACHIEVEMENT / REPORT_RESULT 不清理。
- 通知查看 / 已读仅限本人；已读幂等；\`read-all\` 将本人全部未读置已读。

## 3. 关系与级联总览

\`\`\`
School 1─* StudentWhitelist      (CASCADE)
School 1─* User                  (RESTRICT)
User   1─1 Profile               (CASCADE)
User   1─* Follow (follower / following)   (CASCADE)
User   1─* MatchDraw (user / target)       (CASCADE)
User   1─* ChatMessage (sender / receiver) (CASCADE)
User   1─* ChatReadState (user / peer)     (CASCADE)
User   1─* Checkin (userA / userB / registeredBy) (CASCADE)
User   1─* FriendshipAchievement (userA / userB)  (CASCADE)
User   1─* Post (author)         (CASCADE)
Post   1─* PostMedia             (CASCADE)
Post   1─* PostLike              (CASCADE)
User   1─* PostLike              (CASCADE)
Post   1─* Comment               (CASCADE)
User   1─* Comment (author)      (CASCADE)
User   1─* Report (reporter)     (CASCADE)
User   1─* Notification          (CASCADE)
Admin  1─* Post.removedByAdmin   (SET NULL)
Admin  1─* Comment.removedByAdmin (SET NULL)
Admin  1─* Report.handledByAdmin (SET NULL)
Post   1─* Post.repostOf         (SET NULL)
\`\`\`

- 所有 \`ON UPDATE\` 为 \`CASCADE\`（主键不可变，仅形式一致）。
- 业务运行期**不物理删除** User / Post / Comment / Report / Notification（除未读清理与关系记录外）；级联主要用于 seed 清库 / 测试清理；\`scripts\` 与 seed 按外键顺序清空业务表。
- 弱关联（无 FK）：\`Report.targetId\`（多态）、\`Notification.actorId / postId / commentId\`。

## 4. 派生计数与可见性规则（不落库缓存）

| 指标 | 计算 |
| --- | --- |
| 关注数 / 粉丝数 / 搭子数 | 仅统计对方（或关注者）为 ACTIVE + 已完善 + 有 Profile 的 Follow；搭子 = 双向交集。公开资料 / 关注列表 / 搭子列表均实时计算 |
| likeCount | \`PostLike\` 中点赞用户 \`status='ACTIVE'\` 的数量（禁用不计；启用恢复） |
| commentCount | 该动态下 \`status='ACTIVE'\` 且作者 ACTIVE + 有 Profile 的 Comment 数 |
| repostCount | 该原创被 \`status='ACTIVE'\` 且作者 \`status='ACTIVE'\` 的直接引用转发数（转发动态自身为 0） |
| totalCheckins | 该 pairKey 的 Checkin 行数 |
| unlockedMilestones | 该 pairKey 的 FriendshipAchievement 行（升序） |
| unreadCount（通知） | \`Notification\` 中 \`userId=我 AND readAt IS NULL\` 数量 |
| unreadCount（聊天） | 可访问会话中 \`receiverId=我 AND id > lastReadMessageId\` 的消息数 |
| 白名单 used / usedCount | 是否存在同 \`(schoolId, studentNo)\` 的 User |
| 管理概览 | 各表 \`count\` / 按 \`status\` 分组即时统计 |

- 禁用 / 下架 / 删除 / 取消点赞等状态变化会即时反映到计数；不维护冗余计数列（规格 5.1）。
- 公开可见性统一条件：用户 \`status='ACTIVE' AND onboardingCompleted=true AND profile IS NOT NULL\`；动态另需 \`status='ACTIVE'\`；评论另需 \`status='ACTIVE'\` 且所属动态可见。

## 5. 索引清单（与 \`schema.sql\` 一致）

| 表 | 唯一索引 | 普通索引 |
| --- | --- | --- |
| School | \`School_code_key(code)\`、\`School_name_key(name)\` | — |
| StudentWhitelist | \`StudentWhitelist_schoolId_studentNo_key(schoolId, studentNo)\` | \`StudentWhitelist_schoolId_idx(schoolId)\` |
| User | \`User_schoolId_studentNo_key(schoolId, studentNo)\` | \`User_status_idx(status)\` |
| Profile | 主键 userId | — |
| Admin | \`Admin_username_key(username)\` | — |
| Follow | \`Follow_followerId_followingId_key(followerId, followingId)\` | \`Follow_followingId_idx(followingId)\` |
| MatchDraw | — | \`MatchDraw_userId_createdAt_idx(userId, createdAt)\`、\`MatchDraw_targetId_idx(targetId)\` |
| ChatMessage | — | \`ChatMessage_pairKey_id_idx(pairKey, id)\`、\`ChatMessage_receiverId_id_idx(receiverId, id)\` |
| ChatReadState | \`ChatReadState_userId_peerId_key(userId, peerId)\` | — |
| Checkin | \`Checkin_pairKey_date_key(pairKey, date)\` | \`Checkin_userAId_idx(userAId)\`、\`Checkin_userBId_idx(userBId)\` |
| FriendshipAchievement | \`FriendshipAchievement_pairKey_milestone_key(pairKey, milestone)\` | \`FriendshipAchievement_userAId_idx(userAId)\`、\`FriendshipAchievement_userBId_idx(userBId)\` |
| Post | — | \`Post_status_createdAt_idx(status, createdAt)\`、\`Post_authorId_createdAt_idx(authorId, createdAt)\`、\`Post_repostOfId_idx(repostOfId)\` |
| PostMedia | — | \`PostMedia_postId_sortOrder_idx(postId, sortOrder)\` |
| PostLike | \`PostLike_postId_userId_key(postId, userId)\` | \`PostLike_userId_idx(userId)\` |
| Comment | — | \`Comment_postId_status_createdAt_idx(postId, status, createdAt)\` |
| Report | \`Report_reporterId_targetType_targetId_key(reporterId, targetType, targetId)\` | \`Report_status_createdAt_idx(status, createdAt)\` |
| Notification | — | \`Notification_userId_readAt_createdAt_idx(userId, readAt, createdAt)\`、\`Notification_actorId_idx(actorId)\` |

## 6. 初始化、种子与测试隔离

- **结构应用**：\`pnpm --filter @meet/api db:deploy\`（= \`node ../../scripts/db-deploy.mjs\`）读取 \`apps/api/prisma/schema.sql\`，用 \`node:sqlite\` 在 \`data/meet.db\` 执行；全部语句幂等。根 \`pnpm setup\` / \`pnpm db:reset\` 会调用它；\`db:deploy\` 不删除已有数据。
- **Prisma client**：\`pnpm --filter @meet/api prisma:generate\`（或 \`pnpm setup\`）；客户端生成到根 \`node_modules/.prisma\` 与 \`@prisma/client\`。
- **种子（Task 5，seed 代理）**：\`apps/api/prisma/seed.ts\` 直接使用 \`@prisma/client\` 写入演示数据与复制 \`seed-assets\` → \`data/uploads\`；清空业务表的顺序需遵循外键依赖（Notification → Report → Comment → PostLike → PostMedia → Post → FriendshipAchievement → Checkin → ChatReadState → ChatMessage → MatchDraw → Follow → Profile → User → StudentWhitelist → Admin → School）。\`MatchDraw\` 种子行的 \`criteriaJson\` / \`breakdownJson\` 采用 2.7 的 shape。
- **测试隔离**：\`apps/api/test/helpers/test-app.ts\` 在 \`data/test/run-xxx/\` 创建独立 \`test.db\` 与 \`uploads/\`，用 \`node:sqlite\` 执行 \`schema.sql\`，把 \`DATABASE_URL\` / \`UPLOAD_DIR\` 指向临时目录后创建 Nest 应用；测试结束 \`app.close()\` + 删除临时目录并恢复环境变量。**不读写** \`data/meet.db\` 与 \`data/uploads\`。Jest 以 \`--runInBand\` 单进程运行，每个测试文件独立应用与独立库。
- **种子校验**（\`test/seed.spec.ts\`，Task 5）：在 \`os.tmpdir()\` 临时目录用 \`schema.sql\` + PrismaClient 执行 \`seedDemoData\`，不触碰真实运行数据。
- **危险操作**：\`pnpm db:seed\` 清空全部业务表并重建演示数据；\`pnpm db:reset\` 额外删除 \`data/meet.db*\` 与 \`data/uploads\` 后重建；均会删除手工数据。

## 7. 已知限制与注意事项

- SQLite 单文件 / 单实例：不支持多实例并发；Socket.IO 内存适配器；演示规模（几十用户、几百动态）下性能足够。未启用 WAL；Jest 单进程避免写锁冲突。
- 不使用 Prisma Migrate：修改结构须手动同步两个文件并（如需保留数据）自行迁移；当前版本仅提供「新建 / 幂等建表」。
- DateTime 采用 Prisma 整数毫秒表示；若用原始 SQL 直写时间字段，应写 Unix 毫秒整数（测试与 seed 均通过 Prisma 写入，无此问题）。
- 上传的孤儿文件不自动清理；\`db:reset\` 会重建 uploads，\`db:seed\` 仅清理并重建种子媒体。
- \`Notification.actorId/postId/commentId\` 与 \`Report.targetId\` 无外键，可能指向已物理删除（仅 seed 清库）或不存在的 id；读取时按当前有效性解析（actor → null、target → null、link 规则见 API 文档）。
- 成就 partner 为历史记录：搭子被禁用后仍保留在已解锁卡片的 \`partners\` 中（不随禁用隐藏）；如产品后续要求隐藏需另行调整。
