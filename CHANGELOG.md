# Changelog

本文件记录「觅特meet」的功能性改动与重要文档变更，格式参考 Keep a Changelog；版本号遵循语义化版本（SemVer）。

## [Unreleased]

### Added

- 公开落地页（/）：奶油手账 × 扭蛋星球视觉，方案 A「手账拼贴 + 侧边扭蛋星球」；首屏 H1「把同频的人，扭进你的校园生活」+ 本地迷你扭蛋机（摇机 → 掉蛋 → 开蛋 → 3 张示例搭子卡循环、同频指数滚动）；核心功能 5 卡（同频扭蛋 / 互关才聊 / 每日打卡 / 校园圈 / 学号认证）、玩法三步、底部 CTA 与页脚
- 落地页动态交互：吸顶导航滚动态、滚动进度条、锚点高亮、可戳泡泡、指针视差、滚动入场 reveal、卡片 hover 抬升微倾、回到顶部、按钮弹性与箭头位移；均遵循 prefers-reduced-motion 并可降级
- 落地页测试（__tests__/landing/**）与路由/认证页测试（routes.spec.ts、auth-layout.spec.ts）
- 文档：docs/superpowers/specs/2026-12-26-landing-page-design.md、docs/superpowers/plans/2026-12-26-landing-page-implementation-plan.md

### Changed

- 路由：/ 改为公开落地页（guestOnly；游客浏览，已登录按资料状态 → /match 或 /onboarding）；主站 /match /feed /messages /friends /me /profile/:id /notifications 改为顶层 AppShell 包装，URL/name/title/query 保持不变；guard 移除根路径特判
- 退出登录（AppShell / 我的主页）回到 /；AuthLayout 品牌区新增「返回首页」入口；main.ts 引入 landing.css；移除未使用的 RootPage 占位

### Verified

- pnpm verify exit 0（2026-12-26）：typecheck 全过；API 14 suites / 117 tests；Web 38 files / 340 tests（落地页 6、HeroGacha 6、路由表 3、认证页返回 1、guard 更新 10）；Web/API 构建成功；LandingPage 分包 28.74 kB / gzip 10.32 kB
- 运行态 HTTP 冒烟（5174/3000 已有开发服务）：Vite `/`、`/login`、`LandingPage.vue`、`landing.css`、`HeroGacha.vue` 200；代理 `/api/health`、`/api/schools` 200；Nest 托管 dist 的 `/`、`/login`、主 JS、`/api/health` 200，未知 `/api` 404
- 环境偶发：首次 API Jest 再遇原生崩溃 0xC0000409（QA I-2 同类，无断言失败），重跑全量通过；真实浏览器视觉/动效/窄屏未自动走查（沙箱禁 headless），由用户本地验收
- 落点：`v0.1.0-demo` 保持 da7a63f；落地页为标签后新增功能，未移动旧标签

## [0.1.0-demo] - 2026-12-25

### Added

- 工程基座：pnpm workspace、根脚本（setup/dev/build/start/test/verify/db:seed/db:reset）、tsconfig 基座、.env.example 与初始化脚本
- 共享领域契约 packages/shared：品牌/匹配/标签/成就常量、API 类型与匹配/星座/日期/里程碑纯函数（tsc 构建 CommonJS）
- 前端 Web：奶油手账 × 扭蛋星球设计系统、本地 SVG 品牌/扭蛋机/泡泡机/空状态、全部路由页面（登录/注册/三步引导/编辑、扭蛋配对与揭晓、校园圈、消息与打卡、搭子与成就、主页、通知、管理后台）、API/状态/Socket 层与 Vitest 测试（34 files / 324 tests）；vue-tsc 与 vite build 通过
- 后端测试补全与文档：新增 admin（7）、socket（4）、rate-limit（2）测试，API 全量 14 suites / 117 tests；docs/api.md 与 docs/database.md