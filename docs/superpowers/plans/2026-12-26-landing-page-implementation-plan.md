# 觅特meet 公开落地页实施计划

> **For agentic workers:** Lead 与 landing 代理并行；任务产出独立可验证；Lead 集成并运行全量验证。

**Goal:** 在 / 交付延续「奶油手账 × 扭蛋星球」的公开落地页：游客先看到功能简介与迷你扭蛋互动，通过导航/CTA 进入登录或注册；已登录自动进主站，既有深链与主站 URL 不变。

**Architecture:** 新增公开 / 路由与 LandingPage.vue（拆 landing 组件 + landing.css，本地状态/示例数据、无 API 调用）；主站改为顶层 AppShell 包装保留全部 URL；guard 移除根路径特判，由 guestOnly 承载落地页；退出登录回 /，认证页提供返回首页。

**Tech Stack:** Vue 3.5 + TS + Vue Router 4.6 + Vite 8 + Vitest 5 + @vue/test-utils + jsdom；既有设计 tokens / lucide / 品牌与动效组件；不新增依赖。

## Global Constraints

- 不新增依赖、不改 package.json；不使用外链资源；不用 v-html；落地页不调用 API/读写库/stores（RouterLink 除外）。
- 保留既有主站 URL、route name、query 与守卫语义（除落地页/退出落点/认证页返回入口）。
- 动效仅 transform/opacity（进度条 scaleX）；prefers-reduced-motion 下内容完整、无晃动/震动/数字滚动/平滑滚动；渐进增强，无 JS/IO 时内容可见。
- 无头浏览器不可用，最终视觉由用户本地确认；测试用 pnpm --filter @meet/web exec vitest run --silent <path>、typecheck、build、pnpm verify。
- 不使用子进程管道工具；不跑 pnpm install；不启动遗留 dev server；landing 代理不 git commit（仅 Lead）。
- 设计规格：docs/superpowers/specs/2026-12-26-landing-page-design.md。

---

### Task 1: 设计规格与计划（Lead，已完成）

- [x] 写入规格与计划并提交（docs(landing): ...）。

### Task 2: 落地页视觉/交互/测试（landing 代理，与 Task 3 并行）

**Files:** Create apps/web/src/pages/LandingPage.vue、apps/web/src/components/landing/**、apps/web/src/styles/landing.css、apps/web/src/__tests__/landing/**。不改其他文件。

**Interfaces:**
- Consumes: useReducedMotion、既有 BrandWordmark/BrandMark/BubbleField/TiltCard/AvatarBubble；vue-router 的 RouterLink；tokens / 既有 CSS 类（只读）。
- Produces: LandingPage.vue 默认导出 SFC；#features、#how、data-page-heading H1；__tests__/landing/。

- [ ] **Step 1：** 读规格 §3–§6 与 tokens/AuthLayout/动效组件；确认图标存在。
- [ ] **Step 2：** 先写 __tests__/landing/（页面结构/链接/锚点/5 功能卡/3 步/页脚；HeroGacha 状态机/再扭/减少动态/卸载清理），跑 pnpm --filter @meet/web exec vitest run --silent src/__tests__/landing 确认先红。
- [ ] **Step 3：** 实现 LandingPage.vue + components/landing/**（LandingNav、LandingHero、HeroGacha、LandingFeatures、LandingSteps、LandingFooter、示例数据/可选 helper）+ styles/landing.css；落实 §5 追加交互、§6 状态机、a11y、响应式、reduced-motion。
- [ ] **Step 4：** 重跑 landing 测试与 pnpm --filter @meet/web typecheck（Lead 并行改路由/main 可能带来瞬时错误；记录重试，不改范围外文件；不运行 build/dev server）。
- [ ] **Step 5：** 写 .superpowers/sdd/meet-plan/landing-report.md，标记共享任务 complete，消息 Lead。

### Task 3: 路由/守卫/退出登录/认证页返回入口与测试（Lead，与 Task 2 并行）

**Files:** Modify router/index.ts、router/guard.ts、AppShell.vue、AuthLayout.vue、styles/auth.css、main.ts、__tests__/router/guard.spec.ts；Create __tests__/router/routes.spec.ts（可选 __tests__/shell/auth-layout.spec.ts）；Delete pages/RootPage.vue。

- [ ] **Step 1：** / → 懒加载 LandingPage.vue，meta: { guestOnly: true }；主站改为顶层 AppShell 包装路由（保持 child name/title）；其余路由不变。
- [ ] **Step 2：** guard.ts 移除 currentPath === '/' 特判；beforeEach 移除 to.path === '/' 条件；更新 guard 测试并新增 routes 解析测试。
- [ ] **Step 3：** 退出登录 → /；AuthLayout 返回首页链接 + auth.css；main.ts 引入 landing.css；删除 RootPage.vue。
- [ ] **Step 4：** landing 文件就绪后运行路由/认证测试与 typecheck，继续 Task 4。

### Task 4: 集成、文档与验收（Lead）

- [ ] **Step 1：** 审阅 landing 代码/CSS（无外链、无 v-html、无新依赖、清理、reduced-motion、响应式、a11y）；对齐路由/链接。
- [ ] **Step 2：** 运行 pnpm --filter @meet/web typecheck、pnpm --filter @meet/web test、pnpm --filter @meet/web build、pnpm verify；分开启动 API/Vite 做 HTTP 冒烟 /、/login、/api/health 后清理；确认构建产物含 LandingPage chunk。
- [ ] **Step 3：** 更新 README（落地页/访问规则/测试/验收）、CHANGELOG [Unreleased]、必要时 docs/demo-accounts。
- [ ] **Step 4：** git add 明确路径提交 feat(web): 添加公开落地页与迷你扭蛋互动；检查工作树与忽略文件；最终报告。
