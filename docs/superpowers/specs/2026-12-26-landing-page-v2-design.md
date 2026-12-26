# 落地页 V2 视觉重排 + 侧栏退出菜单裁切修复（2026-12-26）

## 1. 触发与反馈

首版落地页交付后，用户测试反馈两点：

1. **落地页过于简陋**：希望调用前端设计类 skill 重新排版，增加组件与动态交互效果。
2. **退出登录入口的上拉列表被遮挡**：在侧栏底部账号菜单点击展开时，列表布局被裁切。

方向确认不变：保留已确认的方案 A（手账拼贴 + 扭蛋星球）、H1「把同频的人，扭进你的校园生活」、品牌配色、公开访问规则与本地示例数据边界。

## 2. 使用的前端设计 skill 与取舍

- ui-styling：组件状态、间距/层级/焦点态、响应式与可访问交互模式。
- design-system：延续既有语义 token（paper / ink / coral / mint / butter / lilac / bubble、--font-hand、--lp-delay 等），不引入第二套颜色体系。
- design / banner-design：hero 的编辑式拼贴构图、粗细字对比、局部强调与安全区；使用本地已有品牌插画作为视觉主体，不生成外链或新图。
- brainstorming：把「简陋」拆成可执行的视觉缺口与组件清单，再按已批准方向迭代。

未引入任何新依赖、外部字体、外部图片或 API 调用。

## 3. 问题诊断

### 3.1 落地页简陋的根因

- 首版几乎没有位图/插画主体：只有渐变星球 + SVG 扭蛋机 + 纯文字卡片，视觉密度低。
- 功能卡仅有图标 + 文案，看不到产品界面长什么样；玩法三步也只有票根文字。
- 页面只有 Hero → 功能 → 三步 → CTA 四段，缺少节奏变化与可探索的互动组件。

### 3.2 退出菜单被遮挡的根因

- .app-sidebar 设置了 overflow: hidden（用于承载背景气泡与圆角装饰）。
- .side-user .menu 原先为 left: 0; right: auto，且绝对定位在 30px 宽的 .menu-anchor（位于侧栏最右侧的更多按钮）上；菜单最小宽度 148px，向右溢出侧栏 232px 边界，被侧栏裁切。
- 修复：.side-user .menu 改为 left: auto; right: 0; min-width: 160px; max-width: calc(var(--sidebar-w) - 28px)，向上展开时整体落在侧栏内；其他位置的 .menu--right / .menu--left 不受影响。

## 4. V2 视觉与组件设计

### 4.1 本地素材（虚构演示）

把项目已有的种子插画复制到 apps/web/public/landing/（10 个文件，约 1.31MB，随构建产物托管）：

- 头像：avatar-lin / avatar-jiang / avatar-shen / avatar-su / avatar-bear（来自种子头像）。
- 照片：post-campus、post-library、post-coffee、post-cat、post-playground（来自种子动态插画）。

页面用 img alt="" 作为装饰/示例配图，示例姓名仍为虚构（林见夏 / 江予辰 / 沈星晚），不暗示真实用户或真实评价。

### 4.2 Hero 升级

- 巨型手写 meet 水印、纸纹/点阵/光斑、手绘星点保留。
- 右侧成为多层拼贴：扭蛋机 + 星球轨道 + 四张漂浮手账卡（聊天小纸条、晚霞拍立得、92% 同频指数胶囊、默契冒泡成就胶囊）；全部 pointer-events: none，仅装饰，不挡扭蛋机/泡泡点击；带浮动 bob 与指针视差；小屏隐藏。
- 左侧新增演示同学头像带（+29）与「4 所演示校园 · 32 位同学的手账，已经翻开」；明确标注「演示数据」。
- 可戳泡泡重新排布到星球/扭蛋机周围，减少对漂浮卡文字的遮挡；原有点击爆开、指针视差、手绘下划线不变。

### 4.3 深墨滚动缎带

Hero 与功能区间新增全宽深墨缎带：校园同频 / 觅见搭子 / 扭一颗缘分蛋 / 互关才聊 / 每日打卡 / 把日常攒成成就 / 学号白名单；无缝循环，hover 暂停，aria-hidden，减少动态时静止。

### 4.4 核心功能：2 大 + 3 小 bento

- 大卡（同频扭蛋 / 互关才聊）与 3 张紧凑卡（每日打卡 / 校园圈 / 学号认证），文案全部保留。
- 每卡新增迷你界面视觉 FeatureVisual：条件胶囊 + 92% 同频球、双头像 + 对话气泡、七天印章 + 打卡胶囊、两张拍立得 + 点赞计数、白名单学生卡；均 aria-hidden。
- 指针光斑：卡片内 pointermove 写入 --mx/--my，hover 时径向高光；减少动态/触屏无额外影响。
- 卡片贴纸编号 01–05、和纸胶带、hover 抬升/微倾保留。

### 4.5 新组件：手账内页 LandingShowcase（#showcase）

- 左侧四个手账页签（缘分扭蛋 / 互关才聊 / 每日打卡 / 校园圈），带 no、图标、副标题；右侧仿手账应用窗口（圆点、hand URL、「界面示意 · 演示数据」）。
- 交互：
  - 页签点击切换；role=tablist/tab/tabpanel、aria-selected、aria-controls、roving tabindex；←/→/↑/↓/Home/End 切换并移动焦点。
  - 扭蛋页：92% conic 环、四维进度条入场动画、示例文案。
  - 聊天页：固定高度对话区自动滚到底部；三个快捷回复按钮（真实 button）发送后显示对方输入中三点，约 820ms 后回复（按顺序轮换）；等待期间按钮 disabled；卸载清理计时器；减少动态时立即回复。
  - 打卡页：7 天印章、4 张共享成就卡（2 已解锁 / 2 进行中，进度 7/15、7/30）、今日已打卡。
  - 校园圈页：三图拼贴动态、点赞/评论/转发计数、评论摘录与侧边手账批注。
- 界面示意不写库、不调接口；文案与 landingData 示例一致。

### 4.6 玩法三步与小水印

保留三张票根与文案，增加大号手写编号水印（aria-hidden）与既有虚线轨道、缺口、hover 微倾；不改变结构语义。

### 4.7 新组件：手账摘录 LandingNotes（#notes）

- 三条虚构示例手账（林见夏 / 江予辰 / 沈星晚），首条含图书馆照片与手写图注；胶带、星标、悬停抬升；header 与 footer 均标注「示例手账 · 虚构文案」「不是真实用户评价」。
- 不构成真实评价、不引用真实用户数据。

### 4.8 底部 CTA / 页脚 / 导航

- 底部 CTA 新增三头像 + +29 与「和 29 位演示同学，在手账里等你」的装饰行，保留注册/登录按钮与手写注。
- 页脚探索增加：核心功能、手账内页、怎么玩、手账摘录、登录、注册；关于区增加「4 所虚构校园 · 32 位演示同学」；管理后台小字入口与演示免责声明保留。
- 导航锚点增加「手账内页」：#features / #showcase / #how；滚动进度条、滚动高亮、登录/注册不变。

## 5. 动态、可访问性与降级

- 动效仅 transform / opacity / conic 静态；新增：漂浮 bob、缎带滚动、光斑、页签切换入场、进度条生长、聊天气泡/输入中、打卡印章、hover 抬升；保留原有：扭蛋状态机、数字滚动、泡泡爆开、视差、reveal、下划线、回到顶部。
- prefers-reduced-motion：停止缎带/漂浮/浮动 bob/进度条/页签动效/消息入场/输入中动画；隐藏光斑；关闭 hover 位移；聊天回复改为立即；reveal 直接显示；平滑滚动关闭。
- 键盘与读屏：页签 roving tabindex + 方向键/Home/End + 焦点移动；聊天区 aria-live="polite"；快捷回复为原生 button 且有 disabled 态；装饰图 alt=""、装饰块 aria-hidden；面板 tabindex=0 可聚焦；保留 skip-link 与标题焦点。
- 图片懒加载；本地资源不产生外部请求。
- 响应式：>1024 双列 Hero 拼贴；≤1100 隐藏巨型水印；≤1024 功能区 2 列（第 5 卡整行）、摘录 2 列、手账内页仍左右布局；≤900 隐藏漂浮卡/水印、内页页签移到上方 2×2、聊天仍可用；≤720 单列、紧凑 visual、字号与卡片间距收缩；≤640 扭蛋侧栏下移、校园圈隐藏侧栏、打卡单列；≤480 进一步压缩按钮/徽章/页签副标题，所有内容不横向溢出。
- 未改变：路由、守卫、登录/注册链接、CTA 目标、颜色 token、H1、示例数据定义、无 API 调用。

## 6. 测试与验收

- 新增 landing-showcase.spec.ts（6 项）：默认页签与 ARIA、聊天快捷回复/输入中/回复/禁用态、键盘切换与焦点、打卡 7 天 + 4 成就、校园圈内容、卸载清理计时器。
- 更新 landing-page.spec.ts：3 个导航锚点、5 个迷你视觉、Hero 漂浮卡/头像带、缎带、#showcase 4 页签、#notes 3 条手账、CTA 头像团、页脚新链接。
- 预期基线：Web 39 files / 346 tests（较首版 +6）；API 仍 14 suites / 117 tests。
- 构建：LandingPage 懒加载分包约 52 kB / gzip 17 kB（含四页预览与文案）。
- 人工验收（受限项）：真实浏览器的像素级视觉、动效、窄屏与退出菜单展开需在 http://localhost:5174 人工确认；沙箱不支持 headless 浏览器截图。

## 7. 非目标

- 不新增后端接口、状态管理、数据库写入或真实匹配逻辑。
- 不替换/移动 v0.1.0-demo 标签；不新增依赖；不引入外部媒体。
- 不把虚构示例包装成真实用户评价或真实数据统计。

## 8. 第三轮反馈修订（V3，2026-12-26）

用户复核后反馈三点：扭蛋机中 meet 字体被遮挡；页面中部滚动缎带背景色与整体不匹配；登录后功能页（/match）的扭蛋机卡片可略微放大。本轮在同一视觉方向内做局部重排，不改变信息架构、路由与数据边界。

### 8.1 meet 遮挡与重排
- 定位两处 meet：SVG 底栏 meet 原 x=112,y=367（23px）与左侧星标（x≈144–164，y≈350–369）重叠，且紧邻出蛋口（x=170）；星球上的手写 meet 位于旧星球位置（top 5% right 5%，318px），被居中的扭蛋机球舱与右上拍立得叠压。
- SVG 底栏：meet 移至 x=110、font-size 22、letter-spacing 0.4（约 x110–162），与出蛋口 x170 留约 8 单位；星标移至摇柄左侧（M265 350，约 x255–275，在白色面板内且不碰黑按钮 x250 / 旋钮 x281）；蛋落点、出蛋口、摇柄、指示灯不动。
- 星球 meet：星球缩为 166px 独立徽章固定在右上（top 0 / right 0，位于扭蛋机后层）；Hero 舞台顶部增加 116px 留白，让扭蛋机从徽章下方开始；meet 用 38px 深墨手写（opacity .86），文字垂直区间约 y64–102，始终高于机器顶部 y116。1024/900/720/480 逐级缩放（星球 150/142/126/114px；字 34/32/28/25px；padding-top 106/100/92/86），保证各级 meet 都在机器上方。
- 漂浮卡重排（px 定位，避免随展开卡片高度变化）：聊天便签左上（top 20 / left -16，原样）、星球右上、成就胶囊右中（top 190 / right -6）、指数胶囊左中（top 214 / left -8）、拍立得右下（top 340 / right -14）。
- 五个可戳泡泡改用 px 坐标：同频 top10/left34%、冒泡 top262/right1%、搭子 top156/left-2%、好运 top306/left38%、慢一点 top154/left44%；避开 meet 区与漂浮卡文字，仍保持 z7 在装饰层最上；≤720 仍隐藏搭子/慢一点，≤900 隐藏全部漂浮卡（星球 meet 保留）。
- 轨道胶囊 2 号下移到 top 27% / right 2%，不压星球下缘。

### 8.2 滚动缎带配色
- 原深墨底（#2E2438）与奶油手账页反差过大。改为暖色纸胶带：奶油/黄油/珊瑚/紫/薄荷的柔和渐变 + 14px 纸点纹；文字为墨色与抬深的品牌强调色（#a83f2f / mint-deep / #7a5a0d / lilac-deep）；星点墨色 opacity .42；保留墨色描边、偏移阴影、倾斜 -0.8deg、无缝滚动与 hover 暂停；reduced-motion 仍静止。轮播结构与 aria-hidden 不变。

### 8.3 主站扭蛋机放大（/match）
- .match-stage .gacha__scene 宽 330px（受 .match-stage .gacha max-width 328px 限制）→ 368px（约 +12%）；.match-stage .gacha max-width 328 → 372px。
- .match-stage__grid 列比 1.06fr / 0.94fr → 1.14fr / 0.86fr，让机器获得更多宽度；条件摘要与等蛋泡泡机保留在右侧、宽度略收（1440 下约 322 → 295px）。卡内 padding、间距、气泡机尺寸与 GachaMachine 自身 SVG 不改，胶囊/星点随场景等比放大。
- 其他页面（/feed /messages /friends /me 等）不改；登录/注册/落地页未受影响。

### 8.4 测试与验收
- landing-page.spec 新增 .lp-art__planet-text 与 .lp-gacha__machine text 均为 meet 的断言；其余测试不变；Web 39 files / 346 tests。
- pnpm verify exit 0（2026-12-26 V3；API 14 suites / 117 tests，45.6s 无崩溃；Web 39/346；build 成功；LandingPage 52.13 kB / gzip 17.18 kB）。
- 5174 开发服务探针：landing.css 已含 V3 暖色缎带（纸点纹 background-size 14px 14px）；match.css 已含 368px / 1.14fr；HeroGacha 含 M265 星标；LandingHero 含 262px 泡泡坐标（HMR 生效）。
- 未验证项：真实浏览器中 meet 字形宽度与遮挡关系、暖色缎带观感、/match 扭蛋机放大后的左右栏比例，仍需用户本地确认（沙箱无 headless）。

## 9. 第四轮反馈修订：滚动缎带无缝轮播与降速（2026-12-26）

用户反馈：中间滚动导航栏应设为轮播并略微降低滚动速度，否则内容滚动完后留下空白。

- 根因：V2/V3 轨道为 2 组 × 1 轮 × 7 条，动画 `translateX(-50%)` / 34s；每组宽约 865px，而 1440/1920 视口下缎带宽度约 1500/1997px，大于一组宽，滚到 -50% 时右侧露出约 500–1100px 空白；同时 34s/轮 ≈ 25.4px/s。
- 方案：每组内容扩为 **4 轮（28 条）**，轨道 2 组 = **8 轮（56 条，约 6920px）**；动画位移改为 **-12.5%**（恰好 1 轮 ≈ 865px），周期 **40s ≈ 21.6px/s**（较旧 25.4px/s 降约 15%）。任意时刻内容都覆盖至 4K 宽度（最大需 ≈ 位移 865 + 缎带 3994 = 4859px < 6920px），循环点前后图案完全对齐，无跳变、无空白。
- 保留：暖色纸胶带配色、墨色描边/偏移阴影/倾斜 -0.8deg、hover 暂停、reduced-motion 静止、aria-hidden；新增 data-lp-marquee 标记；DOM 56 条 item + 56 星点（2 组）。
- 测试：landing-page.spec 新增 56 `.lp-marquee__item` / 56 `.lp-marquee__star` / 2 组 / `.lp-marquee-band` aria-hidden 断言；其余不变（Web 39 files / 346 tests）。
- 验证：`pnpm verify` exit 0（2026-12-26 V3.1；API 14 suites / 117 tests，47.5s 无崩溃；Web 39/346；typecheck 与 build 成功；LandingPage 分包约 52.23 kB）。5174 开发服务探针：LandingMarquee 源码含 REPEATS/SEQUENCE，landing.css 含 40s 与 translateX(-12.5%)（HMR 生效）。
- 未验证项：真实浏览器下的轮播速度观感、超宽屏（>2560）是否仍露白需用户本地确认（沙箱无 headless）；其他行为、路由与数据未变。

## 10. 第五轮反馈修订：示例卡头像不显示（2026-12-26）

用户反馈：在落地页尝试扭蛋、开蛋后的用户卡片头像不显示。

- 定位：HeroGacha 结果卡已改为 `<img :src="current.avatar">`，但运行中的 5174 开发服务对 `landingData.ts` 返回了过期转换模块——V2 才新增的 avatar 字段没有进入 HMR 模块图（实测 `/src/components/landing/landingData.ts` 返回的 SAMPLE_CARDS 无 avatar 字段）；`current.avatar` 为 undefined → Vue 省略 `src`，`alt=""` → 空白图；同时 `.lp-card__avatar` 未定义样式（有图时也只是 48px 裸方图）、原为 `loading="lazy"`。构建产物与 `/landing/avatar-*.png` 均正常（200、image/png、115737B 等），说明不是资源缺失。
- 修复：新增 `landingArt.ts` 兜底映射（avatar 优先，缺失时按 no 回退本地头像 01→lin / 02→jiang / 03→shen）；HeroGacha 用 `currentAvatar` computed，LandingShowcase 用 `linAvatar` / `shenAvatar`，均走 `sampleAvatar`；`.lp-card__avatar` 显式 48px 圆形 + 1.5px 墨边 + object-fit cover + 阴影，≤480 为 43px；结果卡头像去掉 lazy、加 decoding async；更新 `landingData.ts` 注释触发 Vite 失效，实测 live 模块已含 avatar 字段。
- 测试：hero-gacha 全流程/循环断言头像 src（lin/jiang/shen）与无 lazy；新增 `sampleAvatar` 兜底单测；showcase 断言 `.lp-match__avatar` src；Web 39 files / 347 tests（+1）。
- 验证：pnpm verify exit 0（2026-12-26 V3.2；API 14 suites / 117 tests，45.9s 无崩溃；Web 39/347；typecheck 与 build 成功；LandingPage 52.39 kB / gzip 17.32 kB）。5174 探针：landingData live 含 avatar-lin；landingArt 200 含 sampleAvatar；HeroGacha 含 currentAvatar/landingArt；Showcase 含 linAvatar；landing.css 含 lp-card__avatar；`/landing/avatar-lin.png` 200 image/png 115737B。
- 未验证项：真实浏览器开蛋后头像显示、圆形裁切与加载时机需用户本地确认（沙箱无 headless）。旧页面若仍持有旧模块，强刷 Ctrl+F5 或重启 pnpm dev 即可；代码自带兜底，不依赖新版 landingData 字段。



