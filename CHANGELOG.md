# Changelog

本文件记录「觅特meet」的功能性改动与重要文档变更，格式参考 Keep a Changelog；版本号遵循语义化版本（SemVer）。

## [0.1.0-demo] - 2026-12-25

### Added

- 工程基座：pnpm workspace、根脚本（setup/dev/build/start/test/verify/db:seed/db:reset）、tsconfig 基座、.env.example 与初始化脚本
- 共享领域契约 packages/shared：品牌/匹配/标签/成就常量、API 类型与匹配/星座/日期/里程碑纯函数（tsc 构建 CommonJS）
- 前端 Web：奶油手账 × 扭蛋星球设计系统、本地 SVG 品牌/扭蛋机/泡泡机/空状态、全部路由页面（登录/注册/三步引导/编辑、扭蛋配对与揭晓、校园圈、消息与打卡、搭子与成就、主页、通知、管理后台）、API/状态/Socket 层与 Vitest 测试（34 files / 324 tests）；vue-tsc 与 vite build 通过
- 后端测试补全与文档：新增 admin（7）、socket（4）、rate-limit（2）测试，API 全量 14 suites / 117 tests；docs/api.md 与 docs/database.md
- 后端 API：Prisma 模型与 schema.sql、认证/白名单/资料/上传、匹配与扭蛋、关注与通知、Socket.IO 私聊与未读、打卡与成就、校园圈/引用转发/举报、管理后台；最终 14 个测试套件 117 项测试通过（含 seed.spec）
- 种子数据与演示文档：apps/api/prisma/seed.ts 写入 4 校 32 用户/白名单/互关/聊天/7 次与 2 次打卡/19 动态/26 媒体/54 赞/38 评/3 举报/130 通知；seed.spec.ts 18 项隔离校验；docs/demo-accounts.md 与 README 初稿
- 演示媒体与样例：16 个头像 PNG、8 张校园主题动态配图 JPG、1 段 CC0 短片 video/seed-campus.mp4（来源 MDN flower.mp4，CC0 1.0）与白名单导入 CSV 样例
- 演示工具链适配：Vite 8.4.6 + Vitest 5.1.2（threads）、Prisma 6.19.3 Node-API 查询引擎、node:sqlite DDL 初始化（不依赖 Prisma Migrate）、ts-node 运行与 Jest --runInBand
- 项目设计规格 docs/superpowers/specs/2026-12-25-meet-campus-friend-platform-design.md
- 实施计划 docs/superpowers/plans/2026-12-25-meet-campus-friend-platform-implementation-plan.md
- Git 版本管理与提交约定（每个功能性改动独立提交，并同步更新本文件）

### Changed
- 开发服务器默认端口由 5173 调整为 **5174**（当前机器 5173 被占用）；Vite 配置支持 `MEET_WEB_PORT` 环境变量覆盖，`apps/web` dev 脚本不再硬编码端口；README、初始化提示与设计规格中的开发地址同步更新。已冒烟：5174 页面 200、经 Vite 代理的 `/api/health` 200、`/login` SPA 200（API 3000）；`pnpm verify` 仍 exit 0

### Fixed
- 关注提示文案（ProfilePage / MatchResultCard）与「关注会通知对方」的服务端行为/规格不一致；同步修正测试断言
- 清理根目录空目录 undefined/temp 与 data/test 残留；修正文档中的内部引用与内部任务措辞

### Verified
- pnpm verify exit 0（2026-12-25）：类型检查（shared/API/Web）全过；API 14 suites / 117 tests；Web 34 files / 324 tests；Web vite build 与 API tsc build 成功
- 种子：seed.spec.ts 18 项隔离校验通过；pnpm db:reset 重建成功，真实库与 docs/demo-accounts.md 计数一致
- 独立 QA（隔离 DB 副本，不改演示库）：API 439/439 请求级断言全过、Socket 13/13、生产模式 HTTP 28/28、CSV 导入 imported=4/skipped=1/errors=1(line=7)、禁用即时失效/内容隐藏/越权/上传 413/敏感词/管理员不可读私聊等通过；无 Critical、无阻塞交付的功能或安全缺陷
- 真实浏览器视觉/动效/键盘走查受构建环境限制未自动执行；其余已知限制见 README 与 QA 报告
- 版本标签：v0.1.0-demo
