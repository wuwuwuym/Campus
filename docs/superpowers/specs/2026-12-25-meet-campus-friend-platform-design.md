# 觅特meet 校园学生交友平台 — 设计规格

| 项目 | 内容 |
| --- | --- |
| 日期 | 2026-12-25 |
| 版本 | 1.0（设计已确认，待用户审阅本规格） |
| 品牌 | 觅特meet |
| 工作目录 | E:/study/代码/Campus |
| 交付形态 | PC 端 Web，本地单机运行 / 答辩演示 |
| 技术栈 | Vue 3 + TypeScript + NestJS + Prisma + SQLite + Socket.IO |
| 版本管理 | Git；每个功能性改动独立提交并同步更新 CHANGELOG |

> 本文档是实施计划、编码与验收的唯一设计依据。与本文档不一致的口头结论无效；需要变更时，先修订本文档并单独提交，再改代码。

## 1. 项目概述

### 1.1 定位

「觅特meet」是面向大学生的校园交友平台，目标群体以同校校内大学生为主，同时允许跨校匹配。用户以「学校 + 学号 + 密码」进入，完善 MBTI、星座、性格与爱好等资料后，通过可自选条件的扭蛋配对寻找同频搭子；互相关注后解锁私聊，日常互动可打卡并解锁共享成就卡；校园圈提供图文与短视频动态、点赞、评论、引用转发和关注。项目定位为个人 / 课程 / 毕设作品，第一版面向 PC 端 Web、本地单机运行与答辩演示。

### 1.2 目标与成功标准

- 核心闭环完整可演示：注册 → 资料引导 → 扭蛋配对 → 关注 / 互关 → 实时私聊 → 每日打卡 → 成就卡片 → 校园圈发布与互动 → 举报 → 管理后台处理。
- 匹配规则可解释、可测试：用户可组合 MBTI、星座、性格、爱好四项条件，并设置每项为优先或必须；结果展示同频指数、各维度明细、共同标签与互补标签。
- 视觉与动效有记忆点：奶油手账 × 扭蛋星球，包含可点击扭蛋机、泡泡机、动态卡片、泡泡粒子与成就卡；动效不阻塞操作，支持减少动态偏好。
- 本地一键运行、离线可演示：不依赖外部图片、视频、字体、AI、短信、邮件、云存储或支付服务；演示数据与测试账号可复现。
- 安全边界可靠：所有权限与业务规则在服务端校验；未完善资料、非互关、非本人、非管理员的请求被拒绝；学号、出生日期、私聊内容不公开展示。
- 工程可追溯：Git 历史按功能拆分提交，每个功能性改动有对应测试、CHANGELOG 记录与可定位的提交。

### 1.3 已确认决策摘要

| 主题 | 结论 |
| --- | --- |
| 交付形态 | 先做 PC 端 Web；不做手机专属布局 |
| 项目定位 | 个人 / 课程 / 毕设作品；本地单机运行 / 答辩演示 |
| 技术栈 | Vue 3 + TypeScript + Node.js（NestJS）+ SQLite（Prisma）；Socket.IO 实时 |
| 视觉与品牌 | 品牌「觅特meet」；奶油手账 × 扭蛋星球；泡泡机与动态卡片 |
| 学校与学号 | 预置学校 + 学号白名单；管理员可单条添加与 CSV 批量导入；注册时设置密码 |
| 性别与偏好 | 性别男 / 女；配对偏好为同性 / 异性 / 不限；偏好双向生效 |
| 配对学校范围 | 不限制学校 |
| 配对条件 | MBTI / 星座 / 性格 / 爱好自由勾选；每项为不限 / 优先 / 必须；全选必须即完全契合 |
| 符合判定 | 透明宽松规则，保证匹配池可用（详见 6.2） |
| 扭蛋次数 | 不限次数；优先避开已关注与最近 5 次抽到的人，候选不足时回退 |
| 关注与私聊 | 扭蛋卡、动态、个人主页均可关注；双方互关解锁私聊；取消关注后历史只读 |
| 聊天能力 | 文本 + 表情 + 图片；实时收发、历史、未读；不做语音 / 视频通话 |
| 每日打卡 | 每位好友每天 1 次；当天双方都发过消息后可登记；任一方登记即完成 |
| 成就卡片 | 按好友对累计 3 / 7 / 15 / 30 次解锁 4 张卡，双方共享，漏打卡不清零 |
| 校园圈范围 | 默认同校圈，可切换全站广场；发布即进入对应信息流，不做系统级推送 |
| 校园圈能力 | 文字 + 最多 9 图或 1 条短视频；点赞、扁平评论、引用转发、关注；敏感词、举报、管理员下架 |
| 管理后台 | 轻量网页后台：概览、学校与白名单、用户禁用、举报处理 |
| 版本管理 | 必须使用 Git；每个功能性改动独立提交并记录（详见第 13 节） |
| 技术方案 | 方案 A：NestJS + Prisma + SQLite + Socket.IO；Naive UI 基础控件 + 自定义设计系统 |

### 1.4 术语

- **学号白名单**：管理员维护的「学校 + 学号」名单；只有名单内且未注册的学号可注册。系统不连接真实教务系统。
- **资料完善**：完成三步资料引导并写入 Profile，User.onboardingCompleted 置为 true；之后才可进入配对等主功能。
- **搭子 / 好友**：双方互相关注（互关）的用户；互关即配对成功并解锁私聊。
- **互关**：A 关注 B 且 B 关注 A；任一方取消关注，互关解除。
- **优先**：软条件，不淘汰候选，只提高被抽中权重。
- **必须**：硬条件，不满足的候选不会进入本次抽取池。
- **完全契合**：四项条件全部设为「必须」的快捷预设，即四项均达到必须符合的判定标准。
- **扭蛋记录**：每次 POST 抽取成功生成一条 MatchDraw，保留最近 10 条可回看。
- **打卡**：一对互关好友在某天双方均有发言后，由任一方登记的一次累计记录。
- **成就卡**：伴随打卡累计里程碑解锁的 4 张共享卡片。
- **引用转发**：以原创动态为引用对象发布的新动态，可附转发语，拥有独立的点赞和评论；计入原动态的转发数。
- **泡泡机**：可点击吹出可戳破泡泡的前端装饰交互组件；不产生后端数据。

## 2. 范围

### 2.1 第一版包含

1. 学校与学号白名单注册、登录、登出、会话保持、账号禁用控制。
2. 三步资料引导与资料编辑：昵称、头像、性别、出生日期（自动计算星座）、MBTI、性格标签、爱好、简介、院系、年级、期望认识的性别。
3. 扭蛋配对：条件组合、四项兼容度判定、加权随机抽取、软排除、结果揭晓动画、最近扭蛋记录、无候选提示与放宽建议。
4. 关注 / 取关、互关状态、搭子 / 关注 / 粉丝列表、他人主页。
5. 私聊：互关校验、文本 / 表情 / 图片消息、历史分页、会话列表、未读与已读、Socket.IO 实时推送、取消关注后的只读历史、重新互关恢复。
6. 每日互动打卡、累计里程碑、4 张共享成就卡与成就墙、伙伴通知。
7. 校园圈：同校圈 / 全站广场信息流、图文与短视频动态、引用转发、点赞、评论、关注作者、举报、敏感词拦截、删除自己的内容。
8. 站内通知：关注、互关、点赞、评论、转发、成就、举报处理结果；通知列表、未读、标记已读。
9. 轻量管理后台：概览统计、学校管理、学号白名单（单条 + CSV 导入 + 删除未使用）、用户搜索 / 禁用 / 启用、举报处理（下架内容 / 驳回并通知举报人）。
10. 本地演示种子数据、自动化测试、README、接口与数据库说明、设计文档、Git 提交记录与 CHANGELOG。

### 2.2 第一版不做

- 手机专属适配、小程序、原生 App、平板布局；目标视口宽度 ≥ 1180px。
- 群聊、语音 / 视频通话、语音消息、消息撤回、消息编辑、已读回执、正在输入提示。
- 评论回复楼中楼、话题、热搜、收藏、草稿箱、关注流、算法推荐流。
- 用户之间的拉黑；仅提供取关、内容举报与管理员禁用。
- 真实教务系统 / 统一身份认证、校园邮箱验证码、短信、密码找回、修改学号或学校。
- 支付、会员、扭蛋次数购买、广告、商业化。
- 管理员查看私聊内容、后台用户分组与细粒度角色、操作审计界面、审计日志导出。
- 云端对象存储 / CDN、视频转码 / 压缩 / 服务端时长解析、图片压缩、孤儿文件清理、内容自动审核。
- 系统级浏览器推送、邮件 / 短信通知、第三方登录、开放 API、多语言、暗色主题、数据导出。
- 生产级高可用、多实例部署（Socket.IO 内存适配器与 SQLite 仅支持单实例）、HTTPS 证书管理与完整 CSRF Token 方案；这些作为本地演示版限制记录在文档中，不承诺实现。

## 3. 品牌、视觉与动效

### 3.1 品牌

- 品牌名：**觅特meet**；中文「觅特」与英文小写「meet」组合，寓意在校园里觅见同频的人。
- 口号：**校园同频，觅见搭子**。辅助文案：「扭一颗缘分蛋，遇见同频的 TA」；不使用「灵魂伴侣」「脱单保证」等承诺式表达。
- 品牌字标：手绘感胶囊 + 两个泡泡组成图形标记，搭配圆润粗体「觅特」与衬线 / 斜体感的「meet」；以本地 SVG 实现，不依赖在线字体。
- 语气：温暖、轻快、真诚、有边界感；空状态与错误提示避免责怪用户；星座与 MBTI 明确标注为趣味参考，不作心理诊断或科学承诺。
- 资产：全部为本地 SVG / 本地生成的演示图片与短视频；不使用外部图床、在线字体或 CDN 资源。图标使用 lucide-vue-next。

### 3.2 视觉规范（Design Tokens）

| 类别 | 取值 |
| --- | --- |
| 画布 / 纸面 | 奶油纸底 #FFF8ED；深一档纸色 #F6E9D7；卡片面 #FFFDF8 |
| 墨色文字 | 主墨 #2E2438；次墨 #6C5E75；分割 / 描边 rgba(46,36,56,0.18) |
| 主强调 | 珊瑚粉 #FF7B67；深一档 #E85D4A |
| 辅助色 | 薄荷绿 #5FC7B2（深 #3A9E8B）；奶油黄 #FFD469；淡紫 #B9A7FF；气泡蓝 #A8D8F0 |
| 语义色 | 危险 #D9534F；成功 #2F9E7A |
| 字体 | 正文与标题使用系统中文字体栈（PingFang SC、Microsoft YaHei、Noto Sans SC、system-ui、sans-serif）；装饰性手账字可使用系统楷体回退（Kaiti SC、STKaiti、KaiTi）；不加载在线字体；关键信息不只用装饰字体 |
| 字号 | 正文 15px / 行高 1.7；H1 32px；H2 24px；H3 18px；辅助 13px；微标 11px；按钮 14–15px、字重 600 |
| 圆角 | 卡片 22px；小卡 / 弹层 28px；输入与按钮 14px；胶囊 999px |
| 描边与阴影 | 贴纸式卡片：1.5px 墨色描边 + 6px 6px 0 rgba(46,36,56,0.12) 偏移；浮层：柔和投影 0 18px 48px rgba(46,36,56,0.18) |
| 间距 | 4 的倍数；卡片内边距 20–28px；模块间距 24–32px |
| 背景纹理 | 低对比纸纹（本地 SVG / CSS）与半调圆点；不遮挡文字，不导致长文阅读疲劳 |
| 布局 | 左侧导航约 232px；主内容区最大宽度 1180px；信息流两栏（主列约 720px + 右栏约 320px）；消息页两栏；管理后台独立侧栏 |

### 3.3 动效与泡泡机

动效由 CSS 动画、Web Animations API 与少量 Vue Transition 手写完成，不引入动画框架或 3D 引擎。所有动画必须可中断清理，组件卸载时清理定时器；不得因动画阻塞表单或导航。

- **BubbleField（氛围泡泡层）**：固定 / 局部背景中 8–12 个半透明泡泡缓慢上浮与摇摆；纯装饰、pointer-events 为 none、不进入无障碍树；页面不可见时暂停。
- **BubbleMachine（泡泡机）**：可点击的复古泡泡机装置；每次点击吹出 6–8 个带短句（同频、好运、搭子、冒泡、心动、慢一点等）的泡泡；点击单个泡泡可戳破（缩放 + 淡出 + 小圆环）；冷却 500ms；同时存在上限 24 个；按钮有可读名称（「吹泡泡」），支持键盘 Enter / Space；不调用后端。
- **使用位置**：配对页主视觉、信息流右栏、成就解锁庆祝层；引导完成页可复用。每个页面最多一个 BubbleMachine 实例。
- **GachaMachine（扭蛋机）**：自定义 SVG / CSS 绘制，奶油机身、珊瑚与薄荷装饰、透明球舱和胶囊；点击后按 3.5 节状态机运行；具备可读按钮与结果状态播报。
- **动态卡片**：
  - 匹配结果卡：指针驱动 3D 倾斜（最大约 6 度）+ 高光扫过 + 贴纸浮起；进入时气泡喷发；同一时刻只允许一张结果卡；
  - 动态流卡片：滚动进入时错峰上浮 12px + 淡入；悬停上抬 3px；点赞触发小泡泡 / 心形粒子；关注按钮在关注、已关注、互关三态间变化；
  - 成就墙卡片：未解锁为低饱和纸卡 + 锁标 + 下一门槛提示；已解锁为暖色烫金 / 贴纸倾斜卡，带伙伴列表；解锁时从弹层中央翻出并伴随泡泡喷发；
  - 扭蛋记录卡与搭子卡：悬停轻抬，显示进度条或状态贴纸。
- **减少动态偏好**：当用户启用 prefers-reduced-motion: reduce 时：关闭氛围泡泡与漂浮动画、卡片倾斜与粒子喷发；扭蛋跳过摇机 / 掉落 / 开壳动画，点击后直接等待接口并揭晓结果卡；所有状态变化仍立即可见。轮播式循环动画不用于关键信息。
- **性能**：不使用重型模糊滤镜叠加；动画主要使用 transform 与 opacity；列表大图使用懒加载；单页粒子 / 泡泡 DOM 数量封顶；避免持续 60fps 重排。

### 3.4 扭蛋揭晓流程（状态机）

状态：idle → drawing → capsule-ready → opening → revealed；异常进入 error 后回到 idle。点击事件统一由配对页状态机处理，忽略非 idle 时的重复点击。

1. **idle**：显示扭蛋机、条件面板、抽蛋按钮与泡泡机。
2. **drawing**：用户点击扭蛋机或按钮后立即调用 POST /api/matching/draw，同时开始摇柄旋转、机身晃动（约 800ms）与胶囊掉落（约 450ms）；最短动画时长 1250ms。
3. **capsule-ready**：接口成功且最短时长已到，托盘内出现一颗可点击的胶囊，提示「点击打开扭蛋」；此时不自动弹出结果。若接口失败，直接进入 error，不出现胶囊。
4. **opening**：用户点击胶囊 / 按 Enter 后约 450ms 开壳动画（上下壳分离、气泡与彩纸）。
5. **revealed**：弹出匹配结果卡（TiltCard + 气泡喷发），展示对象公开资料、同频指数、四项明细、共同 / 互补标签、关注状态与操作；同时把结果写入最近扭蛋记录。非减少动态模式下也允许按 ESC 或「关闭」收起卡片。卡片上的「再扭一次」关闭卡片并直接开始下一次抽取（沿用当前条件）。
6. **error**：接口失败（如 NO_MATCH_CANDIDATES、网络错误）时不出现胶囊；卡片区域或弹层展示错误信息与放宽建议；动画复位到 idle。网络错误可重试，不写扭蛋记录。
7. 卸载页面时清理所有定时器；若请求在卸载后返回，丢弃结果，不更新已卸载页面状态。

- 今日次数：不限；按钮与说明明确「不限次数 · 优先避开已关注与最近抽到的同学」。
- 无候选时：展示服务端提示；根据当前条件提供一键放宽建议（如把某个「必须」改为「优先」并重新抽取、把性别偏好改为不限并重新抽取）；不自动放宽。
- 约定：扭蛋是发现机制，不自动通知被抽中的用户，不自动建立关注。

### 3.5 页面布局原则

- PC 桌面优先，优化 1280–1600px；最小支持 1180px，窄于 1180px 允许横向滚动，不提供手机专属布局。
- 登录 / 注册为左右分屏：左侧品牌插画、扭蛋机与泡泡；右侧表单。
- 主应用为左侧导航 + 右侧内容区；左侧固定品牌、导航、通知铃铛与用户卡片；内容区各自组织页面标题与操作。
- 所有弹层焦点锁定、可 ESC 关闭；关闭后焦点返回触发按钮；危险操作二次确认；加载使用骨架屏或按钮 loading，错误可见且可重试；空状态配插画与下一步操作。

## 4. 技术架构

### 4.1 仓库结构

    Campus/
      apps/
        api/                       NestJS 后端
          prisma/
            schema.prisma
            migrations/
            seed-assets/           本地演示图片、头像与短视频（入库）
          src/
            main.ts
            app.module.ts
            common/                守卫、过滤器、装饰器、日期、敏感词、关系辅助
            config/                环境变量校验与配置
            modules/
              auth/  schools/  users/  matching/  follows/  chat/
              checkins/  posts/  uploads/  notifications/  admin/
          test/                    API / Socket.IO 集成测试
          .env.example
        web/                       Vue 3 前端
          src/
            main.ts  App.vue
            router/  stores/  api/  services/  composables/
            components/            common、brand、motion、match、feed、chat、friends、profile、admin
            pages/
            styles/                tokens.css、base.css 等
            assets/                本地 SVG 品牌与插画
          public/                   favicon、本地静态资源
          index.html
      packages/
        shared/                    共享常量、类型与纯函数（MBTI、星座、标签、卡片、API 类型）
      docs/
        superpowers/specs/         设计规格
        api.md                     接口说明
        database.md                数据模型说明
        demo-accounts.md           演示账号与测试路径
        samples/whitelist-import.csv
      data/                        运行时数据：meet.db、uploads/（git 忽略，仅保留 .gitkeep）
      scripts/                     初始化与数据库脚本
      package.json  pnpm-workspace.yaml  tsconfig.base.json
      README.md  CHANGELOG.md  .gitignore  .gitattributes

### 4.2 技术栈与版本

> **实现环境注记（2026-12-25，Lead 记录；因当前执行环境沙箱禁止 Node 子进程管道，经实际验证后调整）**：共享包改用 TypeScript 编译器输出 CommonJS（dist/index.js + d.ts），前端通过 Vite alias 直接引用 packages/shared/src（不再使用 tsup/esbuild）；前端升级为 Vite 8.4.6（Rolldown/Oxc，无 esbuild 子进程）+ Vitest 5.1.2（pool: threads）；Node 要求 ≥22.12（本机 24.15），数据库结构由 apps/api/prisma/schema.sql 经 Node 内置 node:sqlite 应用（scripts/db-deploy.mjs），不使用 Prisma Migrate / schema-engine；Prisma 仅用于 prisma generate 与 Node-API 查询引擎；API 用 tsc 构建、ts-node 运行与 seed；Jest 使用 --runInBand。其余技术选型（NestJS 11、Prisma 6、SQLite、Socket.IO 4.8、Vue 3.5、Pinia 3、Naive UI 2）不变。

- 运行时：Node.js ≥ 20.19（本机 24.15），pnpm 11（使用 packageManager 字段固定），Git。
- 语言与构建：TypeScript 5.x，strict 开启；Vue 3.5+、Vite 7+、Pinia、Vue Router 4、Naive UI 2.x、Axios、Socket.IO Client 4.x、lucide-vue-next。
- 后端：NestJS 11.x、Prisma 6.x + SQLite、Socket.IO 4.x、@nestjs/websockets、@nestjs/platform-socket.io、@nestjs/jwt、@nestjs/config、@nestjs/throttler、bcryptjs、cookie-parser、class-validator、class-transformer、Multer（经 @nestjs/platform-express）。
- 共享包：packages/shared 以 TypeScript 编写，用 tsup 构建为 CJS + ESM + 类型声明；前端与后端只依赖其公开导出；共享包构建由根脚本保证先于两端执行。
- 测试：API 使用 Jest + ts-jest + Supertest + socket.io-client；Web 使用 Vitest + @vue/test-utils + jsdom；类型检查使用 vue-tsc 与 tsc。
- 版本以 pnpm-lock.yaml 锁定；不在运行时下载任何第三方资源；开发依赖安装需要网络，安装完成后运行可离线。

### 4.3 后端模块与职责

| 模块 | 职责 |
| --- | --- |
| AuthModule | 用户注册 / 登录 / 登出 / 当前身份；管理员登录 / 登出 / 当前身份；JWT 签发与 Cookie；限流；密码哈希 |
| SchoolsModule | 公开学校列表（注册用）；为白名单与用户模块提供学校查询 |
| UsersModule | 资料引导与编辑、偏好更新、我的资料、他人主页、用户动态列表、公开资料序列化与隐私字段过滤 |
| MatchingModule | 匹配条件校验、候选硬过滤、兼容度与同频指数计算、加权随机、软排除回退、扭蛋记录与回看 |
| FollowsModule | 关注 / 取关、互关判定、搭子 / 关注 / 粉丝列表、关系状态批量查询（导出给其他模块复用） |
| ChatModule | 会话列表、消息历史、发送文本 / 图片、已读标记、未读统计、Socket.IO 网关（仅服务端推送） |
| CheckinsModule | 每日打卡资格判定、登记幂等、累计计数、成就写入、成就墙查询、伙伴通知 |
| PostsModule | 动态发布、引用转发、信息流与详情、点赞、评论、删除、举报、敏感词拦截 |
| UploadsModule | 多用途上传、文件头与大小校验、本地落盘与 URL 生成；媒体 URL 合法性辅助 |
| NotificationsModule | 通知创建、未读统计、列表分页、标记已读、统一链接计算、Socket 推送辅助 |
| AdminModule | 管理员路由：概览、学校、白名单、用户、举报处理；全部受 AdminAuthGuard 保护 |

- 依赖方向：Auth / Schools 位于底层；Follows、Notifications 为通用能力；Users、Matching、Chat、Checkins、Posts 依赖它们；Admin 聚合各业务；避免循环依赖。关系判定以 FollowsService / 共享关系辅助为准，不重复实现。
- 路由保护：业务控制器默认 AuthGuard + ProfileCompleteGuard；使用装饰器显式开放 Public（学校列表、注册、登录、登出、健康检查）或 AllowIncompleteProfile（auth/me、users/me、资料提交、头像上传）。Admin 控制器只用 AdminAuthGuard，不接受用户 Cookie。任何越权由服务端拒绝。
- 领域纯函数：MBTI 兼容、星座计算、性格 / 爱好评分、加权随机、日期键、成就门槛、敏感词匹配、文件头识别应可独立单测；服务层负责事务与数据库。

### 4.4 认证、会话与安全边界

- 用户 Cookie：meet_session；管理员 Cookie：meet_admin_session；HttpOnly、SameSite=Lax、Path=/、Max-Age 7 天；Secure 由环境变量 COOKIE_SECURE 控制（本地默认 false）。JWT 使用 HS256，用户与管理员使用不同密钥（JWT_SECRET 与 ADMIN_JWT_SECRET），payload 仅含 sub 与 typ（user / admin），不含密码或学号。
- 每次鉴权从数据库加载用户 / 管理员并校验状态；用户被禁用后既有会话立即失效（403 ACCOUNT_DISABLED），管理员无禁用状态。JWT 只作会话标识，不承载权限事实。
- 密码使用 bcryptjs（cost 10）哈希；密码策略 8–72 个字符，至少包含字母与数字；不记录明文密码；登录失败统一返回 401 INVALID_CREDENTIALS（不区分学号不存在或密码错误）。
- 注册：学校 + 学号 + 密码；学号规范化为去空格并转大写；校验白名单与未注册；成功即登录并跳转资料引导。未完善资料的用户仅可访问身份、资料提交、头像上传；其他业务接口返回 403 PROFILE_INCOMPLETE（前端路由守卫同样处理）。
- 管理员使用独立登录与独立 Cookie，与用户会话互不通用；管理员接口不挂在用户守卫下。
- 跨站与 CSRF：本地演示不启用 CORS，前后端同源（开发经 Vite 代理，生产由 Nest 托管）；状态变更仅用 POST / PUT / PATCH / DELETE + JSON；SameSite=Lax 与同源策略作为第一版防护；不承诺生产级 CSRF Token 与 HTTPS 配置，明确写入限制。
- 限流：全局每 IP 300 次/分钟；注册、用户登录、管理员登录每 IP 10 次/分钟；超限 429 RATE_LIMITED。Socket 连接复用会话校验；不开放客户端自定义事件。
- 错误响应不返回堆栈、SQL、敏感词表内容；服务器日志不打印密码、Cookie、JWT、完整聊天内容。

### 4.5 API 约定与错误模型

- 基础路径 /api；除公开接口外均需 Cookie；请求与响应为 JSON（上传为 multipart/form-data）。时间为 ISO 8601 UTC 字符串；纯日期字段为 YYYY-MM-DD（如打卡日期、生日）；ID 为整数。
- 成功响应直接返回资源对象（不做统一 data 包裹）；列表使用 { items, nextCursor } 或管理端 { items, total, page, pageSize }；删除类返回 204 或 { removed: true }，幂等操作返回当前状态。
- 分页：信息流、评论、通知、扭蛋历史、用户动态使用不透明 cursor（base64url 编码的 createdAt + id）；管理端与白名单使用 page / pageSize；默认与最大值在接口说明中固定。
- 校验：全局 ValidationPipe（whitelist、forbidNonWhitelisted、transform）；自定义业务校验在服务层；所有读取当前用户 ID 的操作只取自会话，不接受请求体传入的身份。
- 错误响应结构：

      {
        "error": {
          "code": "NO_MATCH_CANDIDATES",
          "message": "当前条件下暂时没有合适的同学，试试放宽一个条件。",
          "details": { "field": "criteria" }
        }
      }

- 主要错误码：

| HTTP | code | 场景 |
| --- | --- | --- |
| 400 | VALIDATION_ERROR | DTO / 字段校验失败（details.fields 可列字段原因） |
| 400 | STUDENT_ID_NOT_WHITELISTED | 注册学号不在白名单 |
| 400 | SENSITIVE_CONTENT | 公开文本命中敏感词 |
| 400 | MEDIA_INVALID | 动态媒体数量 / 组合 / URL 非法 |
| 400 | UPLOAD_INVALID_TYPE | 上传文件类型或文件头不被允许 |
| 401 | UNAUTHENTICATED | 无会话、会话无效或过期；管理员接口同理 |
| 401 | INVALID_CREDENTIALS | 用户 / 管理员登录失败 |
| 403 | ACCOUNT_DISABLED | 账号已禁用（登录或既有会话） |
| 403 | PROFILE_INCOMPLETE | 未完成资料引导访问主功能 |
| 403 | NOT_MUTUAL | 未互关：发送消息、无历史时读取聊天、打卡 |
| 403 | FORBIDDEN | 非本人 / 非帖子作者删除内容等 |
| 404 | NOT_FOUND | 资源不存在、已下架、用户被禁用或未完善资料导致不可见 |
| 409 | STUDENT_ID_ALREADY_REGISTERED | 该学号已注册 |
| 409 | WHITELIST_DUPLICATE | 白名单学号已存在 |
| 409 | WHITELIST_IN_USE | 删除已绑定用户的白名单 |
| 409 | REPORT_DUPLICATE | 同一用户重复举报同一目标 |
| 409 | REPORT_ALREADY_HANDLED | 举报单已处理 |
| 409 | CHECKIN_NOT_ELIGIBLE | 当天双方尚未都发言，不能登记打卡 |
| 413 | UPLOAD_TOO_LARGE | 上传文件超过大小限制 |
| 422 | NO_MATCH_CANDIDATES | 当前硬条件下没有候选（不生成扭蛋记录） |
| 429 | RATE_LIMITED | 触发限流 |
| 500 | INTERNAL_ERROR | 未处理异常，日志记录请求上下文（不含敏感信息） |

- 幂等约定：关注 / 取关、点赞 / 取消点赞、标记已读、重复登记已有打卡、重复提交相同状态均返回成功或当前状态，不重复产生数据；重复举报返回 409；并发唯一冲突由数据库约束兜底并转为对应业务错误或幂等返回。

### 4.6 实时通信

- Socket.IO 与 HTTP 共用端口，路径默认 /socket.io；开发时由 Vite 代理（ws: true）转发；生产由 Nest 托管。仅单实例内存适配器；不承诺多实例横向扩展。
- 握手鉴权：解析 Cookie 中的 meet_session，验证 JWT 并查库校验用户为 ACTIVE（且资料完善）；失败则拒绝连接。连接成功后加入房间 user:{userId}。
- 事件仅由服务端向客户端发送；客户端不通过 Socket 发送消息，发送全部走 REST，Socket 只负责即时提醒，保证数据以 REST 与数据库为准：
  - chat:message：新消息推送，payload 为 { message: MessageView }，发送方与接收方均收到（用于多标签页同步）；客户端按消息 id 去重。
  - notification:new：新通知，payload 为 { notification: NotificationView, unreadCount: number }，仅发给接收者。
- 断线重连：客户端重连后刷新会话、未读计数、通知与当前会话消息；历史接口兜底。未连接时 REST 仍可读写，不会丢失消息。
- 好友 / 通知即时性：依赖上述两个事件；不发送正在输入、已读回执、在线状态等事件。禁用用户时，服务端尝试断开其房间内 Socket 连接；HTTP 鉴权已即时失效。

### 4.7 上传与静态资源

- 统一上传接口：POST /api/uploads，multipart 字段 file 与 purpose。MemoryStorage 接收后校验，再写入 data/uploads/{purpose}/；文件名使用随机 UUID + 由文件头决定的扩展名，不使用原始文件名、不保留原始路径。
- 用途与限制：

| purpose | 允许格式（按文件头识别） | 大小上限 | 使用位置 | 权限 |
| --- | --- | --- | --- | --- |
| avatar | JPEG / PNG / WebP | 2MB | 资料与编辑头像 | 登录即可（含未完善资料） |
| post-image | JPEG / PNG / WebP / GIF | 5MB | 动态图片，最多 9 张 | 资料完善 |
| post-video | MP4 / WebM | 50MB | 动态短视频，最多 1 条 | 资料完善 |
| chat-image | JPEG / PNG / WebP / GIF | 5MB | 私聊图片 | 资料完善 |

- 服务端必须校验实际文件头，不信任扩展名与 Content-Type；头像、聊天图、帖子图不可使用 SVG / HTML；存储扩展名由识别结果决定。上传超过上限返回 413；类型不符 400。Multer / 请求体上限需能承接 50MB 视频（JSON 请求体限制 1MB）。
- 返回 { url, purpose, type, size }，url 形如 /uploads/{purpose}/{uuid}.{ext}。普通上传使用 UUID 文件名；种子媒体使用 seed- 前缀的安全文件名，同样复制到 uploads；允许的 URL 文件名由小写字母、数字、连字符组成，媒体校验接受这两类来源。静态路径 /uploads 只读托管，禁止目录列表；视频支持 Range 请求以便拖动与浏览器播放；响应设置 X-Content-Type-Options: nosniff。
- 动态媒体校验：原创帖子 media 最多 9 个 IMAGE 或恰好 1 个 VIDEO，不可混用；IMAGE 的 url 必须位于 /uploads/post-image/、VIDEO 位于 /uploads/post-video/，文件名与扩展名符合生成规则且文件存在；其余返回 400 MEDIA_INVALID。引用转发不可携带媒体。
- 私聊图片消息的 imageUrl 必须位于 /uploads/chat-image/ 且文件存在；头像 avatarUrl 只能为 null 或位于 /uploads/avatar/。
- 视频时长 ≤ 60 秒由前端在选择文件后通过 video 元数据校验并提示；服务端不解析视频时长，仅限制类型与 50MB 大小；不转码、不压缩。上传后未引用的孤儿文件第一版不清理；db:reset 会清理并重建 uploads。种子媒体从 seed-assets 复制到 uploads 并入库记录，不依赖外链。

### 4.8 前端架构

- Vue 3 单页应用，script setup + TypeScript；Vite 构建；Pinia 管理跨页状态；Vue Router 4 管理路由与守卫；Naive UI 提供日期选择、下拉、弹窗、提示、表格、分页等可访问基础控件，并通过主题变量与自定义 CSS 统一为品牌视觉；核心卡片、布局、按钮、扭蛋机、泡泡机与动效为自研组件。
- 目录约定：src/api（按领域拆分请求）、stores（auth、profile、match、feed、chat、notifications、social、admin 状态）、services/socket.ts（单例 Socket 连接与事件分发）、components（按领域）、pages（路由页）、styles（tokens/base）、assets（本地 SVG）；页面只做编排，领域逻辑尽量在 store / composable / 纯函数中。
- API 客户端：Axios 实例，baseURL /api，withCredentials 同源；统一把非 2xx 转为 ApiError（含 code、message、details）；401 清理用户状态并跳转登录；403 ACCOUNT_DISABLED 提示并登出；403 PROFILE_INCOMPLETE 跳转资料引导；上传单独处理 multipart 与超时 / 进度状态。
- 路由守卫：
  - 访客路由 /login、/register：已登录且资料完善跳 /match；已登录未完善跳 /onboarding。
  - 用户路由：未登录跳 /login 并带 redirect；未完善资料跳 /onboarding；/onboarding 对已完善资料者跳 /match。
  - 管理路由：无管理员会话跳 /admin/login；管理员会话有效访问 /admin；管理登录页对已登录管理员跳 /admin。
- Socket 生命周期：登录后连接，登出或 401 时断开；监听 chat:message 与 notification:new；组件 / store 处理去重与未读刷新；重连后重新拉取未读计数与通知。禁止在组件内重复建立连接。
- 乐观更新仅用于点赞切换（失败回滚并提示）；关注、发送消息、打卡等以后端结果为准，按钮 loading 防重复。
- 每个数据页面具备：加载态（骨架 / 按钮 loading）、空状态（插画 + 下一步）、错误态（说明 + 重试）、局部失败不阻塞整页；图片懒加载，视频 preload 为 metadata。
- 测试与类型：vue-tsc --noEmit 必须通过；关键纯函数与 store 单测；组件测试覆盖条件面板、成就卡、动态卡、聊天去重等关键交互；不将动画时序作为唯一正确性断言，采用可注入的时钟 / 定时器 mock。

### 4.9 配置与运行

- 环境变量放 apps/api/.env（由 .env.example 复制；.env 不入库）；前端不需要密钥。主要变量：

| 变量 | 默认 / 示例 | 说明 |
| --- | --- | --- |
| PORT | 3000 | API 与生产静态服务端口 |
| DATABASE_URL | file:../../../data/meet.db | SQLite；相对 schema 文件定位根 data 目录 |
| UPLOAD_DIR | ../../data/uploads | 相对 apps/api 工作目录的根 data/uploads |
| WEB_DIST_DIR | ../web/dist | 生产静态资源目录 |
| APP_TIMEZONE | Asia/Shanghai | 打卡与日期键时区 |
| COOKIE_SECURE | false | 本地 HTTP 为 false |
| JWT_SECRET | 开发占位值 | 用户会话签名密钥 |
| ADMIN_JWT_SECRET | 开发占位值 | 管理员会话签名密钥 |
| DEMO_USER_PASSWORD | Meet@123456 | 种子演示用户统一密码（仅种子脚本使用） |
| DEMO_ADMIN_USERNAME | admin | 种子管理员用户名 |
| DEMO_ADMIN_PASSWORD | MeetAdmin@123456 | 种子管理员密码（仅种子脚本使用） |

- 根脚本：

| 命令 | 作用 |
| --- | --- |
| pnpm install | 安装依赖 |
| pnpm setup | 首次初始化：生成 apps/api/.env（若不存在）、创建 data/uploads、构建共享包、执行 Prisma generate 与 migrate deploy、写入演示数据 |
| pnpm dev | 开发启动：构建共享包，并行启动 Nest（3000）与 Vite（默认 5174，可用 MEET_WEB_PORT 覆盖；代理 /api、/uploads、/socket.io） |
| pnpm build | 构建共享包、前端与后端产物 |
| pnpm start | 生产模式：Nest 托管前端 dist、/api、/uploads、/socket.io，单端口 3000 |
| pnpm db:seed | 清空全部业务表（含已禁用 / 已下架记录）并重新写入演示数据，清理并重建种子媒体；破坏性，会删除手工数据；要求数据库已完成迁移 |
| pnpm db:reset | 删除 SQLite 数据库、迁移、清理并重建 uploads、写入演示数据（破坏性，仅用于演示重置） |
| pnpm typecheck | 共享包 / API / Web 类型检查（vue-tsc） |
| pnpm test:api | 后端单元与 API / Socket 集成测试（隔离测试库与上传目录） |
| pnpm test:web | 前端 Vitest |
| pnpm test | 运行后端与前端测试 |
| pnpm verify | 依次执行 typecheck、test、build，作为交付前验收命令 |

- 开发访问 http://localhost:5174（默认；可用 MEET_WEB_PORT 覆盖）；生产 / 演示访问 http://localhost:3000。生产模式下非 /api、/uploads、/socket.io 的未知路径回退到前端 index.html（SPA 路由与 /admin 刷新可用）；未构建前端时给出明确启动说明。
- 测试隔离：测试使用独立 SQLite 文件（位于 data/test/ 下，用后清理）与临时上传目录，不读写 data/meet.db 与演示上传；Jest 以单进程顺序运行避免 SQLite 写锁冲突；Socket 测试使用随机端口。种子脚本支持通过环境变量覆盖密码与管理员，供测试 / 演示使用。

## 5. 数据模型

### 5.1 约定

- 数据库：SQLite（Prisma）；文件位于 data/meet.db。枚举以受控字符串存储，服务端用共享常量与 DTO 校验；标签数组以 JSON 文本存储（personalityTagsJson、hobbiesJson），API 层映射为数组并按共享常量校验。
- 主键为自增整数；时间字段为 DateTime（存储 UTC），日期键为 YYYY-MM-DD 文本；用户对键 pairKey 统一为「较小用户 ID:较大用户 ID」。
- 删除策略：关注 / 取关、点赞 / 取消点赞等关系记录使用物理增删；动态、评论、举报、通知等保留行并使用状态字段软删除 / 软下架；用户只禁用不物理删除。种子重置可清空全部业务表。
- 计数（点赞数、评论数、转发数、粉丝数、搭子数、打卡数）默认由关联数据推导；SQLite 规模下不做冗余计数缓存；如后续加计数需保证同事务更新。鉴权与可见性查询使用 status 与索引。
- 所有外键关系在 Prisma schema 中声明；Report 对 Post / Comment 的 targetId 为多态引用，不设外键，由服务层保证目标存在；Notification 对 actor / post / comment 的引用为可空弱关联，读取时按当前有效性解析。

### 5.2 模型定义（标量字段与约束）

    School { id, code @unique, name @unique, createdAt }
    StudentWhitelist { id, schoolId, studentNo, note?, createdAt; @@unique([schoolId, studentNo]); @@index([schoolId]) }
    User { id, schoolId, studentNo, passwordHash, status "ACTIVE"|"DISABLED", onboardingCompleted Boolean, createdAt, updatedAt; @@unique([schoolId, studentNo]); @@index([status]) }
    Profile { userId @id, nickname, avatarUrl?, gender "MALE"|"FEMALE", birthDate YYYY-MM-DD, zodiac, mbti, personalityTagsJson, hobbiesJson, bio, major?, grade?, preferredGender "SAME"|"OPPOSITE"|"ANY", updatedAt }
    Admin { id, username @unique, passwordHash, createdAt }
    Follow { id, followerId, followingId, createdAt; @@unique([followerId, followingId]); @@index([followingId]) }
    MatchDraw { id, userId, targetId, criteriaJson, breakdownJson, compatibility Int, createdAt; @@index([userId, createdAt]); @@index([targetId]) }
    ChatMessage { id, senderId, receiverId, pairKey, type "TEXT"|"IMAGE", text?, imageUrl?, createdAt; @@index([pairKey, id]); @@index([receiverId, id]) }
    ChatReadState { id, userId, peerId, lastReadMessageId Int @default(0), updatedAt; @@unique([userId, peerId]) }
    Checkin { id, pairKey, userAId, userBId, date YYYY-MM-DD, registeredById, createdAt; @@unique([pairKey, date]); @@index([userAId]); @@index([userBId]) }
    FriendshipAchievement { id, pairKey, userAId, userBId, milestone Int, unlockedAt, @@unique([pairKey, milestone]); @@index([userAId]); @@index([userBId]) }
    Post { id, authorId, content String, repostOfId?, status "ACTIVE"|"REMOVED", createdAt, removedAt?, removedByAdminId?, removalReason?; @@index([status, createdAt]); @@index([authorId, createdAt]); @@index([repostOfId]) }
    PostMedia { id, postId, type "IMAGE"|"VIDEO", url, sortOrder Int, createdAt; @@index([postId, sortOrder]) }
    PostLike { id, postId, userId, createdAt; @@unique([postId, userId]); @@index([userId]) }
    Comment { id, postId, authorId, content, status "ACTIVE"|"REMOVED", createdAt, removedAt?, removedByAdminId?; @@index([postId, status, createdAt]) }
    Report { id, reporterId, targetType "POST"|"COMMENT", targetId, reason, detail?, status "PENDING"|"RESOLVED", action "REMOVE_CONTENT"|"DISMISS"|null, resolutionNote?, handledByAdminId?, handledAt?, createdAt; @@unique([reporterId, targetType, targetId]); @@index([status, createdAt]) }
    Notification { id, userId, type, actorId?, postId?, commentId?, message?, readAt?, createdAt; @@index([userId, readAt, createdAt]); @@index([actorId]) }

### 5.3 模型说明与约束

- **School / StudentWhitelist**：学校编码为大写字母数字（2–6 位），名称 2–20 字符；白名单记录唯一 (schoolId, studentNo)，note 可选（≤50）。白名单是否已使用由是否存在同校同学号的 User 派生；已使用的白名单不可删除。学号规范为 4–20 位字母数字，存大写。
- **User / Profile**：User 保存登录身份与状态；Profile 在首次提交资料时创建并只随资料更新。birthDate 私有，zodiac 由服务端根据生日计算并保存，确保公开资料一致。头像可空；为空时前端渲染气泡 / 首字默认头像。Profile 不存学号与学校，公开资料从 User + School 组装。
- **Follow**：不允许自关注；重复关注幂等；互关 = 存在 follower=我, following=对方 与 follower=对方, following=我 两条记录。取消关注只删除自己的一条。互关起始时间 mutualSince 取两条 Follow 的 createdAt 较晚者。
- **MatchDraw**：criteriaJson 保存本次四项模式；breakdownJson 保存四维得分、总分、共同与互补高亮；compatibility 为总分整数（0–100）；targetId 关联被抽中用户。历史展示时目标资料与关系为实时，兼容度明细为抽取时快照；目标不可用（禁用 / 未完善 / 不存在）时不展示该条。
- **ChatMessage / ChatReadState**：消息表不建 Conversation 表，按 pairKey 聚合会话；senderId 与 receiverId 为双方。ChatReadState 为每个用户对每个对端记录已读到的最大消息 id；未读数 = 对方发给我的消息中 id 大于我对其 lastReadMessageId 的数量。消息只允许在互关时新增；不物理删除消息。
- **Checkin**：userAId < userBId；唯一 (pairKey, date)；date 由服务端按 APP_TIMEZONE 计算。registeredById 记录登记人。累计次数 = 该 pairKey 的 Checkin 行数（不因取消关注清零）。
- **FriendshipAchievement**：唯一 (pairKey, milestone)，milestone ∈ {3, 7, 15, 30}；双方共享。成就墙按阈值返回 4 张卡；同一用户可与多对搭子分别解锁同一张卡，卡片展示全部解锁伙伴，unlockedAt 取最早一次，伙伴列表按解锁时间升序。成就一经写入不删除，即使取消关注或重新互关，已解锁记录保留。
- **Post / PostMedia / Comment**：原创 content 0–1000 字符；引用转发 content 为转发语 0–300 字符，repostOfId 指向被引用的原创（原创的 repostOfId 必须为空），且无媒体；原创至少包含文字或媒体之一。PostMedia 的 IMAGE 对应 /uploads/post-image/，VIDEO 对应 /uploads/post-video/；最多 9 张图或 1 条视频，不可混用。删除 / 下架设置为 REMOVED 并记录 removedAt；管理员操作另记 removedByAdminId 与 removalReason（取举报处理说明或固定文案）。
- **PostLike**：唯一 (postId, userId)，取消点赞删除记录；点赞与取消点赞均幂等。
- **Report**：唯一 (reporterId, targetType, targetId)，同一用户对同一目标只能举报一次（包括已处理）；reason 为受控枚举（SPAM 垃圾广告、HARASSMENT 骚扰攻击、SEXUAL 色情低俗、ILLEGAL 违法违规、FAKE 虚假信息、OTHER 其他）；detail 0–200 字符；处理结果记录 action、resolutionNote（0–200）、handledByAdminId、handledAt 与 status=RESOLVED。
- **Notification**：type ∈ FOLLOW、MUTUAL_FOLLOW、LIKE、COMMENT、REPOST、ACHIEVEMENT、REPORT_RESULT；actorId 为触发者，REPORT_RESULT 为 null；ACHIEVEMENT 的 actor 为登记打卡的搭子；postId / commentId 用于跳转；message 仅 ACHIEVEMENT、REPORT_RESULT 写入；readAt 为空表示未读。列表读取时 actor 被禁用或不存在则返回 null；postId 对应内容不可见时仍保留跳转（前端展示不存在兜底）；通知不因内容下架而删除，未读清理规则见 6.7。
- **索引**：除模型中列出的唯一约束外，按查询路径建立：Feed(status, createdAt)、Post(authorId, createdAt)、Post(repostOfId)、Comment(postId, status, createdAt)、Follow(followingId)、ChatMessage(pairKey, id)、ChatMessage(receiverId, id)、MatchDraw(userId, createdAt)、Checkin(userAId/userBId)、FriendshipAchievement(userAId/userBId)、Report(status, createdAt)、Notification(userId, readAt, createdAt)、Notification(actorId)。时间倒序查询以 createdAt + id 作为稳定次序。

## 6. 业务规则

### 6.1 学校、学号、注册与资料

- 系统预置 4 所虚构学校：青禾大学（QH）、临江大学（LJ）、星屿大学（XY）、云麓大学（YL）；不冒用真实高校名义。公开接口只返回学校 id、code、name；管理后台可新增学校（编码唯一、名称唯一），不提供删除或改名。
- 注册流程：选择学校 → 输入学号 → 设置密码（两次输入由前端校验）→ 服务端校验学校存在、学号白名单存在且该学号未注册 → 创建 User（status=ACTIVE，onboardingCompleted=false）→ 写入会话 Cookie → 前端进入 /onboarding。注册失败不回显敏感细节：白名单不命中提示「该学号暂未在认证名单中，请联系管理员」；已注册提示「该学号已注册，可直接登录」。
- 登录：学校 + 学号 + 密码；校验失败统一 401 INVALID_CREDENTIALS；密码正确但账号 DISABLED 返回 403 ACCOUNT_DISABLED；成功写 Cookie，返回身份与 onboardingCompleted，前端按资料状态跳 /onboarding 或 /match。
- 登出：清除 Cookie；前端清空所有 store 并断开 Socket；服务端无状态使 JWT 立即失效，但禁用用户时由查库鉴权即时失效。
- 资料引导（PUT /api/users/me/profile）要求完整提交，成功即 onboardingCompleted=true；此后可反复编辑。必填：昵称 2–12 字符（按 Unicode 码点，不允许控制字符 / 换行）、性别 MALE|FEMALE、出生日期（合法日期，不晚于今天）、MBTI 16 型之一、性格标签 2–6 个且不重复、爱好 3–8 个且不重复、期望性别 SAME|OPPOSITE|ANY。可选：头像（null 或上传返回的 URL）、简介 ≤160 字符、院系 ≤20 字符、年级 FRESHMAN|SOPHOMORE|JUNIOR|SENIOR|GRADUATE。
- 星座由生日自动计算，服务端不接收客户端星座；12 星座按标准日期分界（白羊 3/21–4/19，金牛 4/20–5/20，双子 5/21–6/21，巨蟹 6/22–7/22，狮子 7/23–8/22，处女 8/23–9/22，天秤 9/23–10/23，天蝎 10/24–11/22，射手 11/23–12/21，摩羯 12/22–1/19，水瓶 1/20–2/18，双鱼 2/19–3/20）。前端编辑时可即时预览，最终以服务端计算为准。
- 期望性别可在引导中或配对页快速切换（PATCH /api/users/me/preferences），也可在资料编辑中修改；切换后立即影响后续配对；不影响已有扭蛋记录。
- 公开资料（他人主页、匹配卡、动态作者、好友列表）返回：id、昵称、头像、学校（id、名称）、性别、星座、MBTI、性格标签、爱好、简介、院系、年级、加入时间 joinedAt、统计（关注数、粉丝数、搭子数；只统计 ACTIVE 且资料完善的用户）、与当前用户的关系（isFollowing、isFollowedBy、isMutual、isSelf）。绝不返回：学号、出生日期、期望性别、密码哈希、通知与私聊信息、账号状态细节。
- 公开主页仅对 ACTIVE 且资料完善的用户可见；不存在 / 被禁用 / 未完善统一 404。自己的 /api/users/me 返回学号（仅本人可见）、学校、状态、入学资料与完整资料及统计；不返回密码。
- 禁用用户：立即无法登录、既有会话与 Socket 失效、从匹配池 / 关注列表 / 搭子 / 私聊会话 / 公开主页 / 动态流 / 评论 / 引用内容中隐藏；其历史动态、评论、点赞等数据保留在库中，启用后恢复可见。禁用不删除 Follow 关系；启用后关系按原记录恢复（因此可能保持互关并恢复聊天）。管理后台用户列表可检索被禁用用户。
- 昵称、简介、院系、动态正文、转发语、评论使用敏感词校验（另见 6.6）；不通过返回 400 SENSITIVE_CONTENT；真实姓名、手机号、微信号等敏感联系方式不强制校验，但提示用户保护隐私（不承诺内容审核完备）。

### 6.2 匹配与扭蛋

#### 6.2.1 条件模型

- 请求 criteria 含四项：mbti、zodiac、personality、hobby；四项均必填，每项模式为 IGNORE（不限）、PREFER（优先）、REQUIRE（必须）；缺项或非法值返回 400 VALIDATION_ERROR。前端默认初始为「轻松优先」（四项均 PREFER）；快速预设：
  - **完全契合**：四项均 REQUIRE；
  - **轻松优先**：四项均 PREFER；
  - **缘分随机**：四项均 IGNORE。
- 配对页的性别偏好为 SAME / OPPOSITE / ANY，读取自 Profile.preferredGender，切换即保存。性别偏好始终是硬过滤，不随条件预设改变。
- 偏好双向生效：候选 B 对我 A 可见需同时满足：A 的偏好接受 B 的性别，且 B 的偏好接受 A 的性别。SAME / OPPOSITE 按双方 gender 判定；ANY 接受任意。

#### 6.2.2 兼容度与「必须符合」

各维度得分范围 0–100，计算如下（A 为当前用户，B 为候选）：

| 维度 | 判定与得分 | 必须符合门槛 |
| --- | --- | --- |
| MBTI | 四个维度分别判定：E/I 互补（不同）、S/N 同频（相同）、T/F 互补（不同）、J/P 同频（相同）；每满足 1 维得 25 分 | 得分 ≥ 75（至少 3 维满足） |
| 星座 | 同元素得 85；相生配对元素（火↔风、土↔水）得 100；其他得 40；同星座视为同元素得 85 | 得分 ≥ 85（同元素或相生元素） |
| 性格 | 共同标签数 c；预设互补标签对命中数 p（每对只计 1 次，不因双向命中重复计）；信号数 s=c+p；s≥1 时得 60 + round(40 × min(1, s / min(标签数A, 标签数B)))，否则 0；最高 100 | s ≥ 1（至少 1 个共同或互补标签） |
| 爱好 | 共同爱好数 c；c≥1 时得 60 + round(40 × min(1, c / min(爱好数A, 爱好数B)))，否则 0；最高 100 | c ≥ 1（至少 1 个共同爱好） |

- 星座元素：火（白羊、狮子、射手）、土（金牛、处女、摩羯）、风（双子、天秤、水瓶）、水（巨蟹、天蝎、双鱼）；相生配对为火↔风、土↔水，同元素内任意两星座（含相同星座）均视为同元素。界面注明星座匹配为趣味参考。
- 性格标签（16 个）：慢热、外向、理性、感性、计划控、随性、直球、细腻、安静、热情、好奇、松弛、认真、幽默、独立、体贴。互补标签对：慢热↔外向、理性↔感性、计划控↔随性、直球↔细腻、安静↔热情、独立↔体贴；其余标签无预设互补对，只按共同标签计。
- 爱好标签（28 个）：音乐、电影、阅读、摄影、绘画、手作、咖啡、美食、旅行、露营、徒步、跑步、健身、篮球、羽毛球、乒乓球、滑板、舞蹈、唱歌、游戏、动漫、桌游、编程、宠物、追星、志愿、瑜伽、骑行。用户选择 3–8 个不重复项。
- 同频指数 = round(0.30 × MBTI 得分 + 0.15 × 星座得分 + 0.25 × 性格得分 + 0.30 × 爱好得分)，0–100；它是展示性综合指标，不是概率。结果卡显示总分、四维得分与文字依据、共同爱好、共同性格标签、互补标签对（标明我的标签 / 对方标签）。即使某项为 IGNORE，也会计算并展示该维度得分；必须项必然达到门槛；完全契合是四项均达门槛，不代表总分必然为 100。
- 优先级与权重：对每个模式为 PREFER 的维度，按该维度得分计入提升；候选权重 w = 1 + 2 × Σ(score_d / 100)，d 遍历 PREFER 维度；无 PREFER 时所有候选 w=1。权重越大越容易被抽中，但不保证；IGNORE 与 REQUIRE 不计入权重（REQUIRE 只做过滤，IGNORE 不参与也不提升）。

#### 6.2.3 候选池与抽取顺序

1. 候选基础池：User.status=ACTIVE、onboardingCompleted=true 且存在 Profile、不是自己、公开资料完整。
2. 性别双向硬过滤（6.2.1）。
3. 对每个 REQUIRE 维度应用门槛（6.2.2）；不满足则淘汰，得到硬条件候选池。
4. 软排除集合 = 当前用户已关注的人（Follow.followerId=我）+ 最近 5 条 MatchDraw（按 createdAt、id 倒序）的 targetId（去重）。
5. 若硬条件候选池中排除软排除集合后仍非空，则在剩余候选中按权重随机抽取；否则回退到整个硬条件候选池中按权重随机抽取。软排除只影响优先级，不导致无结果。
6. 若硬条件候选池为空：不创建 MatchDraw，返回 422 NO_MATCH_CANDIDATES；不回退到不满足必须项的人，不自动放宽条件。
7. 加权抽样：生成 [0, 总权重) 的均匀随机数，按候选列表顺序累加权重落入区间者中选；注入随机函数以便测试（测试使用可预测序列）。结果写入 MatchDraw（条件、四维明细、同频指数、时间），接口返回结果与实时关系；每次成功抽取恰好一条记录，不限次数。
8. 最近记录：GET /api/matching/history?limit=10 返回最近 10 条，按时间倒序；仅返回目标当前仍 ACTIVE、资料完善且有 Profile 的记录；criteria 与 breakdown 为快照，target 与关系为实时。配对页展示最近 10 条，可点击回看结果卡；回看不写入新记录。
9. 扭蛋抽取不通知被抽中者，不自动关注；结果卡上的关注操作走关注接口。若结果为已关注 / 互关用户（仅可能来自回退），按钮展示对应状态与「发消息」入口（互关时）。

#### 6.2.4 无候选与错误提示

- 无候选时前端根据本次条件给出可操作建议：将任一 REQUIRE 改为 PREFER（或 IGNORE）后重抽；若性别偏好非 ANY 且 (SAME/OPPOSITE) 导致候选极少，可提示改为不限后重抽；不静默放宽。
- 网络错误或 5xx 不记录抽取，不展示假结果；错误区保留条件与历史，允许重试。
- 对结果无感不设「跳过 / 不喜欢」按钮；可继续扭蛋，系统会自动优先避开最近抽到的人。

### 6.3 关注与关系

- 关注（POST /api/follows/:userId）：目标须为 ACTIVE 且资料完善、不是自己（否则 400 / 404）；已关注则幂等成功；新关注写入 Follow。若目标此前已关注我，则本次形成互关；给目标创建通知：形成互关时 type=MUTUAL_FOLLOW，否则 type=FOLLOW（actor 为当前用户）。当前用户不收到关注通知。返回 { isFollowing, isFollowedBy, isMutual }。
- 取关（DELETE /api/follows/:userId）：删除我的关注记录；若不存在则幂等成功；清理目标未读的、来自我的 FOLLOW 与 MUTUAL_FOLLOW 通知；返回最新关系。取关后若双方仍有消息历史，会话保留但变为只读；重新互关后恢复发送与打卡。
- 列表：搭子 = 双方互关且对方 ACTIVE 且资料完善；关注 = 我关注且对方可用；粉丝 = 关注我且对方可用；按关系建立时间倒序，不分页（演示规模）；返回公开摘要与关系状态。禁用用户不出现在任何列表。
- 关系查询：公开资料、匹配结果、动态作者、列表项、会话均实时返回或判定关系；不缓存关系。关注按钮三态：关注 / 已关注 / 互关；互关时可发消息、可打卡；仅在对方 ACTIVE 且资料完善时展示。
- 关注入口：匹配结果卡、动态卡片作者、他人主页。取消关注入口：他人主页、关注列表、搭子卡菜单；取关需二次确认，说明会关闭私聊发送（历史保留）。
- 不允许关注自己；不提供拉黑；被关注者可在通知中查看关注者；用户可以取关。禁用用户被自动隐藏且不可被关注。

### 6.4 私聊

- 参与条件：双方互关且对方 ACTIVE；发送消息、登记打卡需要互关。历史只读：若曾互发过消息，取消关注后仍可在会话中查看历史（只读），但不能再发送、不能打卡；对方重新关注（恢复互关）后恢复发送与打卡。未互关且从未有消息的对端不可读取聊天（403 NOT_MUTUAL）。
- 会话列表（GET /api/chat/conversations）：包含（a）所有互关且可用的好友（即使无消息，显示空会话与互关时间）与（b）有消息历史的非互关可用用户（只读）。禁用用户排除；按 lastActivityAt 倒序（有消息取最后消息时间，否则 mutualSince）。字段：peer 摘要（id、昵称、头像、学校、MBTI）、mutual、mutualSince、lastMessage（id、senderId、type、textPreview 或 [图片]、createdAt，可空）、unreadCount、readOnly（=!mutual）、lastActivityAt。totalUnread 为各会话 unreadCount 之和。
- 消息类型与限制：TEXT（text 去首尾空白后 1–500 字符）或 IMAGE（imageUrl 必须是已上传的 /uploads/chat-image/ 文件；不附带文字）；不提供富文本；表情使用 Unicode 文本，由前端表情面板插入；禁止发送空白内容；客户端与前端预校验，服务端最终校验。
- 发送（POST /api/chat/:peerId/messages）：peer 为 ACTIVE；双方互关（否则 403 NOT_MUTUAL）；校验内容并写入 ChatMessage（pairKey，sender=我，receiver=peer）；写库成功后向 user:{双方 id} 房间推送 chat:message（包含完整消息视图），返回 { message }。不因对方未读或离线而延迟；不写通知表，使用聊天未读体系。发送不要求当天打卡等额外条件。
- 历史（GET /api/chat/:peerId/messages?before=&limit=）：peer 可用；若互关或存在双方历史消息（否则 403 NOT_MUTUAL）；按消息 id 倒序取 before 之前的最近 limit 条（默认 30，最大 50），响应中按时间升序排列，便于渲染；返回 peer、mutual、readOnly、messages、hasMore、nextBefore（最旧一条 id，若有更早）。不删除消息；禁用对端时该会话不可访问。
- 已读与未读：ChatReadState 记录我对每个 peer 的 lastReadMessageId（初始 0）；未读数 = 对端发给我的消息中 id > lastReadMessageId 的数量（仅统计当前可访问会话）。进入会话加载最新消息后立即调用 POST /api/chat/:peerId/read；会话打开期间收到新消息时，若页面可见（document.visibilityState 为 visible）且当前会话匹配则调用 read；页面不可见时保留未读，待页面恢复可见或重新进入会话时补调 read（在确认互关或存在历史后可读）；服务端将 lastReadMessageId 更新为当前 pairKey 的最大消息 id（只增不减，幂等）；返回 totalUnread。GET /api/chat/unread-count 返回当前用户所有可访问会话的未读总数（用于左侧消息角标）。
- 会话界面：打开会话自动滚动到底部；向上加载更早消息保持滚动位置；新消息在底部时自动滚动，否则显示「有新消息」按钮，点击滚到底部；消息 id 去重；图片点击放大预览；发送失败显示重试并保留输入内容；非互关显示只读提示与“重新关注对方”入口（跳转主页）。
- 通知不使用 Notification 表：聊天未读独立统计；Socket 仅推送 chat:message；对方打开已读后不通知发送方（无已读回执）。
- 不提供消息撤回、删除、编辑、转发到聊天、@、引用回复；不做敏感词过滤（私聊不经过管理员；用户可通过取关终止互动）。

### 6.5 打卡与成就

- 打卡资格：双方当前互关且均为 ACTIVE；在当天（APP_TIMEZONE 时区，默认 Asia/Shanghai）该 pairKey 会话中，双方各至少发送过 1 条 TEXT 或 IMAGE 消息（即存在 sender=我 与 sender=对方 的当日消息各 ≥1）；每对好友每天最多 1 条 Checkin。任一方可登记；登记成功即双方完成今日打卡。取关后不能登记；历史 Checkin 与成就保留。
- 登记（POST /api/checkins/:peerId）：校验互关与资格：未互关 → 403 NOT_MUTUAL；若不满足双方当日发言 → 409 CHECKIN_NOT_ELIGIBLE；若该 pairKey + 今天已有记录 → 幂等返回 200（alreadyCheckedIn=true，newlyUnlocked=[]，totalCheckins 为当前总数，pair 为当前状态）；否则在事务中创建 Checkin、统计总次数 total、找出所有满足 threshold ≤ total 且尚未存在于 FriendshipAchievement 的里程碑，写入成就记录（每对每条唯一），并给另一位好友创建 ACHIEVEMENT 通知（actor 为登记人，message 为「你们解锁了成就卡片「标题」」；若一次解锁多张则各一条）。返回 { alreadyCheckedIn:false, totalCheckins, newlyUnlocked: AchievementCard[], pair: 与 GET /api/checkins/pair/:peerId 相同的状态对象 }。并发或重复提交由唯一约束兜底：捕获唯一冲突后重查并幂等返回。
- 4 张成就卡（固定配置于 shared）：

| key | 累计次数 | 标题 | 副标题 | 描述 | 主色 |
| --- | --- | --- | --- | --- | --- |
| first-meet | 3 | 同频初遇 | 故事刚刚冒泡 | 和 TA 累计打卡 3 次，第一次同频被认真记下。 | 珊瑚 |
| tacit-bubble | 7 | 默契冒泡 | 聊着聊着就懂 | 累计打卡 7 次，默契开始咕嘟咕嘟冒泡。 | 薄荷 |
| heartbeat-bubble | 15 | 心动气泡 | 日常有了期待 | 累计打卡 15 次，每一次分享都冒起心动泡泡。 | 奶油黄 |
| together-planet | 30 | 长伴星球 | 搭子变成长久陪伴 | 累计打卡 30 次，你们拥有了一颗共同的小星球。 | 淡紫 |

- 累计与展示：累计次数按 Checkin 总行数（含今日）计，不要求连续，漏打卡不清零；卡片刻度 3/7/15/30。双方共享卡片：FriendshipAchievement 以 pairKey 唯一，双方同时解锁；取消关注、重新互关不清除已有 Checkin 与成就；同一用户与不同搭子可重复解锁同一张卡，成就墙合并展示（unlockedAt 取最早，partners 按解锁时间升序）。
- 打卡状态接口：
  - GET /api/checkins/pair/:peerId：返回 { mutual, bothMessagedToday, checkedInToday, checkedInBy: 登记人 userId | null, totalCheckins, nextMilestone: { milestone, title, remaining } | null, unlockedMilestones: number[] }；即使已非互关也可读取历史进度（mutual=false，不能登记）；禁用对端返回 404。
  - GET /api/checkins/friends：返回 { items }，每项含互关好友的公开摘要 user、mutualSince、today: { bothMessagedToday, checkedInToday, checkedInBy }、totalCheckins、nextMilestone、unlockedMilestones；只含 ACTIVE 且资料完善的互关好友；按 mutualSince 倒序；用于「搭子与成就」页。
  - GET /api/achievements：返回 4 张卡：{ key, threshold, title, subtitle, description, accent, unlocked, unlockedAt, partners: [{ id, nickname, avatarUrl, pairKey, unlockedAt }] }，按阈值升序；unlocked 由是否存在至少一条该用户参与的 pair 的成就记录判定；partners 为解锁该卡的搭子（对端）按 unlockedAt 升序。
- 前端交互：聊天页顶部显示打卡按钮与状态——仅互关时显示（非互关历史只读时不显示）；「今天还没互相发消息」时禁用并提示；可登记时按钮高亮；今日已登记显示「今日已打卡」与累计进度；登记成功若 newlyUnlocked 非空，弹出成就解锁层（新卡翻出 + 泡泡喷发），并刷新搭子 / 成就状态。搭子页每张搭子卡显示进度、今日状态与「去聊天 / 登记打卡」；若当天尚未双方发言，打卡按钮禁用并说明需先互聊。成就墙页显示 4 张卡及伙伴；未解锁卡只显示累计门槛，距下一门槛的剩余次数在聊天头与搭子卡显示。
- 成就通知：伙伴收到 ACHIEVEMENT 通知，点击进入 /friends?tab=achievements；登记人通过响应中的 newlyUnlocked 看到解锁弹层，不再给自己通知。

### 6.6 校园圈

#### 6.6.1 信息流

- 两个范围：school（同校圈，默认）与 all（全站广场）。school 过滤条件为动态作者的学校 = 当前用户学校；all 不过滤学校；两者都只展示 ACTIVE 动态且作者为 ACTIVE 的用户，按 createdAt 倒序、id 倒序分页（cursor 不透明，默认 10 条、最大 20 条）。字段见 7 节 PostView：作者、正文、媒体、引用信息（若为引用转发）、计数、likedByMe、followedByMe、isOwn、createdAt。
- 发布后自动进入对应信息流：原创进入作者学校圈与全站广场；引用转发进入转发作者的学校圈与全站广场（引用原动态可能来自其他学校，原文在引用卡中展示，原动态不可用则显示占位）。不做系统级推送；互动产生站内通知。信息流不按关注关系过滤，不提供推荐算法。
- 原创发布（POST /api/posts）：content 去首尾空白后 0–1000 字符；media 可为空、1–9 张 IMAGE 或恰好 1 条 VIDEO，不可混用；content 与 media 不能同时为空；媒体 URL 按 4.7 校验；昵称与内容使用敏感词校验；校验通过后创建 Post 与 PostMedia，返回 PostView。允许纯文字、纯图片、文字 + 图片、纯视频、文字 + 视频。
- 引用转发（POST /api/posts/:id/repost）：目标必须为 ACTIVE 原创动态、作者 ACTIVE（否则 404）；不允许转发引用转发或转发的转发（返回 404 / 400；统一以 404 不可转发处理）；content 去首尾空白后 0–300 字符可空；不可携带媒体；敏感词校验；创建新的 Post（authorId=我，repostOfId=目标原创，content=转发语）。给原动态作者创建 REPOST 通知（非自己时），postId 指向新转发动态。新转发动态可被点赞、评论，不可再被转发；可被作者删除；不计入原动态的 repostCount 之外的二次转发。
- 计数：likeCount = 该动态的 PostLike 中点赞用户 ACTIVE 的数量（点赞用户被禁用则不计入，启用后恢复）；commentCount = 该动态下 ACTIVE 评论且评论作者 ACTIVE 的数量；repostCount = 该动态（原创）被 ACTIVE 且作者 ACTIVE 的直接引用转发数；转发动态的 repostCount 为 0。likedByMe 仅表示当前用户自己的点赞状态；所有计数实时推导；个人主页与全站访问同一规则。
- 删除（DELETE /api/posts/:id）：仅作者本人可删除 ACTIVE 动态；软删除为 REMOVED，设置 removedAt；清理该动态相关未读通知（LIKE、COMMENT、REPOST 且 postId=该动态）；引用它的转发保留，quotedUnavailable=true（显示「原动态已被删除或不可用」）；返回 { removed:true } 或 204。已删除 / 不存在的动态详情返回 404；不提供恢复（管理员也不恢复）。
- 评论：扁平，不提供回复。POST /api/posts/:id/comments：动态 ACTIVE 且作者 ACTIVE；content 去首尾空白 1–300 字符；敏感词校验；创建 Comment；给动态作者创建 COMMENT 通知（非自己时，commentId 指向新评论，postId 指向该动态）。评论列表 GET /api/posts/:id/comments?cursor=&limit=：按最新优先（createdAt 倒序、id 倒序），默认 20、最大 50；只返回 ACTIVE 评论且作者 ACTIVE；返回 author、content、createdAt、isOwn、canDelete（评论作者或动态作者）与 total、nextCursor。删除评论 DELETE /api/comments/:id：评论作者或动态作者可删除 ACTIVE 评论；软删除 REMOVED；清理该评论相关未读 COMMENT 通知；返回 { removed:true }。评论不能脱离动态存在；动态删除后其评论自动不可见（不级联删除数据）。
- 点赞：POST /api/posts/:id/like 与 DELETE /api/posts/:id/like；动态须 ACTIVE 且作者 ACTIVE；幂等；新点赞且非自己时给动态作者创建 LIKE 通知（postId=该动态）；取消点赞时删除该用户对该动态的未读 LIKE 通知；返回 { liked, likeCount }。允许给自己的动态点赞（不产生通知）。
- 他人主页动态：GET /api/users/:id/posts?cursor=&limit= 返回该可用用户的 ACTIVE 动态（含原创与其引用转发），最新优先；分页与 PostView 同信息流；用于主页展示。「我的主页」同样以本人 id 调用该接口。
- 敏感词：本地词表 apps/api/src/content/sensitive-words.txt（示例覆盖赌博、代考、色情、诈骗、毒品等常见违规词；可维护但不在后台编辑）。匹配前做 NFKC 归一化、转小写、去除空白与常见分隔符后做子串匹配，命中则拒绝并提示「内容包含不适合发布的信息，请修改后再试」，不告知具体命中词。应用于昵称、简介、院系、动态正文、转发语、评论；不应用于私聊内容。敏感词检查错误统一 400 SENSITIVE_CONTENT，details.field 指明字段。
- 举报：POST /api/reports { targetType: POST|COMMENT, targetId, reason, detail? }；目标须当前可见（动态 ACTIVE 且作者 ACTIVE；评论 ACTIVE、作者 ACTIVE 且所属动态可见），否则 404；允许举报自己的内容（仅创建举报、不向自己发通知，便于自测）；同一举报人对同一目标只能存在一条记录（不论状态），重复返回 409 REPORT_DUPLICATE；reason 受控枚举，detail 0–200；创建 PENDING 记录并返回 id。举报不隐藏目标，不通知被举报人（保护举报人）；不写通知。
- 举报处理（管理员）：见 6.8；处理后可给举报人发 REPORT_RESULT 通知。

#### 6.6.2 可见性与失效

- 动态作者被禁用后：其动态不出现在信息流 / 详情 / 主页动态；其评论不计入也不展示；其引用作为 quoted 的引用动态显示为不可用占位；其历史点赞不计入 likeCount（PostLike 记录保留，启用后恢复）；likedByMe 仅表示当前用户自己的点赞，不受影响。
- 动态被删除 / 下架后：feed 与详情不可访问；引用它的转发仍可访问，quotedUnavailable=true；其评论不可访问；不再满足举报目标校验。重新启用作者不会恢复已 REMOVED 的动态。
- 全站广场包含所有活跃且资料完善的作者动态；不提供按学校筛选外的手动筛选；同校圈仅按作者学校归属，评论与点赞者可以来自任意学校（只要可见）。跨校用户可查看全部动态（全站）；同校动态详情也可通过链接访问（如通知 / 引用），不额外限制。
- 不提供屏蔽用户、不感兴趣、举报用户；取关会减少互动来源；管理员可禁用用户。

### 6.7 通知

| type | 接收者 | 触发 | 跳转 link | 说明 / 清理 |
| --- | --- | --- | --- | --- |
| FOLLOW | 被关注者 | 他人新关注我且未形成互关 | /profile/{actorId} | 新关注写入；取消关注时清理未读 |
| MUTUAL_FOLLOW | 被关注者 | 他人关注我且此前我已关注对方（形成互关） | /profile/{actorId} | 新互关写入；取关时清理未读 |
| LIKE | 动态作者 | 他人新点赞我的动态 | /feed?post={postId} | 取消点赞清理未读 |
| COMMENT | 动态作者 | 他人评论我的动态 | /feed?post={postId} | 删除评论或管理员下架评论时清理对应未读 |
| REPOST | 原动态作者 | 他人引用转发我的原创动态 | /feed?post={新转发动态 id} | 不提供取消转发；动态删除时清理未读 |
| ACHIEVEMENT | 打卡搭子 | 对方登记打卡触发新里程碑 | /friends?tab=achievements | message 写入；不清理 |
| REPORT_RESULT | 举报人 | 管理员处理举报（下架或驳回） | null | message 写入处理结果；不清理 |

- 自己给自己动态点赞 / 评论、自己的操作不产生通知；同一动作重复触发按幂等规则不重复。取消点赞只清理未读 LIKE；已读通知保留作为历史记录；取消关注清理未读 FOLLOW / MUTUAL_FOLLOW；删除或管理员下架动态时清理该动态相关未读 LIKE / COMMENT / REPOST；删除评论或管理员下架评论时清理该评论未读 COMMENT；管理员下架动态时一并向该动态相关未读 LIKE / COMMENT / REPOST 清理。成就通知与举报结果通知不清理。
- ACHIEVEMENT 的 message 固定为「你们解锁了成就卡片「{title}」」；REPORT_RESULT 的下架 message 为「你的举报已处理，相关内容已下架」，驳回为「你的举报已审核，暂未发现违规」。
- 通知列表 GET /api/notifications?unreadOnly=&cursor=&limit=：按 createdAt 倒序、id 倒序，默认 20、最大 50；返回 { items, unreadCount, nextCursor }。NotificationView：{ id, type, actor: { id, nickname, avatarUrl } | null, postId, commentId, message, link, readAt, createdAt }。actor 由 actorId 对应的当前资料解析；若触发者被禁用或不存在，则 actor=null，且依赖 actor 的 FOLLOW / MUTUAL_FOLLOW 的 link=null；postId 类 link 保留（前端打开时处理不存在）；REPORT_RESULT 无 actor 且 link=null；ACHIEVEMENT 的 actor 为登记打卡的搭子（不可用则 null），link 固定为 /friends?tab=achievements。
- 未读与已读：GET /api/notifications/unread-count 返回 { unreadCount }；POST /api/notifications/:id/read 仅本人通知可标记，已读则幂等；POST /api/notifications/read-all 将本人全部未读置为已读；返回最新 unreadCount / 0。点击通知项：先调用单条已读（失败不阻塞跳转），再按 link 路由；无 link 的仅标记已读。
- 实时推送：创建通知并落库后，向 user:{recipientId} 发送 notification:new（包含 NotificationView 与最新 unreadCount）；若接收者无连接则仅落库。Socket 发送失败不影响 HTTP 结果。
- 通知铃铛：左侧导航 / 顶栏展示未读角标（总数；大于 99 显示 99+）；进入通知页或收到事件后更新；通知页支持全部 / 未读筛选、逐条已读（点击）与全部已读，空状态插画。

### 6.8 管理后台

- 管理员登录：独立账号表 Admin，种子管理员 admin / MeetAdmin@123456（可用环境变量覆盖）；POST /api/admin/auth/login 校验用户名密码（bcrypt），写独立 Cookie；第一版只有种子创建的一个管理员，不支持后台创建、修改或删除管理员（写入范围限制）。限流 10 次/分钟；登录失败统一 401 INVALID_CREDENTIALS；AdminAuthGuard 校验 Cookie、typ=admin、管理员存在。
- 概览（GET /api/admin/stats）：返回用户总数 / 活跃 / 禁用 / 已完善资料数、学校数、白名单总数 / 已使用 / 未使用、动态总数 / 活跃 / 已下架、评论总数 / 活跃 / 已下架、举报待处理 / 已处理、扭蛋记录数、打卡总数、已解锁成就记录数。管理员页以统计卡 + 待处理举报快捷入口展示。
- 学校与白名单：
  - GET /api/admin/schools：全部学校及白名单数 / 已使用数；POST /api/admin/schools {code,name}：编码 2–6 位大写字母数字且唯一，名称 2–20 字符且唯一；不提供修改 / 删除。
  - GET /api/admin/whitelist?schoolId=&query=&usage=&page=&pageSize=：分页返回白名单项（school、studentNo、note、used、usedBy 用户 id/昵称、createdAt）；usage 取 all / unused / used，默认 all；默认每页 20，最大 100；query 按学号或 note 包含过滤。
  - POST /api/admin/whitelist {schoolId, studentNo, note?}：规范化学号；学校存在；学号 4–20 位字母数字；重复返回 409 WHITELIST_DUPLICATE；创建并返回。
  - POST /api/admin/whitelist/import {csv}：CSV 文本，最多 1000 条数据行；支持可选表头（schoolCode,studentNo,note）；逗号分隔，支持双引号包裹与转义；跳过空行；schoolCode 转大写、studentNo 转大写并校验；学校必须存在；学号 4–20 位字母数字；note ≤50；已存在（数据库或本批更早行）计入 skipped，不算错误；其他行级错误记入 errors（line、message，可含 studentNo）；好的行写入（逐行处理，允许部分成功）；返回 { imported, skipped, errors, totalDataRows }。CSV 由前端读取文件文本后作为 JSON 字段发送（无需文件上传），请求体上限 1MB。
  - DELETE /api/admin/whitelist/:id：仅未使用可删除；已使用返回 409 WHITELIST_IN_USE；不存在 404；成功 { removed:true }。
- 用户管理：
  - GET /api/admin/users?query=&status=&schoolId=&page=&pageSize=：分页；query 匹配昵称、学号、学校名称等包含查询（SQLite contains 大小写：学号存大写，输入统一转大写；昵称按原样包含）；返回 id、昵称、头像、学校、学号、性别、MBTI、status、onboardingCompleted、createdAt；不返回最近活跃数据。默认 20，最大 100。
  - PATCH /api/admin/users/:id/status { status: ACTIVE|DISABLED }：更新状态并返回最新用户摘要；禁用时断开其 Socket（若存在）；不删除关注 / 内容；启用恢复可见与关系。禁用自己不存在（管理员独立表）；所有用户可禁用。幂等。
- 举报处理：
  - GET /api/admin/reports?status=&page=&pageSize=：status 取 PENDING / RESOLVED / ALL，默认 PENDING（管理界面默认待处理页签；ALL 查看全部）；按 createdAt 倒序；返回举报 id、原因、detail、状态、处理信息、举报人摘要、目标快照（POST：动态 id、正文摘要、媒体数、作者、当前状态；COMMENT：评论 id、内容、作者、所属动态 id 与状态）；分页默认 20、最大 100。
  - POST /api/admin/reports/:id/resolve { action: REMOVE_CONTENT|DISMISS, note? }：举报须为 PENDING（否则 409 REPORT_ALREADY_HANDLED）；note ≤200。REMOVE_CONTENT：将目标动态或评论置 REMOVED，记录 removedAt、removedByAdminId、removalReason（note 或固定文案）；若目标已 REMOVED 仍可处理并记录；清理相关未读通知（动态：该动态相关 LIKE/COMMENT/REPOST；评论：该评论相关 COMMENT）；DISMISS：不改动目标。两种操作都设置 report.status=RESOLVED、action、resolutionNote、handledByAdminId、handledAt；给举报人创建 REPORT_RESULT 通知并推送（即使举报人已禁用也保留记录，若其恢复可见；若不存在则跳过）。返回处理后的举报摘要。举报处理不恢复已删除内容；不做撤销。
  - 管理端没有直接浏览全部帖子并任意下架的入口，内容下架通过举报处理或用户自行删除；这是轻量后台的范围边界（可在限制中说明）。
- 管理界面：独立 AdminShell（侧边导航：概览、学校与白名单、用户、举报；顶部显示管理员名与退出）；表格使用 Naive UI DataTable / Pagination；CSV 导入提供文件读取预览与结果反馈；下架 / 禁用等危险操作二次确认并说明影响；所有操作结果用消息提示并刷新数据。

### 6.9 时间、日期与计数

- 业务时区由 APP_TIMEZONE 控制，默认 Asia/Shanghai；日期键（YYYY-MM-DD）使用 Intl.DateTimeFormat('en-CA', { timeZone }) 生成；打卡的「当天」、双方今日是否发言均按此日期键与消息 createdAt（UTC 存储）比较；所有展示时间由前端按本地时区格式化（如「刚刚」「10 分钟前」「昨天 21:30」「12-24 18:00」）。
- 扭蛋记录与通知按 createdAt + id 倒序；评论与信息流同；消息历史按 id 倒序取窗口、响应升序；未读以消息 id 与 lastReadMessageId 比较，避免时间回拨问题。
- 计数始终以数据库实时查询为准；删除、下架、禁用等状态变化会即时反映。测试可使用固定日期与可控时钟验证跨日边界（例如 23:59 与 00:01 的消息归属不同打卡日）；生产实现不暴露改时钟接口。

## 7. API 设计

- 所有路径前缀 /api；除标注「公开」外均需用户会话；除标注「允许未完善资料」外均需资料完善；管理员接口使用管理员会话。响应结构见 4.5；具体 DTO 字段以本节与第 5、6 节为准。

| 分组 | 方法与路径 | 说明 / 权限 |
| --- | --- | --- |
| 身份 | GET /api/schools | 公开：注册学校列表 { id, code, name } |
| 身份 | POST /api/auth/register | 公开：注册并登录；body { schoolId, studentNo, password } |
| 身份 | POST /api/auth/login | 公开：登录；body 同上；返回 identity |
| 身份 | POST /api/auth/logout | 公开：清除用户 Cookie |
| 身份 | GET /api/auth/me | 需登录（允许未完善资料）：返回 { user: { id, school, studentNo, status, onboardingCompleted } } |
| 资料 | GET /api/users/me | 需登录（允许未完善资料）：本人完整资料与统计；未完善时 profile=null |
| 资料 | PUT /api/users/me/profile | 需登录（允许未完善资料）：提交完整资料；首次提交后 onboardingCompleted=true；可编辑 |
| 资料 | PATCH /api/users/me/preferences | 需登录且资料存在：{ preferredGender }；返回本人资料 |
| 资料 | GET /api/users/:id | 需登录且资料完善：公开主页资料（含关系与统计） |
| 资料 | GET /api/users/:id/posts | 需登录且资料完善：该用户动态（cursor 分页） |
| 配对 | POST /api/matching/draw | 需登录且资料完善：body { criteria: { mbti, zodiac, personality, hobby } }；返回 draw；无候选 422 |
| 配对 | GET /api/matching/history?limit=10 | 需登录且资料完善：最近扭蛋记录（≤20） |
| 关注 | POST /api/follows/:userId | 需登录且资料完善：关注（幂等） |
| 关注 | DELETE /api/follows/:userId | 需登录且资料完善：取关（幂等） |
| 关注 | GET /api/follows/friends | 需登录且资料完善：互关搭子列表 |
| 关注 | GET /api/follows/following | 需登录且资料完善：我的关注列表 |
| 关注 | GET /api/follows/followers | 需登录且资料完善：我的粉丝列表 |
| 聊天 | GET /api/chat/conversations | 需登录且资料完善：会话列表与 totalUnread |
| 聊天 | GET /api/chat/unread-count | 需登录且资料完善：{ unreadCount } |
| 聊天 | GET /api/chat/:peerId/messages?before=&limit= | 需登录且资料完善：互关或有历史才可读；只读标识；分页 |
| 聊天 | POST /api/chat/:peerId/messages | 需登录且资料完善且互关：发送 TEXT / IMAGE |
| 聊天 | POST /api/chat/:peerId/read | 需登录且资料完善：标记已读；返回 totalUnread |
| 打卡 | GET /api/checkins/friends | 需登录且资料完善：搭子打卡状态列表 |
| 打卡 | GET /api/checkins/pair/:peerId | 需登录且资料完善：与某位用户的打卡状态与进度 |
| 打卡 | POST /api/checkins/:peerId | 需登录且资料完善且互关：登记今日打卡；可能返回 newlyUnlocked |
| 成就 | GET /api/achievements | 需登录且资料完善：4 张成就卡 + 解锁伙伴 |
| 动态 | POST /api/posts | 需登录且资料完善：发布原创（文字 / 图片 / 视频 / 组合） |
| 动态 | GET /api/posts?scope=&cursor=&limit= | 需登录且资料完善：信息流；scope 取 school（默认）或 all；limit 默认 10 / 最大 20 |
| 动态 | GET /api/posts/:id | 需登录且资料完善：动态详情（含引用与计数） |
| 动态 | DELETE /api/posts/:id | 需登录且资料完善且为作者：软删除 |
| 动态 | POST /api/posts/:id/repost | 需登录且资料完善：引用转发原创；body { content? } |
| 动态 | POST /api/posts/:id/like | 需登录且资料完善：点赞（幂等） |
| 动态 | DELETE /api/posts/:id/like | 需登录且资料完善：取消点赞（幂等） |
| 动态 | GET /api/posts/:id/comments?cursor=&limit= | 需登录且资料完善：评论列表（最新优先） |
| 动态 | POST /api/posts/:id/comments | 需登录且资料完善：发表评论；body { content } |
| 动态 | DELETE /api/comments/:id | 需登录且资料完善：评论作者或动态作者删除评论 |
| 举报 | POST /api/reports | 需登录且资料完善：举报动态 / 评论；body { targetType, targetId, reason, detail? } |
| 上传 | POST /api/uploads | 需登录；purpose=avatar 允许未完善资料；其余需完善；multipart file + purpose |
| 通知 | GET /api/notifications?unreadOnly=&cursor=&limit= | 需登录且资料完善：通知列表与 unreadCount |
| 通知 | GET /api/notifications/unread-count | 需登录且资料完善：{ unreadCount } |
| 通知 | POST /api/notifications/:id/read | 需登录且资料完善且为本人通知：标记单条已读 |
| 通知 | POST /api/notifications/read-all | 需登录且资料完善：全部已读 |
| 管理 | POST /api/admin/auth/login | 公开（管理员登录）；body { username, password }；写管理员 Cookie |
| 管理 | POST /api/admin/auth/logout | 管理员会话：清除管理员 Cookie |
| 管理 | GET /api/admin/auth/me | 管理员会话：当前管理员摘要 |
| 管理 | GET /api/admin/stats | 管理员：概览统计 |
| 管理 | GET /api/admin/schools | 管理员：学校列表与统计 |
| 管理 | POST /api/admin/schools | 管理员：新增学校 { code, name } |
| 管理 | GET /api/admin/whitelist | 管理员：白名单分页与筛选 |
| 管理 | POST /api/admin/whitelist | 管理员：单条新增 |
| 管理 | POST /api/admin/whitelist/import | 管理员：CSV 导入 { csv } |
| 管理 | DELETE /api/admin/whitelist/:id | 管理员：删除未使用白名单 |
| 管理 | GET /api/admin/users | 管理员：用户分页与筛选 |
| 管理 | PATCH /api/admin/users/:id/status | 管理员：禁用 / 启用用户 { status } |
| 管理 | GET /api/admin/reports | 管理员：举报分页与筛选 |
| 管理 | POST /api/admin/reports/:id/resolve | 管理员：处理举报 { action, note? } |
| 健康 | GET /api/health | 公开：{ status: "ok" }（部署自检；生产静态回退时仍可用） |

- 关键响应形状（字段级细节在实现与 docs/api.md 中固化；以下为契约骨架）：
  - Identity：{ user: { id, school: { id, code, name }, studentNo, status, onboardingCompleted } }
  - Me：{ user: {...}, profile: ProfileView | null, stats: { followingCount, followerCount, mutualCount } }；ProfileView 含本人可见的 birthDate、preferredGender、avatarUrl、mbti、zodiac、标签数组、简介、院系、年级。
  - PublicProfile：{ id, nickname, avatarUrl, school: { id, name }, gender, zodiac, mbti, personalityTags, hobbies, bio, major, grade, joinedAt, stats: { followingCount, followerCount, mutualCount }, relationship: { isSelf, isFollowing, isFollowedBy, isMutual } }。
  - Draw：{ draw: { id, createdAt, criteria, compatibility: { total, dimensions: { mbti, zodiac, personality, hobby }, highlights: { sharedHobbies, sharedPersonalityTags, complementaryPairs: [{ mine, theirs }] } }, target: PublicProfile } }；target.relationship 为实时。
  - MessageView：{ id, senderId, receiverId, type, text, imageUrl, createdAt }；ConversationView：{ peer: { id, nickname, avatarUrl, school: { id, name }, mbti }, mutual, mutualSince, lastMessage: { id, senderId, type, textPreview, imageUrl, createdAt } | null, unreadCount, readOnly, lastActivityAt }。
  - CheckinPairView：{ mutual, bothMessagedToday, checkedInToday, checkedInBy: number | null, totalCheckins, nextMilestone: { milestone, title, remaining } | null, unlockedMilestones: number[] }；POST /api/checkins/:peerId 返回 { alreadyCheckedIn, totalCheckins, newlyUnlocked: AchievementCardView[], pair: CheckinPairView }。
  - AchievementCardView：{ key, threshold, title, subtitle, description, accent, unlocked, unlockedAt, partners: [{ id, nickname, avatarUrl, pairKey, unlockedAt }] }；GET /api/achievements 返回 { cards: AchievementCardView[] }。
  - PostView：{ id, author: { id, nickname, avatarUrl, school: { id, name }, mbti }, content, media: [{ type, url }], quoted: { id, author: { id, nickname, avatarUrl, school: { id, name } }, content, media: [{ type, url }], createdAt } | null, quotedUnavailable, repostOfId: number | null, createdAt, likeCount, commentCount, repostCount, likedByMe, followedByMe, isOwn }；原创 quoted=null、quotedUnavailable=false、repostOfId=null；引用转发的 quoted 为原创当前快照，若原创被删除 / 下架 / 作者被禁用则 quoted=null、quotedUnavailable=true。
  - 列表响应：信息流、用户动态、评论、通知、扭蛋历史返回 { items, nextCursor }（通知另含 unreadCount，评论另含 total）；关注 / 粉丝 / 搭子 / 会话返回 { items }（会话另含 totalUnread；搭子项含 user、mutualSince、today、totalCheckins、nextMilestone、unlockedMilestones）；管理端分页返回 { items, total, page, pageSize }。
  - 其他：GET /api/users/:id 返回 PublicProfile；GET /api/users/me 返回 Me；关注 / 取关返回 { isFollowing, isFollowedBy, isMutual }；点赞返回 { liked, likeCount }；删除返回 { removed: true }；举报返回 { id }。
- docs/api.md 需列出每个接口的请求 / 响应示例与错误码；实现时以 DTO 与本文档为准，发现不一致先修订规格。

## 8. 前端页面、路由与交互

### 8.1 路由表

| 路由 | 访问条件 | 页面 |
| --- | --- | --- |
| /login | 访客（已登录按资料状态重定向） | 登录 |
| /register | 访客（已登录重定向） | 注册 |
| / | 全部 | 重定向：未登录 → /login；未完善 → /onboarding；已完善 → /match |
| /onboarding | 已登录；已完善 → /match | 三步资料引导 |
| /match | 已登录且已完善 | 缘分扭蛋（核心页） |
| /feed | 已登录且已完善 | 校园圈（?post=ID 打开动态详情弹层；?scope=school 或 all 可保持范围） |
| /messages | 已登录且已完善 | 消息（会话列表 + 空会话引导） |
| /messages/:peerId | 已登录且已完善 | 消息（选中会话；不可读时显示引导 / 只读状态） |
| /friends | 已登录且已完善 | 搭子与成就（?tab=friends / following / followers / achievements） |
| /me | 已登录且已完善 | 我的主页（资料、统计、我的动态、编辑、退出） |
| /profile/:id | 已登录且已完善 | 他人主页（关注 / 互关 / 发消息、动态列表） |
| /settings/profile | 已登录（未完善进入引导，已完善为编辑） | 编辑资料向导 |
| /notifications | 已登录且已完善 | 通知中心 |
| /admin/login | 管理员访客（已有管理员会话 → /admin） | 管理员登录 |
| /admin | 管理员会话 | 管理概览 |
| /admin/schools | 管理员会话 | 学校与白名单 |
| /admin/users | 管理员会话 | 用户管理 |
| /admin/reports | 管理员会话 | 举报处理 |
| /:pathMatch(.*)* | 全部 | 404 页面（带返回入口） |

- 用户主导航（左侧）：缘分扭蛋 /match、校园圈 /feed、消息 /messages（未读角标）、搭子与成就 /friends、我的主页 /me；顶部或侧栏含通知铃铛 → /notifications（未读角标）与用户菜单（编辑资料、退出登录）。品牌字标位于侧栏顶部。
- 管理导航：概览、学校与白名单、用户、举报、退出；不复用用户侧栏与用户会话。

### 8.2 登录与注册

- 左侧品牌分屏：品牌字标、口号、本地扭蛋机插画、泡泡机装饰与轻动效；右侧奶油卡片表单。
- 登录：学校下拉（/api/schools）、学号输入（自动去空格转大写）、密码、显示密码切换、提交；错误按 code 显示（INVALID_CREDENTIALS 统一提示，ACCOUNT_DISABLED 明确提示，RATE_LIMITED 提示稍后再试）；成功后按 onboardingCompleted 跳转；支持 redirect 查询参数（仅站内路径）。
- 注册：学校下拉、学号、密码、确认密码、密码规则提示、提交；成功后进入 /onboarding；错误展示白名单、已注册、格式校验；下方有「已有账号？去登录」。
- 两个页面均可访问公开学校列表；表单字段带 label、错误文案和 aria-invalid；提交按钮 loading 防双击。

### 8.3 资料引导与编辑

- 三步向导（顶部手账进度条 + 泡泡装饰）：
  1. **基础资料**：昵称、头像（上传 ≤2MB，或留空使用默认气泡头像；可移除）、性别（男 / 女）、出生日期（Naive UI 日期选择，限制合法范围并即时显示计算出的星座）；可附院系、年级（可选）。
  2. **性格与爱好**：MBTI 16 型选择器（四维分组或 4×4 卡片网格，可用「E/I、S/N、T/F、J/P」辅助），性格标签 2–6 个，爱好 3–8 个；选择数量实时显示，达到上限后未选项禁用并有说明；标签以贴纸 / 胶囊展示。
  3. **介绍与期待**：简介（≤160，计数）、期望认识的性别（同性 / 异性 / 不限，默认不限，配说明「双向生效：对方也希望认识你」）、资料预览卡（实时展示公开资料样式）；提交「开启觅特」。
- 引导为单页多步，允许上一步 / 下一步；每步本地校验，提交时服务端全量校验；失败定位到字段并保留输入；步骤切换与组件内返回不丢失输入；未提交草稿仅保存在当前页面内存，刷新页面不保留，不写入 localStorage；编辑资料刷新后恢复为已保存内容。
- 编辑资料（/settings/profile）：复用向导或同字段单页表单，预填当前资料；提交成功提示并返回 /me；不能修改学校、学号；头像、标签、偏好、简介可改；已完善用户保存后仍保持 onboardingCompleted=true。
- 头像上传：选择图片后本地预览与大小 / 类型预检，上传成功后写入表单；保存资料时才生效；未保存的已上传头像可成为孤儿文件（接受）。

### 8.4 缘分扭蛋（/match）

- 布局：左侧主视觉卡片（扭蛋机 + 泡泡机 + 当前条件摘要 + 最近扭蛋记录），右侧条件面板与抽蛋 CTA；小屏（1180–1280）仍保持双栏但压缩间距。
- 条件面板：
  - 顶部「这一颗，想遇见谁？」；性别偏好三选一（同性 / 异性 / 不限）即时保存并提示双向生效；
  - 四行条件：MBTI、星座、性格、爱好；每行三档分段控件「不限 / 优先 / 必须」，附一行解释（优先=提高被抽中概率；必须=不满足不出现）与必须判定摘要，可展开规则说明；
  - 快捷预设：完全契合 / 轻松优先 / 缘分随机；点击后更新四行模式；
  - 抽蛋按钮「扭一颗缘分蛋」+ 说明「不限次数 · 优先避开已关注与最近抽到的同学」；
  - 状态提示：当前条件摘要（如「完全契合：四项必须」）。
- 扭蛋揭晓：按 3.4 状态机执行；结果卡为居中弹层（纸面卡片 + 3D 倾斜 + 气泡喷发），内容：对象头像 / 昵称 / 学校 / 性别 / MBTI / 星座 / 标签 / 爱好 / 简介（可滚动）、同频指数环形或大数字、四维得分条、共同 / 互补高亮、本次条件标签、关注 / 已关注 / 互关发消息按钮、查看主页、再扭一次 / 关闭；卡片出现后加载关注状态；点「查看主页」跳 /profile/:id 并关闭弹层。
- 无候选错误：在条件面板下方或结果区域显示友好卡片与放宽建议按钮（逐个把必须项改为优先；性别偏好改不限）；点击建议后更新条件，不自动消耗或请求，用户再次点击扭蛋；不清空最近记录。
- 最近扭蛋记录：横向卡片条或列表（最多 10 条），显示小头像、昵称、同频指数、时间、关系状态；点击回看结果卡（不产生新记录、不重复弹新手引导）；空状态显示引导文案与插画。
- 首次进入 /match 时在条件面板上方显示可关闭的气泡提示条，简要说明三档含义与预设；关闭状态记录在 localStorage（键 meet.matchHintDismissed），不设多步 tour。
- 动效：3.3、3.4 节；drawing / opening 期间禁用条件面板、抽蛋按钮与重复点击；发起抽取时记录请求条件，结果按请求快照展示；失败可重试，不自动改条件。

### 8.5 校园圈（/feed）

- 顶部标题与范围切换（同校圈 / 全站广场）；发布入口（卡片式「分享此刻…」+ 图片 / 视频图标，点击打开发布弹层）。
- 信息流：主列 PostCard 列表 + 右栏（个人迷你名片：头像、昵称、学校、同频相关标签；成就进度小卡：已解锁 x/4 + 下一张门槛说明，点击去成就；BubbleMachine；静态的「校园手账小贴士」文案）。
- PostCard：
  - 作者行：头像、昵称、学校、发布时间；关注按钮（非本人：关注 / 已关注 / 互关；互关可发消息图标直达）；更多菜单（举报 / 删除自己的动态）；
  - 正文：纯文本换行保留，超长在 feed 折叠（如超过 6 行显示「展开」）；不渲染 HTML；
  - 媒体：1 图单列适配；2–4 图网格；5–9 图九宫格；视频 16:9 播放器（controls、preload=metadata）；图片懒加载并可点击打开灯箱 / 查看大图；
  - 引用转发：转发语 + 被引用原创小卡（原作者、正文摘要、1–3 张缩略图或视频标识）；原动态不可用时显示占位条「原动态已被删除或不可用」；引用卡点击打开原动态详情（若可用）；引用转发自身不可再转发，不显示转发按钮；
  - 操作栏：点赞（图标 + 数字，点亮 + 泡泡 / 心形微动效，乐观更新）、评论（打开详情区并聚焦评论输入）、转发（打开引用转发弹层，仅原创帖子显示；写转发语 0–300 并提交）；
  - 评论摘要可显示「查看全部 N 条评论」；点击或评论按钮打开动态详情弹层。
- 动态详情弹层：完整帖子 + 评论区（最新优先，加载更多）；评论输入框；评论项含作者、时间、正文、删除（符合权限）；举报入口；支持 ?post=ID 深链，关闭时移除该查询参数；详情中点赞 / 评论 / 举报操作后同步更新列表中的对应项（若存在）。
- 发布弹层：文本域（≤1000 计数）、图片上传（最多 9 张，本地预览、逐张上传、失败可删可重试，计限额）、视频上传（1 条，本地时长 ≤60s、类型与大小预检，上传中进度 / 禁用提交）、二选一互斥（选择图片后禁用视频，反之亦然；可移除全部切回）；提交后关闭弹层，将新动态插入当前范围列表（若当前为同校圈且新动态属于本校，或全站；当前范围不匹配时提示发布成功并刷新当前列表）；敏感词等错误在弹层内显示。
- 引用转发弹层：展示原动态摘要 + 转发语输入（0–300）+ 提交；成功后新转发动态插入对应列表；重复提交防抖。
- 举报弹层：标题「举报这条动态 / 评论」，原因单选（垃圾广告、骚扰攻击、色情低俗、违法违规、虚假信息、其他），补充说明 ≤200，提交成功提示「已收到举报」；重复举报错误提示；不自动隐藏内容。
- 信息流加载与空状态：初始骨架卡；「加载更多」按钮或滚动触发；无更多提示；空状态插画 + 「去发第一条动态」；错误重试；禁用作者 / 下架内容的移除在刷新后生效；详情内删除后关闭弹层并更新列表。
- 右栏成就小卡数据来自 /api/achievements；个人名片来自 /api/users/me；成功发布或互动后保持更新。

### 8.6 消息（/messages、/messages/:peerId）

- 两栏：左侧会话列表（第一版不做搜索与筛选）；会话项：头像、昵称、学校 / 标签小字、最后消息摘要（文本或 [图片]）、时间、未读角标；互关无消息会话也显示（「互关啦，打个招呼吧」）；非互关历史会话显示「已解除互关 · 仅可查看」标签。顶部标题「消息」+ 总未读。
- 右侧聊天窗：
  - 头部：对方头像、昵称、MBTI / 学校、关系状态；按钮：查看主页、关注 / 取关（若可取关，二次确认）、打卡控件（仅在互关时显示，状态按 6.5：可登记 / 今日已打卡 / 需先互聊；loading；成功后刷新并显示成就弹层）；
  - 历史区：消息气泡按时间升序；自己右侧珊瑚气泡、对方左侧纸白气泡；日期分隔（今天 / 昨天 / 日期）；每条消息显示头像与时间（不做连续发送合并）；图片消息按缩略显示、点击灯箱；顶部「加载更早消息」；加载中骨架；空会话显示互关插画与打招呼文案；错位 / 不稳定元素不阻塞发送；
  - 只读横幅：取消关注后显示「你们已解除互关，仅可查看历史消息」，输入区禁用，提供「去对方主页」入口；
  - 输入区：文本域（自动增高，Enter 发送 / Shift+Enter 换行；500 字计数；空白禁用）、表情面板（本地预设 emoji 网格，点击插入文本）、图片按钮（选择图片预检 ≤5MB 并上传，上传成功后直接发送为图片消息）、发送按钮（loading 防重复）；发送失败保留文本并提示重试；图片上传失败提示不发送；
  - 新消息滚动：靠近底部时自动滚到底；否则展示「有新消息」按钮；加载更早消息时保持视口位置；
  - Socket：chat:message 更新当前会话、会话列表与未读；当前会话打开且页面可见时调用已读（含 visibilitychange 恢复可见时补调）；不在当前会话或页面不可见时增加未读角标；重连后拉取最新消息与未读。
- 未选择会话时右侧显示引导（选择聊天 / 去搭子页找好友）；对不可访问的 :peerId（不存在 / 禁用 / 未互关且无历史）显示对应状态与返回入口，不白屏。路由切换同一组件时清理旧聊天状态与已读定时器。
- 切换会话不设离开拦截；发送失败的文本保留在当前会话，切换会话后清空；未发送草稿不持久化。

### 8.7 搭子与成就（/friends）

- 四个页签（与 URL ?tab= 同步）：
  - **搭子**：互关好友卡片网格 / 列表；每卡含头像、昵称、学校、MBTI、星座、互关时长或日期、累计打卡进度条（当前次数 / 下一门槛）、已解锁卡片小图标、今日打卡状态与按钮（可登记时高亮；未双方发言时禁用并提示「先互发消息」；已打卡显示贴纸）；操作：去聊天、查看主页、取关（二次确认）。空状态：去扭蛋 / 去校园圈认识新搭子。
  - **关注**：我关注的人（含单向关注与互关标记）；操作：已关注 / 取关、查看主页、互关则发消息。
  - **粉丝**：关注我的人；若我未回关显示「回关」按钮（点击后形成互关并提示），已互关显示「互关」。
  - **成就**：4 张成就卡墙（2×2 或纵向卡片），显示标题、副标题、门槛、状态、伙伴头像与解锁时间；未解锁卡显示触发门槛（累计打卡 N 次）与锁定样式，不显示个人剩余次数（剩余进度在搭子页各搭子卡上）；已解锁卡支持悬停倾斜与点击翻看详情弹层；页面上方展示已解锁 x/4 与泡泡机装饰；全锁状态引导去搭子页。
- 数据源：搭子页签用 /api/checkins/friends（含搭子资料、今日打卡状态与进度；互关关系以互关为准）；关注 / 粉丝用 /api/follows/following 与 /api/follows/followers；成就用 /api/achievements。
- 打卡成功 / 解锁后的状态同步：刷新搭子列表与成就；若在搭子页登记并解锁，弹成就解锁层；若从聊天页登记，聊天页弹出并额外刷新搭子页 store（下次进入即最新）。
- 搭子页登记打卡：仅当双方今日已发言且未打卡；调用 /api/checkins/:peerId；成功后刷新；失败按错误提示（未互关、未满足资格、对方状态变化）。

### 8.8 我的主页、他人主页与编辑

- 我的主页 /me：顶部个人封面卡（奶油纸纹 + 泡泡 + 头像 + 昵称 + 学校 / 院系年级 / MBTI / 星座 / 性别）；关注 / 粉丝 / 搭子统计；简介、性格与爱好贴纸；操作：编辑资料、查看成就、退出登录；下方我的动态列表（复用动态卡片，支持删除与详情）；空状态引导发布动态。学号仅在 /settings/profile 中由本人查看；主页与公开接口不展示学号；出生日期不展示，仅展示星座。
- 他人主页 /profile/:id：同上公开资料 + 顶部操作：关注 / 已关注 / 互关、发消息（互关时）、举报用户不提供；关系变化即时更新按钮与统计；如果查看自己则跳 /me；若用户不可用显示 404 风格空状态与返回。
- 动态列表分页加载更多；与信息流同步删除 / 点赞 / 评论更新（简化：各页面独立拉取，操作后局部更新；跨页返回时重新拉取）。
- 编辑资料 /settings/profile：表单同引导三步或单页分区（字段完整）；保存后更新 me store 并返回 /me；头像、标签、偏好、简介可改；学号与学校只读展示；未完善用户访问编辑路由进入引导。

### 8.9 通知（/notifications）

- 页头：标题、未读计数、全部已读按钮（未读为 0 时禁用）、筛选「全部 / 未读」。
- 列表项：类型图标 / 小头像、文案（按类型与 actor 动态生成：如「{昵称} 关注了你」「{昵称} 和你互相关注了，去聊聊吧」「{昵称} 赞了你的动态」「{昵称} 评论了你的动态」「{昵称} 转发了你的动态」；带 message 的 ACHIEVEMENT / REPORT_RESULT 直接展示 message，ACHIEVEMENT 同时展示 actor 头像与昵称）、时间、未读圆点；点击先标记已读再按 link 跳转（动态 link 打开 feed 并加载详情；主页 link 打开 profile；成就 link 打开 friends 成就页；无 link 仅已读）；未读项有视觉强调但不依赖颜色单独表达（圆点 / 加粗）。
- 分页加载更多；空状态插画；错误重试；socket 收到 notification:new 时：若在通知页且当前筛选为全部 / 未读，实时插入或刷新列表；其他页面更新铃铛角标并可用轻提示（Toast）显示新通知摘要（不阻塞）。
- 铃铛未读数 = 用户通知 unreadCount；与聊天未读独立；侧栏消息角标 = chat totalUnread。若两者同时存在需分别处理。

### 8.10 管理后台

- 独立 AdminShell（奶油纸底 + 简洁表格排版；与用户侧视觉同源但更克制）：侧边导航（概览、学校与白名单、用户、举报）、顶部管理员名 / 退出；未登录跳 /admin/login。
- 管理登录：居中卡片，用户名、密码；错误提示；登录成功跳 /admin。
- 概览：统计卡网格（用户、白名单、动态、举报待处理、扭蛋、打卡、成就）；待处理举报快捷列表（前 5 条）与跳转；数据加载骨架 / 重试。
- 学校与白名单：
  - 学校列表（code、name、白名单数、已使用数）+ 新增学校表单（弹窗或行内）；
  - 白名单表格：学校筛选、学号 / 备注搜索、使用状态筛选；列：学校、学号、备注、状态（未使用 / 已使用 + 使用人昵称）、创建时间、操作（删除未使用；已使用禁用并提示）；分页；
  - 新增单条表单：学校下拉、学号、备注；
  - CSV 导入：选择 .csv 文件（或粘贴文本）→ 客户端读取文本 → 展示行数预览 → 提交 → 结果反馈（成功 / 跳过 / 错误行号与原因）；提供格式说明与示例下载（/docs/samples/whitelist-import.csv 由 README 指向，或管理页内示例文案）；
  - 危险操作确认；成功后刷新列表与概览。
- 用户管理：搜索框（昵称 / 学号）、学校筛选、状态筛选；表格：头像昵称、学校、学号、MBTI、状态、资料是否完善、注册时间、操作（禁用 / 启用，二次确认并说明影响）；分页；禁用后按钮变启用；错误提示。
- 举报处理：状态筛选（待处理 / 已处理 / 全部）；列表 / 卡片：举报人、原因、补充说明、时间、目标快照（类型、作者、内容摘要、媒体数 / 所属动态状态）、当前状态与处理结果；待处理行提供「下架内容」「驳回举报」（可填处理备注）；二次确认说明后果（下架后用户端不可见、引用显示不可用；驳回会通知举报人）；处理成功后刷新列表与概览，展示处理结果与通知状态。
- 管理页面不做移动端适配；表格在 1180px 以上可读；空状态与错误态完整。

### 8.11 全局体验与可访问性

- 所有交互控件可键盘访问（Tab 顺序合理、focus-visible 可见）；图标按钮带 aria-label；表单 label 关联；错误信息 role=alert 或关联 aria-describedby；弹层 focus trap 与 ESC 关闭；路由切换后焦点回到主标题或主内容。
- 图片有 alt（动态图片可用「动态图片 1/3」等通用描述，不要求用户填写）；视频提供 controls；不以颜色作为唯一状态表达（点赞有形状 / 文案变化，未读有圆点 / 加粗）。
- 动效遵守 prefers-reduced-motion；闪烁 / 高频动画不使用；加载骨架避免大幅布局跳动。
- 全局错误兜底：路由级错误边界 / 未捕获错误显示可返回的提示；API 网络错误提升为 Toast 或页面错误态；不显示原始错误堆栈。
- 文案统一中文；日期按本地时区友好的相对时间；空状态语气友好并给出下一步。

## 9. 安全、隐私与权限

### 9.1 权限矩阵

| 能力 | 访客 / 未登录 | 已登录未完善资料 | 已登录已完善（非互关） | 互关好友 | 内容作者 / 本人 | 管理员 |
| --- | --- | --- | --- | --- | --- | --- |
| 学校列表 / 注册 / 登录 | 允许 | - | - | - | - | - |
| 提交资料 / 上传头像 | 禁止 | 允许 | - | - | - | - |
| 扭蛋 / 信息流 / 主页 / 通知 | 禁止 | 禁止（403 PROFILE_INCOMPLETE） | 允许 | 允许 | 允许 | 不可用用户端（无用户会话） |
| 关注 / 取关 | 禁止 | 禁止 | 允许 | 允许 | 允许 | - |
| 查看聊天历史 | 禁止 | 禁止 | 仅已有历史时只读或 403 NOT_MUTUAL | 允许 | 允许 | 禁止（后台不可查看私聊） |
| 发送聊天消息 / 打卡 | 禁止 | 禁止 | 禁止（403 NOT_MUTUAL） | 允许 | 允许 | 禁止 |
| 发布动态 / 评论 / 点赞 / 转发 / 举报 | 禁止 | 禁止 | 允许 | 允许 | 允许 | - |
| 删除动态 | 禁止 | 禁止 | 禁止 | 禁止 | 作者允许 | 仅通过举报处理下架 |
| 删除评论 | 禁止 | 禁止 | 禁止 | 禁止 | 评论作者或动态作者允许 | 仅通过举报处理下架 |
| 读取 / 标记通知 | 禁止 | 禁止 | 仅本人 | 仅本人 | 仅本人 | 禁止 |
| 管理后台接口 | 禁止 | 禁止 | 禁止 | 禁止 | 禁止 | 需管理员会话 |

- 任何用户 ID / 作者 ID / 角色均从会话推导，不信任请求体；管理员接口与用户接口使用不同 Cookie 与守卫；不存在通过修改前端状态绕过权限的可能。

### 9.2 安全措施清单

- 密码：bcryptjs 哈希；策略校验；不写日志；不返回哈希。登录失败统一文案；管理员登录独立限流。
- 会话：HttpOnly Cookie 防 XSS 读取；SameSite=Lax 缓解跨站请求；无 CORS；生产建议 HTTPS + Secure（COOKIE_SECURE=true 可配）；JWT 短 payload + 7 天过期；禁用即时生效。无 refresh token、无密码找回；本地演示限制写入文档。
- CSRF：依赖同源 + SameSite=Lax + JSON 写操作；不提供 GET 状态变更；说明未实现 CSRF Token 属于本地演示范围限制。
- 输入校验：class-validator 白名单 + 业务二次校验；字符串 trim、长度、枚举、数组去重与上限；数字 ID 参数使用 ParseIntPipe；分页上限 clamp；禁止把任意 URL 当媒体 / 头像；不拼接 SQL（Prisma 参数化）。
- 输出安全：Vue 模板默认转义，禁用 v-html 渲染用户内容；错误消息不回显敏感词表 / 内部路径 / 堆栈；上传文件名随机化。
- 上传安全：用途白名单；文件头识别；内容与扩展名 / MIME 分离；不信任原始文件名；不使用 SVG / HTML；大小限制；静态服务禁止目录列表并设置 nosniff；路径拼接禁用用户输入直接作为路径；媒体 URL 前缀 + 文件名模式 + 文件存在性校验；头像 / 聊天图 / 动态图用途隔离。
- 业务防滥用：关注 / 点赞 / 打卡幂等与唯一约束；每日打卡唯一 (pairKey,date)；举报重复检查；并发冲突处理；扭蛋不产生越权数据；聊天发送受互关限制；未读只能标记自己的通知；管理员处理只能针对 PENDING 举报；越权删除一律 403。
- 隐私：学号、出生日期、期望性别、密码哈希、会话、通知与私聊不公开；公开资料只返回必要字段；管理员不可查看私聊；举报人不向被举报人暴露；种子数据与文档使用虚构学校与账号；真实部署前需替换演示密码与密钥。
- 依赖与密钥：.env 不入库；.env.example 不含真实生产密钥；node_modules、data、日志、构建产物不入库；若发现密钥泄露需轮换并记录；不引入外部 CDN / 字体 / 图片请求。
- 限制：无拉黑、无举报用户、无私聊内容审核、无 2FA、无登录设备管理；非生产部署安全基线；这些在第一版明确接受。

## 10. 错误与边界处理

| 场景 | 处理 |
| --- | --- |
| 扭蛋无候选（422） | 不生成记录；界面显示无候选卡片与放宽建议；不自动放宽；条件与历史保留 |
| 扭蛋接口网络 / 500 错误 | 动画进入 error 并复位；不出现胶囊 / 结果；保留条件；可重试；不写记录 |
| 扭蛋请求期间点击条件或再次点击 | 状态机禁用条件面板与抽蛋按钮；重复点击忽略；请求完成后按状态推进 |
| 抽中后对方被禁用 / 资料变更 | 抽取响应为当时结果；回看历史时过滤不可用目标；关注 / 发消息均会按最新状态校验并提示 |
| 关注 / 取关 / 点赞重复点击 | 按钮 loading；服务端幂等；返回最新状态；不产生重复通知 / 记录 |
| 取消关注后仍打开聊天 | 只读横幅、输入禁用；历史可读；重试发送返回 403 NOT_MUTUAL 并切换只读 |
| 聊天未互关且无历史 | 会话不展示；直接访问路由显示无法查看与返回引导；接口 403 |
| 当天未双方发言就打卡 | 按钮禁用并提示；强行请求返回 409 CHECKIN_NOT_ELIGIBLE；提示先互聊 |
| 重复登记打卡 | 幂等 200，alreadyCheckedIn=true，不重复解锁 / 通知 |
| 进入跨天瞬间 | 以服务端日期键为准；前端消息发送后可能跨日需刷新状态；打卡按钮状态重新获取（如打开会话 / 收到新消息后刷新状态）；不依赖客户端日期判断资格 |
| 同时收到 Socket 消息与 REST 响应 | 消息按 id 去重；更新未读只按服务端 / 事件计算，避免重复计数 |
| 发送图片失败 / 过大 / 类型错误 | 前端预检并提示；服务端校验拒绝时不发送消息；保留输入与已选图片；上传中禁用发送 |
| 视频时长超 60s | 前端读取元数据后拒绝并提示；若绕过前端，服务端仅能按大小 / 类型限制（已知限制） |
| 动态媒体混用 / 超过 9 图 / 2 视频 | 前端限制 + 服务端 400 MEDIA_INVALID；发布弹层保留内容与已上传媒体 |
| 敏感词命中 | 400 SENSITIVE_CONTENT；表单 / 弹层提示修改；不告知具体敏感词；保留输入便于修改 |
| 举报重复 / 已处理 | 409 REPORT_DUPLICATE / REPORT_ALREADY_HANDLED；界面给出对应提示并刷新状态 |
| 举报处理时目标已被用户删除 | 仍可处理举报并记录；下架操作对已 REMOVED 幂等；结果通知举报人 |
| 管理员禁用用户时该用户在线 | 会话鉴权失效 + 尝试断开 Socket；其后续请求 403；列表刷新后隐藏 |
| 删除动态时引用它的转发 | 转发保留，quoted 占位不可用；feed 中的引用卡不显示原内容 |
| 被禁用作者的原动态 / 评论 | 信息流、详情、评论中隐藏；引用占位；被禁用用户的点赞不计入计数 |
| 头像 / 图片 URL 失效 | 前端使用默认头像 / 图片占位；不崩溃；上传文件缺失时媒体校验拒绝新发布 |
| 页面刷新 / 直接深链 | 生产静态回退 index.html；路由守卫处理登录与资料状态；/feed?post、/friends?tab、/admin/* 可刷新 |
| Socket 断开 / 重连 | REST 仍可发送；重连后刷新未读、通知与当前会话；Socket 断开时页面顶部显示轻量「连接中断，正在重连…」提示条，恢复后自动消失，不阻塞 REST 操作 |
| 会话过期 / 401 | API 客户端清理用户状态并跳转登录（带 redirect）；管理员 401 跳 /admin/login；不循环重试 |
| 限流 429 | 展示友好提示与稍后重试；按钮可重新尝试 |
| XSS / 恶意内容 | Vue 转义、禁用 v-html、媒体 URL 校验、上传白名单、敏感词；不执行用户提供的 HTML / SVG |
| 数据库错误 / 未知异常 | 500 INTERNAL_ERROR + 服务端日志；前端通用错误提示与重试；不泄露堆栈 |

## 11. 演示数据与种子

- 种子脚本（TypeScript，位于 apps/api/prisma/seed.ts，经 pnpm db:seed / db:reset 调用）执行：按外键顺序清空业务表（保留迁移结构）→ 复制 seed-assets 到 data/uploads（清理旧种子媒体）→ 创建学校、管理员、白名单、用户与资料、关注、聊天、打卡、成就、动态与媒体、点赞、评论、举报、通知；使用相对当前时间的时间戳；全程事务或分步可重试。
- 规模与内容：
  - 学校：青禾大学 QH（主演示学校）、临江大学 LJ、星屿大学 XY、云麓大学 YL。
  - 用户：32 个（每校 8 个），覆盖全部 16 种 MBTI、全部 12 星座、不同性别与偏好；性格标签与爱好分布既保证单个「必须」可命中，也制造共同 / 互补组合；资料完整；所有用户密码由 DEMO_USER_PASSWORD 决定（默认 Meet@123456）。
  - 主演示账号：青禾大学「林小满」（学号 20230101）；设计关系：与临江大学「陈一诺」互关、累计历史打卡 7 次（已解锁「同频初遇」「默契冒泡」，有历史聊天）；与星屿大学「周予安」互关、累计历史打卡 2 次（无成就，适合演示今日双方发言后打卡解锁第 3 次「同频初遇」）；有若干粉丝与单向关注；有未读通知与未读聊天消息；不预先关注所有候选，保证扭蛋有新鲜对象。
  - 其他 30 个用户与主账号共同构成候选池；主账号在任意单项「必须」条件下各至少有 1 个候选，且完全契合（四项必须）至少有 1 个候选（由种子校验测试断言）。
  - 白名单：32 个已使用学号 + 12 个未使用学号（每校 3 个，供注册演示）；学号规则清晰（如 2023xxxx / 2024xxxx），未使用学号在 docs/demo-accounts.md 列出。CSV 示例文件 docs/samples/whitelist-import.csv 包含新的未使用学号（与种子不冲突）供管理端导入演示。
  - 动态：15 条原创（其中 14 条 ACTIVE、1 条 REMOVED）+ 4 条 ACTIVE 的引用转发，分布于四校、跨校可见；覆盖纯文字、1–3 图、多图（4–6 图）、1 条短视频、引用转发，并包含 1 条引用已被删除原动态的转发（quotedUnavailable=true）；含主账号及其搭子的动态；点赞 / 评论数据分布；至少 2 条待处理举报（1 条针对动态、1 条针对评论）+ 1 条已处理举报（驳回或下架）；举报目标不得是主账号自己的内容，便于管理端演示。
  - 通知：为主账号与若干用户预置未读 / 已读通知（关注、互关、点赞、评论等）；聊天未读：主账号有来自搭子的未读消息（历史日期），打开会话后可演示清零；同时保持今日未发送消息，确保今日打卡资格需要重新互动。
  - 种子媒体：本地生成的演示图片（PNG/JPG 的校园插画 / 渐变场景 / 抽象贴纸，风格统一）与 1 段短演示视频（MP4，数秒，≤50MB），放于 seed-assets；总量克制，随仓库提交；不引用外链。头像使用本地生成的 PNG 图片，复制至 uploads/avatar；昵称、文案均为虚构。
  - 管理员：admin / MeetAdmin@123456（可由 DEMO_ADMIN_USERNAME / DEMO_ADMIN_PASSWORD 覆盖）；不种子其他管理员。
- 种子可重复执行：db:seed 会清空业务表并重建，因此会删除手工注册 / 发布的数据；README 与命令说明必须标注破坏性。db:reset 额外重建数据库文件与 uploads。
- 演示账号清单（docs/demo-accounts.md）：主账号、两位关键搭子、其他可用于互关 / 聊天的账号、管理员、未使用学号、CSV 示例说明；所有演示用户使用同一默认密码，测试后可改环境变量重建。
- 测试数据与种子分离：API 集成测试自建最小夹具，不依赖演示种子内容；另设种子校验测试（独立测试库执行 seed）：断言 4 所学校、32 个种子用户及其资料、16 种 MBTI 与 12 星座覆盖、12 个未使用学号、主账号在各单项「必须」与「完全契合」下至少各有 1 个候选、7 次 / 2 次打卡进度与成就、2 条待处理举报、关键媒体文件存在于临时 uploads；不读取 data/meet.db。

## 12. 测试与验收

### 12.1 自动化测试

- 后端领域单元测试（无数据库）：
  - 星座日期边界与 12 星座枚举；同元素 / 相生 / 其他兼容得分；
  - MBTI 四维规则与至少 3 维门槛；性格共同 / 互补去重与得分；爱好重合与得分；同频指数加权；
  - 加权随机分布 / 边界（注入固定 RNG、零权重、单候选、总权重边界）；软排除与回退逻辑、最近 5 次计算；
  - 日期键跨日边界（Asia/Shanghai 23:59 / 00:01）；成就门槛与下一里程碑；连续 / 累计规则；
  - 敏感词归一化（大小写、全半角、空白 / 分隔符）与命中；文件头识别（正确 / 伪造扩展名）。
- 后端 API / Socket 集成测试（真实 Nest 应用 + 隔离 SQLite + 临时上传目录）：
  - 注册：白名单成功、非白名单 400、重复注册 409、密码弱校验；登录成功 / 错误统一 401 / 禁用 403；Cookie HttpOnly / SameSite；登出；auth/me；限流（可抽测配置）；资料未完善访问主功能 403。
  - 资料：首次 PUT 创建并置 onboardingCompleted；字段校验（昵称、标签数量、生日、偏好）；星座服务端计算；编辑；公开资料不泄露学号 / 生日 / 偏好；禁用用户公开资料 404。
  - 匹配：命中必须条件、优先权重公式与选择边界（注入固定 RNG 验证）、双向性别过滤、软排除优先、回退、无候选 422 且不写记录、历史仅当前有效目标、item 目标关系实时、不同 criteria / 预设。用夹具确保所有必须组合有可断言结果。
  - 关注：新关注、幂等、互关通知类型与链接、取关清理未读、列表过滤、自关注拒绝、禁用目标 404、发消息 / 打卡权限随互关变化。
  - 聊天：非互关发送 403；互关发送文本与图片；历史分页与升序；未读计数与已读递增 / 幂等；会话列表含互关空会话与非互关历史；取消关注只读且发送 403；重新互关恢复；禁用对端隐藏；Socket 测试：带 Cookie 连接成功、未认证拒绝、发送消息后双方收到 chat:message 且与 REST 返回一致；去重由客户端测试。
  - 打卡 / 成就：未互关 403；仅一方发言 409；双方发言后可登记；重复登记幂等；3/7/15/30 里程碑（可预置历史 Checkin 后触发）；共享成就双方获得；成就墙伙伴 / 最早时间；伙伴通知；上一里程碑无重复；取关后不可登记但历史保留；重新互关继续累计。
  - 校园圈：发布文字 / 图片 1–9 / 视频 1；空内容、超长、9+ 图、2 视频、混用均拒绝；引用转发仅原创、目标不可转发 / 禁用 / 删除；删除与引用不可用；信息流 school/all 范围与作者禁用过滤；分页游标；计数与点赞 / 评论权限；评论删除；点赞通知与取消清理；转发通知；举报创建 / 重复 / 目标不可见；删除通知清理规则；敏感词命中字段。
  - 上传：合法 PNG / JPEG / 视频文件头；伪装扩展名拒绝；超限文件 413（可用小上限测试或构造超限）；各 purpose 权限（未完善仅 avatar、其他 403 PROFILE_INCOMPLETE）；媒体 URL 前缀校验；文件存在；聊天图片校验。
  - 通知：列表 / 未读 / 单条 / 全部已读 / 越权标记 403；link 计算；actor 禁用置空；Socket notification:new 与未读计数。
  - 管理：管理员登录 / 用户 Cookie 不可访问管理接口；学校新增唯一；白名单单条 / CSV 导入（成功、重复跳过、错误行、大小写 / 空格、表头、引号）；删除未使用 / 已使用 409；用户搜索 / 禁用使既有 Cookie 与 Socket 失效、内容隐藏、启用恢复；举报列表 / 下架 / 驳回 / 重复处理 409 / 通知举报人 / 目标已删除仍处理；统计字段。
  - 健康检查；401 / 403 / 404 / 409 / 413 / 422 / 429 代表性错误结构断言。
- 种子校验：在独立测试库执行 seed 后断言第 11 节列出的学校 / 用户 / MBTI 与星座覆盖 / 未使用学号 / 主账号候选覆盖 / 打卡进度 / 待处理举报 / 媒体文件，不依赖演示数据库。
- 前端测试：
  - 纯函数 / 工具：API 错误归一化、时间格式化、消息去重、条件预设转换（完全契合 / 轻松优先 / 缘分随机）、字符计数（码点）；
  - Store / 组件：CriteriaPanel（三档切换、预设、必填计数、可访问名称）、Gacha 状态机（mock 定时器与 API：成功 / 失败 / 重复点击 / 无候选 / 减少动态）、AchievementCard / 成就墙（锁定 / 解锁 / 伙伴）、PostCard（点赞乐观更新与失败回滚、关注态、引用占位）、Chat（Socket 消息去重、未读、只读状态）、BubbleMachine（点击上限 / 冷却，reduce motion 时不产生动画或降级）；
  - 路由守卫行为（未登录、未完善、管理员）；vue-tsc 类型检查通过。
- 浏览器 / 手工验收：自动化浏览器 E2E 不在第一版范围；由第 12.2 节清单在 Chrome / Edge 最新版人工走查，动画与布局问题修正后重新执行 pnpm verify。
- 执行顺序与隔离：API 测试顺序运行（--runInBand）；每次测试创建独立库与上传目录并在结束后清理；测试不依赖外网；Socket 测试显式关闭连接与服务器；不读取真实 .env 中的生产值。

### 12.2 手工验收清单

1. 从全新状态执行 pnpm install、pnpm setup、pnpm verify 均成功；pnpm dev 后可用未使用学号注册；资料引导三步完成后进入 /match；刷新后状态保持。
2. 登录主演示账号：/match 可看到最近扭蛋记录（若有）、条件面板、泡泡机；点击泡泡机吹泡泡并可戳破；点击扭蛋机完成摇机 → 胶囊掉落 → 点击开壳 → 结果卡的动画链路；结果卡显示同频指数、四维明细、共同 / 互补标签；按预设与单项必须条件各至少抽一次；构造无候选条件看到无候选提示与放宽建议；网络错误（可停 API 或 DevTools 模拟）时动画复位且无假结果。
3. 在结果卡关注一位用户；切换到该用户账号登录，看到关注通知，回关后双方看到互关 / 搭子状态；从搭子卡或主页打开聊天；A 向 B 发文本与图片，B 实时收到且未读角标变化，打开后已读清零；双方刷新历史保留；取关一位用户，聊天变只读且输入禁用；重新关注恢复可发送。
4. 使用主账号与周予安：当天双方各发至少一条消息后，聊天头部打卡按钮可用，登记打卡后解锁「同频初遇」（第 3 次）或按种子设定进度；重复点击幂等；对方收到成就通知；成就墙显示伙伴与解锁时间；完全刷新后仍存在；直接调用打卡接口在不满足条件时返回 409。
5. 在校园圈发布纯文字、图片（如 3 张）、短视频（≤60 秒）动态；同校圈 / 全站广场均能按范围看到；对动态点赞、评论、引用转发；作者收到通知；关注作者；引用转发显示原文且原文删除后占位；举报一条动态，切换管理员账号处理（下架 / 驳回），用户端对应消失 / 保留，举报人收到处理通知。
6. 管理端：管理员登录；新增学校（或查看预置）；新增白名单单条；导入 docs/samples/whitelist-import.csv 查看成功 / 跳过的结果反馈；搜索用户并禁用一个测试用户，确认其无法登录且内容 / 关系被隐藏、Socket 失效、启用后恢复；删除未使用白名单成功、删除已使用白名单提示冲突；举报页分页与处理；概览统计变化。
7. 响应式 / 视觉：1366×768 与 1440×900 下无双栏挤压溢出；侧栏、信息流右栏、扭蛋结果卡、聊天窗、管理表格布局正常；泡泡机 / 卡片动效流畅且不遮挡操作；开启 prefers-reduced-motion 后功能正常、无必要循环动效；用键盘完成登录、条件切换、打开 / 关闭扭蛋结果、发送消息、关闭弹层。
8. 只读检查：数据库与上传目录位于 data/ 且未被 git 跟踪；.env 未被跟踪；无外链资源请求（Network 面板无第三方 CDN / 图片 / 字体）；应用可在断网（依赖已装、种子已生成）情况下完整演示（不涉及上传自备视频时）。
9. Git：git status 干净；git log 显示按功能拆分的提交；每个主要功能均有对应提交与 CHANGELOG 条目；最终 tag 存在；工作树中无被忽略文件误提交。

### 12.3 验收门槛

- pnpm verify 全部通过（typecheck、后端 / 前端测试、build）；无类型错误；关键 API 测试覆盖第 12.1 节场景；手工验收清单 1–9 通过。
- 所有第一版功能在本地可演示；已知限制记录在 README；无阻塞性缺陷（崩溃、数据丢失、越权访问、消息无法发送、打卡无法解锁、管理员无法处理举报）。
- Git 历史可追溯（第 13 节）；文档齐全；演示数据可重建。

## 13. Git 版本管理与变更记录

> 用户明确要求：必须使用 Git 进行版本管理，尤其是功能性改动必须记录。以下为执行约定，所有参与者（包括并行工作的子代理）必须遵守。

- 仓库：在项目根目录初始化 Git；默认分支 main；本仓库无远程时也保持完整本地历史。提交作者使用本地配置（Campus Dev / campus-dev@local），不依赖全局配置。
- 提交范围：只提交源码、文档、迁移、种子代码与种子资源、测试与配置示例；绝不提交 node_modules、dist、coverage、.env、data 下的数据库 / 上传文件 / 日志、测试临时目录、IDE 配置。.env.example 必须入库。
- 每个功能性改动必须对应至少一次独立提交：
  1. 完成一个可独立描述的功能切片（如「匹配兼容度与加权抽取」「聊天未读」「举报处理」）后，同步更新 CHANGELOG.md（Unreleased 下 Added / Changed / Fixed）与必要文档 / 测试；
  2. 运行相关测试、类型检查与构建（至少受影响范围；里程碑完成时运行 pnpm verify）；
  3. 使用常规提交格式提交：type(scope): 中文摘要；type ∈ feat / fix / docs / test / refactor / chore / style / perf；scope 可为 api、web、shared、matching、chat、checkin、feed、admin、infra、docs 等；
  4. 提交正文说明改了什么、为什么、影响范围与验证命令；涉及数据库迁移的提交单独说明；
  5. 不把多个不相关功能塞进一个大提交；不留下未提交的功能性改动过夜 / 过里程碑；不提交半成品到 main（若需临时保存可使用本地分支或 stash，但交付历史必须干净）。
- 禁止：git reset --hard、强制推送、重写已共享历史、amend 已合并的里程碑提交、提交密钥或真实用户数据、跳过钩子。
- 分支策略：单人顺序开发直接在 main 上小步提交；若使用并行子代理或大功能试验，使用短期分支 / worktree，由主代理审查、集成并验证后再合并到 main 并提交；子代理不得并发执行 git 写操作，避免索引冲突；提交由主代理统一完成（或明确授权）。
- CHANGELOG：遵循 Keep a Changelog 语义；每完成一个功能切片在 Unreleased 追加条目；最终整理版本号并以 0.1.0（或 v0.1.0-demo）发布记录；条目标题与提交范围对应，便于从需求追踪到代码。
- 里程碑与 tag：完成全部验收后，在最终验证通过的提交上创建带注释 tag v0.1.0-demo；tag 后只允许文档修正（并记录提交）。
- 追溯：提交信息 + CHANGELOG + docs 设计规格共同构成变更记录；最终交付说明列出主要提交、tag 与验证结果。代码评审 / 用户复查可依据 git log 逐功能定位。
- 当前初始提交规划：① chore(repo): 初始化仓库与版本管理约定（.gitignore、.gitattributes、CHANGELOG、data/.gitkeep）；② docs(spec): 添加觅特meet校园交友平台设计规格（本规格）。这两次提交先于任何实现代码。

## 14. 交付物、命令与约束

- 交付物：
  - 可运行的完整项目（apps/web、apps/api、packages/shared、scripts、配置）；
  - README.md：项目简介、环境要求、安装 / 初始化 / 启动 / 构建 / 测试命令、演示账号与入口、验收步骤、已知限制、常见问题（SQLite 锁、端口占用、重置数据、视频上传限制、浏览器要求）；
  - docs/superpowers/specs/2026-12-25-meet-campus-friend-platform-design.md（本文档）；
  - docs/api.md（接口清单、请求 / 响应示例、错误码）；docs/database.md（模型、关系、索引与软删除说明）；
  - docs/demo-accounts.md（演示账号、学号、关键关系与推荐演示路径）；docs/samples/whitelist-import.csv；
  - 自动化测试套件；种子脚本与演示媒体；.env.example；
  - CHANGELOG.md 与 Git 历史（含 v0.1.0-demo tag）。
- 运行环境：Windows 10/11（当前开发机）、Node.js ≥ 20.19、pnpm 11、Git；现代 Chromium 浏览器（Chrome / Edge 最新版）桌面视口 ≥ 1180px；首次安装依赖需网络，运行与演示离线可用。
- 数据与文件位置：数据库 data/meet.db；上传文件 data/uploads/{purpose}/；测试数据 data/test/ 与临时上传目录（测试后清理）；种子媒体 apps/api/prisma/seed-assets/（入库）。
- 默认演示地址：开发 http://localhost:5174（默认；可用 MEET_WEB_PORT 覆盖）；生产 / 演示 http://localhost:3000；管理登录 /admin/login；健康检查 /api/health。
- 时间与语言：界面与文档中文；代码标识符英文；每日边界按 APP_TIMEZONE（默认 Asia/Shanghai）。
- 性能约束：本地单用户 / 小规模演示（几十用户、几百动态）流畅；无虚拟滚动要求；图片懒加载；动画在中端 PC 上无明显卡顿；接口响应在本地通常 < 300ms（除上传大视频）。
- 约束：不引入外部运行时服务；不使用 CDN；不承诺生产部署与真实学校认证；种子与文档使用虚构信息；不包含真实个人数据。

## 15. 实施里程碑（概览，详细计划另行编写）

1. **基座与规范**：仓库、pnpm workspace、共享包、Nest / Prisma / Vue 骨架、健康检查、设计令牌与基础组件、Git 约定、CHANGELOG；提交。
2. **身份与资料**：学校 / 白名单数据、注册 / 登录 / 会话、资料引导 API 与三步向导、头像上传、路由守卫；提交。
3. **匹配与扭蛋**：兼容度 / 加权抽取 / 候选与历史 API、配对页、扭蛋机与泡泡机、结果卡与记录、动效与减少动态；提交。
4. **关系与主页**：关注 / 互关 / 列表、他人主页与我的主页、公开资料；提交。
5. **私聊与打卡成就**：Socket.IO、消息 / 会话 / 未读、聊天 UI、打卡与成就 API、成就墙与解锁动效、伙伴通知；提交。
6. **校园圈与通知**：上传能力完善、动态 / 引用转发 / 点赞 / 评论 / 举报、信息流与详情、站内通知与铃铛；提交。
7. **管理后台**：管理员会话、概览、学校与白名单、用户管理、举报处理与通知；提交。
8. **种子、验收与收尾**：演示数据与媒体、docs/demo-accounts.md、完整测试、动画与布局走查、README / API / DB 文档、CHANGELOG 整理、v0.1.0-demo tag。每个里程碑内按功能切片提交，不合并为单次提交。

## 16. 风险、限制与应对

| 风险 / 限制 | 影响 | 应对 |
| --- | --- | --- |
| 无真实学号认证；白名单可被知道未用学号者注册 | 非校内真实身份保障 | 明确定位为课程 / 演示；预置虚构学校；文档说明生产需接入校方认证 |
| 演示匹配池有限，全选必须 / 单向偏好可能无候选 | 演示时抽不到人 | 种子校验尽量覆盖；明确无候选提示与一键放宽；不自动放宽；测试覆盖无候选路径 |
| 视频时长仅前端校验 | 绕过前端可上传超 60 秒视频 | 服务端限制类型与 50MB；文档列为已知限制；不接受超大文件 |
| 本地文件存储与 SQLite 单实例 | 无并发扩展、无 CDN、无备份 | 定位本地演示；数据目录可整体备份；多实例 / 对象存储列为后续工作 |
| Socket.IO 内存适配器单实例 | 不支持横向扩展 | 明确单实例；REST 为事实来源；重连刷新兜底 |
| 动画影响可访问性或性能 | 眩晕、卡顿或阻塞 | 减少动态偏好降级；气泡 / 粒子上限；transform / opacity 为主；按钮 loading 与状态机 |
| Windows 中文路径 / 换行符 | 工具链路径或 CRLF 问题 | 代码与文档统一 LF（.gitattributes）；路径使用 path 模块与相对配置；实际在 Windows 验证 |
| 测试并发写 SQLite 锁冲突 | 测试不稳定 | 独立测试库、串行运行、随机端口、清理资源 |
| 演示种子重置误删手工数据 | 演示数据丢失 | 文档醒目标注 db:seed / db:reset 破坏性；命令二次确认说明；仅在需要时执行 |
| 敏感词表覆盖有限 | 不当内容漏过 | 明确定位为基础敏感词 + 举报 + 管理员；不宣称完整审核；持续可维护词表文件 |
| 取消关注后的历史只读与隐私 | 关系变化后历史可见性 | 仅参与者可读本人历史；不支持管理员查看；重新互关恢复；禁用用户隐藏；按 6.4 实现并测试 |
| 无密码找回 | 用户忘记密码 | 演示账号文档化；管理员可禁用 / 重建种子；密码找回列为后续工作 |
| 非生产安全基线（无 CSRF Token、本地 HTTP、无 2FA） | 不适合直接公网部署 | 文档明确限制；生产化清单列为后续工作；不对外承诺公网可用 |
| 时间依赖测试（今日打卡 / 消息） | 跨日导致测试波动 | 注入日期 / 时钟或使用相对时间与专用测试夹具；单元测试覆盖边界；种子的当日状态可预测 |
| 过度动效导致视觉杂乱 | 降低可读性 | 氛围泡泡不进入交互层；内容区保持清晰；BubbleMachine 每页最多一个；减少动态设置生效 |

## 17. 未决问题

无。所有产品、交互、数据、技术与交付决策已在本规格明确；若用户审阅提出修改，先修订本文档并提交，再进入实施计划与编码。
