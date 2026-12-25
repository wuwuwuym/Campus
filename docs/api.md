# 觅特meet 后端接口文档（API）

> 对应实现：\`apps/api\`（NestJS 11 + Prisma 6 + SQLite + Socket.IO）。
> 行为依据：\`docs/superpowers/specs/2026-12-25-meet-campus-friend-platform-design.md\` 第 4、5、6、7、9 节与实施计划「关键 API 契约」。
> 字段类型以 \`packages/shared/src/types.ts\` 为基准；本文档固化实现细节（状态码、错误码、边界、补充约定）。

## 1. 通用约定

| 项 | 约定 |
| --- | --- |
| 基础路径 | 除静态文件 \`/uploads\` 与 Socket.IO \`/socket.io\` 外，所有接口前缀 \`/api\` |
| 请求 / 响应 | \`application/json\`（上传为 \`multipart/form-data\`）；时间字段为 ISO 8601 UTC 字符串；日期键 \`YYYY-MM-DD\`；ID 为整数 |
| 成功响应 | 直接返回资源对象或列表包装（无统一 \`data\` 包裹） |
| 认证 | 用户 Cookie \`meet_session\`；管理员 Cookie \`meet_admin_session\`；均 HttpOnly、SameSite=Lax、Path=/、7 天；Secure 由 \`COOKIE_SECURE\` 控制。JWT HS256，payload 仅 \`{ sub, typ }\`，用户与管理员使用不同密钥 |
| 会话校验 | 每次请求查库加载用户 / 管理员；用户被禁用后既有会话立即 403 \`ACCOUNT_DISABLED\`；管理员无禁用态 |
| 默认守卫 | 除公开 / 管理员接口外均需用户登录；除「允许未完善资料」接口外均需 \`onboardingCompleted=true\`，否则 403 \`PROFILE_INCOMPLETE\` |
| 请求体上限 | JSON 1MB（超出 413 \`PAYLOAD_TOO_LARGE\`）；上传 multipart 最大 50MB（用途上限见上传章节） |
| 校验 | 全局 \`ValidationPipe\`：whitelist + forbidNonWhitelisted + transform；未知字段 400 \`VALIDATION_ERROR\` |
| 限流 | 全局每 IP 300 次/分钟（可用环境变量 \`THROTTLE_DEFAULT_LIMIT\` 覆盖，供测试）；注册、用户登录、管理员登录各每 IP 10 次/分钟；超限 429 \`RATE_LIMITED\`。按路由独立计数，非全局共享桶 |
| CORS | 不启用（前后端同源；开发经 Vite 代理） |
| 登录后跳转依据 | \`Identity.onboardingCompleted\` |

### 1.1 错误响应结构

\`\`\`json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "提交的信息有误，请检查后重试",
    "details": {
      "fields": [{ "field": "nickname", "message": "昵称需为 2–12 个字符" }]
    }
  }
}
\`\`\`

- \`VALIDATION_ERROR\`（400）时 \`details.fields\` 为 \`Array<{ field, message }>\`：字段路径形如 \`nickname\`、\`criteria.mbti\`、\`media.0.url\`（未知字段的 \`field\` 为该字段名）。
- \`SENSITIVE_CONTENT\`（400）时 \`details.field\` 为命中字段（如 \`nickname\`、\`bio\`、\`major\`、\`content\`）；**不返回命中的词**。
- \`MEDIA_INVALID\`（400）时 \`details.field = "media"\`。
- 其余业务错误一般不带 \`details\`；\`NO_MATCH_CANDIDATES\` 带 \`{ "field": "criteria" }\`。
- 错误响应不包含堆栈、SQL、内部路径；未知异常统一 500 \`INTERNAL_ERROR\`。

### 1.2 错误码表

| HTTP | code | 场景 |
| --- | --- | --- |
| 400 | VALIDATION_ERROR | DTO / 字段 / 参数校验失败；非法游标、非法 query、空动态 / 空评论 / 文本超长、聊天图片 URL 非法、头像 URL 非法、自关注 / 取消关注自己 / 与自己打卡等 |
| 400 | STUDENT_ID_NOT_WHITELISTED | 注册学号不在白名单 |
| 400 | SENSITIVE_CONTENT | 公开文本（昵称、简介、院系、动态正文、转发语、评论）命中敏感词 |
| 400 | MEDIA_INVALID | 动态媒体数量 / 组合 / URL / 文件前缀 / 文件存在性非法；引用转发携带媒体 |
| 400 | UPLOAD_INVALID_TYPE | 上传文件头类型不被允许或缺失；\`details.field = "file"\` |
| 401 | UNAUTHENTICATED | 无会话、会话无效 / 过期、Cookie 类型错误（用户 / 管理员互不通用） |
| 401 | INVALID_CREDENTIALS | 用户 / 管理员登录失败（不区分账号不存在或密码错误） |
| 403 | ACCOUNT_DISABLED | 账号已禁用（登录或既有会话） |
| 403 | PROFILE_INCOMPLETE | 未完成资料引导访问主功能；未完善用户上传非头像 |
| 403 | NOT_MUTUAL | 未互关：发送消息 / 无历史读取聊天 / 打卡 / 无历史标记已读 |
| 403 | FORBIDDEN | 非本人 / 非作者删除内容、标记他人通知等越权 |
| 404 | NOT_FOUND | 资源不存在、已下架、用户被禁用或未完善导致不可见、上传文件不存在 |
| 409 | STUDENT_ID_ALREADY_REGISTERED | 该学号已注册 |
| 409 | WHITELIST_DUPLICATE | 白名单学号已存在 |
| 409 | WHITELIST_IN_USE | 删除已绑定用户的白名单 |
| 409 | REPORT_DUPLICATE | 同一用户重复举报同一目标 |
| 409 | REPORT_ALREADY_HANDLED | 举报单已处理 |
| 409 | CHECKIN_NOT_ELIGIBLE | 当天双方尚未都发言，不能登记打卡 |
| 413 | UPLOAD_TOO_LARGE | 上传文件超过用途上限（或超过 50MB 总上限）；\`details\` 无 |
| 413 | PAYLOAD_TOO_LARGE | 非上传请求体超过 1MB（补充码） |
| 422 | NO_MATCH_CANDIDATES | 当前硬条件下没有候选（不生成扭蛋记录）；\`details.field = "criteria"\` |
| 429 | RATE_LIMITED | 触发限流 |
| 500 | INTERNAL_ERROR | 未处理异常 |

补充码（规格未列出、实现额外使用）：\`SCHOOL_DUPLICATE\`（409，学校编码或名称重复）、\`PAYLOAD_TOO_LARGE\`（413）、\`CONFLICT\`（409，数据库唯一冲突兜底）、\`METHOD_NOT_ALLOWED\`（405）。

### 1.3 状态码约定（重要）

| 场景 | 状态码 |
| --- | --- |
| \`POST /auth/register\`、\`POST /uploads\`、\`POST /posts\`、\`POST /posts/:id/repost\`、\`POST /posts/:id/comments\`、\`POST /chat/:peerId/messages\`、\`POST /reports\`、\`POST /admin/schools\`、\`POST /admin/whitelist\` | 201 |
| \`POST /checkins/:peerId\` | 新登记 **201**；当天已登记（含重复 / 并发）幂等 **200** |
| \`POST /auth/login\`、\`POST /admin/auth/login\`、\`POST /matching/draw\`、\`POST /follows/:userId\`、\`POST /posts/:id/like\`、\`POST /chat/:peerId/read\`、\`POST /notifications/:id/read\`、\`POST /notifications/read-all\`、\`POST /admin/whitelist/import\`、\`POST /admin/reports/:id/resolve\`、\`PATCH\` / \`PUT\` / \`DELETE\`（除登出） | 200 |
| \`POST /auth/logout\`、\`POST /admin/auth/logout\` | 204（空响应体，清除 Cookie） |
| \`DELETE /posts/:id\`、\`DELETE /comments/:id\`、\`DELETE /admin/whitelist/:id\` | 200 \`{ "removed": true }\` |
| \`DELETE /follows/:userId\` | 200 关系对象 |
| \`DELETE /posts/:id/like\` | 200 \`{ liked: false, likeCount }\` |

### 1.4 分页

- **不透明游标**（信息流、用户动态、评论、通知）：\`cursor = base64url(JSON.stringify({ createdAt: ISO, id }))\`；查询条件为 \`createdAt < t OR (createdAt = t AND id < id)\`，排序 \`createdAt DESC, id DESC\`。\`items\` 为当前页；\`nextCursor\` 为下一页游标，无更多时为 \`null\`。非法 \`cursor\` 返回 400 \`VALIDATION_ERROR\`。
- 游标接口 \`limit\`：缺省用默认值；非整数 400；**越界 clamp 到 [1, max]**（不报错）。
- 管理端与白名单：\`page\`（默认 1，小于 1 归 1）/ \`pageSize\`（默认 20，clamp 到 [1, 100]），响应 \`{ items, total, page, pageSize }\`。
- 扭蛋历史、聊天历史、评论、通知等 limit 默认 / 上限见各接口。

### 1.5 时间与日期

- 所有时间存 UTC；接口返回 ISO 8601。
- 打卡「当天」与「今日消息」按 \`APP_TIMEZONE\`（默认 \`Asia/Shanghai\`）计算日期键；服务端统一用注入时钟；生产不暴露改时钟接口。
- 测试可通过 \`CLOCK\` provider 覆盖（见第 8 节）。

---

## 2. 通用响应对象

字段定义与 \`packages/shared/src/types.ts\` 完全一致，以下仅列要点与示例。

### Identity / AuthResponse
\`\`\`json
{ "user": { "id": 1, "school": { "id": 1, "code": "QH", "name": "青禾大学" }, "studentNo": "20230101", "status": "ACTIVE", "onboardingCompleted": true } }
\`\`\`

### Me（\`GET /api/users/me\`、\`PUT /api/users/me/profile\`、\`PATCH /api/users/me/preferences\` 均返回此形状）
\`\`\`json
{
  "user": { "id": 1, "school": { "id": 1, "code": "QH", "name": "青禾大学" }, "studentNo": "20230101", "status": "ACTIVE", "onboardingCompleted": true },
  "profile": {
    "nickname": "林小满", "avatarUrl": "/uploads/avatar/seed-avatar-01.png", "gender": "FEMALE",
    "birthDate": "2004-03-21", "zodiac": "ARIES", "mbti": "INFP",
    "personalityTags": ["慢热", "安静"], "hobbies": ["音乐", "电影", "阅读"],
    "bio": "喜欢图书馆和晚霞。", "major": "计算机学院", "grade": "JUNIOR", "preferredGender": "ANY"
  },
  "stats": { "followingCount": 2, "followerCount": 3, "mutualCount": 2 }
}
\`\`\`
未完善资料时 \`profile\` 为 \`null\`。\`birthDate\`、\`preferredGender\`、\`studentNo\`、\`school\` 仅本人可见。

### PublicProfile（\`GET /api/users/:id\`、匹配 \`target\`、关注列表 \`user\`、搭子列表 \`user\`、用户动态作者等）
\`\`\`json
{
  "id": 2, "nickname": "陈一诺", "avatarUrl": null,
  "school": { "id": 1, "name": "青禾大学" },
  "gender": "FEMALE", "zodiac": "LIBRA", "mbti": "ENFP",
  "personalityTags": ["外向", "热情"], "hobbies": ["音乐", "电影"],
  "bio": "…", "major": "新闻学院", "grade": "SOPHOMORE", "joinedAt": "2026-12-20T08:00:00.000Z",
  "stats": { "followingCount": 2, "followerCount": 2, "mutualCount": 2 },
  "relationship": { "isSelf": false, "isFollowing": true, "isFollowedBy": true, "isMutual": true }
}
\`\`\`
**绝不返回**：学号、出生日期、期望性别、密码哈希、账号状态、通知 / 私聊。禁用或未完善用户统一 404。
\`stats\` 仅统计 ACTIVE 且资料完善的用户关系统计。

### UserSummary（动态作者、评论作者、聊天对端、会话 peer）
\`{ "id": 2, "nickname": "陈一诺", "avatarUrl": null, "school": { "id": 1, "name": "青禾大学" }, "mbti": "ENFP" }\`

### PostView
\`\`\`json
{
  "id": 10,
  "author": { "id": 2, "nickname": "陈一诺", "avatarUrl": null, "school": { "id": 1, "name": "青禾大学" }, "mbti": "ENFP" },
  "content": "今天的晚霞很好看",
  "media": [{ "type": "IMAGE", "url": "/uploads/post-image/seed-post-01.jpg" }],
  "quoted": null,
  "quotedUnavailable": false,
  "repostOfId": null,
  "createdAt": "2026-12-25T09:00:00.000Z",
  "likeCount": 3, "commentCount": 1, "repostCount": 0,
  "likedByMe": false, "followedByMe": true, "isOwn": false
}
\`\`\`
- 引用转发：\`repostOfId\` 为原原创 id；\`quoted\` 为原动态**当前快照** \`{ id, author: UserSummary, content, media, createdAt }\`；原动态被删除 / 下架 / 作者被禁用时 \`quoted=null, quotedUnavailable=true\`。
- 原创：\`quoted=null, quotedUnavailable=false, repostOfId=null\`。
- 计数实时：\`likeCount\` 仅统计 ACTIVE 点赞者；\`commentCount\` 仅统计 ACTIVE 评论且作者 ACTIVE；\`repostCount\` 仅原创统计 ACTIVE 且有 ACTIVE 作者的直接引用转发（转发动态恒为 0）。
- \`followedByMe\` 为当前用户是否关注作者（自己的动态为 false）；\`likedByMe\` 仅当前用户自己的点赞。

### CommentView
\`{ "id": 21, "author": UserSummary, "content": "…", "createdAt": "…", "isOwn": false, "canDelete": true }\`
\`canDelete = 评论作者是本人 || 动态作者是本人\`。

### NotificationView
\`\`\`json
{
  "id": 5, "type": "FOLLOW",
  "actor": { "id": 2, "nickname": "陈一诺", "avatarUrl": null },
  "postId": null, "commentId": null, "message": null,
  "link": "/profile/2", "readAt": null, "createdAt": "2026-12-25T09:00:00.000Z"
}
\`\`\`
- \`actor\`：按 \`actorId\` 当前资料解析；触发者被禁用 / 不存在 / 未完善时为 \`null\`。
- \`link\` 规则：FOLLOW / MUTUAL_FOLLOW → \`/profile/{actorId}\`（actor 不可用时 \`null\`）；LIKE / COMMENT / REPOST → \`/feed?post={postId}\`（保留，即使 actor 不可用）；ACHIEVEMENT → \`/friends?tab=achievements\`；REPORT_RESULT → \`null\`。
- 通知列表不因内容下架而删除；未读清理规则见第 6.7 节摘要与各写接口。

### ConversationView
\`\`\`json
{
  "peer": { "id": 2, "nickname": "陈一诺", "avatarUrl": null, "school": { "id": 1, "name": "青禾大学" }, "mbti": "ENFP" },
  "mutual": true, "mutualSince": "2026-12-20T10:05:00.000Z",
  "lastMessage": { "id": 31, "senderId": 2, "type": "TEXT", "textPreview": "晚上一起吃饭吗", "imageUrl": null, "createdAt": "2026-12-25T09:00:00.000Z" },
  "unreadCount": 1, "readOnly": false, "lastActivityAt": "2026-12-25T09:00:00.000Z"
}
\`\`\`
- 包含：所有互关且可用的好友（即使无消息，\`lastMessage=null\`、\`lastActivityAt=mutualSince\`）+ 有消息历史的非互关可用用户（\`mutual=false, mutualSince=null, readOnly=true\`）。
- 禁用 / 未完善用户排除；按 \`lastActivityAt\` 倒序。
- \`lastMessage.textPreview\`：TEXT 为消息文本；IMAGE 为 \`"[图片]"\`；\`imageUrl\` 仅 IMAGE 有值。

### MessageView
\`{ "id": 31, "senderId": 2, "receiverId": 1, "type": "TEXT", "text": "你好", "imageUrl": null, "createdAt": "…" }\`
TEXT：\`text\` 非空、\`imageUrl=null\`；IMAGE：\`imageUrl\` 合法、\`text=null\`。

### CheckinPairView / CheckinPostResponse / AchievementCardView
\`\`\`json
{
  "mutual": true, "bothMessagedToday": true, "checkedInToday": true, "checkedInBy": 1,
  "totalCheckins": 3,
  "nextMilestone": { "milestone": 7, "title": "默契冒泡", "remaining": 4 },
  "unlockedMilestones": [3]
}
\`\`\`
\`\`\`json
{ "alreadyCheckedIn": false, "totalCheckins": 3, "newlyUnlocked": [AchievementCardView], "pair": CheckinPairView }
\`\`\`
\`\`\`json
{
  "key": "first-meet", "threshold": 3, "title": "同频初遇", "subtitle": "故事刚刚冒泡",
  "description": "和 TA 累计打卡 3 次，第一次同频被认真记下。", "accent": "coral",
  "unlocked": true, "unlockedAt": "2026-12-25T04:00:00.000Z",
  "partners": [{ "id": 2, "nickname": "陈一诺", "avatarUrl": null, "pairKey": "1:2", "unlockedAt": "2026-12-25T04:00:00.000Z" }]
}
\`\`\`
\`partners\` 为解锁该卡的搭子（对端），按 \`unlockedAt\` 升序；\`unlockedAt\` 取该用户最早一次解锁；未解锁时 \`unlockedAt=null, partners=[]\`。历史伙伴即使后被禁用仍保留展示（成就为共享历史记录）。

### Admin 对象
- \`AdminIdentity\`：\`{ id, username }\`；\`AdminAuthResponse\`：\`{ admin: AdminIdentity }\`。
- \`AdminSchool\`：\`{ id, code, name, whitelistCount, usedCount, createdAt? }\`（实现始终返回 \`createdAt\`）。
- \`AdminWhitelistItem\`：\`{ id, school: { id, code, name }, studentNo, note, used, usedBy: { id, nickname } | null, createdAt }\`；\`used\` 由是否存在同校同学号用户派生。
- \`AdminUserItem\`：\`{ id, nickname, avatarUrl, school: { id, code, name }, studentNo, gender, mbti, status, onboardingCompleted, createdAt }\`（未完善资料时 nickname/avatarUrl/gender/mbti 为 null）。
- \`AdminReportItem\`：\`{ id, reporter: { id, nickname }, targetType, targetId, reason, detail, status, action, resolutionNote, handledByAdminId, handledAt, createdAt, target: AdminReportTargetSnapshot | null }\`。
  - 目标快照（实时查询）：POST → \`{ kind: "POST", id, postId, content, author: { id, nickname } | null, status, postStatus, mediaCount }\`；COMMENT → \`{ kind: "COMMENT", id, postId, content, author, status, postStatus, mediaCount: 0 }\`；目标已不存在时 \`target=null\`。
- \`AdminStats\`：\`{ users: { total, active, disabled, onboarded }, schools, whitelist: { total, used, unused }, posts: { total, active, removed }, comments: { total, active, removed }, reports: { pending, resolved }, matches, checkins, achievements }\`。

---

## 3. 健康检查与学校

### GET /api/health（公开）
- 200 \`{ "status": "ok" }\`。用于部署自检。

### GET /api/schools（公开）
- 200 \`{ "items": [{ "id": 1, "code": "QH", "name": "青禾大学" }] }\`（按 id 升序；仅 id / code / name）。

---

## 4. 认证（用户与管理员）

### POST /api/auth/register（公开）
- 请求：\`{ "schoolId": 1, "studentNo": "2024 9001", "password": "Meet@123456" }\`
  - \`studentNo\`：服务端去空白、转大写后校验 4–20 位字母数字；\`password\`：8–72 字符，至少含字母与数字；\`schoolId\` 为整数。
- 行为：校验学校存在 → 学号未注册 → 白名单存在 → bcrypt(cost 10) 哈希 → 创建用户（ACTIVE、onboardingCompleted=false）→ 写 \`meet_session\` Cookie（7 天）→ 返回身份。
- 201 \`{ "user": Identity }\`；Set-Cookie \`meet_session=…; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax\`。
- 错误：400 \`VALIDATION_ERROR\`（字段问题）；400 \`STUDENT_ID_NOT_WHITELISTED\`（含学校不存在时 \`details.fields[0].field=schoolId\` 的 400 VALIDATION_ERROR）；409 \`STUDENT_ID_ALREADY_REGISTERED\`；429 \`RATE_LIMITED\`（10 次/分钟/IP）。

### POST /api/auth/login（公开）
- 请求：\`{ "schoolId": 1, "studentNo": "20230101", "password": "Meet@123456" }\`（\`studentNo\` 规范化同上；登录不套用密码强度规则，以便统一失败）。
- 200 \`{ "user": Identity }\` + 新 \`meet_session\` Cookie。
- 错误：401 \`INVALID_CREDENTIALS\`（账号不存在或密码错误，文案一致）；403 \`ACCOUNT_DISABLED\`（密码正确但被禁用）；400 \`VALIDATION_ERROR\`；429。

### POST /api/auth/logout（公开）
- 204 空响应；Set-Cookie 清除 \`meet_session\`（Max-Age=0 / Expires 过去）。幂等。

### GET /api/auth/me（允许未完善资料）
- 200 \`{ "user": Identity }\`；未登录 401。

### 管理员认证

| 方法与路径 | 权限 | 请求 | 成功响应 | 错误 |
| --- | --- | --- | --- | --- |
| POST \`/api/admin/auth/login\` | 公开 | \`{ "username": "admin", "password": "MeetAdmin@123456" }\` | 200 \`{ "admin": { "id", "username" } }\` + \`meet_admin_session\` Cookie（7 天） | 401 \`INVALID_CREDENTIALS\`；429（10 次/分钟/IP）；400 |
| POST \`/api/admin/auth/logout\` | 管理员会话 | — | 204；清除 \`meet_admin_session\` | 401 |
| GET \`/api/admin/auth/me\` | 管理员会话 | — | 200 \`{ "admin": { "id", "username" } }\` | 401 |

- 管理员与用户 Cookie 使用不同名称与不同 JWT 密钥；互不通用（用户 Cookie 访问管理接口 401；管理员 Cookie 访问用户接口 401）。

---

## 5. 资料与用户

### GET /api/users/me（允许未完善资料）
- 200 \`Me\`；未完善时 \`profile=null\`，\`stats\` 正常返回。

### PUT /api/users/me/profile（允许未完善资料；完整提交）
- 请求（全部必填，除标注可选）：
\`\`\`json
{
  "nickname": "林小满",
  "avatarUrl": "/uploads/avatar/seed-avatar-01.png",
  "gender": "FEMALE",
  "birthDate": "2004-03-21",
  "mbti": "INFP",
  "personalityTags": ["慢热", "安静"],
  "hobbies": ["音乐", "电影", "阅读"],
  "bio": "喜欢图书馆和晚霞。",
  "major": "计算机学院",
  "grade": "JUNIOR",
  "preferredGender": "ANY"
}
\`\`\`
- 规则：
  - \`nickname\`：trim 后 2–12 个 Unicode 码点，禁止控制字符 / 换行；敏感词校验。
  - \`avatarUrl\`：可省略 / \`null\` / 空串（视为 null），否则必须为已存在的 \`/uploads/avatar/\` 文件 URL。
  - \`gender\` ∈ MALE | FEMALE；\`mbti\` ∈ 16 型；\`preferredGender\` ∈ SAME | OPPOSITE | ANY；\`grade\` 可省略 / null / FRESHMAN…GRADUATE。
  - \`birthDate\`：\`YYYY-MM-DD\` 合法日历日期，不晚于今天（按 APP_TIMEZONE）；**星座由服务端计算**（不接收客户端 zodiac；未知字段会被拒绝）。
  - \`personalityTags\`：2–6 个、互不重复、来自预设 16 标签；\`hobbies\`：3–8 个、互不重复、来自预设 28 爱好。
  - \`bio\`：可省略，trim 后 ≤160 码点，敏感词校验；\`major\`：可省略 / null / trim 后 ≤20 码点，敏感词校验；空串视为 null。
  - 完整提交：缺少任一必填字段 400；未知字段 400。
- 行为：首次提交创建 Profile 并置 \`onboardingCompleted=true\`；此后可反复编辑。事务内 upsert Profile + 更新 User。
- 200 \`Me\`（更新后的 user / profile / stats）。
- 错误：400 \`VALIDATION_ERROR\`（\`details.fields\`）；400 \`SENSITIVE_CONTENT\`（\`details.field\` ∈ nickname / bio / major）；401；403 \`ACCOUNT_DISABLED\`。

### PATCH /api/users/me/preferences（需资料完善）
- 请求：\`{ "preferredGender": "SAME" }\`。
- 200 \`Me\`（更新后资料）；切换立即影响后续配对，不影响已有扭蛋记录。
- 错误：400 \`VALIDATION_ERROR\`；403 \`PROFILE_INCOMPLETE\`（未完善）；401。

### GET /api/users/:id（需资料完善）
- 200 \`PublicProfile\`（含实时 \`relationship\` 与 \`stats\`）。
- 目标不存在 / 被禁用 / 未完善 / 无 Profile 一律 404 \`NOT_FOUND\`。自己访问时 \`relationship.isSelf=true\`。

### GET /api/users/:id/posts?cursor=&limit=（需资料完善）
- 该可用用户的 ACTIVE 动态（原创 + 引用转发），最新优先；\`limit\` 默认 10、上限 20（越界 clamp）。游标规则同 1.4。
- 200 \`{ "items": PostView[], "nextCursor": string | null }\`。
- 目标不可用 404；非法游标 / limit 400。

---

## 6. 匹配与扭蛋

### POST /api/matching/draw（需资料完善）
- 请求：\`{ "criteria": { "mbti": "PREFER", "zodiac": "PREFER", "personality": "PREFER", "hobby": "PREFER" } }\`；四项必填，各 ∈ IGNORE | PREFER | REQUIRE；缺项 / 非法值 / 多余键 / 未知字段 400 \`VALIDATION_ERROR\`。
- 算法（规格 6.2）：
  1. 候选基础池：ACTIVE、onboardingCompleted、存在 Profile、非自己。
  2. 双向性别偏好的硬过滤（SAME / OPPOSITE / ANY）。
  3. 对每个 REQUIRE 维度应用门槛：MBTI ≥ 75、星座 ≥ 85、性格 ≥ 60、爱好 ≥ 60。不满足即淘汰。
  4. 硬条件池为空 → **422 \`NO_MATCH_CANDIDATES\`**（\`details: { field: "criteria" }\`，文案提示放宽），不写 MatchDraw、不回退到不满足必须项的人。
  5. 软排除集合 = 我关注的人 + 最近 5 条 MatchDraw 的 targetId（按 createdAt、id 倒序取 5 条后去重）；排除后非空则用剩余，否则回退到完整硬条件池。
  6. 权重 \`w = 1 + 2 × Σ(得分/100)\`（仅 PREFER 维度）；\`pickWeighted\` 加权随机；候选按 id 升序参与累加。
  7. 写入 MatchDraw（\`criteriaJson\` 为四项条件快照，\`breakdownJson\` 为完整 \`CompatibilityBreakdown\` 快照，\`compatibility=total\`）。
- 200 \`{ "draw": { "id", "createdAt", "criteria", "compatibility": { total, dimensions: { mbti, zodiac, personality, hobby }, highlights: { sharedHobbies, sharedPersonalityTags, complementaryPairs: [{ mine, theirs }] } }, "target": PublicProfile } }\`；\`target.relationship\` 为实时关系。
- 错误：400（条件校验）；422（无候选）；403 \`PROFILE_INCOMPLETE\`；401；429。
- 扭蛋不通知被抽中者、不自动关注；不限制次数。

### GET /api/matching/history?limit=10（需资料完善）
- \`limit\` 默认 10、上限 20（越界 clamp；非整数 400）。按 createdAt、id 倒序。
- 仅返回目标当前仍可用（ACTIVE + onboardingCompleted + 有 Profile）的记录；\`criteria\` 与 \`compatibility\` 为抽取时快照；\`target\` 与关系实时。
- 200 \`{ "items": MatchDrawView[] }\`。回看不写新记录。

---

## 7. 关注与关系

| 方法与路径 | 请求 | 成功响应 | 错误 |
| --- | --- | --- | --- |
| POST \`/api/follows/:userId\` | — | 200 \`{ isFollowing, isFollowedBy, isMutual }\` | 400 自关注；404 目标不存在 / 禁用 / 未完善；401 |
| DELETE \`/api/follows/:userId\` | — | 200 \`{ isFollowing, isFollowedBy, isMutual }\` | 400 取消关注自己；404 目标不存在；401 |
| GET \`/api/follows/friends\` | — | 200 \`{ "items": [{ "user": PublicProfile, "since": ISO }] }\` | 401 |
| GET \`/api/follows/following\` | — | 同上 | 401 |
| GET \`/api/follows/followers\` | — | 同上 | 401 |

- 关注：幂等；新关注写入 Follow，给目标创建通知：目标此前已关注我 → \`MUTUAL_FOLLOW\`，否则 \`FOLLOW\`（actor=我）。当前用户不收到通知。
- 取关：删除我的一条关注（不存在也成功）；清理**目标未读的、来自我的 FOLLOW / MUTUAL_FOLLOW 通知**（已读保留）；返回最新关系。取关不删除历史消息 / 打卡 / 成就。
- 列表：仅包含对方 ACTIVE 且资料完善的条目；禁用 / 未完善 / 已注销目标不出现。
  - \`friends\`（搭子）：双向关注；\`since\` 为两条 Follow 的较晚 \`createdAt\`（互关起始时间）；按 \`since\` 倒序。
  - \`following\`：我关注的人；\`since\` 为我的 Follow 创建时间；按 Follow 创建时间倒序。
  - \`followers\`：关注我的人；\`since\` 为其 Follow 创建时间；倒序。
  - 每个 \`user\` 为 PublicProfile，\`relationship\` 为当前用户视角的实时关系；\`stats\` 实时。
- 无分页（演示规模）。

---

## 8. 通知

| 方法与路径 | 说明 |
| --- | --- |
| GET \`/api/notifications?unreadOnly=&cursor=&limit=\` | 需资料完善。\`unreadOnly\` 为 \`true/1\` 时仅未读；\`limit\` 默认 20、上限 50（clamp）。按 createdAt、id 倒序。返回 \`{ items: NotificationView[], unreadCount, nextCursor }\`；\`unreadCount\` 恒为全部未读数（非筛选后）。 |
| GET \`/api/notifications/unread-count\` | 200 \`{ "unreadCount": n }\` |
| POST \`/api/notifications/:id/read\` | 仅本人通知可标记（他人 403 \`FORBIDDEN\`；不存在 404）；已读幂等；200 \`{ "unreadCount": 剩余未读 }\` |
| POST \`/api/notifications/read-all\` | 本人全部未读置为已读；200 \`{ "unreadCount": 0 }\`；幂等 |

- 通知类型与 link 见 2 节 NotificationView。触发点：
  - FOLLOW / MUTUAL_FOLLOW：关注；清理时机：取关（仅未读）。
  - LIKE：新点赞（非自己）；取消点赞清理该用户对该动态的未读 LIKE。
  - COMMENT：新评论（非自己）；删除评论 / 管理员下架评论清理该评论未读 COMMENT。
  - REPOST：他人引用转发我的原创（postId 指向**新转发动态**，链接 \`/feed?post=新转发id\`）；删除该转发动态时清理其未读 REPOST。
  - ACHIEVEMENT：打卡解锁里程碑，通知搭子；message = \`你们解锁了成就卡片「{title}」\`；不清理。
  - REPORT_RESULT：管理员处理举报，通知举报人；message 固定（下架：\`你的举报已处理，相关内容已下架\`；驳回：\`你的举报已审核，暂未发现违规\`）；actor=null、link=null；不清理。
- 删除动态 / 管理员下架动态：清理 \`postId=该动态\` 的未读 LIKE / COMMENT / REPOST（按规格 6.6.1 / 6.7）；已读通知保留为历史；\`postId=转发动态\` 的 REPOST 通知在**该转发动态**被删除时清理。
- 所有通知创建后通过 Socket 推送 \`notification:new\`（见 13 节）；推送失败不影响 HTTP 结果。

---

## 9. 私聊

### GET /api/chat/conversations（需资料完善）
- 200 \`{ "items": ConversationView[], "totalUnread": number }\`；排序与过滤见 2 节。

### GET /api/chat/unread-count（需资料完善）
- 200 \`{ "unreadCount": total }\`：仅统计当前可访问会话（互关可用好友 + 有历史的可用用户）中「对方发给我且 id > 我的 lastReadMessageId」的消息数。

### GET /api/chat/:peerId/messages?before=&limit=（需资料完善）
- 对端必须可用（ACTIVE + 已完善 + 有 Profile），否则 404。若既非互关又无任何历史消息 → 403 \`NOT_MUTUAL\`。
- \`before\`：可选正整数，仅取 id 更小的消息；非法 400。\`limit\` 默认 30、上限 50（clamp）。
- 按 id 倒序取窗口，返回时**按时间升序**；\`hasMore\` 表示更早是否还有；\`nextBefore\` 为当前页最旧一条 id（\`hasMore=false\` 时为 \`null\`）。
- 200 \`{ "peer": UserSummary, "mutual": boolean, "readOnly": boolean, "messages": MessageView[], "hasMore": boolean, "nextBefore": number | null }\`。\`readOnly = !mutual\`（取消关注后历史可读）。
- 不标记已读；GET 无副作用。

### POST /api/chat/:peerId/messages（需资料完善）
- 请求（二选一）：
  - \`{ "type": "TEXT", "text": " 你好 " }\`：\`text\` 去首尾空白后 1–500 码点；不得携带 \`imageUrl\`。
  - \`{ "type": "IMAGE", "imageUrl": "/uploads/chat-image/xxx.png" }\`：\`imageUrl\` 必须为已存在的 \`/uploads/chat-image/\` 文件 URL；不得携带非空 \`text\`。
  - 其它字段（如 \`receiverId\`）会被拒绝。
- 对端不存在 / 禁用 / 未完善 → 404；非互关 → 403 \`NOT_MUTUAL\`（先判 404 再判互关）。
- 写入消息（pairKey、sender=我、receiver=对端），成功后向 \`user:{我}\` 与 \`user:{对端}\` 房间推送 \`chat:message\`（\`{ message: MessageView }\`）。
- 201 \`{ "message": MessageView }\`。错误：400（内容校验 / 图片 URL 非法）；403 \`NOT_MUTUAL\`；404；401。
- 不写通知表；不要求当天打卡等条件。

### POST /api/chat/:peerId/read（需资料完善）
- 对端不可用 → 404；非互关且无历史 → 403 \`NOT_MUTUAL\`。
- 将我的 \`lastReadMessageId\` 更新为当前 pairKey 最大消息 id（**只增不减**；已读幂等；无消息时为 0）；并发唯一冲突后重查更新。
- 200 \`{ "unreadCount": number }\` = **当前用户全部可访问会话的聊天未读总数**（与 \`GET /api/chat/unread-count\` 一致；非单会话未读）。

---

## 10. 打卡与成就

### GET /api/checkins/pair/:peerId（需资料完善）
- 对端可用；否则 404。与自己 → 400 \`VALIDATION_ERROR\`。
- 200 \`CheckinPairView\`：即使已非互关也返回历史进度（\`mutual=false\`，不能登记）；\`bothMessagedToday\` 按 APP_TIMEZONE 当天双方各至少 1 条 TEXT/IMAGE 消息；\`checkedInBy\` 为当日登记人 userId 或 null；\`nextMilestone\` 为 \`{ milestone, title, remaining } | null\`；\`unlockedMilestones\` 升序。

### GET /api/checkins/friends（需资料完善）
- 200 \`{ "items": [{ "user": PublicProfile, "mutualSince": ISO, "today": { "bothMessagedToday", "checkedInToday", "checkedInBy" }, "totalCheckins", "nextMilestone", "unlockedMilestones" }] }\`。
- 仅含互关且对方 ACTIVE / 资料完善的好友；按互关时间倒序；禁用对端排除。

### POST /api/checkins/:peerId（需资料完善）
- 对端不可用 → 404；自己 → 400；非互关 → 403 \`NOT_MUTUAL\`；当天双方未各发言 ≥1 条 → 409 \`CHECKIN_NOT_ELIGIBLE\`。
- 若当日已有记录（重复 / 并发）→ **200**：\`{ alreadyCheckedIn: true, totalCheckins, newlyUnlocked: [], pair }\`（幂等，不重复解锁 / 通知）。
- 否则事务内：写 Checkin（\`userAId < userBId\`、\`date\` 为服务端当天日期键、\`registeredById\`=我）→ 统计该 pair 总次数 → 找出 \`threshold ≤ total\` 且尚未存在的里程碑并写入 FriendshipAchievement（pairKey + milestone 唯一）→ 提交后给搭子创建 ACHIEVEMENT 通知（每条新卡一条，actor=登记人，message = \`你们解锁了成就卡片「{title}」\`）。
- **201**：\`{ alreadyCheckedIn: false, totalCheckins, newlyUnlocked: AchievementCardView[], pair: CheckinPairView }\`；\`newlyUnlocked\` 为本次新解锁的完整卡片视图（含 partners）。
- 唯一约束冲突兜底：事务返回 P2002 时重查当日 Checkin，存在则按 200 幂等返回；否则重新抛出。
- 取消关注后不能登记，但历史 Checkin 与成就保留；重新互关后继续累计。累计不要求连续，漏打卡不清零。

### GET /api/achievements（需资料完善）
- 200 \`{ "cards": AchievementCardView[] }\`：固定 4 张（阈值 3 / 7 / 15 / 30，顺序固定）；\`unlocked\` 由至少一条该用户参与的 pair 成就记录判定；\`unlockedAt\` 取最早一次；\`partners\` 按 \`unlockedAt\` 升序；同一用户可与多对搭子分别解锁同一张卡，合并展示。

---

## 11. 校园圈（动态、评论、举报）

### 11.1 发布原创 POST /api/posts（需资料完善）
- 请求：\`{ "content": "文字", "media": [{ "type": "IMAGE", "url": "/uploads/post-image/xxx.jpg" }] }\`；\`content\` 可省略（视为空串）；\`media\` 可省略（视为空数组）。
- 规则：
  - \`content\` trim 后 0–1000 个 Unicode 码点；超过 400 \`VALIDATION_ERROR\`（\`details.fields[0].field=content\`）；敏感词 → 400 \`SENSITIVE_CONTENT\`（\`details.field=content\`）。
  - \`content\` 与 \`media\` 不能同时为空 → 400 \`VALIDATION_ERROR\`。
  - 媒体：0 个；或 1–9 个 IMAGE；或恰好 1 个 VIDEO；不可混用；>9 / 2 视频 / 混用 / 非法 URL / 前缀或扩展名不匹配 / 文件不存在 → 400 \`MEDIA_INVALID\`（\`details.field="media"\`）。IMAGE 必须位于 \`/uploads/post-image/\`（jpg/png/webp/gif），VIDEO 必须位于 \`/uploads/post-video/\`（mp4/webm），且文件必须实际存在于上传目录。
- 201 \`PostView\`（\`isOwn=true\`、\`quoted=null\`）。纯文字、纯图、文字+图、纯视频、文字+视频均支持。

### 11.2 信息流 GET /api/posts?scope=&cursor=&limit=（需资料完善）
- \`scope\`：\`school\`（默认，作者学校=当前用户学校）| \`all\`；其他值 400。
- \`limit\` 默认 10、上限 20（clamp）；\`cursor\` 见 1.4。
- 仅 ACTIVE 动态且作者 ACTIVE / 已完善 / 有 Profile；按 createdAt、id 倒序。
- 200 \`{ "items": PostView[], "nextCursor": string | null }\`。

### 11.3 详情 GET /api/posts/:id（需资料完善）
- 200 \`PostView\`；不存在 / 已下架 / 作者被禁用或未完善 → 404。
- 引用转发的原动态不可用不影响本动态可见（显示 \`quotedUnavailable=true\`）。

### 11.4 删除动态 DELETE /api/posts/:id（需资料完善，仅作者）
- 不存在 / 已删除 → 404；非作者 → 403 \`FORBIDDEN\`。
- 软删除：\`status=REMOVED\`、\`removedAt=now\`；清理 \`postId=该动态\` 的未读 LIKE / COMMENT / REPOST 通知（已读保留）。
- 200 \`{ "removed": true }\`。引用它的转发保留并显示 \`quotedUnavailable=true\`；评论 / 点赞随动态不可访问；不提供恢复。

### 11.5 引用转发 POST /api/posts/:id/repost（需资料完善）
- 请求：\`{ "content": "转发语" }\`；\`content\` 可省略（0–300 码点）；敏感词校验。
- 目标：必须是 ACTIVE 原创（\`repostOfId=null\`）且作者可用；否则 404（引用转发不可再转发，统一 404）。不可携带媒体：\`media\` 为非空数组或非数组 → 400 \`MEDIA_INVALID\`（空数组 / null 视为未携带）；未知字段 → 400 \`VALIDATION_ERROR\`。
- 201 新转发动态的 \`PostView\`（\`repostOfId=原动态id\`、\`quoted=原动态当前快照\`、\`repostCount=0\`）；若原动态作者非自己，创建 REPOST 通知（\`postId=新转发动态 id\`）。
- 新转发可被点赞 / 评论 / 作者删除；不可再次转发；不计入「二手转发」。

### 11.6 点赞 / 取消点赞
- \`POST /api/posts/:id/like\`：动态须 ACTIVE 且作者可用（否则 404）。幂等；新点赞且非自己 → 创建 LIKE 通知（postId=动态）。200 \`{ "liked": true, "likeCount": n }\`（n 为 ACTIVE 点赞者数）。
- \`DELETE /api/posts/:id/like\`：动态须可见（否则 404）。幂等；删除我的点赞并清理作者未读的来自我的 LIKE 通知（已读保留）。200 \`{ "liked": false, "likeCount": n }\`。
- 允许自赞（不产生通知）。

### 11.7 评论
- \`GET /api/posts/:id/comments?cursor=&limit=\`（需资料完善）：动态须可见（否则 404）。\`limit\` 默认 20、上限 50（clamp）。仅 ACTIVE 评论且作者 ACTIVE / 有 Profile；按 createdAt、id 倒序。200 \`{ "items": CommentView[], "total": number, "nextCursor": string | null }\`（\`total\` 为可见评论总数，不受分页 / 游标影响）。
- \`POST /api/posts/:id/comments\`（需资料完善）：\`{ "content": "…" }\`；trim 后 1–300 码点；空 / 空白 / 超长 400 \`VALIDATION_ERROR\`（field content）；敏感词 400 \`SENSITIVE_CONTENT\`；动态不可见 404。201 \`CommentView\`；非自己评论 → 给动态作者创建 COMMENT 通知（postId、commentId）。2026-12 起返回 201。
- \`DELETE /api/comments/:id\`（需资料完善）：评论作者或动态作者可删；其他 403 \`FORBIDDEN\`；评论不存在 / 已删 / 所属动态已删 → 404。软删除（\`REMOVED\`、\`removedAt\`）；清理该评论未读 COMMENT 通知；200 \`{ "removed": true }\`。

### 11.8 举报 POST /api/reports（需资料完善）
- 请求：\`{ "targetType": "POST" | "COMMENT", "targetId": 10, "reason": "SPAM" | "HARASSMENT" | "SEXUAL" | "ILLEGAL" | "FAKE" | "OTHER", "detail": "可选补充" }\`。
- 目标必须当前可见：POST → ACTIVE 且作者可用；COMMENT → 评论 ACTIVE、作者 ACTIVE 且有 Profile、所属动态可见；否则 404。允许举报自己的内容（不向自己发通知）。
- \`detail\` trim 后 ≤200 码点；空串视为 null；超长 400 \`VALIDATION_ERROR\`（field detail）。
- 同一举报人对同一目标（不论状态）唯一 → 重复 409 \`REPORT_DUPLICATE\`。
- 201 \`{ "id": 举报 id }\`；记录 \`PENDING\`、action / resolutionNote / handled* 均为 null。举报不隐藏内容、不通知被举报人、不产生通知。

---

## 12. 上传与静态资源

### POST /api/uploads（需登录；\`purpose=avatar\` 允许未完善资料，其余需资料完善）
- \`multipart/form-data\`：字段 \`file\`（单文件）+ 字段 \`purpose\` ∈ \`avatar\` | \`post-image\` | \`post-video\` | \`chat-image\`。
- 先校验 purpose（非法 400，field purpose）→ 权限（非 avatar 且未完善 → 403 \`PROFILE_INCOMPLETE\`）→ 文件存在且非空（缺失 400，field file）→ 用途大小上限（413 \`UPLOAD_TOO_LARGE\`）→ **按文件头魔数识别**（不信任扩展名 / Content-Type；不允许则 400 \`UPLOAD_INVALID_TYPE\`，details.field=file）→ 写入 \`{UPLOAD_DIR}/{purpose}/{uuid}.{ext}\`。
- 类型与上限：

| purpose | 允许的文件头 | 扩展名 | 大小上限 | 权限 |
| --- | --- | --- | --- | --- |
| avatar | JPEG / PNG / WebP | jpg / png / webp | 2MB | 登录即可（含未完善资料） |
| post-image | JPEG / PNG / WebP / GIF | jpg / png / webp / gif | 5MB | 资料完善 |
| post-video | MP4 / WebM | mp4 / webm | 50MB | 资料完善 |
| chat-image | JPEG / PNG / WebP / GIF | jpg / png / webp / gif | 5MB | 资料完善 |

- 201 \`{ "url": "/uploads/{purpose}/{uuid}.{ext}", "purpose": "avatar", "type": "IMAGE" | "VIDEO", "size": 12345 }\`。
- 文件名使用 UUID；不使用原始文件名 / 路径；扩展名由识别结果决定。超过 50MB 总上限由 Multer 拦截并返回 413 \`UPLOAD_TOO_LARGE\`；字段名错误 / 多文件 / 非 multipart 等返回 400 \`VALIDATION_ERROR\`。
- 未引用孤儿文件不清理；表情为 Unicode 文本无需上传。

### GET /uploads/{purpose}/{file}（静态只读；不经过 /api）
- 仅 GET / HEAD；\`X-Content-Type-Options: nosniff\`；禁止目录列表（\`/uploads\`、\`/uploads/avatar/\` 等返回 404 JSON）；不存在 / 非法路径返回 404 JSON \`{ error: { code: "NOT_FOUND" } }\`。
- 支持 Range 请求（\`Range: bytes=0-3\` → 206 + \`Content-Range\` + \`Accept-Ranges: bytes\`），便于视频拖动；图片 / 视频按扩展名返回 MIME。
- 种子媒体使用 \`seed-\` 前缀文件名（如 \`/uploads/avatar/seed-avatar-01.png\`），同样通过本路径托管；媒体校验接受 UUID 与 seed 两类文件名（规则：basename 小写字母、数字、连字符，且以字母或数字开头；扩展名与用途匹配且文件存在）。

---

## 13. Socket.IO 实时事件

- 连接地址：同源 \`/socket.io\`（开发经 Vite 代理 ws；生产由 Nest 托管）；握手读取 Cookie \`meet_session\`（原始 Cookie 头），校验 JWT + 查库：用户必须 ACTIVE、onboardingCompleted、存在 Profile，否则拒绝连接（客户端收到 \`connect_error\`）。
- 连接成功自动加入房间 \`user:{userId}\`；不支持客户端自定义事件（服务端不注册任何客户端事件监听，发送全部走 REST）。
- 服务端推送事件：

| 事件 | 接收者 | payload |
| --- | --- | --- |
| \`chat:message\` | 发送方与接收方（各自全部标签页） | \`{ "message": MessageView }\`（与 POST 响应中的 message 相同） |
| \`notification:new\` | 通知接收者 | \`{ "notification": NotificationView, "unreadCount": number }\`（unreadCount 为最新未读总数） |

- 管理员禁用用户时，服务端主动断开该用户房间内全部 Socket；既有 HTTP Cookie 立即 403。
- 断线重连由客户端负责：重连后刷新会话、未读计数、通知与当前会话消息；历史接口兜底；REST 始终可读写。

---

## 14. 管理后台

除 \`POST /api/admin/auth/login\` 外，全部为管理员会话（\`meet_admin_session\`）保护；用户 Cookie 一律 401 \`UNAUTHENTICATED\`。

### 14.1 概览
- \`GET /api/admin/stats\` → 200 \`AdminStats\`。各计数为实时（用户 / 白名单已使用、动态 / 评论 ACTIVE 与 REMOVED、举报 PENDING / RESOLVED、MatchDraw、Checkin、FriendshipAchievement 总数）。

### 14.2 学校
- \`GET /api/admin/schools\` → 200 \`{ "items": AdminSchool[] }\`（按 id 升序；含 whitelistCount / usedCount）。
- \`POST /api/admin/schools\`：\`{ "code": "ZX", "name": "知行大学" }\`；code 去空白转大写，2–6 位大写字母或数字；name trim 后 2–20 字符；编码 / 名称唯一。201 \`AdminSchool\`；重复 → 409 \`SCHOOL_DUPLICATE\`；格式错误 → 400 \`VALIDATION_ERROR\`。
- 不提供修改 / 删除学校（对应路由 404）。

### 14.3 白名单
- \`GET /api/admin/whitelist?schoolId=&query=&usage=&page=&pageSize=\`：
  - \`usage\` ∈ \`all\`（默认）| \`unused\` | \`used\`（非法 400）；\`schoolId\` 正整数；\`query\` 匹配学号（大写包含）或 note（包含）；\`page\` / \`pageSize\` 见 1.4。
  - 条目按 createdAt、id 倒序；\`used\` 由是否存在同校同学号用户派生；\`usedBy\` 为 \`{ id, nickname }\`（未完善用户 nickname 可为 null）。
  - 200 \`{ items: AdminWhitelistItem[], total, page, pageSize }\`（筛选后总数）。
- \`POST /api/admin/whitelist\`：\`{ "schoolId": 1, "studentNo": "2026 9001", "note": "新生" }\`；学号去空白转大写，4–20 位字母数字；学校须存在（否则 400 field schoolId）；note trim 后 ≤50 码点，空串视为 null。重复 → 409 \`WHITELIST_DUPLICATE\`。201 \`AdminWhitelistItem\`（\`used=false, usedBy=null\`）。
- \`POST /api/admin/whitelist/import\`：\`{ "csv": "schoolCode,studentNo,note\\nQH,20269001,备注\\n…" }\`（CSV 文本，前端读取文件后发送；请求体 ≤1MB）。
  - 解析：可选表头（第一行前两列为 \`schoolCode,studentNo\`，大小写不敏感；含 BOM 可）；逗号分隔；支持双引号包裹、\`""\` 转义、引号内逗号与换行；支持 \`\r\n\` / \`\n\`；跳过空行；记录从 1 开始计物理行号（含表头与空行）。
  - 每行需 2–3 列（schoolCode, studentNo, note）；schoolCode 2–6 位字母数字且学校须存在；studentNo 4–20 位字母数字（去空格转大写）；note ≤50 码点。
  - 已存在（数据库或本批更早的有效行）计入 \`skipped\`；其余行级错误记入 \`errors: [{ line, studentNo?, message }]\`，不阻断好的行；好的行写入。
  - \`totalDataRows\` 为非空数据行数（不含表头、空行）；> 1000 行 → 400 \`VALIDATION_ERROR\`（field csv）。
  - 200 \`{ "imported": 3, "skipped": 2, "errors": [{ "line": 8, "studentNo": "20269003", "message": "学校编码不存在：ZZ" }], "totalDataRows": 9 }\`。
- \`DELETE /api/admin/whitelist/:id\`：未使用 → 200 \`{ "removed": true }\`；已绑定用户 → 409 \`WHITELIST_IN_USE\`；不存在 → 404。

### 14.4 用户管理
- \`GET /api/admin/users?query=&status=&schoolId=&page=&pageSize=\`：
  - \`status\` ∈ ACTIVE | DISABLED（可选）；\`schoolId\` 可选；\`query\` 匹配昵称（原样包含）、学号（输入转大写包含）、学校名称（包含）、学校编码（转大写包含）。
  - 按 createdAt、id 倒序；包含被禁用与未完善用户；200 \`{ items: AdminUserItem[], total, page, pageSize }\`。
- \`PATCH /api/admin/users/:id/status\`：\`{ "status": "DISABLED" | "ACTIVE" }\`；幂等；200 \`AdminUserItem\`；不存在 404；非法状态 400。
  - 禁用：立即生效（既有 Cookie 403、Socket 断开）；其动态 / 评论 / 点赞 / 关注关系等保留但不展示；启用后恢复可见与关系（可能保持互关并恢复聊天）。不删除任何数据。

### 14.5 举报处理
- \`GET /api/admin/reports?status=&page=&pageSize=\`：\`status\` ∈ \`PENDING\`（默认）| \`RESOLVED\` | \`ALL\`（非法 400）；按 createdAt、id 倒序；200 \`{ items: AdminReportItem[], total, page, pageSize }\`；\`target\` 为实时快照（内容 / 作者 / 当前状态 / 媒体数 / 所属动态状态）；目标已不存在时 \`target=null\`。
- \`POST /api/admin/reports/:id/resolve\`：\`{ "action": "REMOVE_CONTENT" | "DISMISS", "note": "可选备注" }\`（note trim 后 ≤200 码点，空视为 null）。
  - 仅 \`PENDING\` 可处理，否则 409 \`REPORT_ALREADY_HANDLED\`；不存在 404。
  - \`REMOVE_CONTENT\`：目标为 ACTIVE 动态 → \`REMOVED\`，写 \`removedAt\`、\`removedByAdminId\`、\`removalReason = note ?? "被举报内容经管理员审核后下架"\`；目标为 ACTIVE 评论 → \`REMOVED\`、\`removedAt\`、\`removedByAdminId\`（评论无 removalReason 字段）；清理相关未读通知（动态：\`postId=动态\` 的 LIKE / COMMENT / REPOST；评论：\`commentId=评论\` 的 COMMENT）。目标已由用户删除 / 已下架时仍可处理并记录，不报错、不恢复内容。
  - \`DISMISS\`：不改动目标、不清理通知（仅记录处理信息并通知举报人）。
  - 两种操作均：\`status=RESOLVED\`、\`action\`、\`resolutionNote\`、\`handledByAdminId\`、\`handledAt\`；并给举报人创建 REPORT_RESULT 通知（即使举报人已禁用也保留记录；举报人不存在则跳过）。
  - 200 处理后的 \`AdminReportItem\`。
  - 管理端不提供「浏览全部动态并任意下架」入口；下架仅通过举报处理或用户自行删除。

---

## 15. 安全、限制与测试支持

- 密码：bcryptjs（cost 10）；不返回哈希、不记录明文；登录失败统一 401。
- 输出安全：公开资料 / 动态 / 评论 / 聊天 / 通知均不返回学号、生日、期望性别、密码；错误不返回堆栈 / SQL / 敏感词表；上传目录禁止目录列表并设置 nosniff；媒体 URL 白名单（前缀 + 文件名规则 + 文件存在）。
- 越权：所有身份取自会话；删除 / 修改 / 标记已读等均在服务端校验归属；管理员接口与用户接口 Cookie / 密钥隔离。
- 本地演示限制（不承诺）：无 CSRF Token（依赖同源 + SameSite=Lax + JSON 写操作）；本地 HTTP（\`COOKIE_SECURE=false\`）；无密码找回 / 2FA / 登录设备管理；Socket.IO 单实例内存适配器；视频时长仅前端校验（服务端仅类型 + 50MB）；敏感词表为本地基础词表（\`apps/api/src/content/sensitive-words.txt\`）；私聊内容不做敏感词 / 审核；无孤儿文件清理。
- 测试专用可注入项（不影响生产默认）：
  - 环境变量 \`THROTTLE_DEFAULT_LIMIT\`：覆盖全局每 IP 限流（默认 300；测试常用 10000 或小值验证 429）。
  - Nest provider token \`CLOCK\`（\`src/common/clock.ts\`）：\`() => Date\`，控制打卡日期键 / 今日消息 / 各 createdAt；测试用 \`overrideProvider(CLOCK)\`。
  - Nest provider token \`MATCH_RNG\`（\`src/modules/matching/matching.rng.ts\`）：\`() => number\`，控制加权随机；默认 \`Math.random\`；测试用 \`overrideProvider(MATCH_RNG)\`。
  - 测试环境变量：\`DATABASE_URL\`、\`UPLOAD_DIR\`、\`WEB_DIST_DIR\`、\`APP_TIMEZONE\`、\`COOKIE_SECURE\`、\`JWT_SECRET\`、\`ADMIN_JWT_SECRET\`。
- 数据隔离：测试使用 \`data/test/run-xxx/\` 下的独立 SQLite（\`node:sqlite\` 执行 \`apps/api/prisma/schema.sql\`）与独立 \`uploads/\`；不读写 \`data/meet.db\` 与 \`data/uploads\`；关闭应用后清理。
- 运行数据：\`data/meet.db\`、\`data/uploads/{purpose}/\`（均 git 忽略）。

---

## 16. 与实现相关的补充说明（契约固化）

1. \`PUT /api/users/me/profile\` 与 \`PATCH /api/users/me/preferences\` 返回完整 \`Me\`（\`{ user, profile, stats }\`），与 \`GET /api/users/me\` 一致。
2. \`GET /api/schools\` 返回 \`{ items: School[] }\`；\`GET /api/admin/schools\` 返回 \`{ items: AdminSchool[] }\`。
3. 关注 / 取关返回 \`Relationship\`（\`{ isFollowing, isFollowedBy, isMutual }\`，不含 \`isSelf\`）；公开资料 / 匹配 / 列表中的关系含 \`isSelf\`。
4. \`POST /api/chat/:peerId/read\` 的 \`unreadCount\` 为**聊天未读总数**（非单会话）；单条 / 全部已读通知返回 \`{ unreadCount }\`。
5. 通知 REPOST 的 \`postId\` 指向**新转发动态**；删除原动态不清理该 REPOST 未读，删除转发动态时清理（\`postId=转发动态\`）；删除原动态清理 \`postId=原动态\` 的 LIKE / COMMENT。
6. 敏感词 / 上传类型错误 / 媒体错误的 \`details\` 形状：\`SENSITIVE_CONTENT → { field }\`；\`UPLOAD_INVALID_TYPE → { field: "file" }\`；\`MEDIA_INVALID → { field: "media" }\`；\`VALIDATION_ERROR → { fields: [{ field, message }] }\`；\`NO_MATCH_CANDIDATES → { field: "criteria" }\`。
7. 头像 URL 非法、聊天图片 URL 非法 → 400 \`VALIDATION_ERROR\`（\`details.fields\` 对应字段；不返回 \`MEDIA_INVALID\`，该码专用于动态媒体）；群组 / 评论媒体为 \`MEDIA_INVALID\`。
8. 引用转发的 \`media\` 仅在非空或非数组时返回 \`MEDIA_INVALID\`；\`media: []\` / \`null\` 视为未携带。
9. 未完善资料用户访问需要资料完善的接口 → 403 \`PROFILE_INCOMPLETE\`（守卫在 DTO 校验之前执行）。
10. 学号规范：注册 / 登录 / 白名单新增 / CSV 导入均去空白并转大写；登录不套用密码强度规则（统一 401）。
11. \`CHECKIN\` 相关：新登记 201、重复 / 并发 200；\`newlyUnlocked\` 仅包含本次新解锁的卡；伙伴通知逐卡一条。
12. 动态 / 评论 / 打卡 / 消息等业务时间均取自注入时钟；数据库写入统一使用 Prisma DateTime（SQLite 存整数毫秒），游标比较与排序稳定。
