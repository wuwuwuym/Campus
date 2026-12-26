# 落地页 V2 实施计划（2026-12-26）

对应规格：docs/superpowers/specs/2026-12-26-landing-page-v2-design.md

## Task 1：修复退出登录账号菜单裁切 + 本地素材
- [x] apps/web/src/styles/shell.css：.side-user .menu 改为 right: 0 / left: auto / min-width 160 / max-width calc(var(--sidebar-w) - 28px)，注释说明 overflow: hidden 裁切原因。
- [x] 复制 10 个本地种子插画到 apps/web/public/landing/（5 头像 + 5 照片）。
- 验收：5174 源码服务返回的新 shell.css 含 right: 0 / left: auto；/landing/avatar-lin.png 与 /landing/post-campus.jpg 返回 200。

## Task 2：Hero + 缎带 + 功能 bento
- [x] LandingHero.vue：巨型 meet 水印、四张漂浮手账卡、演示头像带（4 所 / 32 位 + 演示标签）、泡泡位置调整；保留全部 CTA/原交互。
- [x] 新增 LandingMarquee.vue；LandingPage.vue 插入到 Hero 之后。
- [x] 新增 FeatureVisual.vue；LandingFeatures.vue 改为 2 大 + 3 小 + 指针光斑；文案不变。
- 验收：landing-page.spec 校验 5 个 .lp-fv、wide 卡、缎带、漂浮卡与头像带。

## Task 3：手账内页 LandingShowcase
- [x] 四页签 + 键盘切换 + 面板切换；扭蛋环/条、聊天快捷回复与计时器、打卡周历/成就、校园圈三图动态。
- [x] 新测试 landing-showcase.spec.ts（6 项，fake timers）。
- 验收：页签 ARIA/焦点、聊天回复 820ms 轮换、打卡 2/4 成就、卸载计时器清零。

## Task 4：手账摘录 + 底部 CTA / 页脚 / 导航 / 页面组合
- [x] 新增 LandingNotes.vue（3 条虚构示例 + 首条照片 + 双重虚构声明）。
- [x] LandingFooter：头像团 +29、探索链接（#showcase/#notes）、关于区演示校园说明；保留 CTA/后台入口/免责声明。
- [x] LandingNav：3 个锚点；LandingSteps：编号水印。
- [x] LandingPage：Hero → Marquee → Features → Showcase → Steps → Notes → Footer。
- 验收：landing-page.spec 更新并通过。

## Task 5：CSS V2 与响应式 / reduced-motion
- [x] landing.css 追加 V2 段（约 45k 字符）：Hero 漂浮卡/水印、缎带、bento、FeatureVisual、Showcase 四页、Notes、CTA 头像团、三步水印、断点 1100/1024/900/720/640/480、V2 reduced-motion。
- 验收：vite build 成功；LandingPage 分包生成；typecheck 通过。

## Task 6：验证、文档、提交
- [x] 定向测试：landing 3 files / 18 tests；全量 Web 39 files / 346 tests；typecheck 通过；build 成功。
- [x] pnpm verify（记录到 README/CHANGELOG）。
- [x] 文档：V2 规格与本计划、README 验收、CHANGELOG Added/Changed/Fixed/Verified。
- [x] 提交：docs 提交（规格/计划/README 索引）+ feat(web) 提交（代码/素材/测试/README 验收/CHANGELOG）；不移动 v0.1.0-demo 标签；工作树干净。
- 人工验收（用户侧）：5174 刷新查看落地页视觉/动效/窄屏；点击侧栏底部更多按钮查看账号菜单是否完整展示。
