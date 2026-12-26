# 觅特meet · 校园学生交友平台

> 校园同频，觅见搭子。

「觅特meet」是面向大学生的 PC Web 校园交友平台：用「学校 + 学号 + 密码」进入，完善 MBTI、星座、性格与爱好后，在可自选条件的扭蛋机里抽取同频搭子；互相关注解锁私聊，每日互动打卡解锁共享成就卡；校园圈支持图文与短视频动态、点赞、评论、引用转发与关注。项目定位为个人 / 课程 / 毕设作品，本地单机运行与答辩演示优先。

- 设计规格：[docs/superpowers/specs/2026-12-25-meet-campus-friend-platform-design.md](docs/superpowers/specs/2026-12-25-meet-campus-friend-platform-design.md)
- 实施计划：[docs/superpowers/plans/2026-12-25-meet-campus-friend-platform-implementation-plan.md](docs/superpowers/plans/2026-12-25-meet-campus-friend-platform-implementation-plan.md)
- 接口说明：[docs/api.md](docs/api.md)（后端产出后生成）
- 数据模型：[docs/database.md](docs/database.md)
- 演示账号与路径：[docs/demo-accounts.md](docs/demo-accounts.md)
- 作品介绍：[作品介绍.md](作品介绍.md)（Word：[觅特meet-作品介绍.docx](觅特meet-作品介绍.docx) · PDF：[觅特meet-作品介绍.pdf](觅特meet-作品介绍.pdf)）
- 变更记录：[CHANGELOG.md](CHANGELOG.md)

## 功能一览

- **公开落地页**：访客打开 `/` 先看到奶油手账 × 扭蛋星球风格的介绍页——首屏「把同频的人，扭进你的校园生活」+ 可点击的迷你扭蛋机（摇机 → 掉蛋 → 开蛋 → 示例搭子卡）、核心功能 5 卡、玩法三步、底部 CTA；导航栏放登录/注册；滚动进度、锚点高亮、可戳泡泡、指针视差、滚动入场等动效，遵循减少动态；已登录访问 `/` 自动进主站，未登录深链仍去登录并回跳。
- **学号白名单与资料引导**：4 所虚构学校；预置学号白名单，管理员可单条添加或 CSV 批量导入；注册后三步引导完善资料；生日自动计算星座；头像上传；资料不完善不能进入主功能。
- **缘分扭蛋**：自由组合 MBTI / 星座 / 性格 / 爱好四项条件，每项可选「不限 / 优先 / 必须」；完全契合 = 四项必须；优先按权重提升被抽中概率；必须为硬过滤；性别偏好双向生效；优先避开已关注与最近 5 次抽到的人；无候选给出放宽建议且不自动放宽；不限次数；最近 10 条记录可回看。
- **扭蛋机与泡泡机**：手绘扭蛋机状态机（点击 → 摇机、掉蛋 → 点击开壳 → 揭晓结果卡）；可点击吹泡泡、可戳破的泡泡机；氛围泡泡、3D 倾斜结果卡 / 成就卡、点赞泡泡、关注三态等；支持 prefers-reduced-motion 降级。
- **关注与互关**：结果卡、动态、个人主页都能关注；互相关注即解锁私聊；取消关注后历史只读，重新互关恢复；取关 / 关注 / 点赞 / 打卡等均幂等。
- **实时私聊**：Socket.IO 实时消息；文本、系统表情、图片；历史分页、未读角标、已读；会话列表包含互关空会话与只读历史；页面不可见时不误标已读。
- **每日打卡与成就卡**：每位互关好友每天 1 次；需当天双方各发过至少一条消息；累计 3 / 7 / 15 / 30 次解锁「同频初遇 / 默契冒泡 / 心动气泡 / 长伴星球」4 张共享卡片；漏打卡不清零；解锁时双方获得卡片并通知对方。
- **校园圈**：默认同校圈、可切全站广场；文字 + 最多 9 图或 1 条短视频（不混用）；点赞、扁平评论、引用转发、关注作者；删除 / 下架 / 引用不可用占位；本地敏感词、举报与管理员处理。
- **站内通知**：关注、互关、点赞、评论、引用转发、成就、举报处理结果；未读 / 已读 / 全部已读；Socket 实时推送。
- **管理后台**：独立管理员登录；概览统计；学校与白名单（单条、CSV 导入、删除未使用、已使用保护）；用户搜索与禁用 / 启用；举报处理（下架 / 驳回并通知举报人）。

## 技术架构

    Campus/
      apps/
        api/                NestJS 11 + Prisma 6 + SQLite + Socket.IO 4.8
        web/                Vue 3.5 + Vite 8.4 + Pinia 3 + Vue Router 4 + Naive UI 2 + 自研设计系统
      packages/
        shared/             常量、API 类型、匹配/星座/日期/里程碑纯函数
      scripts/              setup / reset-data / db-deploy
      docs/                 设计、计划、接口、数据库、演示账号、样例
      data/                 运行时 SQLite 与上传文件（git 忽略）

- **共享包**：packages/shared 用 tsc 输出 CommonJS；后端直接 require；前端通过 Vite alias 引用 packages/shared/src，类型完全贯通。
- **数据库**：SQLite 文件 data/meet.db；表结构由 apps/api/prisma/schema.sql 描述，经 Node 内置 node:sqlite 应用（scripts/db-deploy.mjs）；Prisma 负责生成 Client 与 Node-API 查询引擎，不使用 Prisma Migrate / schema-engine。Prisma schema 与 schema.sql 保持字段/约束/索引一致。
- **API 与实时**：REST 前缀 /api；错误统一 { error: { code, message, details? } }；Socket.IO 仅由服务端推送 chat:message 与 notification:new，消息写入仍以 REST 为准。
- **会话**：用户 Cookie meet_session、管理员 Cookie meet_admin_session；HttpOnly + SameSite=Lax + 7 天；用户与管理员不同 JWT secret；每次鉴权查库，禁用即时失效。
- **上传**：本地 data/uploads/{avatar,post-image,post-video,chat-image}/；服务端按文件头识别格式并校验大小与用途；随机 UUID 文件名；种子媒体使用 seed- 前缀文件名；/uploads 静态托管（nosniff、视频 Range）。
- **前端**：自研奶油手账 × 扭蛋星球设计系统（tokens.css）；本地 SVG/CSS 品牌字标、扭蛋机、泡泡机、贴纸与空状态；动效以 CSS 与 Web Animations 手写，不引入重库、不加载在线字体或图片。

### 技术栈与版本

- 运行时：Node.js ≥ 22.12（开发与验证使用 Node 24.15），pnpm 11，Git。
- 后端：NestJS 11.2.15、Prisma 6.19.3、SQLite、Socket.IO 4.8.4、bcryptjs 3、class-validator、Jest 29 + ts-jest + Supertest。
- 前端：Vue 3.5.48、Vite 8.4.6（Rolldown/Oxc）、Pinia 3.0.4、Vue Router 4.6.5、Naive UI 2.45.3、Axios、socket.io-client 4.8.4、Vitest 5.1.2（pool: threads）+ @vue/test-utils + jsdom。
- 版本以 pnpm-lock.yaml 为准。仓库使用 pnpm nodeLinker: hoisted，避免 Windows 下 junction 解析问题；构建脚本在 pnpm-workspace.yaml 中显式配置。

## 快速开始

前置：Node.js ≥ 22.12、pnpm 11、Git；Windows 10/11 已验证，现代 Chrome / Edge。首次安装依赖需联网；安装完成后运行与演示不依赖外部网络（上传自备视频 / 图片除外）。

1. 安装依赖

        pnpm install

2. 初始化（生成 apps/api/.env、补齐 Prisma 查询引擎、生成 Prisma Client、初始化 SQLite 并写入演示数据）

        pnpm setup

   - pnpm 11 下 Prisma 引擎的安装脚本被显式关闭；setup 会直接执行 @prisma/engines 的 postinstall 补齐引擎，再执行 prisma generate 与种子写入。
   - 首次 setup 会创建 data/meet.db 与 data/uploads；已存在数据库时跳过重置。需要重建演示数据时执行 pnpm db:reset。

3. 启动开发环境

        pnpm dev

   - Web：http://localhost:5174 （默认端口；本机 5173 已被占用所以改用 5174。如 5174 也被占用，可指定端口后启动：PowerShell `$env:MEET_WEB_PORT=5175; pnpm dev`，bash `MEET_WEB_PORT=5175 pnpm dev`；Vite 代理 /api、/uploads、/socket.io 到 127.0.0.1:3000）
   - 首次打开 http://localhost:5174/ 会先看到公开落地页：可看功能简介与迷你扭蛋互动，点导航「登录 / 注册」进入对应页面；已登录访问 `/` 自动进 `/match`（资料未完善 → `/onboarding`）；退出登录回到 `/`。
   - API：http://localhost:3000 （健康检查 /api/health）

4. 生产 / 演示模式（单端口）

        pnpm build
        pnpm start

   - 访问 http://localhost:3000 ；Nest 托管前端 dist、/api、/uploads、/socket.io，SPA 深链回退 index.html。
   - 管理后台：http://localhost:3000/admin/login

## 演示账号

- 主演示账号：青禾大学 · 学号 20230101 · 昵称「林小满」；密码 Meet@123456
- 关键搭子：临江大学 20230201「陈一诺」；星屿大学 20230301「周予安」；密码 Meet@123456
- 管理员：admin / MeetAdmin@123456（管理后台）
- 未使用学号（用于演示注册）：如青禾大学 20239001、临江大学 20239001 等，每校 20239001 / 20239002 / 20239003
- 完整 32 个演示账号、推荐演示路径与 CSV 示例说明：[docs/demo-accounts.md](docs/demo-accounts.md)
- 演示媒体：16 头像与 8 张配图由本地 Pillow 绘制；短视频为 MDN CC0 示例 flower.mp4（CC0 1.0，本地保存，非校园画面，仅作短视频播放演示），来源与许可见 [docs/demo-accounts.md](docs/demo-accounts.md)

演示密码与管理员账号可在 apps/api/.env 中通过 DEMO_USER_PASSWORD、DEMO_ADMIN_USERNAME、DEMO_ADMIN_PASSWORD 覆盖（修改后重建种子生效）。演示数据含：4 所学校、32 个完整用户、12 个未使用学号、互关 / 单向关注、未读聊天、7 次与 2 次历史打卡进度、已解锁 3/7 成就卡、15 条原创（含 1 条已删除）+ 4 条引用转发、2 条待处理举报 + 1 条已处理举报、未读通知等。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| pnpm setup | 首次初始化：.env、Prisma 引擎、Prisma generate、SQLite 结构、演示数据；已有 DB 不重置 |
| pnpm dev | 开发启动：构建 shared，并行启动 API（3000）与 Web（默认 5174，可用 MEET_WEB_PORT 覆盖） |
| pnpm build | 构建 shared、Web（vue-tsc + Vite）与 API（tsc） |
| pnpm start | 生产模式启动 API，单端口 3000 托管前端与上传 |
| pnpm typecheck | shared / API / Web 类型检查（tsc 与 vue-tsc） |
| pnpm test | 依次运行 API（Jest --runInBand）与 Web（Vitest threads）测试 |
| pnpm test:api / pnpm test:web | 单端测试 |
| pnpm verify | typecheck + test + build，交付前完整验证 |
| pnpm db:seed | 清空全部业务表并重建演示数据，清理并重写种子媒体（破坏性） |
| pnpm db:reset | 删除 data/meet.db 与 data/uploads，应用 schema.sql 并重建演示数据（破坏性） |

数据位置：

- 数据库：data/meet.db（可用任意 SQLite 工具查看）
- 上传 / 种子媒体：data/uploads/{avatar,post-image,post-video,chat-image}/
- 种子源文件：apps/api/prisma/seed-assets/**（入库）
- 测试数据：每次测试在 data/test/ 或系统临时目录创建独立数据库与上传目录，结束后清理，不读写 data/meet.db 与 data/uploads

## 关键业务规则速查

- **匹配**：四项均必填，模式 IGNORE / PREFER / REQUIRE；必须门槛 MBTI ≥75（四维至少 3 维）、星座 ≥85（同元素 85、相生元素 100）、性格 ≥60（至少 1 个共同或互补标签）、爱好 ≥60（至少 1 个共同爱好）；同频指数 = 0.30×MBTI + 0.15×星座 + 0.25×性格 + 0.30×爱好；优先权重 = 1 + 2×Σ(优先维度得分/100)。
- **扭蛋**：硬条件候选 → 排除已关注 + 最近 5 次抽到 → 非空则按权重抽，空则回退全部硬条件候选 → 空则 422 NO_MATCH_CANDIDATES，不写记录；每次成功写 MatchDraw；历史只显示当前可用目标与实时关系。
- **互关与聊天**：发送消息与打卡需要互关；历史在取关后只读；重新互关恢复；未互关且无历史不可读；管理员不可读私聊；消息按 pairKey 聚合；未读以 lastReadMessageId 计算。
- **打卡**：当天双方各至少发过一条 TEXT / IMAGE 消息；任一方可登记；每对每天唯一；累计次数 = Checkin 行数；门槛 3 / 7 / 15 / 30；双方共享成就；伙伴收到通知。
- **动态**：原创文字 0–1000；最多 9 图或 1 视频（不混用）；引用转发仅可转发 ACTIVE 原创、无媒体、转发语 0–300；转发是独立动态且有独立点赞 / 评论；原动态不可用时引用占位；评论最新优先、1–300；举报同一用户对同一目标仅一次；管理员处理通知举报人。
- **禁用用户**：立即失效会话与 Socket、禁止登录 / 匹配 / 关注 / 聊天 / 打卡 / 发布；其动态、评论、引用内容隐藏；启用后恢复。管理员不删除用户，只禁用 / 启用。
- **隐私**：公开资料不返回学号、出生日期、期望性别、密码；学号只在本人资料设置与管理员列表中显示；管理员不可读私聊；日志不打印密码 / JWT / 完整聊天。
- **落地页与访问**：`/` 为公开落地页（游客浏览；已登录按资料状态跳 `/match` 或 `/onboarding`）；未登录访问 `/feed` 等受保护页仍去 `/login?redirect=...` 并登录后回跳；退出登录回 `/`；认证页提供返回首页入口；落地页的示例搭子卡与扭蛋互动为本地演示，不调用匹配接口、不写库。

## 测试与验收

- 自动化：API 领域单测 + API / Socket / 上传集成测试 + 种子校验测试；Web Vitest 组件 / 状态测试（含落地页、路由表、认证页返回首页）；类型检查与构建。统一入口：

        pnpm verify

- 手工验收：落地页（游客可见、导航登录/注册跳转、已登录访问 / 自动进主站、退出回落地页、1280/1440 布局、窄屏不溢出、扭蛋/泡泡/视差/滚动入场与减少动态）+ 规格第 12.2 节清单（注册 → 引导 → 扭蛋动画 / 结果 / 记录 → 关注 / 互关 → 实时聊天 / 未读 / 只读 → 打卡 / 成就 → 动态 / 点赞 / 评论 / 引用转发 → 举报 → 后台 → 禁用 → CSV 导入；无候选与错误；多视口；减少动态）。演示路径见 [docs/demo-accounts.md](docs/demo-accounts.md)。
- 当前验收记录与 Git 标签见文末「验收与版本记录」。

## Git 与变更记录

- 每个功能性改动独立提交，同步更新 [CHANGELOG.md](CHANGELOG.md)；提交格式 type(scope): 中文摘要，例如 feat(matching)、feat(chat)、feat(web)、test(api)、docs(spec)。
- 本仓库开发过程遵循规格第 13 节：禁止提交 .env、data 下的数据库 / 上传 / 日志、node_modules、dist、coverage、.superpowers 临时文件；不重写历史、不强制推送。
- 最终验证通过后打 annotated tag v0.1.0-demo；提交与标签列表见文末。
- 规格、计划文档也按提交记录：0af8a90（仓库约定）、cbe95f3（设计规格）、a6c2115（实施计划）、6ed7c81（基座与共享契约）。

## 已知限制与第一版不做

- 学校与学号认证为预置白名单与虚构学校，不连接真实教务 / 统一身份认证；知道未使用学号与演示密码即可注册，仅用于课程 / 演示。
- 本地 SQLite 单实例与本地文件存储；不支持多实例 / 云存储 / CDN；视频时长 ≤60 秒仅前端校验，服务端只限制类型与 50MB，不转码、不服务端解析时长。
- 不做手机端布局、群聊、语音 / 视频通话、语音消息、消息撤回 / 编辑 / 已读回执 / 正在输入、评论楼中楼、话题 / 热搜 / 收藏、拉黑用户、密码找回、管理员后台创建管理员、后台查看私聊、系统级推送 / 邮件短信、支付、AI 匹配、多语言、暗色主题。
- 本地演示安全基线：无 CSRF Token（依赖同源 + SameSite=Lax + JSON 写操作）、默认 HTTP（可用 COOKIE_SECURE=true 配 HTTPS）、无 refresh token / 2FA；不适合直接公网生产部署。
- 取消关注后仅保留只读历史；管理员只处理动态 / 评论举报，不支持恢复已删除内容；举报结果为最终结果，不提供撤销。
- 星座、MBTI 匹配为趣味参考，不构成心理测评或关系承诺。
- 落地页：示例搭子卡与手账摘录为本地虚构示例（不对应种子账号、非真实用户评价、不参与真实匹配、不写库）；V2 的 10 个种子插画副本位于 apps/web/public/landing（共约 1.31MB，本地托管、无外链）；手账内页为界面示意/演示数据，聊天快捷回复仅本地演示；全部动效遵循 prefers-reduced-motion 降级；像素级视觉、动效节奏、窄屏溢出与退出登录账号菜单展开需在浏览器人工验收（沙箱无法运行 headless 截图）。

## 文档索引

- [设计规格](docs/superpowers/specs/2026-12-25-meet-campus-friend-platform-design.md)
- [实施计划](docs/superpowers/plans/2026-12-25-meet-campus-friend-platform-implementation-plan.md)
- [落地页设计规格](docs/superpowers/specs/2026-12-26-landing-page-design.md) 与 [实施计划](docs/superpowers/plans/2026-12-26-landing-page-implementation-plan.md)
- [落地页 V2 设计规格](docs/superpowers/specs/2026-12-26-landing-page-v2-design.md) 与 [实施计划](docs/superpowers/plans/2026-12-26-landing-page-v2-plan.md)（视觉重排 + 侧栏退出菜单修复）
- [接口说明 docs/api.md](docs/api.md)
- [数据库说明 docs/database.md](docs/database.md)
- [演示账号与路径 docs/demo-accounts.md](docs/demo-accounts.md)
- [白名单导入示例 docs/samples/whitelist-import.csv](docs/samples/whitelist-import.csv)
- [作品介绍文档 作品介绍.md](作品介绍.md)（[Word](觅特meet-作品介绍.docx) · [PDF](觅特meet-作品介绍.pdf)）
- [界面截图 功能截图/](功能截图)（7 张本地实拍：落地页、扭蛋机、资料维护、消息、校园圈、成就、管理后台）
- [项目说明 项目说明.txt](项目说明.txt)
- [变更记录 CHANGELOG.md](CHANGELOG.md)

## 验收与版本记录

### 最终验证（2026-12-25）

- pnpm verify：exit 0；类型检查（shared tsc / API tsc / Web vue-tsc）全过；API Jest 14 suites / 117 tests 全部通过；Web Vitest 34 files / 324 tests 全部通过；Web vite build（约 1s，FeedPage 等懒加载分包正常）与 API tsc build 成功。
- 种子完整性：seed.spec.ts 18 项隔离校验通过；pnpm db:reset 重建成功，真实库 4 校 / 32 用户 / 44 白名单 / 32 关注 / 19 动态 / 3 举报 / 130 通知等与 docs/demo-accounts.md 一致；主账号 9 条未读通知、对陈一诺 3 条未读消息、今日无打卡与消息。
- 运行态：独立 QA 在隔离 DB 副本上完成 API 439/439 请求级断言、Socket 13/13、白名单 CSV 导入（imported=4 / skipped=1 / errors=1 / line=7）、禁用用户即时失效与内容/关系隐藏、上传 413、敏感词、越权与管理员不可读私聊等核验；生产模式（Nest 托管 apps/web/dist）下 20/20 个 SPA 深链返回 200，未知 /api 仍返回 404 JSON，/uploads 支持 Range 206 与目录/穿越防护。
- QA 结论：无 Critical 缺陷；无阻塞交付的功能或安全缺陷。评审发现的两处「关注不会通知对方」提示文案与「关注会通知对方」行为矛盾，已修正（ProfilePage / MatchResultCard）并同步测试；文档内部引用与空目录已清理。
- 已知限制与未验证项：真实浏览器的视觉、动效与键盘走查受构建环境限制未能自动执行（建议本地运行 pnpm dev 人工验收）；API 全量测试在高内存压力下曾出现一次原生崩溃（0xC0000409，非断言失败；其后最终 verify 与 QA 独立 verify 均全过）；限流为按路由独立计数而非全局共享桶；种子短视频为 MDN CC0 示例而非本地生成；敏感词表运行期读取 apps/api/src/content/sensitive-words.txt（仅分发 dist 时需一并携带）；打卡/成就通知在事务提交后创建。完整 QA 报告保存在本地 .superpowers/sdd/meet-plan/qa-report.md（gitignored，不随仓库分发）。

### 提交与标签

- 0af8a90：仓库初始化与 Git 约定
- cbe95f3：设计规格；a6c2115：实施计划
- 6ed7c81：monorepo 基座与共享领域契约
- 1779687：演示媒体与 CSV 样例；ae07bed：种子数据、校验测试与演示账号文档
- 082afd2：后端 API 与测试；989f83c：API/数据库文档与管理/Socket/限流测试
- 5d77c79：前端 Web 全站页面、动效与测试
- 开发端口调整：默认开发端口由 5173 调整为 5174（本机 5173 被占用），支持 MEET_WEB_PORT 覆盖；同步 README、设计规格与初始化提示
- 最终验收提交：端口调整、关注通知文案修正、验收记录与文档清理（即 v0.1.0-demo 标签所指提交，git show v0.1.0-demo 查看）
- 版本标签：v0.1.0-demo（annotated）

> 2026-12-25 基线：API 14 suites / 117 tests；Web 34 files / 324 tests。

### 公开落地页（2026-12-26）

- 功能：`/` 为公开落地页（方案 A · 手账拼贴 + 侧边扭蛋星球）；首屏 H1「把同频的人，扭进你的校园生活」+ 本地迷你扭蛋机（摇机 → 掉蛋 → 开蛋 → 3 张示例搭子卡循环、同频指数滚动）；核心功能 5 卡（同频扭蛋 / 互关才聊 / 每日打卡 / 校园圈 / 学号认证）；玩法三步；底部 CTA 与页脚（含小字管理后台入口、演示数据声明）。
- 动效与交互：吸顶导航滚动态 + 滚动进度条 + 锚点高亮、可戳泡泡、Hero 指针视差、滚动入场 reveal（渐进增强 + 1.2s 兜底）、卡片/票根 hover 抬升微倾、按钮弹性与箭头位移、回到顶部、手绘下划线描边；全部遵循 `prefers-reduced-motion`；无新增依赖、无外链资源、不调用 API/不写库。
- 路由：`/` 游客放行；已登录 → `/match`（资料未完善 → `/onboarding`）；主站 `/match` `/feed` `/messages/:peerId?` `/friends` `/me` `/profile/:id` `/notifications` 改为顶层 AppShell 包装，URL/name/title/query 不变；未登录深链仍 `/login?redirect=...`；退出登录（AppShell / 我的主页）回 `/`；登录/注册页品牌区新增「返回首页」；移除未使用 `RootPage.vue`。
- 验证：`pnpm verify` exit 0（2026-12-26；typecheck 全过；API 14 suites / 117 tests；Web 38 files / 340 tests，新增落地页 6、扭蛋状态机 6、路由表 3、认证页返回 1，guard 10 更新；Web build 成功，LandingPage 分包 28.74 kB / gzip 10.32 kB）。运行态 HTTP 冒烟（5174/3000 上已有服务）：Vite `/`、`/login`、`LandingPage.vue`、`landing.css`、`HeroGacha.vue` 均 200；经代理 `/api/health`、`/api/schools` 200；Nest 托管 dist 的 `/`、`/login`、主 JS、`/api/health` 200，未知 `/api` 404。未停止现有开发服务。
- 偶发环境项：首次 `pnpm verify` 中 API Jest 再次遇到已知原生崩溃（0xC0000409，无断言失败；QA I-2 同类）；重跑后全量通过（API 117/117、Web 340/340、构建成功）。
- 未验证项：真实浏览器像素级视觉/动效/窄屏走查受沙箱限制（Chrome headless 不可用），建议在 http://localhost:5174 人工确认；本次无独立 QA 代理评审（由 Lead 自测与测试覆盖）。
- 提交：85d2a18（设计规格与实施计划）；`feat(web): 添加公开落地页与迷你扭蛋互动`（落地页首版提交，d885adb，含落地页组件/动效/测试/路由/文档）。`v0.1.0-demo` 仍指向 da7a63f；本次为标签后新增功能，未移动旧标签。

### 落地页 V2 · 视觉重排与退出菜单修复（2026-12-26）

- 反馈与 skill：用户反馈「落地页过于简陋，希望调用前端设计 skill 重新排版、增加组件与动态交互」与「退出登录时上拉列表布局会被遮挡」。参考/应用 ui-styling、design-system、design、banner-design、brainstorming 的视觉层级、既有 token 一致性、hero 拼贴构图与交互无障碍原则；未新增依赖、外部媒体或 API 调用。
- 落地页 V2：复用 10 个本地种子插画（5 头像 + 5 照片，共约 1.31MB，复制到 [apps/web/public/landing](apps/web/public/landing)）。Hero 新增巨型 meet 水印、四张漂浮手账卡（聊天便签 / 晚霞拍立得 / 92% 指数 / 默契冒泡）+ 演示头像带（4 所 / 32 位，标注演示数据）、深墨滚动缎带；功能卡重排为 2 大 + 3 小 bento，每卡新增迷你界面视觉与指针光斑；新增「手账内页」四页签交互预览（缘分扭蛋 / 互关才聊 / 每日打卡 / 校园圈，含键盘切换、聊天快捷回复 + 输入中三点 + 820ms 回复、打卡印章/成就、三图动态）；新增「手账摘录」3 条虚构示例（首条含照片、双重标注非真实评价）；底部 CTA 增加头像团 +29；导航 3 锚点（核心功能 / 手账内页 / 怎么玩）、页脚探索 4 锚点；H1、品牌色、路由、登录注册链接与示例数据边界不变。
- 退出菜单修复：`.app-sidebar` 的 `overflow: hidden` 配合 `.side-user .menu` 原 `left: 0`（挂在最右侧 30px 触发按钮上）导致 148px 菜单向右超出侧栏被裁切；改为 `left: auto; right: 0; min-width: 160px; max-width: calc(var(--sidebar-w) - 28px)`，菜单完整落在侧栏内；其他 `.menu--right/left` 不受影响（[shell.css](apps/web/src/styles/shell.css)）。
- 验证：`pnpm verify` exit 0（2026-12-26 V2；typecheck 全过；API 14 suites / 117 tests，43.2s，本次无原生崩溃；Web 39 files / 346 tests，新增 landing-showcase 6，landing-page 断言更新，其余不变；Web/API build 成功；LandingPage 懒加载分包 52.12 kB / gzip 17.19 kB）。开发服务 5174 源码探针：`/landing/avatar-lin.png`、`/landing/post-campus.jpg`、`LandingShowcase.vue`、`LandingNotes.vue`、`landing.css`（含 marquee/showcase 规则）均 200；`/src/styles/shell.css?direct` 已含 `right: 0 / left: auto`（HMR 生效）。
- 未验证项：真实浏览器像素级视觉、动效节奏、窄屏溢出与退出账号菜单展开位置仍需在 http://localhost:5174 人工验收（沙箱不支持 headless 截图）；本迭代无独立 QA 代理评审；数据、接口与路由未改动。
- 提交：`448be66`（V2 规格、计划与 README 索引）；`feat(web): 重排落地页手账视觉并修复侧栏账号菜单裁切`（当前 HEAD，含组件 / 素材 / CSS / 测试 / README 验收 / CHANGELOG）。`v0.1.0-demo` 仍指向 da7a63f；未移动旧标签。

### 落地页 V3 视觉修正 + 主站扭蛋机放大（2026-12-26）

- 反馈：① 扭蛋机中 meet 字体被遮挡 → 重新排版；② 页面中部滚动缎带背景色与整体不搭 → 换色；③ 登录后功能页的扭蛋机卡片略微放大。
- meet 重排：SVG 底栏 meet 与左侧星标原本重叠且紧邻出蛋口 → 星标移到摇柄左侧（M265 350），meet 左移缩为 22px（x110，约 x110–162，离出蛋口 170 留白）；星球手写 meet 原先压在扭蛋机球舱/拍立得下 → 缩为 166px 右上独立徽章，Hero 舞台顶部留白 116px，机器从徽章下方开始，meet 字高 38px 深墨，垂直区间始终高于机器顶部；1024/900/720/480 逐级缩放（150/142/126/114px，字 34/32/28/25px），移动端也完整可见。漂浮卡改为聊天左上、成就右中、指数左中、拍立得右下；五个可戳泡泡改用 px 坐标并避开 meet/卡片。
- 滚动缎带：深墨底改为暖色纸胶带（奶油/黄油/珊瑚/薄荷/紫柔和渐变 + 14px 纸点纹），文字用墨色与抬深的品牌强调色，墨色星点；保留描边/偏移阴影/倾斜 -0.8deg/无缝滚动/hover 暂停/reduced-motion 静止。
- 主站扭蛋机：`.match-stage .gacha__scene` 330 → 368px（约 +12%），`.match-stage .gacha` max-width 328 → 372px，`.match-stage__grid` 1.06fr/0.94fr → 1.14fr/0.86fr；条件摘要与等蛋泡泡机列略收（1440 下约 322 → 295px），GachaMachine SVG、胶囊/星点随场景等比放大；其他功能页未改。
- 验证：`pnpm verify` exit 0（2026-12-26 V3；typecheck 全过；API 14 suites / 117 tests，45.6s 无崩溃；Web 39 files / 346 tests，landing-page 新增两处 meet 断言；Web/API build 成功；LandingPage 52.13 kB / gzip 17.18 kB）。5174 开发服务探针：landing.css 已含暖色缎带纸点纹、match.css 已含 368px/1.14fr、HeroGacha 含 M265 星标、LandingHero 含 262px 泡泡坐标（HMR 生效）。
- 未验证项：真实浏览器下 meet 字形宽度与遮挡关系、暖色缎带观感、/match 放大后的左右栏比例需在 http://localhost:5174 人工确认（沙箱无 headless）；无独立 QA 评审；数据/接口/路由未改动。
- 提交：`fix(web): 修正落地页 meet 遮挡与缎带配色并放大主站扭蛋机`（当前 HEAD）。`v0.1.0-demo` 仍指向 da7a63f；未移动旧标签。

### 落地页 V3.1 · 滚动缎带无缝轮播与降速（2026-12-26）

- 反馈：「中间的滚动导航栏将内容设置为轮播且滚动速度略微降低一些，否则内容滚动完后留下空白不好看」。
- 根因：原轨道 2 组 × 1 轮 × 7 条，动画 `translateX(-50%)` / 34s；每组宽约 865px，小于 1440/1920 视口下缎带宽度（约 1500/1997px），滚到 -50% 时右侧出现约 500–1100px 空白。
- 方案：每组扩为 **4 轮内容（28 条）**，轨道 2 组 = **8 轮 / 56 条（约 6920px）**；动画位移改为 **-12.5%（恰好 1 轮 ≈ 865px）**，周期 **40s ≈ 21.6px/s**（旧 34s/轮 ≈ 25.4px/s，降约 15%）；任意时刻内容覆盖到 4K 宽度，循环点前后图案对齐，无跳变/无空白；hover 暂停、reduced-motion 静止、aria-hidden、暖色纸胶带配色保留。
- 验证：`pnpm verify` exit 0（2026-12-26 V3.1；typecheck 全过；API 14 suites / 117 tests，47.5s 无崩溃；Web 39 files / 346 tests，landing-page 新增 56 条内容 / 56 星点 / 2 组 / aria-hidden 轮播断言；Web/API build 成功；LandingPage 分包 52.23 kB）。5174 开发服务探针：LandingMarquee 源码含 REPEATS/SEQUENCE，landing.css 含 40s 与 translateX(-12.5%)（HMR 生效）。
- 未验证项：真实浏览器下的轮播速度观感与超宽屏（>2560）是否仍露白需本地确认（沙箱无 headless）；其他行为、路由与数据未变。
- 提交：`fix(web): 将落地页滚动缎带改为无缝轮播并略降速`（当前 HEAD）。`v0.1.0-demo` 仍指向 da7a63f；未移动旧标签。

### 落地页 V3.2 · 示例卡头像不显示修复（2026-12-26）

- 反馈：落地页扭蛋开蛋后的示例用户卡片头像不显示。
- 根因：HeroGacha 结果卡用 `<img :src="current.avatar">`；运行中的 5174 开发服务对 `landingData.ts` 返回了过期转换模块（V2 新增的 avatar 字段未进入 HMR 缓存；实测 live 模块无 avatar），`current.avatar` 为 undefined → `src` 被省略且 alt 为空 → 空白；同时 `.lp-card__avatar` 缺样式（裸图/无圆形描边），且原为 `loading="lazy"`。构建产物已含 avatar 字段与图片，说明资源/构建正常（`/landing/avatar-*.png` 200 image/png，115737B 等）。
- 修复：新增 `landingArt.ts` 头像兜底映射（avatar 优先，缺失按 no 回退 lin/jiang/shen），HeroGacha 用 `currentAvatar`、Showcase 用 `linAvatar`/`shenAvatar`，均走 `sampleAvatar`；`.lp-card__avatar` 48px 圆形墨边/cover/阴影（≤480 43px）；结果卡头像去 lazy、decoding async；更新 landingData 注释触发 Vite 失效（live 已含 avatar）。
- 测试：hero-gacha 全流程/循环断言头像 src（lin/jiang/shen）+ 新增 `sampleAvatar` 兜底单测；showcase 断言 `.lp-match__avatar` src；Web 39 files / 347 tests。
- 验证：`pnpm verify` exit 0（2026-12-26 V3.2；typecheck 全过；API 14 suites / 117 tests，45.9s 无崩溃；Web 39/347；build 成功；LandingPage 52.39 kB / gzip 17.32 kB）。5174 探针：landingData live 含 avatar、landingArt / HeroGacha（currentAvatar）/ Showcase（linAvatar）/ landing.css（lp-card__avatar）/ avatar 均 200（HMR 生效）。
- 未验证：真实浏览器开蛋后头像显示与圆形裁切需本地确认（沙箱无 headless）；若旧页面仍缓存旧模块，强刷 Ctrl+F5 或重启 pnpm dev；代码自带兜底，不依赖新版数据字段。
- 提交：`fix(web): 修复落地页示例卡头像不显示`（当前 HEAD）。`v0.1.0-demo` 仍指向 da7a63f；未移动旧标签。




