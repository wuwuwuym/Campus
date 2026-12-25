# 觅特meet 校园学生交友平台 Implementation Plan

> **工具链执行注记（2026-12-25 实测）**：当前沙箱下 esbuild/tsx/Prisma schema-engine 等通过 Node 子进程管道启动的程序会 EPERM；因此实际工具链为：shared 用 tsc 输出 CJS（web 用 alias 指向 shared/src）；前端 Vite 8.4.6 + Vitest 5.1.2（pool: 'threads'，config 放 apps/web）；API 用 tsc 构建、ts-node 开发/seed、Jest --runInBand；SQLite 结构用 apps/api/prisma/schema.sql 经 Node 内置 node:sqlite 应用（scripts/db-deploy.mjs），不使用 prisma migrate；Prisma 只跑 generate。依赖已安装（pnpm 11，nodeLinker: hoisted，root node_modules）。禁止新增依赖或使用 esbuild/tsx/tsup/nest CLI/Vite 7；不使用 git 写操作。其余契约不变。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Executed in this session with Agent Teams; steps use checkbox syntax for tracking. The design spec is the single source of behavior: docs/superpowers/specs/2026-12-25-meet-campus-friend-platform-design.md.

**Goal:** 交付可本地运行、可演示、可测试的「觅特meet」PC Web 校园交友平台，覆盖注册/资料引导、自选条件扭蛋配对、关注互关、实时私聊、每日打卡与共享成就卡、校园圈与互动、通知、举报处理与轻量管理后台，并按 Git/CHANGELOG 约定记录功能改动。

**Architecture:** pnpm workspace 单仓库：packages/shared 提供常量、类型与纯领域函数；apps/api 为 NestJS 11 + Prisma 6 + SQLite + Socket.IO 模块化后端；apps/web 为 Vue 3 + Vite 7 + Pinia + Naive UI + 自定义设计系统的 PC Web。开发时 Vite 代理到 Nest；生产由 Nest 单端口托管前端构建产物、上传文件与 Socket.IO。运行数据位于根目录 data/（不入库）。

**Tech Stack:** Node.js ≥ 20.19（本机 24.15）、pnpm 11、TypeScript 5.9、NestJS 11.2.15、Prisma 6.19.3 + SQLite、Socket.IO 4.8.4、Jest 29 + ts-jest + Supertest、Vue 3.5.48、Vite 7.3.8、Pinia 3.0.4、Vue Router 4.6.5、Naive UI 2.45.3、Axios 1.23、lucide-vue-next 1.0.0、Vitest 3.2.7 + @vue/test-utils + jsdom、tsup 8.5、tsx 4.23。

## Global Constraints

- 行为以设计规格为准；实现与规格冲突时先停下报告 Lead，不自行改需求。规格：docs/superpowers/specs/2026-12-25-meet-campus-friend-platform-design.md。
- 品牌「觅特meet」；中文界面；PC 桌面优先（≥1180px，优化 1280–1600px）；不做手机端；不加载外链字体、图片、视频、CDN、AI 或第三方运行时服务。
- 运行数据只在 data/meet.db 与 data/uploads/；.env 不入库；node_modules、dist、coverage、数据库、上传、日志、.superpowers 不入库。
- 依赖使用本计划锁定的已知兼容版本（Nest 11、Prisma 6、TS 5.9、Vite 7、Vitest 3、Pinia 3 等），不要升级到 registry 最新大版本（Nest 12 / Prisma 8 / Vite 8 / TS 7 等）。
- Git：实现代理禁止执行 git add / commit / push / reset 等写操作；Lead 统一审查并提交，每个功能切片独立提交并同步更新 CHANGELOG.md；只有 Lead 在验证后打标签。
- 种子账号：主账号青禾大学 20230101「林小满」；管理员 admin / MeetAdmin@123456；演示用户密码 Meet@123456（.env 可覆盖）。虚构学校：青禾大学 QH、临江大学 LJ、星屿大学 XY、云麓大学 YL。
- 权限：Cookie 名 meet_session（用户）与 meet_admin_session（管理员），HttpOnly、SameSite=Lax、7 天；管理员接口不用用户 Cookie。主功能要求资料完善（403 PROFILE_INCOMPLETE）；例外：auth/me、users/me、users/me/profile PUT、uploads purpose=avatar、logout、公开学校、注册、登录、健康检查。
- 业务硬规则：性别偏好双向硬过滤；匹配四项必填，各 IGNORE/PREFER/REQUIRE；完全契合=四项 REQUIRE；软排除=已关注+最近 5 次 MatchDraw，空则回退；无候选 422 且不写记录。互关=双方 Follow；发送消息/打卡需互关；取消关注后历史只读；打卡需当天双方各发过至少一条消息；每位好友每天 1 次；成就 3/7/15/30 双方共享，漏打卡不清零。动态：文字 ≤1000，最多 9 图或 1 视频（不混用），引用转发仅可转发 ACTIVE 原创且无媒体；评论 1–300；举报唯一（reporter+target）。
- 上传：头像 ≤2MB，动态图/聊天图 ≤5MB，视频 ≤50MB；按文件头识别（JPEG/PNG/WebP/GIF；MP4/WebM）；UUID 文件名或种子 seed- 前缀；purpose 前缀隔离；视频时长仅前端校验 60 秒。
- 时区：打卡与今日消息按 APP_TIMEZONE（默认 Asia/Shanghai）日期键；存储 UTC。
- 错误响应统一 { error: { code, message, details? } }；错误码与 HTTP 状态按规格 4.5。所有越权/状态校验在服务端执行。
- 环境：Node 24 + Windows + 中文路径（E:/study/代码/Campus）；代码与文档 LF；路径用 node:path / fileURLToPath，不硬编码盘符。
- 测试隔离：API 测试使用独立 SQLite 测试文件与临时 uploads 目录，不读写 data/meet.db / data/uploads；结束清理；Jest 顺序运行。种子校验测试在隔离库执行 seed。
- 完成切片后运行相关测试与类型检查；最终 Lead 运行 pnpm verify（typecheck + test + build）。未实际运行不得声称通过。
- 文案不承诺脱单/灵魂伴侣；星座/MBTI 标注为趣味参考；学号、生日、偏好、密码、私聊不对外泄露（管理员也不可读私聊）。
- 写作用域：Lead 拥有根配置、packages/shared、scripts、README、CHANGELOG、docs 最终整合；api 代理拥有 apps/api/**；web 代理拥有 apps/web/**；media 代理拥有 apps/api/prisma/seed-assets/** 与 docs/samples/**。跨域改动通过消息请求 Lead；不要修改规格文件。

## 执行模式（Agent Teams）

1. Lead 先完成 Task 1（workspace、共享契约、依赖安装、基础脚本）并提交。
2. Lead 创建共享任务并启动 api（Task 2 + 5）、web（Task 3）、media（Task 4）；三者写作用域互不重叠，可并行。
3. 各代理按切片实现并运行相关测试，把进度/阻塞/接口疑问通过消息发给 Lead；禁止 git commit。
4. Lead 在切片/里程碑完成并确认测试后更新 CHANGELOG 并提交；跨模块契约问题由 Lead 裁决并通知。
5. 全部功能完成后 Lead 启动 QA/评审（Task 6）：独立运行 pnpm verify、种子校验、关键 API 冒烟、UI 走查（可行时用 Playwright 截图）；修复缺陷后打 v0.1.0-demo。
6. 进度记录在 .superpowers/sdd/meet-plan/progress.md（git 忽略；Lead 维护），避免上下文压缩后重复工作。

## 文件结构与写作用域

    Campus/
      package.json  pnpm-workspace.yaml  tsconfig.base.json
      scripts/setup.mjs  scripts/reset-data.mjs
      packages/shared/{package.json,tsconfig.json,tsup.config.ts,src/{index,constants,types,domain}.ts}
      apps/api/{package.json,tsconfig.json,tsconfig.build.json,nest-cli.json,.env.example,jest.config.cjs?}
      apps/api/prisma/{schema.prisma,migrations/**,seed.ts,seed-assets/{avatars,posts,video}/**}
      apps/api/src/{main.ts,app.module.ts,config/**,common/**,modules/{auth,schools,users,uploads,matching,follows,notifications,chat,checkins,posts,admin}/**,content/sensitive-words.txt}
      apps/api/test/{helpers/**,*.spec.ts}
      apps/web/{package.json,vite.config.ts,tsconfig.json,tsconfig.node.json,index.html}
      apps/web/src/{main.ts,App.vue,router/**,stores/**,api/**,services/**,composables/**,styles/{tokens,base}.css,components/{brand,common,motion,match,feed,chat,friends,profile,notifications,admin}/**,pages/**,assets/**,__tests__/**}
      apps/web/public/**
      docs/{api.md,database.md,demo-accounts.md,samples/whitelist-import.csv,superpowers/specs/...,superpowers/plans/...}
      data/（git 忽略，仅 .gitkeep）
      README.md  CHANGELOG.md

- 文件按职责拆分，避免一个文件包办多个模块；服务端每个领域一个 Nest 模块；前端页面与可复用组件分离；代码标识符英文 camelCase/PascalCase，UI 文案中文。
- shared 契约变更只能由 Lead 执行；api/web 若缺导出或类型，向 Lead 发消息说明。

## 共享契约（Task 1 产出；api/web 直接复用）

- 常量：MBTI_TYPES（16：INTJ,INTP,ENTJ,ENTP,INFJ,INFP,ENFJ,ENFP,ISTJ,ISFJ,ESTJ,ESFJ,ISTP,ISFP,ESTP,ESFP）；ZODIAC_SIGNS（ARIES..PISCES）与中文；PERSONALITY_TAGS（慢热、外向、理性、感性、计划控、随性、直球、细腻、安静、热情、好奇、松弛、认真、幽默、独立、体贴）；PERSONALITY_COMPLEMENTS（[慢热,外向],[理性,感性],[计划控,随性],[直球,细腻],[安静,热情],[独立,体贴]）；HOBBIES（28 个，按规格 6.2.2）；GRADES 与中文；GENDERS；GENDER_PREFERENCES；MATCH_MODES；MATCH_PRESETS（perfect=完全契合、easy=轻松优先、random=缘分随机）；REPORT_REASONS；NOTIFICATION_TYPES；ACHIEVEMENT_CARDS（first-meet/3/同频初遇/coral、tacit-bubble/7/默契冒泡/mint、heartbeat-bubble/15/心动气泡/butter、together-planet/30/长伴星球/lilac，含 subtitle/description 按规格）；LIMITS；REQUIRE_THRESHOLDS（mbti 75、zodiac 85、personality 60、hobby 60）；OVERALL_WEIGHTS（0.30/0.15/0.25/0.30）。
- 纯函数（domain.ts，按规格 6.2.2）：
  - getZodiac(birthDate): ZodiacSign；zodiacCompatibility(a,b): number（相生 100、同元素 85、其他 40；火↔风、土↔水）。
  - mbtiCompatibility(a,b): { score, matchedDims }（E/I 反、S/N 同、T/F 反、J/P 同；score=matched*25）。
  - personalityCompatibility(a,b): { score, shared, complementaryPairs }（共同 c + 互补对 p（每对只计 1 次）；s=c+p；s≥1 时 60+round(40*min(1,s/min(lenA,lenB)))，否则 0，封顶 100）。
  - hobbyCompatibility(a,b): { score, shared }（共同 c；c≥1 时 60+round(40*min(1,c/min(lenA,lenB)))，否则 0，封顶 100）。
  - computeCompatibility(viewer, candidate): { total, dimensions:{mbti,zodiac,personality,hobby}, highlights:{sharedHobbies,sharedPersonalityTags,complementaryPairs} }；total=round(0.30*mbti+0.15*zodiac+0.25*personality+0.30*hobby)。
  - meetsRequirements(criteria, compatibility): boolean（REQUIRE 维度得分 ≥ 门槛）；computeWeight(criteria, compatibility): number（1+2*Σ(score/100 for PREFER)）。
  - pickWeighted(candidates:{item,weight}[], rng?): item（默认 Math.random；权重 >0；边界安全）。
  - applyPreset(preset): MatchCriteria；detectPreset(criteria): MatchPresetKey|null；acceptsGender(preference, ownGender, otherGender)；bothAcceptGenders(viewer, candidate)。
  - getDateKey(date, timeZone?): YYYY-MM-DD（默认 Asia/Shanghai，Intl en-CA）；getNextMilestone(total): AchievementCard|null；getCardsUnlockedAt(total): AchievementCard[]。
- 类型（types.ts）：按规格 7 节定义：ApiError、School、Identity、Me、ProfileView、PublicProfile、PostView、PostMedia、QuotedPost、CompatibilityBreakdown、MatchCriteria、MatchDrawView、ConversationView、MessageView、CheckinPairView、CheckinFriendView、AchievementCardView、NotificationView、FollowRelationship、Admin 列表项、分页包装（items/nextCursor/total/page/pageSize 等）。字段名严格与规格/本计划一致；api/web 不得私自重命名 JSON 字段；shared 不引入 Node 专属模块。

## 关键 API 契约

完整接口表见规格第 7 节；以下为补充约束，路径/方法/状态码严格按规格。

- 基础：GET /api/health → { status: "ok" }。全局前缀 /api；JSON 请求体上限 1MB（multipart 上传最大 50MB）。CORS 不启用。
- Auth：POST /api/auth/register | login | logout；GET /api/auth/me。注册/登录 body { schoolId, studentNo, password }；注册成功即登录并返回身份；登录返回身份含 onboardingCompleted。限流：登录/注册/管理员登录 10 次/分钟/IP；全局 300/分钟/IP；超限 429。管理员：POST /api/admin/auth/login | logout；GET /api/admin/auth/me。
- Users/Profile：GET /api/users/me（允许未完善，profile 可 null）；PUT /api/users/me/profile（允许未完善，完整提交后 onboardingCompleted=true）；PATCH /api/users/me/preferences（{ preferredGender }，资料存在）；GET /api/users/:id（直接返回 PublicProfile）；GET /api/users/:id/posts（分页）。PUT profile：nickname, avatarUrl?, gender, birthDate, mbti, personalityTags[], hobbies[], bio?, major?, grade?, preferredGender。服务端算 zodiac；昵称/简介/院系敏感词；头像必须为 null 或合法 /uploads/avatar/ 文件。
- Uploads：POST /api/uploads（multipart：file + purpose=avatar|post-image|post-video|chat-image）→ { url, purpose, type, size }；按规格 4.7。
- Matching：POST /api/matching/draw { criteria:{mbti,zodiac,personality,hobby} } → { draw:{ id, createdAt, criteria, compatibility:{total,dimensions,highlights}, target:PublicProfile } }；无候选 422 NO_MATCH_CANDIDATES（不写记录）；双向性别、软排除/回退、最近 5 条按 6.2.3；GET /api/matching/history?limit=10 → { items }（≤20，过滤不可用目标）。
- Follows：POST/DELETE /api/follows/:userId → { isFollowing, isFollowedBy, isMutual }；GET /api/follows/friends|following|followers → { items }；自关注 400；目标不可用 404；幂等；通知与清理按 6.3/6.7。
- Notifications：GET /api/notifications?unreadOnly=&cursor=&limit= → { items, unreadCount, nextCursor }；GET unread-count → { unreadCount }；POST :id/read；POST read-all；NotificationView 与 link/actor 规则按 6.7。
- Chat：GET /api/chat/conversations → { items: ConversationView[], totalUnread }；GET /api/chat/unread-count → { unreadCount }；GET/POST /api/chat/:peerId/messages；POST /api/chat/:peerId/read → { unreadCount }（当前用户聊天未读总数，前后端一致并在 docs 注明）；Socket 事件 chat:message（双方）、notification:new（接收者），payload 与去重按 4.6/6.4/6.7。
- Checkins/Achievements：GET /api/checkins/friends → { items }；GET /api/checkins/pair/:peerId → CheckinPairView；POST /api/checkins/:peerId → { alreadyCheckedIn, totalCheckins, newlyUnlocked: AchievementCardView[], pair: CheckinPairView }；GET /api/achievements → { cards: AchievementCardView[] }；幂等、事务、唯一约束、伙伴通知与 Socket 推送。
- Posts：POST /api/posts { content?, media? } → PostView；GET /api/posts?scope=school|all&cursor=&limit= → { items, nextCursor }；GET /api/posts/:id → PostView；DELETE /api/posts/:id → { removed:true }；POST /api/posts/:id/repost { content? } → PostView；POST/DELETE /api/posts/:id/like → { liked, likeCount }；GET /api/posts/:id/comments?cursor=&limit= → { items, total, nextCursor }；POST /api/posts/:id/comments { content } → CommentView；DELETE /api/comments/:id → { removed:true }；POST /api/reports { targetType, targetId, reason, detail? } → { id }。PostView 字段按规格 7；引用转发与删除/禁用/通知清理按 6.6/6.7；排序 createdAt desc, id desc。
- Admin：GET stats；GET/POST schools；GET/POST/DELETE whitelist；POST whitelist/import { csv }；GET users；PATCH users/:id/status；GET reports（默认 PENDING）；POST reports/:id/resolve { action, note? }；权限/CSV/禁用失效/通知/统计按 6.8。
- Cursor：base64url(JSON.stringify({ createdAt: ISO, id }))；where OR [{createdAt < t},{createdAt = t, id < id}]；nextCursor ?? null。管理端 page/pageSize。
- Socket：cookie meet_session；握手校验 ACTIVE + 资料完善；加入 user:{id}；只服务端推送；不处理客户端事件；测试用 socket.io-client 带 Cookie。
- 管理员与用户 Cookie/JWT 分离（不同 secret，payload { sub, typ }，7 天）。

## 视觉与前端契约

- 设计令牌与风格按规格 3.1–3.5：奶油纸 #FFF8ED、墨 #2E2438、珊瑚 #FF7B67、薄荷 #5FC7B2、奶油黄 #FFD469、淡紫 #B9A7FF、气泡蓝 #A8D8F0；圆角卡片 + 1.5px 墨线 + 偏移硬阴影；仅系统字体栈 + 楷体装饰回退；不加载在线字体/图片。
- 品牌字标、扭蛋机、泡泡机、贴纸、插画、空状态全部本地 SVG/CSS；动态交互：BubbleField、BubbleMachine（点击吹 6–8 个带短句泡泡、可戳破、冷却 500ms、上限 24）、CapsuleMachine（idle→drawing→capsule-ready→opening→revealed；error 复位；最短动画 1250ms；点击胶囊才开壳；减少动态直接揭晓）、TiltCard 结果/成就卡、PostCard 点赞粒子/关注三态、成就解锁层；prefers-reduced-motion 降级；清定时器。
- 路由与页面按规格 8.1：/login /register / /onboarding /match /feed /messages /messages/:peerId /friends /me /profile/:id /settings/profile /notifications /admin/login /admin /admin/schools /admin/users /admin/reports /:pathMatch(.*)*。
- /friends 四页签 ?tab=friends|following|followers|achievements（默认 friends）；/feed?post=ID 打开详情弹层；/match 默认「轻松优先」；/onboarding 三步；管理后台独立布局与守卫。
- 左侧导航：缘分扭蛋、校园圈、消息（聊天未读）、搭子与成就、我的主页；顶部/侧栏通知铃铛（通知未读）与用户菜单。
- API 客户端：Axios baseURL /api，withCredentials true；401 清状态跳登录；403 ACCOUNT_DISABLED 提示并登出；403 PROFILE_INCOMPLETE 跳 /onboarding；统一 ApiError。Socket 登录后连接，登出/401 断开；重连刷新；断开时顶部轻提示条不阻塞。
- 消息：会话列表（无搜索）；只读历史；Enter 发送/Shift+Enter 换行；500 字；表情面板（本地 emoji）；图片上传发送；历史加载更多；未读/已读（页面可见时；visibilitychange 补调）；自动滚动与新消息按钮；打卡仅互关显示；解锁弹层。
- 前端测试（Vitest + @vue/test-utils + jsdom）：gacha 状态机（mock API/timers/reduced motion/错误/无候选/重复点击）、条件面板/预设、消息去重与未读、PostCard 点赞乐观回滚、成就卡/搭子卡渲染、BubbleMachine 冷却/上限、API 错误归一化/格式化/码点计数；vue-tsc 与 vite build 通过；测试不依赖真实 API。
- 动效可自由打磨但保持可读/键盘可达/aria/focus-visible/减少动态；不引入 Three.js 等重库。管理后台用 Naive UI 表格/分页/弹窗 + 品牌感样式。

## Task 1: Workspace 基座与共享契约（Lead）

**Files:** 根 package.json、pnpm-workspace.yaml、tsconfig.base.json、scripts/setup.mjs、scripts/reset-data.mjs、packages/shared/**、apps/api/.env.example、CHANGELOG.md、.gitignore（追加 .superpowers/）。  
**Steps:**
- [ ] 写根 package.json（scripts：setup、dev、build、start、typecheck、test、test:api、test:web、verify、build:shared、db:seed、db:reset；packageManager pnpm@11.7.0）与 pnpm-workspace.yaml（apps/*、packages/*）。
- [ ] 写 packages/shared：constants.ts、types.ts、domain.ts、index.ts、tsup.config.ts、package.json（name @meet/shared；main dist/index.cjs、module dist/index.mjs、types dist/index.d.ts；exports 三条件）；tsup 构建通过。
- [ ] 写根 scripts/setup.mjs（复制 .env.example 若 env 不存在；建 data/uploads；构建 shared；prisma generate；migrate deploy；seed）与 scripts/reset-data.mjs（删除 data/meet.db* 与 data/uploads/*；保留 seed-assets；随后迁移+seed；用 fileURLToPath 与 node:path）。
- [ ] 写 apps/api/.env.example（键值按规格 4.9：PORT、DATABASE_URL、UPLOAD_DIR、WEB_DIST_DIR、APP_TIMEZONE、COOKIE_SECURE、JWT_SECRET、ADMIN_JWT_SECRET、DEMO_USER_PASSWORD、DEMO_ADMIN_USERNAME、DEMO_ADMIN_PASSWORD）。
- [ ] 安装依赖（pnpm install），验证 shared 构建与脚本可运行；提交基座（CHANGELOG 增加实施计划与基座条目）；commit “chore(workspace): 搭建 monorepo 基座与共享领域契约”。
**验证：** pnpm build:shared；node 快速 import 检查；后续由 API 单测覆盖 domain。  
**产出：** 可构建的 shared 与根脚本；应用依赖可安装；.env 与 data 不入库。

## Task 2: 后端 API（api 代理，写作用域 apps/api/**）

**Files:** apps/api/package.json、tsconfig*.json、nest-cli.json、jest 配置、prisma/schema.prisma、prisma/migrations/**、src/**、test/**、docs/api.md、docs/database.md。不得改 shared/web/根配置/seed-assets。  
**Interfaces:** Consumes @meet/shared；Produces REST + Socket.IO 契约按规格 7 与关键 API 契约；给 web 联调；seed.ts 供 Task 5。  
**Slices & Steps:**
- [ ] 2.1 启动与模型：Prisma schema 完整实现规格 5.2（模型、唯一约束、索引；SQLite；枚举存字符串）；迁移；PrismaService；env 校验；main.ts（/api 前缀、cookie-parser、1MB JSON、ValidationPipe whitelist/transform、统一异常过滤器、静态 /uploads nosniff/Range、WEB_DIST_DIR SPA 回退、CORS 关闭）；app.module 汇总；/api/health。
- [ ] 2.2 认证/学校/用户/资料/上传：AuthModule（注册/登录/登出/me；管理员登录/登出/me；JWT Cookie；guard/decorator；限流）；SchoolsModule；UsersModule（PUT/PATCH/GET；zodiac；敏感词；公开资料与统计；/users/:id；/users/:id/posts）；UploadsModule（4 用途、文件头识别、大小/purpose 校验、UUID/seed 命名、落盘、URL 校验辅助）；AuthGuard / ProfileCompleteGuard / AdminAuthGuard；错误码按规格 4.5。
- [ ] 2.3 匹配：MatchingModule（draw/history；双向性别；软排除与回退；权重；422；写入 MatchDraw）；复用 shared 函数；历史过滤不可用目标、实时关系。
- [ ] 2.4 关注/通知：FollowsModule；NotificationsModule（创建/列表/unread/已读/read-all/link 计算/actor 解析/Socket 推送）；通知类型与清理按 6.7；Socket 房间 user:{id}（可与 ChatGateway 共享网关或独立 gateway，保证 join 与事件）。
- [ ] 2.5 聊天：ChatModule（conversations、unread-count、messages、send、read；互关校验；只读历史；禁用对端 404；图片 URL 校验；未读算法；lastReadMessageId 只增不减）；ChatGateway（cookie 握手、ACTIVE+完善、join 房间、chat:message/notification:new 推送；无客户端事件）；socket.io-client 测试。
- [ ] 2.6 打卡/成就：CheckinsModule（pair、friends、POST 登记；双方当日发言；事务+唯一约束幂等；3/7/15/30 解锁；双方共享；ACHIEVEMENT 通知+推送；成就聚合与伙伴）；shared.getDateKey；跨日正确性。
- [ ] 2.7 校园圈：PostsModule（原创、引用转发、feed、详情、删除、点赞/取消、评论/删除、举报）；媒体数量/类型/URL 校验；敏感词文件与归一化；计数与禁用作者过滤、quotedUnavailable、通知与清理；按 6.6/6.7。
- [ ] 2.8 管理后台：AdminModule（stats、schools、whitelist CRUD/CSV、users 搜索/状态、reports 默认 PENDING/处理）；CSV 解析（表头/空行/双引号/上限 1000/跳过重复/行错误）；禁用用户断开 Socket；举报结果通知；全部 AdminAuthGuard；按 6.8。
- [ ] 2.9 测试与文档：按规格 12.1 编写 unit + API 集成 + Socket + uploads（独立测试库/临时上传/顺序运行/清理/自建夹具，不依赖 demo seed）；种子校验测试可留给 Task 5；docs/api.md 与 docs/database.md 写入根 docs/ 或按 Lead 指定位置（默认 docs/api.md、docs/database.md，api 代理可直接写 docs/ 这两个文件，其他 docs 文件不动）。
- [ ] 与 web 联调：确认字段/状态；修复接口问题；记录到报告。
**验证：** pnpm --filter @meet/api test；pnpm --filter @meet/api build；tsc --noEmit（若脚本）。  
**提交：** 代理不 commit；Lead 按切片提交：schema+auth/users/uploads → matching/follows/notifications → chat/checkins → posts/admin → docs/tests。CHANGELOG 由 Lead 更新。

## Task 3: 前端 Web（web 代理，写作用域 apps/web/**）

**Files:** apps/web/**（package.json、vite.config.ts、tsconfig、index.html、src/**、public/**、组件测试）。不得改根配置、shared、apps/api、docs（可读）。  
**Interfaces:** Consumes 规格 7 API 契约、@meet/shared 常量/类型、Socket 事件与 Cookie 会话；Produces 可联调的完整 PC Web。  
**Slices & Steps:**
- [ ] 3.1 基础与设计系统：Vite + Vue + TS + Pinia + Router + Naive UI；vite proxy（/api、/uploads、/socket.io ws）；tokens.css（品牌色/字阶/圆角/阴影/间距/字体栈）；base.css（reset、纸纹、focus-visible、滚动条、reduced-motion）；AppShell（侧栏品牌字标+导航+通知铃铛+用户卡；氛围泡泡）；品牌 SVG（字标、扭蛋机、泡泡机、贴纸、空状态、favicon）；通用组件（MeetButton/Pill/Sticker/TiltCard/AvatarBubble/EmptyState/ErrorState/Skeleton/PageHeader/ConfirmDialog 等）；API 客户端（Axios、ApiError、401/403 处理）；Pinia stores（auth、me/profile、matching、feed、chat、notifications、social、admin）；socket service（连接/断开/事件/重连/去重辅助）；路由与守卫（规格 8.1、onboarding gate、admin 独立会话、404）。
- [ ] 3.2 登录/注册/引导：左右分屏品牌视觉；表单校验、显示密码、错误提示、loading；注册→/onboarding；三步引导（基础资料/生日星座预览/头像上传/性别；性格与爱好数量限制；简介与偏好/预览卡）；PUT profile→/match；/settings/profile 编辑（学校学号只读）；切换步骤不丢输入；不写入 localStorage 资料草稿。
- [ ] 3.3 缘分扭蛋：/match 双栏；条件面板（性别偏好即时 PATCH；四行三档；三预设；摘要）；扭蛋机 SVG/CSS + 状态机（idle/drawing/capsule-ready/opening/revealed/error；最短 1250ms；失败复位；重复点击禁用；条件锁定 + 请求快照；减少动态跳过动画）；点胶囊开壳；结果弹层（TiltCard、同频指数、四维明细、共同/互补标签、关注/互关/发消息、查看主页、再扭一次）；无候选提示与一键放宽；最近记录 ≤10 条回看；泡泡机（6–8 句泡泡、戳破、冷却 500ms、上限 24、每页一个 + 右栏/庆祝复用）；氛围泡泡。
- [ ] 3.4 校园圈与通知：/feed（同校圈/全站广场，?scope 同步；发布弹层：文本、最多 9 图、1 视频、互斥、上传预览/失败重试；发布后插入/刷新）；PostCard（作者/关注三态、正文折叠、媒体网格/视频、引用卡与不可用占位、点赞乐观更新+泡泡粒子+失败回滚、评论、转发仅原创、举报/删除）；详情弹层（?post=ID、评论最新优先/加载更多/发布/删除、举报）；举报弹层（原因+说明）；右栏个人名片、成就进度、BubbleMachine、静态小贴士；/notifications（全部/未读、全部已读、点击标记已读并跳转、分页/空态、Socket 更新）。
- [ ] 3.5 消息：/messages 两栏；会话列表（互关空会话、只读历史、未读角标、摘要/时间/选中）；聊天窗口（头部资料/查看主页/取关/打卡控件；消息文本/图片、日期分隔、加载更早、自动滚动/新消息按钮；只读横幅与禁用输入；输入区自动增高/Enter 发送/Shift+Enter 换行/500 字/表情面板/图片上传/发送 loading/失败保留；未读清零与页面可见性；Socket 去重、重连；不可访问状态/空引导）；打卡按钮状态与登记、解锁弹层、刷新搭子/成就 store；图片灯箱。
- [ ] 3.6 搭子与成就/主页：/friends 四页签（?tab=）：搭子卡（进度、今日状态、登记打卡、去聊天、查看主页、取关确认）；关注/粉丝（回关/取关）；成就墙 4 卡（锁定/解锁、伙伴、时间、Tilt/详情）；空/错误态；/me 与 /profile/:id（封面、资料、统计、动态分页、关注/已关注/互关/发消息、编辑/查看成就/退出登录；学号仅本人 settings 显示）；资料编辑复用或同字段；操作后同步 store。
- [ ] 3.7 管理后台：AdminShell、/admin/login、概览、学校与白名单（新增学校、筛选、分页、单条新增、CSV 文件读取/导入结果、删除未使用、已使用禁用）、用户（搜索/筛选/分页/禁用启用确认）、举报（状态筛选、目标快照、下架/驳回确认+备注、刷新）；独立 admin store/守卫；loading/empty/error/429。
- [ ] 3.8 动效与可访问性：统一页面进入、卡片揭晓、点赞、关注、成就解锁、泡泡；CSS/WAAPI，无重库；卸载清定时器；reduced-motion 降级；键盘/焦点/aria/alt/video controls；1366×768、1440×900、1280 宽无溢出；仅 <1180 允许横向滚动。
- [ ] 3.9 前端测试与构建：Vitest + @vue/test-utils + jsdom：gacha 状态机（mock API/timers/reduced motion/错误/无候选/重复点击）、条件面板/预设、消息去重/未读、PostCard 点赞回滚、成就卡/搭子卡关键状态、BubbleMachine 冷却/上限、API 错误归一化/格式化/字符计数；vue-tsc --noEmit、vite build 通过；测试不依赖真实 API。
- [ ] 与 api 实际联调后修正字段；记录到报告。
**验证：** pnpm --filter @meet/web test；pnpm --filter @meet/web typecheck；pnpm --filter @meet/web build。  
**提交：** 代理不 commit；Lead 按里程碑提交：基座+auth/onboarding → match → feed/notifications → messages/friends/profile → admin → tests；CHANGELOG 由 Lead 更新。

## Task 4: 演示媒体与样例（media 代理，写作用域 apps/api/prisma/seed-assets/**、docs/samples/**）

**Steps:**
- [ ] 16 个头像 PNG：apps/api/prisma/seed-assets/avatars/avatar-01.png … avatar-16.png，512×512，柔和品牌色（奶油/珊瑚/薄荷/奶油黄/淡紫/气泡蓝）统一风格（圆润插画/气泡脸/小动物或几何角色，不用外部字体/图），单文件 < 250KB。
- [ ] 8 张动态配图：apps/api/prisma/seed-assets/posts/seed-post-01.jpg … seed-post-08.jpg，约 1200×900 或 1080×810，JPEG 质量 82–88，单文件 < 450KB；校园主题（日落、图书馆/书桌、咖啡笔记、篮球/操场、校园猫、社团手账海报、夜晚宿舍/音乐、绿植花），色彩与品牌协调、风格统一。
- [ ] 1 段短视频：apps/api/prisma/seed-assets/video/seed-campus.mp4，约 6–8 秒，640×360 或 720×405，H.264/MP4，≤3MB；画面由本地生成插画帧组成（奶油底 + 胶囊/泡泡/校园剪影动画），浏览器可播放。可用系统临时目录安装 ffmpeg-static 生成（不要写进项目 package.json；完成后清理临时目录）；若 ffmpeg 无法获得，立即报告 Lead 并给替代方案，不使用外链运行时资源。
- [ ] docs/samples/whitelist-import.csv：表头 schoolCode,studentNo,note；四行新学号 QH/20269001、LJ/20269002、XY/20269003、YL/20269004；一行已存在学号 QH/20230101（跳过）；一行未知学校 ZZ/20269005（错误）；备注中文。
- [ ] 校验：Pillow 打开全部图片断言尺寸与格式；视频存在、可读（ffprobe 或可用的解析方式）；报告文件清单、尺寸、总大小与生成方式。
**验证：** 文件齐全、大小合理、可打开；报告写入 .superpowers/sdd/meet-plan/media-report.md。  
**提交：** 代理不 commit；Lead 提交媒体与样例，CHANGELOG 记录。

## Task 5: 种子数据与演示文档（api 代理 + Lead）

**Files:** apps/api/prisma/seed.ts、apps/api/test/seed.spec.ts（api 代理）；docs/demo-accounts.md、README.md（Lead 或 api 先起稿，Lead 完成）；docs/api.md、docs/database.md（api 代理）。  
**Steps:**
- [ ] seed.ts：读取 DEMO_*；清空业务表；复制 seed-assets 到 data/uploads：avatars→avatar/seed-avatar-01.png … seed-avatar-16.png，posts→post-image/seed-post-01.jpg … seed-post-08.jpg，video→post-video/seed-campus.mp4；清理旧 uploads（保留 seed-assets）；写入：
  - 4 学校；32 用户（每校 8；头像 loop；全部完整资料；16 MBTI + 12 星座覆盖；性格/爱好丰富；主账号青禾 20230101 林小满 FEMALE，preferredGender ANY；陈一诺 临江 20230201 与主账号互关及 7 次历史打卡（解锁 3/7）；周予安 星屿 20230301 与主账号互关及 2 次历史打卡；其余 29 个分布；密码 bcrypt(DEMO_USER_PASSWORD)）。
  - 白名单 32 已使用 + 12 未使用（每校 20239001/2/3）；管理员 admin。
  - 关注：主↔陈、主↔周互关；另有主单向关注 1–2 人、1–2 人关注主（非互关）；其余用户间有若干互关/单向用于搭子与动态展示。主账号不要预先关注所有候选。
  - 聊天：主↔陈昨天有 2 条来自陈的未读消息；主↔周 2 天前已读聊天；均无今日消息；可有其他用户历史。聊天未读角标主账号非零；打开可清零。
  - 打卡：主↔陈 7 次（过去 7 天，3/7 已解锁，下一门槛 15）；主↔周 2 次（过去 2 天，下一门槛 3）；Checkin 与 FriendshipAchievement 一致；均非今天，无今日打卡。
  - 动态：15 原创（14 ACTIVE + 1 REMOVED）+ 4 条 ACTIVE 引用转发；覆盖纯文字、1/3/4/6 张图、视频（seed-campus.mp4）、引用转发、1 条引用已删除原创的转发（quotedUnavailable）；时间从数小时前到数天前；含主账号及搭子的动态；点赞、评论、转发分布；2 条 PENDING 举报（1 动态、1 评论，目标非主账号内容）+ 1 条 RESOLVED 举报（DISMISS 或 REMOVE_CONTENT）。
  - 通知：主账号若干未读（关注/互关/点赞/评论等）与已读通知；至少一条 ACHIEVEMENT 历史；通知 actor/post 关联可解析；举报结果通知可种子。
  - 可选种子少量 MatchDraw（不要求；若有确保不破坏主账号候选演示）。
  - 候选覆盖：主账号在 MBTI/星座/性格/爱好四个单项 REQUIRE 下各 ≥1 候选，且完全契合（四项 REQUIRE）≥1 候选；性别偏好双向通过；由 seed.spec 断言；不要求软排除后仍全部存在（测试候选覆盖按硬条件池）。主账号软排除后仍有可抽候选。
  - 时间相对当前（Asia/Shanghai）构造；避免今日发言/打卡/今日动态误触发资格；seed 可重复执行（先清空业务表）。
- [ ] seed.spec.ts：独立测试库执行 seed；断言 4 校、32 用户、16 MBTI、12 星座、12 未使用白名单、主账号资料/互关/打卡进度/成就解锁（3、7）、各单项必须与完全契合候选 ≥1、2 PENDING 举报、今日无打卡/无双方今日消息、媒体文件存在、通知/未读聊天存在；不读 data/meet.db；清理。
- [ ] docs/demo-accounts.md：主账号、陈一诺、周予安、管理员、全部 32 用户名/学号/学校/MBTI/星座（可简化列为表格）、未使用学号、CSV 示例、推荐演示路径（按验收清单）。
- [ ] api 代理写 docs/api.md 与 docs/database.md（如 Task 2 未完成）；Lead 写 README.md（安装/初始化/dev/build/start/test/db:reset/演示账号入口/验收清单/已知限制/Git 约定/常见问题）；Lead 更新 CHANGELOG。
**验证：** 隔离库 seed.spec；实际 pnpm db:reset 后检查 data/meet.db 与 data/uploads；登录主账号成功。  
**提交：** Lead 提交 seed+文档；CHANGELOG。

## Task 6: 集成、QA 与最终验收（Lead + QA 评审）

- [ ] 联调：Vite proxy、Cookie、Socket、上传、头像/媒体、管理端；修复字段/状态码不一致（Lead 协调对应代理；小修可直接做并补测试）。
- [ ] 运行 pnpm install、pnpm setup、pnpm verify；保存验证输出摘要。
- [ ] 启动 pnpm dev（或 pnpm build && pnpm start），按规格 12.2 验收清单走查：未使用学号注册→引导→扭蛋动画/结果/记录→关注/互关→实时聊天/未读/只读→双方发言→打卡→成就解锁→动态发布/点赞/评论/引用转发→举报→管理员下架/驳回→禁用用户→白名单 CSV 导入；无候选/错误；多视口；减少动态。
- [ ] 独立 QA/评审（子代理）：对照规格、运行 verify、种子校验、API 冒烟（现有测试/curl）、越权与隐私、Git/提交边界、README 演示路径；结果写 .superpowers/sdd/meet-plan/qa-report.md；Lead 修复/协调后复验。
- [ ] 浏览器走查：环境允许时安装 Playwright/Chromium（仅开发验证，不加入运行时依赖），启动服务截图登录/引导/匹配/动态/消息/搭子成就/管理端，检查布局/溢出/控制台错误/关键动效；不可用时用 HTTP/静态检查并记录限制。
- [ ] 文档收尾：README、docs、CHANGELOG；确认 .env、data、node_modules、dist 未入库；清理临时文件；最终 git status 干净。
- [ ] 最终提交并打 annotated tag v0.1.0-demo（在 pnpm verify 通过的提交上）；最终报告：功能、运行方式、演示账号、验证证据、Git 历史/标签、已知限制。
**验收门槛：** 规格 12.3；核心功能本地可演示；pnpm verify 通过；种子校验通过；无阻塞性缺陷；Git 历史按功能切片且 CHANGELOG 同步。

## 风险与应对

- 契约漂移：以 shared 类型 + 规格 7 节 + 本计划 API 契约为准；联调以真实请求校验；Lead 裁决并记录。
- 并发写冲突：严格写作用域；共享文件分别由 owner 维护；禁止同时改同一文件；Lead 最终整合。
- SQLite 锁/测试隔离：独立测试库、串行、临时上传目录；seed 校验隔离库。
- Windows/中文路径：node:path/fileURLToPath；UTF-8/LF；PowerShell 提交注意引号。
- 媒体生成：先头像/配图，再视频；视频用临时 ffmpeg-static；失败立即报告 Lead，不绕过视频要求。
- 前端范围大：先保证全部页面/流程可操作与 API 对接，再打磨动画；不为装饰牺牲核心流程；阻塞及时报告。
- Git 提交粒度：Lead 在每个任务/关键切片完成即更新 CHANGELOG 并提交；tag 仅在验证后打。
- 规格冲突：先报告 Lead；不得悄悄偏离。

## Self-Review

- 覆盖：Task 1 shared/基座；Task 2 全部后端模块+文档+测试；Task 3 全部前端页面/动效/测试；Task 4 媒体与 CSV；Task 5 seed 与演示文档；Task 6 QA/README/tag。规格 3–16 节均有对应任务。
- 占位符：无 TBD/TODO/待补；测试与验收命令具体；API/字段以规格 7 节与契约段为准，shared 类型由 Task 1 固定。
- 类型一致性：共享函数名在 Task 1 定义并被 Task 2/3 使用；JSON 字段以 shared/types.ts 和规格 7 节为准，禁止私自改名；发现缺失由 Lead 补 shared。
- 取舍：api/web 各自端到端负责以减少接口漂移；QA 独立评审；若延期优先核心闭环（注册→引导→扭蛋→关注→聊天→打卡→成就→动态→举报→后台），其余按规格补齐。
