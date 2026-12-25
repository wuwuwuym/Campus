# Changelog

本文件记录「觅特meet」的功能性改动与重要文档变更，格式参考 Keep a Changelog；版本号遵循语义化版本（SemVer）。

## [Unreleased]

### Added

- 工程基座：pnpm workspace、根脚本（setup/dev/build/start/test/verify/db:seed/db:reset）、tsconfig 基座、.env.example 与初始化脚本
- 共享领域契约 packages/shared：品牌/匹配/标签/成就常量、API 类型与匹配/星座/日期/里程碑纯函数（tsc 构建 CommonJS）
- 后端测试补全与文档：新增 admin（7）、socket（4）、rate-limit（2）测试，API 全量 14 suites / 117 tests；docs/api.md 与 docs/database.md
- 后端 API：Prisma 模型与 schema.sql、认证/白名单/资料/上传、匹配与扭蛋、关注与通知、Socket.IO 私聊与未读、打卡与成就、校园圈/引用转发/举报、管理后台；10 个测试套件 98 项测试通过；docs/api.md 与 docs/database.md 随后提交
- 种子数据与演示文档：apps/api/prisma/seed.ts 写入 4 校 32 用户/白名单/互关/聊天/7 次与 2 次打卡/19 动态/26 媒体/54 赞/38 评/3 举报/130 通知；seed.spec.ts 18 项隔离校验；docs/demo-accounts.md 与 README 初稿
- 演示媒体与样例：16 个头像 PNG、8 张校园主题动态配图 JPG、1 段 CC0 短片 video/seed-campus.mp4（来源 MDN flower.mp4，CC0 1.0）与白名单导入 CSV 样例
- 演示工具链适配：Vite 8.4.6 + Vitest 5.1.2（threads）、Prisma 6.19.3 Node-API 查询引擎、node:sqlite DDL 初始化（不依赖 Prisma Migrate）、ts-node 运行与 Jest --runInBand
- 项目设计规格 docs/superpowers/specs/2026-12-25-meet-campus-friend-platform-design.md
- 实施计划 docs/superpowers/plans/2026-12-25-meet-campus-friend-platform-implementation-plan.md
- Git 版本管理与提交约定（每个功能性改动独立提交，并同步更新本文件）
