# Changelog

本文件记录「觅特meet」的功能性改动与重要文档变更，格式参考 Keep a Changelog；版本号遵循语义化版本（SemVer）。

## [Unreleased]

### Added

- 公开落地页（/）：奶油手账 × 扭蛋星球视觉，方案 A「手账拼贴 + 侧边扭蛋星球」；首屏 H1「把同频的人，扭进你的校园生活」+ 本地迷你扭蛋机（摇机 → 掉蛋 → 开蛋 → 3 张示例搭子卡循环、同频指数滚动）；核心功能 5 卡（同频扭蛋 / 互关才聊 / 每日打卡 / 校园圈 / 学号认证）、玩法三步、底部 CTA 与页脚
- 落地页动态交互：吸顶导航滚动态、滚动进度条、锚点高亮、可戳泡泡、指针视差、滚动入场 reveal、卡片 hover 抬升微倾、回到顶部、按钮弹性与箭头位移；均遵循 prefers-reduced-motion 并可降级
- 落地页测试（__tests__/landing/**）与路由/认证页测试（routes.spec.ts、auth-layout.spec.ts）
- 文档：docs/superpowers/specs/2026-12-26-landing-page-design.md、docs/superpowers/plans/2026-12-26-landing-page-implementation-plan.md
- 落地页 V2（2026-12-26）：本地种子插画 10 件（约 1.31MB）用于 Hero 漂浮手账拼贴、功能区迷你界面、手账内页预览与手账摘录；新组件 LandingMarquee / FeatureVisual / LandingShowcase / LandingNotes；Hero 演示头像带与底部 CTA 头像团
- 手账内页交互：四页签切换与方向键 / Home / End 焦点管理；互关聊天快捷回复、输入中三点与 820ms 回复（减少动态时立即回复）；打卡印章 / 成就进度；校园圈三图动态；新增测试 landing-showcase.spec.ts（6 项）
- 文档：docs/superpowers/specs/2026-12-26-landing-page-v2-design.md、docs/superpowers/plans/2026-12-26-landing-page-v2-plan.md
- 作品介绍文档（2026-12-26）：作品介绍.md（约 2.7 万字，含项目详情及使用方式、项目亮点、AI 测试技术落地使用情况概述、关键技术与总结/附录）；觅特meet-作品介绍.docx（封面、目录、页眉页脚、表格、7 张内嵌功能截图与品牌配色版式，python-docx 生成）；觅特meet-作品介绍.pdf（29 页）

### Changed

- 路由：/ 改为公开落地页（guestOnly；游客浏览，已登录按资料状态 → /match 或 /onboarding）；主站 /match /feed /messages /friends /me /profile/:id /notifications 改为顶层 AppShell 包装，URL/name/title/query 保持不变；guard 移除根路径特判
- 退出登录（AppShell / 我的主页）回到 /；AuthLayout 品牌区新增「返回首页」入口；main.ts 引入 landing.css；移除未使用的 RootPage 占位
- 落地页 V2 视觉重排：功能区 2 大 + 3 小 bento 与迷你界面视觉、指针光斑；Hero 泡泡位置与巨型 meet 水印；导航 3 锚点（新增手账内页）、页脚探索 4 锚点与演示校园说明；landing-page.spec.ts 断言同步；README/CHANGELOG 验收同步
- 落地页 V3 视觉微调：滚动缎带由深墨底改为暖色纸胶带渐变 + 纸点纹（文字墨色/深品牌色，星点墨色）；Hero 星球 meet 缩为右上独立徽章、舞台顶部留白 116px 让机器下移；漂浮卡与可戳泡泡重排；/match 主站扭蛋机场景 330→368px、gacha max 372px、网格 1.14fr/0.86fr（条件/泡泡机列略收）；landing-page.spec 新增两处 meet 断言；README/规格 V3 同步
- 滚动缎带改为无缝轮播并略降速：每组 4 轮（28 条）× 轨道 2 组（56 条，约 6920px）；每周期位移轨道 -12.5%（1 轮 ≈ 865px）/ 40s ≈ 21.6px/s（旧 34s/轮 ≈ 25.4px/s，降约 15%）；1920/2560/4K 宽度下不露白；hover 暂停、reduced-motion 静止保留；landing-page.spec 增加 56 条内容/星点/2 组/aria-hidden 断言

### Fixed

- 修复侧栏底部账号菜单（上拉列表）被 `.app-sidebar { overflow: hidden }` 横向裁切：`.side-user .menu` 改为右对齐触发按钮（`right: 0` / `left: auto`）并限制宽度在侧栏内（shell.css）；其他 `.menu--right/left` 不受影响
- 修复落地页两处 meet 被遮挡：扭蛋机底栏 meet 与星标重叠且紧邻出蛋口（星标移至摇柄左侧 M265 350，meet 移至 x110/22px）；星球 meet 被球舱/拍立得盖住（移为右上 166px 独立徽章，各级断点 padding-top 106/100/92/86 保证高于机器顶部；≤900 隐藏漂浮卡但保留 meet）
- 修复滚动缎带甩尾露白：原 2 组 × 1 轮（每组约 865px）小于 1440/1920 视口下缎带宽度（约 1500/1997px），位移 -50% 后右侧露白；改为 4 轮/组 + 位移 -12.5% 的无缝周期，并降速约 15%
- 修复落地页示例卡头像不显示：新增 landingArt.ts 头像兜底映射（按示例 no 回退本地头像，avatar 优先），HeroGacha 的 currentAvatar 与 Showcase 的 linAvatar/shenAvatar 均走 sampleAvatar；.lp-card__avatar 显式 48px 圆形墨边/object-fit cover/阴影（≤480 43px）；结果卡头像去掉 lazy；触发 Vite 失效使 landingData live 模块恢复 avatar 字段

### Verified

- pnpm verify exit 0（2026-12-26）：typecheck 全过；API 14 suites / 117 tests；Web 38 files / 340 tests（落地页 6、HeroGacha 6、路由表 3、认证页返回 1、guard 更新 10）；Web/API 构建成功；LandingPage 分包 28.74 kB / gzip 10.32 kB
- 运行态 HTTP 冒烟（5174/3000 已有开发服务）：Vite `/`、`/login`、`LandingPage.vue`、`landing.css`、`HeroGacha.vue` 200；代理 `/api/health`、`/api/schools` 200；Nest 托管 dist 的 `/`、`/login`、主 JS、`/api/health` 200，未知 `/api` 404
- 环境偶发：首次 API Jest 再遇原生崩溃 0xC0000409（QA I-2 同类，无断言失败），重跑全量通过；真实浏览器视觉/动效/窄屏未自动走查（沙箱禁 headless），由用户本地验收
- 落点：`v0.1.0-demo` 保持 da7a63f；落地页为标签后新增功能，未移动旧标签
- V2（2026-12-26）：pnpm verify exit 0；API 14 suites / 117 tests（43.2s，本次无原生崩溃）；Web 39 files / 346 tests（新增 landing-showcase 6）；typecheck 与 build 成功；LandingPage 分包 52.12 kB / gzip 17.19 kB
- V2 运行态探针（5174 已有 dev 服务）：`/landing/avatar-lin.png`、`/landing/post-campus.jpg`、`LandingShowcase.vue`、`LandingNotes.vue`、`landing.css` 200；`/src/styles/shell.css?direct` 已含 `.side-user .menu` 的 `right: 0 / left: auto`；10 个 landing 素材进入构建产物
- V2 未验证：真实浏览器像素级视觉 / 动效 / 窄屏与账号菜单展开位置需 http://localhost:5174 人工确认（沙箱无 headless）；提交为 448be66（V2 规格/计划/索引）+ feat(web) 重排落地页手账视觉并修复侧栏账号菜单裁切（当前 HEAD）
- V3（2026-12-26）：pnpm verify exit 0；API 14 suites / 117 tests（45.6s，无原生崩溃）；Web 39 files / 346 tests；typecheck 与 build 成功；LandingPage 52.13 kB / gzip 17.18 kB
- V3 运行态探针（5174 已有 dev 服务）：landing.css 已含 V3 暖色缎带（纸点纹 14px）、match.css 已含 368px / 1.14fr、HeroGacha 含 M265 星标、LandingHero 含 262px 泡泡坐标（HMR 生效）
- V3 未验证：真实浏览器中 meet 字形与遮挡、暖色缎带观感、/match 放大后的左右栏比例需 http://localhost:5174 人工确认（沙箱无 headless）；提交为 fix(web): 修正落地页 meet 遮挡与缎带配色并放大主站扭蛋机（当前 HEAD）；v0.1.0-demo 仍为 da7a63f
- V3.1（2026-12-26）：pnpm verify exit 0；API 14 suites / 117 tests（47.5s，无原生崩溃）；Web 39 files / 346 tests；typecheck 与 build 成功；LandingPage 分包 52.23 kB
- V3.1 运行态探针（5174 已有 dev 服务）：LandingMarquee 源码含 REPEATS/SEQUENCE、landing.css 含 lp-marquee-scroll 40s 与 translateX(-12.5%)（HMR 生效）
- V3.1 未验证：真实浏览器轮播速度观感与超宽屏（>2560）是否仍露白需 http://localhost:5174 人工确认（沙箱无 headless）；提交为 fix(web): 将落地页滚动缎带改为无缝轮播并略降速（当前 HEAD）；v0.1.0-demo 仍为 da7a63f
- V3.2（2026-12-26）：pnpm verify exit 0；API 14 suites / 117 tests（45.9s，无原生崩溃）；Web 39 files / 347 tests（新增头像兜底单测）；typecheck 与 build 成功；LandingPage 52.39 kB / gzip 17.32 kB
- V3.2 探针（5174 dev）：landingData live 已含 avatar-lin；landingArt / HeroGacha（currentAvatar）/ Showcase（linAvatar）/ landing.css（lp-card__avatar）200；`/landing/avatar-lin.png` 200 image/png 115737B
- V3.2 未验证：真实浏览器开蛋后头像显示/圆形裁切需 http://localhost:5174 人工确认（沙箱无 headless）；旧页面强刷或重启 pnpm dev 即可，代码自带兜底；提交为 fix(web): 修复落地页示例卡头像不显示（当前 HEAD）；v0.1.0-demo 仍为 da7a63f
- 作品介绍文档（2026-12-26）：作品介绍.md 27,477 字符 / 396 行 / 33 个标题；Word 29 页、8 张内嵌图、24 张表（含提示框与代码块）、校验无未转换 Markdown 标记；PDF 29 页 / 2,364,539 字节（%PDF- 通过）；仅文档变更，运行时代码与测试基线不变（Web 39 files / 347 tests；API 14 suites / 117 tests）

## [0.1.0-demo] - 2026-12-25

### Added

- 工程基座：pnpm workspace、根脚本（setup/dev/build/start/test/verify/db:seed/db:reset）、tsconfig 基座、.env.example 与初始化脚本
- 共享领域契约 packages/shared：品牌/匹配/标签/成就常量、API 类型与匹配/星座/日期/里程碑纯函数（tsc 构建 CommonJS）
- 前端 Web：奶油手账 × 扭蛋星球设计系统、本地 SVG 品牌/扭蛋机/泡泡机/空状态、全部路由页面（登录/注册/三步引导/编辑、扭蛋配对与揭晓、校园圈、消息与打卡、搭子与成就、主页、通知、管理后台）、API/状态/Socket 层与 Vitest 测试（34 files / 324 tests）；vue-tsc 与 vite build 通过
- 后端测试补全与文档：新增 admin（7）、socket（4）、rate-limit（2）测试，API 全量 14 suites / 117 tests；docs/api.md 与 docs/database.md