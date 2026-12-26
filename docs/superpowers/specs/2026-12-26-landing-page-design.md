# 觅特meet 公开落地页设计规格

> 日期：2026-12-26
> 状态：已与用户确认（视觉方向 A + 首屏主标题 1 + 确认开工；追加：适当增加动态交互，视觉感更好）
> 基线：v0.1.0-demo（da7a63f）；不改后端 / API / 数据库 / shared 领域包

## 1. 背景与目标

- 访客访问网站先看到公开落地页 /：简单介绍觅特meet 主要功能；登录/注册放在导航栏；首屏与页尾提供行动入口。
- 主要功能：同频扭蛋（MBTI / 星座 / 性格 / 爱好四项自选）、互关才聊、每日打卡与共享成就卡、校园圈、学号白名单认证。
- 延续奶油手账 × 扭蛋星球；在「适中·有记忆点」基础上追加适量动态交互；无新增依赖、无外链资源；落地页不调用 API、不读写数据库。

成功标准：

1. 游客打开 / 看落地页；点导航/首屏的登录、注册进入 /login、/register。
2. 已登录访问 / 自动进 /match（资料未完善 → /onboarding）；未登录访问 /feed 等深链仍去 /login?redirect=... 并登录后回跳。
3. 1280 / 1366 / 1440 / 1920 排版完整；小屏不横向溢出、可完成登录/注册跳转；prefers-reduced-motion 下内容完整、无晃动。
4. 前端测试、typecheck、vite build 与 pnpm verify 全部通过。

## 2. 已确认决策

| 项 | 决策 |
| --- | --- |
| 访问规则 | 游客访问 / 看落地页；已登录访问 / → /match（未完善 → /onboarding）；未登录深链仍 /login?redirect=... |
| 视觉方向 | A · 手账拼贴 + 侧边扭蛋星球 |
| 主标题 | 把同频的人，扭进你的校园生活；眉题「觅特meet · 校园同频，觅见搭子」 |
| 内容区块 | Hero；核心功能 5 卡；玩法三步；底部 CTA + 页脚（不做 FAQ / 数据区 / 落地页演示账号区） |
| 动效 | 适中·有记忆点；追加：滚动进度、锚点高亮、可戳泡泡、指针视差、hover 微倾、数字滚动等（见 §5） |
| 首屏互动 | 迷你扭蛋机：点击/键盘 → 摇机 → 掉蛋 → 开蛋 → 示例搭子卡；本地 3 张示例，可循环再扭 |
| 导航 | 吸顶：BrandWordmark + 锚点「核心功能 / 怎么玩」+ 登录（/login）+ 主按钮注册（/register）；Hero「开始扭蛋」→ /register，次按钮「我已有账号」→ /login |
| 适配 | PC 优先（1280/1366/1440/1920）；≤1024 基础重排；≤640 单列可读、无横向溢出 |

## 3. 内容与结构

### 3.1 导航（LandingNav）

- 左：BrandWordmark 包 RouterLink to='/'，aria-label「觅特meet 首页」。
- 中：核心功能 → #features、怎么玩 → #how；原生 a href，平滑滚动且尊重减少动态；滚动时 IntersectionObserver 高亮当前锚点。
- 右：「登录」文字/幽灵按钮 → /login；「注册」主按钮 → /register。
- 吸顶，奶油纸半透明 + 模糊；滚动后加墨线底边/轻阴影并略收紧；顶部细滚动进度条（品牌渐变，scaleX）。小屏隐藏锚点（可保留进度条），保留品牌 + 登录 + 注册。

### 3.2 Hero

- 眉题：觅特meet · 校园同频，觅见搭子（可配 Sparkles 或手绘星点）。
- H1：**把同频的人，扭进你的校园生活**（两行排版；「扭」或「同频」做珊瑚手绘高亮/下划线；加 data-page-heading tabindex='-1' 供路由焦点管理）。
- 副文案：选好 MBTI、星座、性格与爱好里的同频信号，扭一颗缘分蛋；互关之后，从一句「你好」开始。
- 主 CTA：开始扭蛋 → /register（主按钮 + ArrowRight；hover 箭头位移/轻弹）。次 CTA：我已有账号 → /login。
- 小标签：学号白名单、互关才聊、每日打卡。
- 右侧主视觉：本地 SVG/CSS 扭蛋星球 + 迷你扭蛋机（HeroGacha）；慢速轨道、漂浮胶囊/贴纸/泡泡；4–6 个可点击戳破的装饰泡泡；细指针设备启用轻微指针视差（rAF 更新 CSS 变量，触屏/减少动态不启用，不拦截按钮）。
- 背景可用 BubbleField 或本地 CSS 泡泡/柔光纸纹；不得遮挡文字与按钮。

### 3.3 核心功能 #features

- 眉题：核心功能；标题：**在觅特meet，能遇见什么？**；副文案：从「遇见」到「熟悉」，把校园里的同频信号，收进一本会冒泡的手账。
- 5 张手账卡（编号贴纸 01–05；每卡：图标 + 标题 + 微标签 + 短说明 + 装饰贴纸/胶带）：
  1. **同频扭蛋**：MBTI、星座、性格、爱好四项都由你定——不限、优先还是必须。每一次抽取，都更靠近你想遇见的人。
  2. **互关才聊**：双方互相关注，才解锁实时私聊。取关后历史只读，重新互关又能接着说。
  3. **每日打卡**：当天双方都发过消息，就能一起打卡。累计 3 / 7 / 15 / 30 次，解锁 4 张共享成就卡。
  4. **校园圈**：发图文或短视频，点赞、评论、引用转发。同校圈与全站广场，随时切换着逛。
  5. **学号认证**：学校 + 白名单学号注册，完善资料才进主站。校内同频，边界清清楚楚。
- 微标签可用：自选条件 / 双向确认 / 共享成就 / 随手记录 / 白名单。卡片 hover 抬升、轻微倾斜/高光，图标轻晃；滚动交错入场。

### 3.4 玩法三步 #how

- 眉题：怎么玩；标题：**三步，把缘分扭进日常**；副文案：不用复杂操作，从写好一张同频名片开始。
- 票根式三步（虚线/胶带连接；hover 抬升；交错入场）：
  1. **写好同频名片**：选学校、用白名单学号注册，填好 MBTI、星座、性格、爱好与交友偏好。
  2. **扭一颗缘分蛋**：设置你在意的同频条件，点一下扭蛋机；同校或全站，都可能抽到合拍的人。
  3. **互关、聊天、攒成就**：从关注开始，互关后解锁私聊；每天互动打卡，把「认识」慢慢变成「默契」。

### 3.5 底部 CTA 与页脚

- 底部大纸卡：眉题「现在就出发」；标题：**校园很大，先认识一个同频的人吧。**；副文案：带上你的白名单学号，来扭第一颗缘分蛋。主按钮「注册加入觅特」→ /register，次按钮「我已有账号」→ /login。
- 页脚：BrandWordmark + 标语「校园同频，觅见搭子」；探索（核心功能 / 怎么玩）；入口（登录 / 注册）；小字「管理后台」→ /admin/login；版权 © 2026 觅特meet；声明「课程 / 毕设演示项目 · 数据为虚构演示，非真实校园认证」。
- 页脚提供「回到顶部」按钮（ArrowUp + 文案/aria-label）；减少动态时即时跳转。

## 4. 视觉规范

- 沿用 styles/tokens.css：纸底 --paper、卡片 --card、墨色 --ink、1.5px 墨线、偏移硬阴影；珊瑚、薄荷、奶油黄、淡紫、气泡蓝；圆角 22/28。
- 手账质感：纸纹/奶油色块、胶带、虚线、贴纸、手绘箭头/下划线、编号贴纸；--font-hand 只做短旁批，正文用 --font-sans。
- 字阶：Hero H1 桌面约 56–68px / 行高约 1.15 / 800–900；H2 36–42px；正文 15–17px；手写旁批 14–18px。
- 复用 BrandWordmark、BrandMark、BubbleField、TiltCard、AvatarBubble 等（不改它们）；本地 inline SVG + CSS 插画；无外链图片/字体。
- 图标用已验证的 lucide 名称：Egg、Sparkles、MessageCircle、HeartHandshake、CalendarCheck、BookOpen、ShieldCheck、ArrowRight、ArrowLeft、ArrowUp、RotateCcw、ChevronDown、Check、Lock、Users、Heart、Star 等；禁用 MoreHorizontal、AlertTriangle、Loader2、Globe2、Wand2、Filter。
- 新样式全部写 styles/landing.css，类名用 lp- 前缀，避免污染；可复用既有 .btn/.pill/.sticker/.skip-link/.hand 等，但不改其定义。

## 5. 动态与交互

总体：只动 transform / opacity（进度条 scaleX）；不引入 Canvas/重粒子/动画库；低开销、可中断；卸载清理监听/定时器/rAF/observer；prefers-reduced-motion: reduce 或 useReducedMotion 时关闭漂浮/视差/震动/交错/数字滚动/平滑滚动，直接展示最终状态。

必需项：

1. **滚动进度条**：导航底部 2–3px 品牌渐变，滚动时 scaleX 表示进度（passive + rAF；减少动态可隐藏）。
2. **吸顶导航滚动态**：滚动后模糊/阴影/高度变化（passive + rAF）。
3. **锚点滚动高亮**：#features、#how 进入视口时高亮对应导航项（IntersectionObserver；不支持时不报错）。
4. **可戳泡泡**：Hero 4–6 个装饰泡泡，点击/轻触爆开（缩放 + 透明 + 小水花）；aria-hidden、不进入 Tab 顺序；减少动态不启用。
5. **指针视差**：Hero 主视觉各层随鼠标轻微平移/倾斜（fine pointer、非减少动态；rAF 节流；离开/卸载复位）。
6. **滚动入场 reveal**：标题/功能卡/步骤/CTA 进入视口淡入上移并交错（--lp-reveal-delay）；渐进增强：默认可见，JS 启用且非减少动态才加隐藏类；IO 不支持或 1.2s 未触发则兜底显示；手绘下划线可 scaleX 展开。
7. **迷你扭蛋机**：完整状态机（§6）；按钮弹性、摇机、掉蛋、开壳、结果卡弹出/翻转、泡泡/纸屑 burst、同频指数数字滚动（约 600ms）；减少动态直接出结果。
8. **卡片微交互**：功能卡/票根 hover 抬升 + 微倾、贴纸/图标轻晃；按钮 arrow 位移/轻弹；导航下划线；focus-visible 清晰。
9. **回到顶部**：页脚按钮平滑滚动（减少动态即时跳转）。

可选：底部 CTA 附近一个轻量「吹泡泡」小互动（复用 BubbleMachine 或本地实现）；若与简洁冲突可不做。

## 6. 迷你扭蛋机（HeroGacha）

- 状态：idle → shaking → dropping → ready → opening → opened；resultIndex 0..2。
- 唯一主控制按钮文案：idle「扭一颗」；shaking/dropping「扭蛋转动中…」禁用；ready「点开这颗蛋」；opening「开蛋中…」禁用；opened「再扭一颗」。
- 时序：shaking 500ms → dropping 650ms → ready；点击开蛋 → opening 400ms → opened；减少动态直接到 opened。
- ready 时落蛋可点击开壳（若做第二个可点区域需保证键盘/aria 清晰，或只由主按钮开蛋）。
- opened 展示 cards[resultIndex]；再扭：resultIndex = (resultIndex + 1) % 3，回 idle/新一轮准备；清旧计时器。
- 卡片：昵称、学校/年级、MBTI、星座、2–3 性格标签、2–3 爱好、同频指数、一句手账短句；用 shared 真实词汇；标注「示例搭子卡 · 本地演示」。示例（可微调）：
  - 周予安 · 星屿大学 · INFJ · 天秤座 · 慢热 / 细腻 / 认真 · 摄影 / 散步 / 音乐 · 92%。
  - 陈一诺 · 临江大学 · ENFP · 金牛座 · 直球 / 幽默 / 热情 · 咖啡 / 乐队 / 电影 · 88%。
  - 苏晚晴 · 青禾大学 · INFP · 双鱼座 · 细腻 / 慢热 / 独立 · 阅读 / 手账 / 猫 · 95%。
- 无障碍：主按钮真实 button type='button'；结果区 role='status' aria-live='polite'；装饰 SVG/泡泡 aria-hidden；按钮文案随状态变化。
- 清理：onBeforeUnmount 清除全部 timeout / rAF；测试用 fake timers 可控。

## 7. 路由与访问规则

- /：LandingPage.vue，meta: { guestOnly: true }，不设 title（默认「觅特meet · 校园同频，觅见搭子」）。
- 主站改为顶层 AppShell 包装（探针已验证可行，URL/name/title/query 不变）：
  - /match、/feed、/messages/:peerId(\d+)?、/friends、/me、/profile/:id(\d+)、/notifications：每条 { path: '/<原相对路径>', component: AppShell, meta: { requiresAuth: true, requiresProfile: true }, children: [{ ...原路由, path: '' }] }。
  - /login、/register、/onboarding、/settings/profile、/admin/*、404 不变。
- guard.ts 移除 currentPath === '/' 特判；落地页由 guestOnly 处理（未登录放行；已登录已完善 → /match，未完善 → /onboarding）；未登录访问受保护页仍 /login?redirect=...
- router/index.ts beforeEach 移除 to.path === '/' 的 ensureLoaded 条件（guestOnly 已触发）；保留 admin 逻辑。
- AppShell.vue 退出登录后 router.replace('/')；主站品牌链接仍 /match。
- AuthLayout.vue 品牌区加「返回首页」RouterLink → /（附样式）；认证逻辑不变。
- 删除 pages/RootPage.vue；.root-splash 样式保留（ProfilePage 复用）。
- 更新 guard 单测；新增路由解析测试。

## 8. 文件边界

- **Lead**：router/index.ts、router/guard.ts、AppShell.vue、AuthLayout.vue、styles/auth.css、main.ts、删除 RootPage.vue、__tests__/router/**、docs/**、README.md、CHANGELOG.md。
- **landing 代理**：pages/LandingPage.vue、components/landing/**、styles/landing.css、__tests__/landing/**。
- 并行；不改对方文件；集成与全量 verify 由 Lead 完成。

## 9. 测试与验收

- 落地页测试：页面/导航/CTA/锚点/5 功能卡/3 步/页脚/管理后台链接/无 API 请求；HeroGacha 状态机（fake timers、按钮文案与禁用、示例卡展示、再扭循环、卸载清理、减少动态立即结果、aria-live）；可戳泡泡（若可测）；锚点 href。
- 路由：guard 纯函数（落地页游客放行、已登录 → /match 或 /onboarding、深链 redirect）；routes 解析（/ landing；/match、/feed?scope=all、/messages/2、/profile/5 为 AppShell + meta/title/name；/login guestOnly；404）。
- 全量：pnpm --filter @meet/web typecheck、test、build、pnpm verify；运行态 HTTP 冒烟 /（200 SPA）、/login、/api/health；确认无外链资源（grep http(s) 仅 xmlns/localhost）、无 v-html。
- 浏览器像素级视觉/动效/响应式验收受沙箱限制（Chrome headless 不可用），由用户本地 http://localhost:5174 确认；报告注明。

## 10. 非目标

- 不改后端/API/DB/种子/shared/管理后台；不新增依赖；不使用外链字体/图片/视频/脚本；不用 v-html；不自动播放音视频。
- 不做多语言/暗色/真实登录注册表单/真实匹配计算/FAQ/数据区/落地页演示账号区。
- 不改变既有主站页面功能与 URL；不移动 v0.1.0-demo 标签（仍 da7a63f）；CHANGELOG 记 [Unreleased]。

## 11. Git 与文档

- 先提交本规格与实施计划（文档提交）。
- 实现提交：feat(web): 添加公开落地页与迷你扭蛋互动（含路由、落地页组件/样式/测试、README/CHANGELOG、认证页返回首页）。
- 验收后如有修复再提交；保持工作树干净；不提交 .env/data/dist/node_modules/临时文件。
