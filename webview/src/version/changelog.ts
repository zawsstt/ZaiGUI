// 由 scripts/extract-changelog.mjs 从根 CHANGELOG.md 生成（npm prebuild 自动执行）——请勿手改；
// 修改变更内容请编辑 CHANGELOG.md 后重新构建。

export interface ChangelogSection {
  title: string
  items: string[]
}

/** 一个语言段的正文（intro 引言 + 分节列表） */
export interface ChangelogContent {
  /** 语言段内、首个节之间的引言段（如 0.2.0 首版说明；多行，> 开头为引用行） */
  intro?: string
  sections: ChangelogSection[]
}

/** 一个版本块：中文段在前英文段后（渲染顺序固定，不随 UI 语言） */
export interface ChangelogEntry {
  version: string
  date: string
  zh?: ChangelogContent
  en?: ChangelogContent
}

export const CHANGELOG_DATA: ChangelogEntry[] = [
  {
    "version": "2.2.13",
    "date": "2026-10-16",
    "zh": {
      "sections": [
        {
          "title": "变更（品牌 Logo 换新）",
          "items": [
            "**3D 立体 Z 品牌图标**：全新立体造型——三块分离笔画（上梁/斜笔/下梁），每块白色渐变顶面 + 深灰厚度侧面，斜向光源；下横梁加长至全画布最宽（视觉压住重心）",
            "**全位置同步替换**：ToolWindow/菜单图标、插件 Logo（亮/暗两主题）、欢迎页水印、模型图标 fallback、README 头部品牌图（矢量重绘，全位置无水印、无位图依赖）",
            "欢迎页水印/模型 fallback 由内联矢量组件渲染（ZaiLogo），黑白双主题自动适配；README/Marketplace 图由 Edge headless 从源 SVG 透明渲染生成"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Changed (brand logo refresh)",
          "items": [
            "New 3D embossed \"Z\" brand mark: three separated strokes (top bar / diagonal / bottom bar), each with a white gradient face and dark-gray extruded side under a diagonal light; bottom bar extended to the widest stroke for visual balance",
            "Applied everywhere: tool-window/menu icon, plugin logo (light/dark), welcome watermark, model-icon fallback, README header image — all vector-redrawn (no watermark, no bitmap dependency)",
            "Welcome watermark and model fallback render from the inline ZaiLogo component (adapts to both themes); README/Marketplace PNGs generated from the source SVG via headless Edge"
          ]
        }
      ]
    }
  },
  {
    "version": "2.2.12",
    "date": "2026-10-16",
    "zh": {
      "sections": [
        {
          "title": "新增（手机远控完整 GUI）",
          "items": [
            "**扫码远控整套界面**：手机连同一 WiFi 扫码打开 `/app`，完整运行插件 webview（三栏壳/会话流/工具卡/思考块/子代理/输入区），Kotlin 侧内置 HTTP+SSE 服务替代官方云 relay，随机端口 + 一次性 token",
            "**双端实时同步**：手机与电脑同一会话双向联动——流式输出镜像（sendToJsDirect 补镜像）、远端应答双投递、手机端结构变更（新建/切换/发送）向桌面广播 sessionsChanged 刷新会话列表",
            "**已连接状态可视化**：手机 GUI 桥连上后顶栏手机图标正下方悬浮绿点（心跳入场动画）；点击弹窗切换为「已连接卡片」——连接状态（呼吸点）+ 已连接时长（秒表走表）+ 断开按钮",
            "**桌面二维码弹窗**：portal 到 body 的居中弹窗（修复此前弹窗掉出视口不可见），URL 一键复制",
            "**Ctrl/Cmd+Enter 换行**：输入框支持 Ctrl+Enter 在光标处插入换行（结构化输出），与 Shift+Enter 同行为，IME 合成中不误触"
          ]
        },
        {
          "title": "新增（动态工作流运行卡片·官方样式 1:1 复刻）",
          "items": [
            "**工作流卡片按官方客户端源码逐结构移植**：卡壳/表头/站台行/子代理药丸/产物条与官方 WorkflowRunDigest 同构；表头「工作流运行中」带官方扫光动画（animated-gradient-text）",
            "**站台行**：阶段灯四态词汇表与官方一致——running 橙色心跳（灯鼓到 1.12 倍、光环涨到 8px 淡尽）、done 绿、pending 空环；站宽 168/站距 24 与官方设计画布同值；站头带等宽字体完成分数（如 1/4）",
            "**子代理药丸**：官方瓦片脸（九色环按序取色 + 圆角方块 + 双胶囊眼）、状态标记（转圈/对勾/红叉）与弹入动画",
            "**产物条**：胶囊式产物展示，超出折为 +N",
            "journal 事件解析按引擎真实词汇重写（run-launched/phase-entered/actor-created/node-queued/node-settled）"
          ]
        },
        {
          "title": "修复（手机端适配）",
          "items": [
            "**设置页窄屏**：导航去掉分组标签统一高度（消除上下交错）；模型设置页双栏改单栏（渠道卡片恢复全宽横向阅读，此前被 224px 导航压到 119px 致文字逐字竖排）；使用统计活跃度四格改 2×2 横向网格、页头标题不再换行",
            "**侧栏可点击性**：动作行加常态细边框 + 触控高度加大（手机 40px）；窄屏侧栏改浮层抽屉（修复 232px 侧栏 + 240px 主区 > 手机视口的自动折叠死锁——历史会话此前点不开的根因）",
            "**表单控件 UA 外观重置**：暗色主题下按钮不再渲染为白色块（Chromium buttonface 根因）",
            "**i18n 前缀修正**：remoteView 系列 key 补 app. 前缀（此前弹窗文案一直显示裸 key）",
            "**portal 弹窗样式全局化**：modal 壳样式移入 global.less（修复懒加载 chunk 未加载时弹窗塌成文档流、掉出视口）",
            "**品牌名统一**：工具窗标题/右键菜单文案 ZC GUI → Zai GUI"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Added (Complete phone remote GUI)",
          "items": [
            "Scan the QR on your phone (same Wi-Fi) to open `/app` and run the entire plugin UI — three-column shell, session stream, tool cards, reasoning, subagents, input bar — served by a built-in HTTP+SSE service on the Kotlin side instead of the official cloud relay (random port + one-time token)",
            "Two-way live sync between phone and desktop: streaming mirrored, remote replies double-delivered, remote structure changes broadcast sessionsChanged to refresh the desktop session list",
            "Connected state: green dot floats under the phone icon; the dialog switches to a \"Connected\" card with status, elapsed time and a disconnect button",
            "Desktop QR dialog portaled to body (fixes the dialog rendering off-viewport), copy-URL button",
            "Ctrl/Cmd+Enter inserts a newline in the input box (Shift+Enter equivalent), IME-safe"
          ]
        },
        {
          "title": "Added (Workflow run card · 1:1 official replica)",
          "items": [
            "Card shell/header/station row/agent pills/artifact strip ported structure-by-structure from the official client source; the header verb scans with the official animated-gradient-text",
            "Station lamps use the official four-state vocabulary: running = amber heartbeat, done = green, pending = hollow ring; station width 168 / gap 24 match the official design canvas; stations show monospaced completion fractions",
            "Agent pills use the official tile-face avatar (nine-color ring + rounded tile + capsule eyes) with spin/check/cross status marks and pop-in animation",
            "Artifact pills collapse to +N; journal events parsed with the real engine vocabulary (hyphenated names)"
          ]
        },
        {
          "title": "Fixed (mobile adaptation)",
          "items": [
            "Settings nav drops group labels to unify height; models page switches from two columns to one (channel cards back to full width — previously squeezed to 119px causing per-character vertical text); usage activity becomes a 2×2 grid; page title no longer wraps",
            "Sidebar actions get always-on borders and larger touch targets; narrow viewports use an overlay drawer (fixes the auto-collapse deadlock that made history unreachable on phones)",
            "UA form-control reset so dark-theme buttons are no longer white blocks; app. i18n prefix fix for remoteView keys; modal shell styles moved to global.less; brand renamed to Zai GUI"
          ]
        }
      ]
    }
  },
  {
    "version": "2.2.3",
    "date": "2026-09-30",
    "zh": {
      "sections": [
        {
          "title": "修复（白字白底根因）",
          "items": [
            "**双主题体系分裂**：插件有两套主题变量——Less（data-theme 属性驱动）与官方 token（theme-zai-* class 驱动）。外观注入路径只设 data-theme 不设 class → 真实 IDE 环境两套变量各切各的 = 浅底白字。修复：三处写入点全部同步设置两者 + 亮色 Less 块选择器双轨（任一机制生效）"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Fixed (root cause of white-on-white text)",
          "items": [
            "Dual theme system split: the appearance-injection path set data-theme without the theme-zai-* class, so Less variables (backgrounds) and Tailwind tokens (text) followed different themes on real IDEs. All three writers now set both, and the light Less block accepts either selector"
          ]
        }
      ]
    }
  },
  {
    "version": "2.2.2",
    "date": "2026-09-30",
    "zh": {
      "sections": [
        {
          "title": "变更",
          "items": [
            "全面自测轮：14 个设置分区逐页渲染验证、双主题 WCAG 对比度审计（0 低对比项）、手机视口 375px 无溢出、/app 资源完整性守护测试、套餐余量后端端到端验证"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Changed",
          "items": [
            "Full self-test round: all 14 settings sections render-verified, WCAG contrast audit (0 violations on both themes), 375px viewport clean, /app asset-integrity guard test, quota backend end-to-end verified"
          ]
        }
      ]
    }
  },
  {
    "version": "2.2.1",
    "date": "2026-09-30",
    "zh": {
      "sections": [
        {
          "title": "修复",
          "items": [
            "**手机端空白页**：webview 的 index.html 内资源为绝对路径 /assets/*，手机从 /app 进入时请求无 /app 前缀导致 JS/CSS 全 404——补无前缀路由",
            "**侧栏可读性**：foreground-subtle/subtlest 透明度提档（60%→75%、40%→55%），防御旧 CEF 对 color-mix 半支持导致的低对比",
            "**套餐余量（账号登录态）**：新增凭证解密链——复刻 CLI 的 enc:v1 方案（AES-256-GCM，密钥=sha256(platform:homedir:username) 派生），从 ~/.zcode/v2/credentials.json 解出 coding-plan apiKey 直连 monitor quota/limit（Z.ai 渠道走 api.z.ai）——纯账号登录（无 config.json API Key）用户的使用统计页现在能拉到实时额度"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Fixed",
          "items": [
            "Blank page on phone (absolute /assets/* paths missed the /app prefix — added unprefixed route)",
            "Sidebar readability (subtle/subtlest opacity raised to 75%/55%)",
            "Coding-plan quota for account-login users: replicated the CLI enc:v1 credential cipher (AES-256-GCM) to decrypt the monitor apiKey from credentials.json and query quota/limit directly"
          ]
        }
      ]
    }
  },
  {
    "version": "2.2.0",
    "date": "2026-09-30",
    "zh": {
      "sections": [
        {
          "title": "新增",
          "items": [
            "**手机端完整 GUI**：扫码后手机打开的不再是简化页，而是整套插件界面按手机屏幕自适应缩小——侧栏/会话流/工具卡/思考块/任务清单/子代理/输入区全部原样可用。实现为「webview 静态产物 serve 到局域网 + 桥协议 HTTP 化」：`__ZCODE_CEF_QUERY__` → `/api/bridge`，应答与事件推送 → `/api/bridge-events` SSE → `zcodeBridge.onMessage`；IDE 侧 `pushToWebview` 同步镜像到手机（多端实时一致）。原轻量 H5 保留在 `/?t=` 备用"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Added",
          "items": [
            "**Full GUI on the phone**: scanning now opens the entire plugin UI scaled to the phone — sidebar, conversation stream, tool cards, thinking blocks, todo lists, subagents and composer all fully interactive. Implemented by serving the webview bundle over LAN and bridging the CEF protocol over HTTP/SSE; IDE-side pushes are mirrored to the phone. The lightweight H5 remains at `/?t=`"
          ]
        }
      ]
    }
  },
  {
    "version": "2.1.1",
    "date": "2026-09-30",
    "zh": {
      "sections": [
        {
          "title": "新增",
          "items": [
            "**手机远控交互**：手机端会话页新增输入条——可直接向 ZCode 发送消息/追加指令（Enter 发送、Shift+Enter 换行），桌面侧执行、回复随进度流回显；发送后 500ms 高频拉取加速回显（不等 3 秒常规刷新）。服务端 `/api/send`（resume 冷会话后透传）与 `/api/digest` 端点，鉴权同 token 体系"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Added",
          "items": [
            "**Remote control interaction**: the phone session page now has a composer — send messages or follow-up instructions to ZCode directly from the phone (Enter to send, Shift+Enter for newline); the desktop executes and replies stream back, with 500ms fast-polling after each send for snappy feedback"
          ]
        }
      ]
    }
  },
  {
    "version": "2.1.0",
    "date": "2026-09-30",
    "zh": {
      "sections": [
        {
          "title": "新增",
          "items": [
            "**手机远控查看**（官方 Remote Control 的局域网直连替代）：官方扫码远控依赖 z.ai 云端中继（未开源，不可移植），本版以本地 HTTP+SSE 等效替代——顶栏手机图标出二维码，手机连同一 Wi-Fi 扫码/输 URL 即可实时查看任务列表与会话进度流（3 秒刷新，只读）。随机端口 + 一次性 token 鉴权，可随时停止服务"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Added",
          "items": [
            "**Remote view on phone** (LAN-direct replacement for the official cloud-relay Remote Control): a phone icon in the header shows a QR code; scanning or opening the URL from a phone on the same Wi-Fi streams the task list and live conversation progress (3s refresh, read-only). Random port with one-time token auth; service can be stopped at any time"
          ]
        }
      ]
    }
  },
  {
    "version": "2.0.6",
    "date": "2026-09-26",
    "zh": {
      "sections": [
        {
          "title": "新增（官方形态补全）",
          "items": [
            "**模型用量环形图**（应用用量 tab 第四张图）：官方 AppUsageModelUsagePieChart 同构——donut（内径 56%/外径 86%/段间 2°）+ 中心总量 + 右侧图例（色块/模型名/占比/tokens）；top6 之外合并「其他」，SVG 自绘零 recharts 依赖",
            "**模型设置双栏页**：官方 SectionLayout/Navigation 形态——左栏供应商导航（「智谱」/「自定义供应商」分组、状态点绿/黄、选中态、底部添加供应商）+ 右栏既有管理内容；点选供应商过滤右栏，「全部」恢复平铺"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Added (official shape completion)",
          "items": [
            "Model usage donut chart (fourth card on the App usage tab): official geometry donut with center total and legend list, top-6 models plus \"Other\", hand-drawn SVG",
            "Models settings dual-pane: official navigation sidebar (Z.ai / Custom provider groups with status dots and selection) filtering the existing management pane, \"All\" restores the flat list"
          ]
        }
      ]
    }
  },
  {
    "version": "2.0.5",
    "date": "2026-09-26",
    "zh": {
      "sections": [
        {
          "title": "重构（移除 cc-gui 遗产 · 官方底部形态）",
          "items": [
            "**拆除底部任务/子代理统计条**（cc-gui 遗产）：官方客户端底部无常驻状态条——任务进度在消息流待办卡、子代理在消息流工具卡、文件改动在变更摘要卡（均已有）；终端入口移至顶栏（联动 IDE 原生终端，对应官方底部终端面板）",
            "**模型触发器换官方 PackageIcon**：官方模型菜单触发器没有用量环（旧 ◎ 环系截图目测误植，已移除）",
            "**上下文用量环官方几何**：r=10/描边 4/圆端帽/单色双透明度（0.25 底环 + 0.7 进度环，currentColor），悬停面板保留构成明细与套餐额度"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Restyle (cc-gui legacy removed · official bottom shape)",
          "items": [
            "Removed the bottom task/subagent stats strip (cc-gui legacy) — the official client has no persistent bottom bar; task progress, subagents and file changes live in message-stream tool cards; terminal entry moved to the header",
            "Model trigger switched to the official PackageIcon (the old ring was a screenshot misread)",
            "Context ring rebuilt with official geometry (r=10 / stroke 4 / round cap / single-color dual opacity); hover panel keeps breakdown and plan quota"
          ]
        }
      ]
    }
  },
  {
    "version": "2.0.4",
    "date": "2026-09-26",
    "zh": {
      "sections": [
        {
          "title": "重构（使用统计页对齐官方双 tab）",
          "items": [
            "**页头双 tab**（官方 SettingsUsageProviderTabs）：「应用用量 / 个人套餐」SegmentPill 切换——应用用量=活跃度五格+Token 活动热力图+用量趋势；个人套餐=剩余额度卡+凭证提示",
            "热力图移除「较少→较多」图例（官方当前源码已不渲染，词条在但无组件引用）"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Restyle (usage stats aligned to official two-tab layout)",
          "items": [
            "Header tabs \"App usage / Personal plan\" (official SegmentPill style) — app usage hosts activity strip, Token heatmap and trends; personal plan hosts quota cards and credential hint",
            "Heatmap legend removed (no longer rendered in official source)"
          ]
        }
      ]
    }
  },
  {
    "version": "2.0.3",
    "date": "2026-09-26",
    "zh": {
      "sections": [
        {
          "title": "重构（官方源码级逐页对齐·第二批）",
          "items": [
            "**侧栏官方结构**：顶部动作区四行（新建任务/搜索/自动化/插件市场，官方 h-8 行形态）；任务工具条胶囊切换（分组/时间线，官方 rounded-full bg-surface 形态）+ 右侧新建分组/归档图标；footer 对齐官方（账号钮 + 齿轮）",
            "**设置页官方三组导航**：基础设置/Agent 能力/数据与统计（另设「插件扩展」组并明示非官方），图标对齐官方 lucide（Settings2/Package/Globe2/Brain/Bot/Blocks/Cable/WandSparkles/AlarmClock/Anchor/BarChart3），自动化带官方 sky-500 Beta 徽章；分区更名（模型设置/MCP 服务器/钩子）",
            "**空态问候官方化**：六档时段问候（官方源码词条原文）+ 静态文本（移除自创打字机动效）+ 字号 clamp(20px,4vw,30px)，每分钟自动跨档刷新",
            "侧栏「自动化/插件市场」动作行直达设置对应分区"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Restyle (official source-level page alignment, batch 2)",
          "items": [
            "**Sidebar official structure**: four top action rows (New task/Search/Automations/Plugins); task toolbar pill toggle (Grouped/Timeline) with new-group & archive icons; official footer with account button and gear",
            "**Settings official 3-group navigation** (Basics / Agent capabilities / Data & stats, plus an explicitly-marked plugin-extras group), official lucide icons, sky-500 Beta badge on Automations; sections renamed (Models / MCP Servers / Hooks)",
            "**Empty-state greeting**: six time-of-day greetings from official copy, static text (typewriter removed), clamp(20px,4vw,30px) sizing with per-minute bucket refresh",
            "Sidebar Automations/Plugins rows deep-link into their settings sections"
          ]
        }
      ]
    }
  },
  {
    "version": "2.0.2",
    "date": "2026-09-26",
    "zh": {
      "sections": [
        {
          "title": "修复（像素级对齐·第一批）",
          "items": [
            "**发送钮改官方 brand 底色**（zai 主题黑白反转：暗色白底黑箭头，替代错误的橙色）；模式图标换官方同款 lucide（手/盾/计划/警盾），文案对齐「变更前确认/完全访问」；思考档触发器换官方脑图标",
            "**官方五界面规格书**落盘（docs/official-spec-five-surfaces.md，类名/词条/图标级蓝图）；全设置分区规格书落盘（docs/official-spec-settings-all.md，16 区）"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Fixed (pixel-alignment batch 1)",
          "items": [
            "Send button switched to official brand colors (inverted in zai dark theme); mode icons/copy aligned to official; thought-level trigger switched to the official brain icon",
            "Official spec blueprints saved to docs (five surfaces + all settings sections)"
          ]
        }
      ]
    }
  },
  {
    "version": "2.0.1",
    "date": "2026-09-26",
    "zh": {
      "sections": [
        {
          "title": "修复（2.0.0 真机反馈）",
          "items": [
            "**侧栏可正常保持展开**：修复自动折叠观察器挂在中列导致的\"打开即被折叠\"自我打架（窄窗口下侧栏无法保持展开）；改为观察壳宽，且中列下限适配插件工具窗（240px）",
            "**设置入口回归顶栏**：顶栏右侧恢复设置齿轮（侧栏底部入口保留），侧栏折叠时也能直达设置；设置覆盖层 14 个分区与内容页渲染验证通过",
            "**侧栏行图标统一 lucide**：行内归档/分叉/目标徽标由 codicon 字体图标换为 lucide SVG（与壳层同一体系，消除字号缩放下两套图标的基线错位）；行高对齐官方 32px",
            "开发模式构建修复：vite 配置内联空 postcss，截断对上级目录 tailwind v3 配置的向上搜索（dev 下 tokens.css 500）"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Fixed (2.0.0 field feedback)",
          "items": [
            "**Sidebar stays open**: fixed the auto-collapse observer watching the content column, which re-collapsed the sidebar right after the user opened it (narrow tool windows could never keep it open); now observes the shell width with a plugin-adapted 240px content floor",
            "**Settings entry back in the top bar**: gear restored to the header right side (sidebar footer entry kept), reachable even with the sidebar collapsed; settings overlay with all 14 sections verified",
            "**Sidebar row icons unified to lucide**: archive/fork/goal badges switched from codicon font icons to lucide SVG (same family as the shell; removes the baseline drift of two icon systems under font scaling); row height aligned to the official 32px",
            "Dev-mode build fix: inline empty postcss in vite configs to stop the upward search into the parent tailwind v3 config (tokens.css was 500 in dev)"
          ]
        }
      ]
    }
  },
  {
    "version": "2.0.0",
    "date": "2026-09-26",
    "zh": {
      "sections": [
        {
          "title": "重构（官方客户端形态复刻）",
          "items": [
            "**三栏布局壳**：界面重构为官方客户端形态——左侧任务栏（可拖拽调宽/折叠）+ 中列会话区 + 右侧面板；历史页并入侧栏，设置改为覆盖层",
            "**官方设计底座**：接入官方开源 UI 的 Tailwind v4 设计 token（zai 双主题），主题色阶按官方源码真值重校（中性灰阶 #161616/#202020/#2b2b2b）"
          ]
        },
        {
          "title": "新增",
          "items": [
            "侧栏任务列表：分组（7 色）/置顶/时间线三视图，右键支持置顶、跳转标签页、新标签页打开、移入分组",
            "用户消息悬停操作条新增「从此处分支」",
            "底部状态条新增「打开终端」（联动 IDE 原生终端）；状态条移至输入区下方（官方纵向序）",
            "右侧面板：工作流 / 后台任务双 tab（原浮层迁入，可切换可关闭）",
            "设置页左侧改为官方命名文本导航，分区命名与排序对齐官方（常规/模型/浏览器/子智能体/技能/MCP/Hooks/插件/自动化…）",
            "文件编辑组卡标题改官方变更摘要句式（「已更改 N 个文件 +X −Y」）",
            "动态工作流灰度门：连接就绪后自动开启（/workflow 与 CreateWorkflow 工具面可用）"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Restyle (official client replica)",
          "items": [
            "**Three-column shell**: layout rebuilt to match the official client — left task sidebar (resizable/collapsible) + center conversation + right pane; history folded into the sidebar, settings becomes an overlay",
            "**Official design tokens**: Tailwind v4 tokens from the official open-source UI (zai light/dark); palette re-calibrated to source-of-truth neutrals (#161616/#202020/#2b2b2b)"
          ]
        },
        {
          "title": "Added",
          "items": [
            "Sidebar task list: grouped (7 colors) / pinned / timeline views; context menu supports pin, reveal-in-tab, open-in-new-tab, move-to-group",
            "\"Fork from here\" action on user message hover bar",
            "\"Open terminal\" in the bottom status strip (activates the IDE native terminal); status strip moved below the composer (official vertical order)",
            "Right pane: Workflows / Background tasks tabs (migrated from floating overlays; switchable and closable)",
            "Settings adopts the official named-text navigation with official section naming and ordering",
            "File-edit group card title switched to the official change-summary phrasing",
            "Dynamic workflow gate now auto-enabled on connect (/workflow and CreateWorkflow tool surface available)"
          ]
        }
      ]
    }
  },
  {
    "version": "1.0.0",
    "date": "2026-09-24",
    "zh": {
      "sections": [
        {
          "title": "新增",
          "items": [
            "**独立版本线**：ZaiGUI 脱离上游 0.x 版本号，自此起独立演进（1.0.0 为首个对外发布版）",
            "界面样式对齐 ZCode 官方客户端视觉（主题 token 级对齐）",
            "品牌图标全链替换为 ZaiGUI 新 logo（欢迎页/设置页/市场图标）",
            "其余能力同 0.4.0 内部里程碑（官方开源能力融合全家：插件市场/hooks/后台任务/off-peak/动态工作流/权限增强/高级配置）"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Added",
          "items": [
            "**Independent version line**: ZaiGUI branches off the upstream 0.x numbering; 1.0.0 is the first public release",
            "UI restyled to match the official ZCode client visual language (theme-token level)",
            "New ZaiGUI logo applied across welcome page, settings and the marketplace icon",
            "Capabilities identical to internal milestone 0.4.0 (full official-opensource fusion: marketplace / hooks / background tasks / off-peak / dynamic workflows / permission scopes / advanced config)"
          ]
        }
      ]
    }
  },
  {
    "version": "0.4.0",
    "date": "2026-09-24",
    "zh": {
      "sections": [
        {
          "title": "新增（官方开源能力融合）",
          "items": [
            "**插件市场面板**：浏览、安装、更新、启停 ZCode CLI 插件，与 MCP 面板同款体验。",
            "**hooks 管理与信任审核**：设置页按 7 类事件管理 hooks；工作区首次使用需人工审核授信（fail-closed，绝不默认放行），hook 运行过程在会话内可视化。",
            "**后台任务统一面板**：后台 bash、工作流运行、子代理、监控任务一族聚合展示，可统一取消。",
            "**off-peak 闲时队列宿主化**：承接 CLI 的闲时任务反向请求，队列创建与执行状态可视。",
            "**动态工作流（DWF）**：运行时间线（可分页回看、可恢复中断的 run）；保存的工作流支持查看（脚本 + Mermaid 图）、改描述、删除、移入项目；创建与修订工作流走专门审批视图（脚本预览，不提供「总是允许」记忆），运行中提问转人工处理。",
            "**权限应答增强**：放行范围细分一次 / 本会话 / 本项目三档，拒绝可附理由，对齐官方应答语义。",
            "**高级设置页**：20 项官方配置键（权限、并发、功能开关等）白名单读写。",
            "**agents 设置官方语义对齐**：用户 / 项目双 scope、保留名校验、项目级剥权说明、全字段编辑，禁用与模型覆盖状态与官方 GUI 双向兼容。",
            "**协议面对拍官方开源真源**：与官方开源协议面 105 个方法全量对拍，勘误旧逆向文档；补齐 `session/events` 断线补发，长会话断线重连不再丢事件。"
          ]
        },
        {
          "title": "变更",
          "items": [
            "**品牌独立为 ZaiGUI**：基于 zcgui（csuftt，MIT）的私人增强版，以独立插件身份上架 Marketplace，插件 id 更换为 `com.zaigui.ideaplugin`，可与原插件并存安装（升级前请先卸载旧版 ZC GUI，避免双插件同时驱动会话）。"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Added (official open-source capability fusion)",
          "items": [
            "**Plugin marketplace panel**: browse, install, update, and toggle ZCode CLI plugins, in the same style as the MCP panel.",
            "**Hooks management & trust review**: manage hooks by 7 event groups in settings; first use in a workspace requires manual trust review (fail-closed, never auto-allowed), and hook runs are visualized in the session.",
            "**Unified background-task panel**: background bash, workflow runs, subagents, and monitor tasks aggregated into one panel with unified cancel.",
            "**Hosted off-peak queue**: hosts the CLI's off-peak reverse requests; queue creation and execution status are visible.",
            "**Dynamic workflows (DWF)**: run timeline with paged history and resumable runs; saved workflows can be viewed (script + Mermaid diagram), re-described, deleted, or moved into the project; creating/amending workflows goes through a dedicated approval view (script preview, no \"always allow\" memory), and in-run questions escalate to the user.",
            "**Enhanced permission responses**: the allow scope is refined into once / session / project, with an optional deny reason, aligned with the official response semantics.",
            "**Advanced settings page**: whitelisted read/write of 20 official config keys (permissions, concurrency, feature flags, etc.).",
            "**Agents settings aligned with official semantics**: user/project dual scope, reserved-name validation, project-scope permission stripping notes, full-field editing, and two-way compatibility of disable/model-override state with the official GUI.",
            "**Protocol face cross-checked against the official open-source source of truth**: all 105 protocol methods cross-checked (with corrections to the old reverse-engineered docs), plus `session/events` replay after disconnects so long sessions no longer lose events on reconnect."
          ]
        },
        {
          "title": "Changed",
          "items": [
            "**Rebranded as an independent plugin, ZaiGUI**: a personal enhanced edition based on zcgui (csuftt, MIT), published on the Marketplace under a new plugin id `com.zaigui.ideaplugin`; it can coexist with the original plugin (uninstall the old ZC GUI before upgrading to avoid both plugins driving sessions at the same time)."
          ]
        }
      ]
    }
  },
  {
    "version": "0.3.7",
    "date": "2026-09-19",
    "zh": {
      "sections": [
        {
          "title": "适配",
          "items": [
            "**适配 ZCode 3.14.0 客户端**：修复新版 CLI 推送数组格式通知导致接收线程崩溃、会话全线超时的问题。"
          ]
        },
        {
          "title": "新增",
          "items": [
            "**计划与权限审批面板重做**（issue #17）：审批弹窗改为停靠输入框底部，与询问弹窗同形态；计划审批不再超时自动拒绝，会一直等待处理，并展示计划摘要。",
            "**子代理通知卡改弹窗阅读**：通知卡只保留摘要行，点击整行在阅读弹窗中查看成果全文，长文不再原地展开刷屏。",
            "**SendMessage 消息卡友好渲染**：子代理间通信消息以独立卡片展示。"
          ]
        },
        {
          "title": "修复",
          "items": [
            "会话标题生成后不实时更新、或稍后被顶回初始标题的问题：修复订阅建立首帧标题事件被多标签隔离门禁拦截的竞态，并增加列表快照防回退守卫与回合结束后的延迟重拉兜底。",
            "Linux 下客户端更新后「ZCode CLI 未找到」（issue #19）：探测路径覆盖新版客户端运行时布局；模型列表/刷新尊重手动配置的 CLI 路径；CLI 缺少内置渠道配置文件时启动前自动补齐；无法自动补齐时报错直接给出原因与修复方法，不再需要翻日志找第一现场。"
          ]
        },
        {
          "title": "Compatibility",
          "items": [
            "**ZCode 3.14.0 client compatibility**: fixed array-format notification frames from the new CLI crashing the reader thread and taking down all sessions."
          ]
        },
        {
          "title": "Added",
          "items": [
            "**Redesigned plan & permission approval panels** (issue #17): approval dialogs now dock above the input box, matching the ask-dialog style; plan approval no longer auto-declines on timeout — it waits indefinitely and shows a plan summary.",
            "**Subagent notification cards open in a preview dialog**: cards keep only the summary row; click to read the full result in a markdown preview dialog instead of expanding in place.",
            "**Friendly rendering for SendMessage cards**: inter-agent messages now render as dedicated cards."
          ]
        },
        {
          "title": "Fixed",
          "items": [
            "Fixed session titles not updating in real time after generation, or being reverted to the initial title shortly after: fixed a race where the first title frame was blocked by the multi-tab isolation gate, and added a list-snapshot anti-rollback guard plus delayed refreshes after each turn as a fallback.",
            "Fixed \"ZCode CLI not found\" after client updates on Linux (issue #19): detection now covers the new client runtime layout; the model list/refresh respects the manually configured CLI path; a missing built-in provider config is auto-seeded before launch, and when no source is available the error explains the cause and the fix instead of pointing at logs."
          ]
        }
      ]
    }
  },
  {
    "version": "0.3.6",
    "date": "2026-09-18",
    "zh": {
      "sections": [
        {
          "title": "适配",
          "items": [
            "**适配新版 ZCode 客户端**：兼容新版 CLI（v2 协议代），新旧客户端自动判代，会话、编辑、模型切换全功能平滑过渡。",
            "**模型渠道全面改为自定义渠道**：升级后插件自动把原有内置渠道迁移为自定义渠道（模型能力随迁，无需手动配置）；设置页「模型管理」支持渠道的新增、编辑、删除。"
          ]
        },
        {
          "title": "新增",
          "items": [
            "**定时任务**：AI 可直接创建与管理定时任务，任务执行卡片友好展示。",
            "**上下文增强**（issue #13/#14）：回复支持复制 Markdown；控制台日志一键送入输入框；@ 引入文件支持文件夹、补全内联化。",
            "**记忆搜索**：设置页记忆支持全文搜索，打开时与编辑器查找联动。",
            "**图片预览**：大图支持滚轮缩放与拖拽平移；额度卡改为单行紧凑布局。"
          ]
        },
        {
          "title": "修复",
          "items": [
            "底部文件统计归零与右键菜单缺失（issue #15）。",
            "设置页自动记忆读取不到，并新增记忆目录排查入口。",
            "自动记忆条目摘要失效、冗余路径行，改为跟随 MEMORY 索引标题与顺序。",
            "子会话首批内容偶发丢失（快照/首条内容被静默丢弃）。",
            "「发送选中代码」无选区时右键菜单仍显示、点击无反馈。"
          ]
        },
        {
          "title": "Compatibility",
          "items": [
            "**New ZCode client support**: compatible with the new CLI generation (v2 protocol), auto-detecting old/new clients so sessions, message editing and model switching all keep working across versions.",
            "**Model channels moved to custom providers**: after upgrading, the plugin automatically migrates existing built-in channels to custom ones (model capabilities carried over, no manual setup); channels can now be added, edited and deleted in Settings → Model Management."
          ]
        },
        {
          "title": "Added",
          "items": [
            "**Scheduled tasks**: the AI can create and manage scheduled tasks directly, with friendly task cards.",
            "**Context enhancements** (issue #13/#14): copy replies as Markdown; send console logs to the input box with one click; @ file references support folders with inline completion.",
            "**Memory search**: full-text search over memories in settings, linked with the editor's find when opened.",
            "**Image preview**: zoom with the mouse wheel and drag to pan; quota card compacted to a single row."
          ]
        },
        {
          "title": "Fixed",
          "items": [
            "File stats showing zero and missing editor context menu (issue #15).",
            "Auto-memory entries not loading in settings, plus a new memory-directory troubleshooting entry.",
            "Auto-memory entry summaries broken and redundant path lines; now follows the MEMORY index titles and order.",
            "First batch of a sub-session occasionally lost (snapshot / first content silently dropped).",
            "\"Send selected code\" showed the context menu item with no selection and did nothing on click."
          ]
        }
      ]
    }
  },
  {
    "version": "0.3.5",
    "date": "2026-09-15",
    "zh": {
      "sections": [
        {
          "title": "新增",
          "items": [
            "**会话引用**：输入框输入 `#` 可引用历史会话（同时支持斜杠命令与技能补全），引用以 chip 形式嵌入消息发送，AI 可直接读取被引用会话的内容继续工作。",
            "**编辑消息全面升级**：AI 回复生成中也能编辑已发送的消息（自动停止当前回合后重新生成）；带图消息支持编辑重发、图片自动回填；编辑交互与弹窗统一。",
            "**多图消息预览**：用户消息带多张图片时，点开大图可左右切换查看。",
            "**网络代理支持**（issue #12）：设置 → 基础设置 → 环境 新增「网络代理」——代理地址、不走代理的地址（可选）、CA 证书路径（可选）三项，保存后一键重启生效。插件与 ZCode 客户端共用同一份代理配置，模型请求与额度查询全部走代理。",
            "**模型切换卡显示供应商**：切换模型的提示卡显示供应商名，多渠道时一眼可辨。"
          ]
        },
        {
          "title": "修复",
          "items": [
            "**模型选择按会话隔离**（issue #9）：每个会话独立记忆自己的模型，切换模型不再影响其他会话；排队消息按切换后的模型发送；修复冷启动切模型误报 -32603、切换中乐观转圈丢卡等问题。",
            "**升级后启动报错循环**（issue #11）：修复 0.3.4 在部分环境启动即报错并循环重试的问题——环境未就绪时给人话指引而非崩溃循环，冷启动增加就绪探测。",
            "**思考块与工具组卡内部滚动**：AI 回复生成中，向上滚动查看思考块/工具卡的历史内容不再被自动置底拉回。",
            "**取消引导假成功致消息重复发送**：AI 回复生成中点「取消引导」，消息看似已撤回、实际仍会注入当前回合（删除排队消息同理）；现在撤销以服务端确认为准，注入完成后取消会明确提示，不再出现同一句话发两条。",
            "**其他**：消息气泡内文件 chip 尾部多出一个路径字符；大会话冷启动恢复更顺（打开历史会话不再长时间无响应）；模型请求 UA 版本号对齐官方客户端。"
          ]
        },
        {
          "title": "Added",
          "items": [
            "**Session references**: type `#` in the input box to reference a previous session (slash commands and skills are also completed), sent as chips embedded in the message so the AI can directly read the referenced session's content.",
            "**Message editing overhaul**: edit a sent message even while the AI is still replying (the current turn is stopped and regenerated automatically); messages with images can be edited and re-sent with the images kept; unified editing entry and dialog.",
            "**Multi-image preview**: when a user message carries multiple images, open one and swipe left/right to browse.",
            "**Network proxy support** (issue #12): a new \"Network Proxy\" section under Settings → Basic → Environment — proxy URL, no-proxy list (optional) and CA certificate path (optional), with one-click restart to apply. The plugin shares the same proxy config with the ZCode desktop client; both model requests and quota queries go through the proxy.",
            "**Provider name on model-switch card**: the model switch card now shows the provider name, easy to tell channels apart."
          ]
        },
        {
          "title": "Fixed",
          "items": [
            "**Model selection isolated per session** (issue #9): each session remembers its own model, switching no longer affects other sessions; queued messages are sent with the switched model; fixed false \"-32603\" on model switch during cold start and cards lost while switching.",
            "**Startup error loop after upgrade** (issue #11): fixed 0.3.4 failing right at startup and retrying in a loop on some setups — a human-readable hint is shown instead of a crash loop, with a readiness probe on cold start.",
            "**Inner scrolling of reasoning blocks and tool group cards**: scrolling up inside them while streaming is no longer dragged back to the bottom.",
            "**False-success on steer cancel caused duplicated messages**: cancelling a steer message while the AI is replying looked successful while the message still got injected into the turn (same for deleting a queued message); the cancel result now follows the server's confirmation, a clear notice is shown when injection has already happened, and the same text is no longer sent twice.",
            "**Miscellaneous**: file chips in message bubbles no longer keep a trailing path character; cold start of large sessions recovers more smoothly (opening history no longer hangs); model request UA version aligned with the official client."
          ]
        }
      ]
    }
  },
  {
    "version": "0.3.4",
    "date": "2026-09-09",
    "zh": {
      "sections": [
        {
          "title": "新增",
          "items": [
            "**历史会话归档与自动归档**：历史视图新增「已归档」页签——不常用的会话可手动归档收起、随时还原，已归档会话也可删除；开启自动归档后，超过保留天数的已完成会话自动移入归档（开关与保留天数和 ZCode 客户端共享），每次自动归档有记录可查。",
            "**排队消息支持图片**：AI 生成中发送的带图消息正常排队（卡片显示图片徽标），编辑回填不再丢图。",
            "**询问用户弹窗升级**：弹窗停靠面板底部、可折叠最小化，不再遮挡对话；默认一直等待回答（不再 5 分钟超时强制继续），也可在设置中开启「提问自动继续」恢复超时自动继续；回合结束后提问工具卡可回看——点开即见当时的问题与你的回答（多问题翻页展示）。",
            "**任务执行中也可分叉**：会话分叉不再要求等待回合结束，AI 执行任务时可随时从历史回复分叉出新会话。",
            "**状态栏可折叠**：输入框底部状态栏（模型/上下文/额度）可从工具条收起，折叠状态重启后保持。",
            "**内置渠道自定义 API Key**（issue #8）：团队套餐用户可在设置「模型管理」为内置渠道手动指定 API Key（插件自有配置 ~/.zcgui/config.json，渠道地址与模型清单仍自动跟随客户端）；模型卡片显示当前实际计费的 Key（脱敏展示、可点眼睛查看全部）及来源（自定义 / ZCode 配置 / OAuth），套餐用量页的查询凭证同步显示；客户端选中团队套餐但未配置 Key 时，输入框与卡片给出计费提醒，一键直达配置；清空自定义 Key 即恢复客户端原有计费方式。"
          ]
        },
        {
          "title": "修复",
          "items": [
            "**团队套餐误显示为个人套餐**（issue #8）：团队套餐用户在模型选择器与设置页的套餐徽章此前错误兜底显示「个人套餐」，现已正确识别为「团队套餐」。",
            "**模型设置栏信息显示不全**：渠道卡片信息过长被截断，现改为头部两行制并允许徽章换行。",
            "**IDE 2026.1 兼容性**：消除插件验证器自 2026.1 起报告的 ReadAction 弃用警告。",
            "**远程开发兼容**（issue #6）：Gateway/WSL 远程开发下不再误报「浏览器调试通道不可用」，浏览器控制卡明示远程环境下浏览器工具不可用。"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Added",
          "items": [
            "**History archive & auto-archive**: The history view gains an \"Archived\" tab — archive sessions you rarely use and restore them anytime, or delete archived ones for good. With auto-archive enabled, completed sessions older than the retention window move to the archive automatically (the switch and days are shared with the ZCode client), and every sweep is logged.",
            "**Images in queued messages**: Messages with images sent while the AI is generating now queue properly (the card shows an image badge), and editing no longer loses the attachments.",
            "**Ask-user dialog overhaul**: The dialog docks at the bottom of the panel and can be minimized so it no longer covers the conversation. It now waits for your answer indefinitely by default (no more 5-minute forced timeout); opt into \"auto-continue\" in settings to restore the timeout. After the turn ends, the question tool card becomes a reviewable record — click it to see the questions and your answers, paginated.",
            "**Fork while a task is running**: Session forking no longer requires the turn to finish — fork from any earlier reply even while the AI is working.",
            "**Collapsible status bar**: The status bar below the input box (model / context / quota) can be collapsed from the toolbar; the state survives restarts.",
            "**Custom API Key for built-in providers** (issue #8): Team-plan users can now assign a custom API Key to a built-in provider in Settings → Model Management (stored in the plugin's own ~/.zcgui/config.json; the endpoint and model list still follow the client config). The provider card shows the key actually used for billing — masked by default, reveal via the eye icon — along with its source (custom / ZCode config / OAuth), and the usage page shows the same for its query credential. When a team plan is selected but no team key is configured, the input box and the card warn that requests are billed to the personal key, with a one-click shortcut to configure it. Clearing the custom key restores the client's original billing."
          ]
        },
        {
          "title": "Fixed",
          "items": [
            "**Team plans shown as personal plan** (issue #8): For team-plan users the plan badge in the model selector and settings wrongly fell back to \"Personal plan\"; it is now recognized as \"Team plan\".",
            "**Model settings cards truncated**: Channel cards clipped long info; the header is now two-line and badges can wrap.",
            "**IDE 2026.1 compatibility**: Resolved ReadAction deprecation warnings reported by the plugin verifier since 2026.1.",
            "**Remote development compatibility** (issue #6): No more false \"browser debug channel unavailable\" banner under Gateway/WSL remote development; the browser control card now makes clear that browser tools are unavailable in remote sessions."
          ]
        }
      ]
    }
  },
  {
    "version": "0.3.3",
    "date": "2026-09-07",
    "zh": {
      "sections": [
        {
          "title": "新增",
          "items": [
            "**会话分叉**：在任意 AI 回复上选择分叉，即可从该轮派生一个平行会话——新会话携带从开头到该轮（含）的完整上下文，之后的内容不带入，可独立继续对话；历史列表以分支徽标标识，重启后仍在。",
            "**引导式插队（steer）**：AI 生成中可把排队消息「引导」进当前回合——不打断生成，AI 在回合中途收到指令并调整方向；被引导的消息带 ⚡ 徽标，会话重开后保留。",
            "**AI 重新生成会话标题**：顶部标题旁新增刷新入口，确认后 AI 根据最近对话内容重新起标题（聊偏了可随时纠正）；标题服务端落库，重启后保持。",
            "**任务列表友好渲染**：任务清单多次更新时，工具卡增量标注变化——进度徽标、新增项与状态迁移标签、已移除区，多轮任务推进一目了然。",
            "**锚点导航压缩标识**：压缩过的会话在锚点轨道以橙色徽章标出压缩点（悬停预览、点击跳转），锚点历史弹窗按消息顺序混排压缩条目；滚动贴底时最后一个锚点点亮，点击跳转后高亮不被滚动抢走。",
            "**定时任务支持 /goal**：定时任务内容为 /goal 命令时到点正常触发目标模式（此前命令会被当普通消息发出而无效）。"
          ]
        },
        {
          "title": "修复",
          "items": [
            "**@ 文件补全搜不到深层文件**：文件补全此前会漏掉嵌套较深（如五层以上）或非常见扩展名的文件，现改为遍历全项目（上限 200 条）。",
            "**启动后切模型误报「槽位已满」**：IDE 启动后会话尚未激活时切换模型，可能误报「驻留槽位已满，请重启 IDE」；现已自动恢复会话并重试，仍失败时提示重开会话再切，不再误导。"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Added",
          "items": [
            "**Session forking**: Pick \"Fork\" on any AI reply to derive a parallel session from that turn — the new session carries the full context from the beginning up to and including that turn, drops everything after it, and can continue on its own. Forked sessions show a branch badge in the history list and survive restarts.",
            "**Steer (guide a queued message in)**: While the AI is generating, a queued message can be \"steered\" into the current turn — generation is not interrupted; the AI receives the instruction mid-turn and adjusts course. Steered messages carry a ⚡ badge that survives reopening the session.",
            "**AI-regenerated session titles**: A refresh entry next to the title regenerates it from recent conversation after confirmation — handy when the topic has drifted. Titles are stored server-side and persist across restarts.",
            "**Friendly task-list rendering**: When the task list is updated multiple times, the tool card annotates each change — a progress badge, added items and status-change tags, and a removed section — so multi-round progress is clear at a glance.",
            "**Compaction markers in anchor navigation**: Compacted sessions show an orange badge at each compaction point on the anchor track (hover to preview, click to jump), and the anchor history popover lists compaction entries in message order. Scrolling to the bottom now lights up the last anchor, and the highlight is not stolen by scrolling right after a jump.",
            "**Scheduled tasks support /goal**: A scheduled task whose prompt is a /goal command now triggers goal mode on time (previously the command was sent as a plain message and did nothing)."
          ]
        },
        {
          "title": "Fixed",
          "items": [
            "**@ file completion missed deeply nested files**: File completion used to miss deeply nested (5+ levels) or uncommon-extension files; it now walks the whole project (capped at 200 entries).",
            "**False \"slots full\" when switching models right after startup**: Switching models before the session is fully activated at IDE startup could falsely report \"resident slots full, please restart the IDE\". The plugin now resumes the session and retries automatically; if it still fails, the message guides you to reopen the session instead of misleading you."
          ]
        }
      ]
    }
  },
  {
    "version": "0.3.2",
    "date": "2026-09-04",
    "zh": {
      "sections": [
        {
          "title": "新增",
          "items": [
            "**目标模式（/goal）**：输入 `/goal` 设定长目标，AI 自动分轮推进、逐轮校验进度，无需逐步催促；目标卡实时展示当前轮次、校验结论与累计耗时，支持中途停止。多轮流式断连、校验卡滞后等伴随问题已一并修复。",
            "**会话编辑历史**：最后一轮用户消息支持编辑重发——在消息操作中选择编辑，修改后自动回退到该轮并重新生成；用户消息同时新增复制按钮。",
            "**内置命令专属图标**：斜杠命令下拉中的 init、compact 等内置命令显示专属图标，与自定义命令直观区分。"
          ]
        },
        {
          "title": "修复",
          "items": [
            "**加载历史会话失败（Session is not active）**：新版 CLI 会话驻留池上限 16 个，且已打开的会话持续占用不自动释放，占满后打开更多会话必然失败。插件现会在接近上限时提前提醒；失败时错误条给出「重启 IDE 释放槽位」的明确指引，并不再触发 IDE 红色错误弹窗。",
            "**子代理弹窗运行中刷新致实时流中断**：子代理执行过程中点击刷新会导致实时流停更，已修复。",
            "**子代理弹窗切换与标记细节**：执行记录与最终报告改为互斥切换、阅读类预览叠加显示（Esc 逐层关闭）；模型切换的时间线标记在部分场景缺失或错位的问题一并修正。",
            "**模型切换分隔卡**：切换模型后分隔卡被后续消息重拉顶掉、连续多次切换未折叠、置顶注册卡残留、超长模型名顶宽、切换过程无反馈等问题修复。"
          ]
        },
        {
          "title": "变更",
          "items": [
            "**插件显示名更新**：更名 ZC GUI (AI Chat for ZCode)，随本版在 IDE 插件列表与 Marketplace 生效。",
            "**输入框下拉按钮视觉统一**：底部模型 / 思考级别 / 子智能体三个下拉按钮的图标与文字视觉档位统一。",
            "**锚点轨道历史入口改版**：历史入口节点改为立体图层图标，更醒目易识别。"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Added",
          "items": [
            "**Goal mode (/goal)**: Set a long-term goal with `/goal` and the AI works through it round by round with automatic verification — no need to prompt each step. A goal card shows the current round, verification results and elapsed time in real time, and can be stopped midway. Related multi-round streaming and lagging verification-card issues are fixed in the same release.",
            "**Edit conversation history**: The last user message can now be edited and resent — pick \"Edit\" from the message menu, adjust the text, and the conversation rewinds to that turn and regenerates. A copy button is also added to user messages.",
            "**Dedicated icons for built-in commands**: Built-in slash commands such as init and compact now show their own icons in the command dropdown, clearly distinct from custom commands."
          ]
        },
        {
          "title": "Fixed",
          "items": [
            "**History session loading failure (Session is not active)**: The new CLI keeps at most 16 resident sessions, and opened sessions hold their slots indefinitely — once full, opening more sessions always fails. The plugin now warns as the limit approaches; on failure the error bar shows clear \"restart the IDE to free slots\" guidance, and the IDE red error dialog is no longer triggered.",
            "**Subagent dialog refresh killed the live stream**: Clicking refresh while a subagent was running interrupted its live updates; fixed.",
            "**Subagent dialog switching and marker details**: Execution log and final report now switch exclusively, reading previews overlay on top (Esc closes layer by layer); model-change timeline markers missing or misplaced in some scenarios are also fixed.",
            "**Model switch separator card**: Fixed the separator card being wiped by later full reloads, consecutive switches not folding, residual top registration card, oversized model names stretching the card, and missing feedback during deferred switches."
          ]
        },
        {
          "title": "Changed",
          "items": [
            "**Plugin display name updated**: Renamed to ZC GUI (AI Chat for ZCode), effective in the IDE plugin list and Marketplace with this release.",
            "**Unified look for input dropdown buttons**: The three dropdown buttons at the bottom (model / thought level / subagent) now share consistent icon and text styling.",
            "**Anchor track history entry revamped**: The history entry node now uses a layered 3D icon, more noticeable and easier to click."
          ]
        }
      ]
    }
  },
  {
    "version": "0.3.1",
    "date": "2026-09-02",
    "zh": {
      "sections": [
        {
          "title": "新增",
          "items": [
            "**子代理详情页全面改版**：执行记录弹窗 UI 对齐主界面——思考过程、图片、工具组卡同款渲染，头部新增执行时刻与所用模型，工具卡实时显示真实耗时，整体排版更紧凑；数据源切换到与官方客户端一致的 v4 实时订阅通道，执行状态判定准确、实时流全程稳定（订阅失败自动降级快照轮询）。",
            "**网页搜索 / 获取工具卡友好渲染**：WebSearch 与 WebFetch 工具卡不再显示裸 JSON——输入内容友好展示，搜索结果带可点击的来源链接列表，网页全文收进弹窗查看；消息正文中的网页链接改为系统浏览器打开，不再在插件内跳转。",
            "**Mermaid 图表复制与放大增强**：图表上方新增工具栏，可一键复制代码或复制为高清 PNG 图片（自动适配深浅主题底色）；放大弹窗支持拖动平移，滚轮缩放步进加大更跟手。",
            "**用量曲线悬停浮层与图例**：设置 → 用量的每日 Token 曲线新增悬停浮层（各模型数值降序对比）与颜色图例，同图对比模型数从 3 个扩展到 6 个。",
            "**长内容弹窗滚动跳转按钮**：子代理报告、文本预览、消息全文等长弹窗统一新增 ↑ 置顶 / ↓ 置底按钮，停止滚动 1.5 秒后自动淡出。",
            "**设置页 GitHub 入口**：其他设置新增「开源与支持」区块，一键直达仓库页点 Star 或复制地址。"
          ]
        },
        {
          "title": "修复",
          "items": [
            "**流式渲染 Mermaid 图表白屏**：流式输出中图表形态切换可能触发页面整体白屏（React 崩溃），已修复。",
            "**弹窗叠开连带关闭**：在子代理详情上打开最终报告 / 阅读弹窗不再连带关闭详情弹窗；Esc 现在只关闭最上层。",
            "**锚点导航出现点击无效的圆点**：压缩摘要消息不再生成锚点圆点。",
            "**IDE 日志噪音收敛**：摘除诊断期遗留的高频埋点日志（此前 10 分钟可写入 3000+ 行 idea.log）。"
          ]
        },
        {
          "title": "变更",
          "items": [
            "**Token 数紧凑显示**：消息统计与子代理通知卡的 token 数改为紧凑可读格式（如 461.6k / 4.3k），精确数值悬停可见。",
            "**设置页视觉统一**：各设置视图字号统一为四档体系，输入栏下拉整体紧凑化，整体视觉更协调。",
            "**阅读类弹窗改版**：粘贴文本预览与消息全文弹窗改为头部行形态（图标 + 标题统计 + 关闭），内容区底色下沉区分层次；压缩摘要全文弹窗补上滚动跳转按钮；版本更新弹窗一屏化、页码恒显。"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Added",
          "items": [
            "**Subagent detail page overhaul**: The execution log dialog now matches the main chat UI — thinking blocks, images and grouped tool cards rendered the same way, with execution time and model shown in the header, live tool durations, and a tighter layout. Its data source moved to the v4 live subscription channel used by the official client, keeping status accurate and the live stream stable throughout (with automatic fallback to snapshot polling).",
            "**Friendly rendering for web search / fetch tool cards**: WebSearch and WebFetch cards no longer show raw JSON — inputs are displayed readably, search results come with a clickable source list, and full page content opens in a dialog. Web links in message bodies now open in the system browser instead of navigating inside the plugin.",
            "**Mermaid diagram copy & zoom enhancements**: A toolbar above diagrams copies the code or a high-resolution PNG (theme background applied automatically). The zoom dialog supports drag panning, and the wheel zoom step is larger.",
            "**Usage chart hover overlay & legend**: The daily token chart in Settings → Usage gains a hover overlay (per-model values, sorted) and a color legend; the number of comparable models per chart grows from 3 to 6.",
            "**Scroll-to-top/bottom buttons in long dialogs**: Long dialogs (subagent report, text preview, full message text, etc.) now share ↑ top / ↓ bottom jump buttons that fade out 1.5 seconds after scrolling stops.",
            "**GitHub entry in settings**: A new \"Open source & support\" section under Other settings links straight to the repository page for starring or copying the URL."
          ]
        },
        {
          "title": "Fixed",
          "items": [
            "**White screen when streaming Mermaid diagrams**: A diagram shape change during streaming could crash the page and blank the whole UI; fixed.",
            "**Stacked dialogs closing together**: Opening the final report or a reading dialog above the subagent detail no longer closes the detail dialog; Esc now closes only the topmost layer.",
            "**Dead anchor dots**: Compaction summary messages no longer create anchor dots that did nothing when clicked.",
            "**IDE log noise reduction**: High-frequency diagnostic logging left over from debugging has been removed (it could write 3000+ lines into idea.log in 10 minutes)."
          ]
        },
        {
          "title": "Changed",
          "items": [
            "**Compact token counts**: Token counts in message stats and subagent notification cards now use a compact format (e.g. 461.6k / 4.3k); exact values are visible on hover.",
            "**Unified settings visuals**: Font sizes across the settings views are unified into a four-tier system, and the input bar dropdowns are more compact.",
            "**Reading dialog redesign**: The pasted-text preview and full-message dialogs now use a header-row form (icon + title stats + close) with a sunken content area; the compaction summary dialog gains scroll jump buttons; the version dialog fits on one screen and keeps its page number visible."
          ]
        }
      ]
    }
  },
  {
    "version": "0.3.0",
    "date": "2026-08-31",
    "zh": {
      "sections": [
        {
          "title": "新增",
          "items": [
            "**会话内定时发送**：输入框新增定时入口，设定时间与提示词后到点自动执行——支持时间预设、指定执行模型、勾选「在新会话中执行」；任务卡片支持立即执行 / 改时间 / 取消，「全部定时任务」列表可跨会话管理与跳转；到点自动打开对应会话标签，任务跨插件重启保留，已发消息带「定时执行」标记。",
            "**完成轮执行过程自动折叠**：已完成的回合默认只显示最终结论，结论上方折叠栏展示思考次数 / 工具数 / 轮次耗时，点击展开完整过程；行为设置新增开关（默认开启）；会话内搜索时自动展开保证定位。",
            "**内嵌浏览器调试采集**：AI 可读取内嵌浏览器的 console 输出、接口请求与未捕获异常，排查页面问题不再靠截图转述。",
            "**历史会话打开编排**：点击历史会话时，已在其他标签页打开的直接跳转过去；当前标签已有会话时可选择「覆盖当前」或「新标签打开」。",
            "**环境检测显示 CLI 版本号**：环境检测的 ZCode CLI 徽标直接显示检测到的版本号。"
          ]
        },
        {
          "title": "修复",
          "items": [
            "**体验套餐渠道切模型后回合必失败**：zcode-plan 网关强制滑块验证（官方客户端专属能力），插件切到该渠道后每次对话都报 \"Model request failed\"；现在全链路过滤该渠道并自动兜底到可用渠道。",
            "**历史列表混入子代理会话**：app-server 会把驻留内存的子代理会话混进历史列表（重启才消失）；现在双层过滤，不再出现。",
            "**点停止后后台任务仍在跑**：停止此前只结束前台回合，后台化的子代理任务照常运行并继续触发回调；现在停止会连带取消运行中的后台任务。",
            "**历史列表时间倒序被破坏**：部分会话因路径双形态并集拼接垫底导致时间顺序错乱；现在统一按更新时间倒序。",
            "**切模型后立即发消息的时序防护**：切模型落定瞬间发送可能撞上服务端回合清算窗口导致首回合无输出；现在发送会等待切换落定，切换后 60 秒零输出时顶栏给出挂死提示。",
            "**稳定性批修复**：删除会话 / 任务归档操作偶发卡死、打开新标签卡 UI 数秒、流式回放跨会话串扰、崩溃日志泄露敏感信息等一批代码审查问题。"
          ]
        },
        {
          "title": "变更",
          "items": [
            "**底部栏子代理点击默认开最终报告**：已完成的子代理点击默认打开最终报告弹窗（无报告时回退执行记录）。"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Added",
          "items": [
            "**Scheduled messages in a session**: A new timer entry in the input box lets you schedule a prompt to run automatically at a set time — with time presets, a per-task execution model, and an \"execute in a new session\" option. Task cards support run now / reschedule / cancel, and an \"All scheduled tasks\" list manages and jumps across sessions. The corresponding session tab opens automatically when a task fires; tasks survive plugin restarts, and sent messages carry a \"Scheduled\" badge.",
            "**Auto-collapse of finished turns**: A finished turn now shows only the final conclusion by default, with a collapse bar above it showing thought count / tool count / turn duration — click to expand the full execution process. A toggle is added to behavior settings (on by default), and in-session search auto-expands collapsed turns so matches stay reachable.",
            "**Embedded browser debug capture**: The AI can now read console output, network requests and uncaught errors from the embedded browser — no more debugging page issues through screenshots.",
            "**History open orchestration**: Clicking a history session jumps to its tab if it is already open elsewhere; when the current tab already hosts a session, you can choose between \"overwrite current\" and \"open in new tab\".",
            "**CLI version in environment check**: The ZCode CLI badge in environment check now shows the detected version number."
          ]
        },
        {
          "title": "Fixed",
          "items": [
            "**Turns always failing after switching to the trial-plan channel**: The zcode-plan gateway enforces a slider captcha (exclusive to the official client), so every conversation failed with \"Model request failed\" after switching to it. The channel is now filtered out across the stack with automatic fallback to a usable one.",
            "**Subagent sessions leaking into history**: app-server kept in-memory subagent sessions in the history list (until restart). They are now filtered on both ends and no longer appear.",
            "**Background tasks kept running after Stop**: Stop only ended the foreground turn, leaving background subagent tasks running and firing callbacks. Stop now also cancels running background tasks.",
            "**History list ordering broken**: Some sessions sank to the bottom due to dual path-form merging, scrambling the time order. The list is now consistently sorted by update time, newest first.",
            "**Send timing protection after a model switch**: Sending right as a model switch landed could hit the server's turn-settlement window and produce a turn with no output. Sending now waits for the switch to settle, and a banner hint appears if a turn produces no output for 60 seconds right after a switch.",
            "**Batch stability fixes**: A batch of code-review issues — occasional hangs when deleting sessions or archiving tasks, multi-second UI freezes when opening new tabs, streaming replay leaking across sessions, and sensitive data leaking into crash logs."
          ]
        },
        {
          "title": "Changed",
          "items": [
            "**Bottom-bar subagent click opens the final report**: Clicking a completed subagent now opens its final report by default (falling back to the execution log when no report exists)."
          ]
        }
      ]
    }
  },
  {
    "version": "0.2.7",
    "date": "2026-08-28",
    "zh": {
      "sections": [
        {
          "title": "修复",
          "items": [
            "**新版 ZCode CLI 下停止按钮失效**：CLI 0.16.5+ 的兼容性问题导致点停止后回合继续跑，只能等它自然结束；现在停止改走官方 V4 协议通道，毫秒级生效、会话立即可复用，旧版 CLI 自动回退原有停止方式。",
            "**回合进行中切换模型会打断回合**：此前回合中切模型会直接杀掉当前回合（或报错不生效）；现在延迟到回合结束后自动补发生效，等待期间重新选回当前模型可取消切换。",
            "**停止会误取消待切换的模型**：模型切换等待期间点停止，切换会被连带取消而一直用旧模型；现在停止只结束当前回合，待切换的模型照常落地。",
            "**启动时弹出「读取设置失败 [-32004]」**：ZCode CLI 升级或重启后打开插件，冷会话读取设置可能报错弹横幅；现在自动恢复会话后重读，横幅不再出现。"
          ]
        },
        {
          "title": "变更",
          "items": [
            "**回合时间显示日期**：主界面回合时间此前只显示「时:分」，翻看跨天的历史会话时难以分辨是哪天的；现在非当天的回合显示「月-日 时:分」，跨年再加上年份。"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Fixed",
          "items": [
            "**Stop button ineffective on the new ZCode CLI**: A regression in CLI 0.16.5+ let the turn keep running after clicking Stop until it finished on its own. Stop now goes through the official V4 protocol channel — it takes effect within milliseconds and the session is immediately reusable; older CLI versions automatically fall back to the previous stop method.",
            "**Switching models mid-turn interrupted the turn**: Previously switching models during a running turn killed the turn outright (or failed to apply). The switch is now deferred and applied automatically when the turn ends; picking the current model again during the wait cancels it.",
            "**Stop accidentally cancelled a pending model switch**: Clicking Stop while a model switch was waiting to apply used to cancel the switch and keep the old model. Stop now only ends the current turn — the pending switch still lands.",
            "**\"Failed to read settings [-32004]\" banner at startup**: After a ZCode CLI upgrade or restart, reading settings for a cold session could fail and show a banner. The session is now auto-resumed and re-read; the banner no longer appears."
          ]
        },
        {
          "title": "Changed",
          "items": [
            "**Round timestamps now include the date**: Round times in the chat previously showed only \"HH:mm\", which was confusing when browsing sessions from earlier days. Rounds not from today now show \"MM-DD HH:mm\" (plus the year when it differs)."
          ]
        }
      ]
    }
  },
  {
    "version": "0.2.6",
    "date": "2026-08-28",
    "zh": {
      "sections": [
        {
          "title": "新增",
          "items": [
            "**应用用量统计**：设置 → 用量新增「应用用量」页签（默认打开）——基于本地会话数据聚合、不依赖 API Key，覆盖第三方模型（DeepSeek 等）；支持近 7 天 / 30 天 / 全部区间，含总 Token、请求次数、会话数等六项统计、每日 Token 曲线（Top 模型）、模型明细（第三方带徽章）与工具调用表。",
            "**拖拽文件到输入框**：从系统拖文件进输入框自动转为文件 chip（与粘贴路径同款）。",
            "**内置渠道命中方式徽章**：设置 → 模型的内置渠道卡片显示「客户端选中」（客户端当前选择生效）或「兜底生效」（所选渠道凭证不可用时自动回退），一眼看清生效渠道的来源。",
            "**套餐用量查询凭证提示**：GLM 套餐用量页显示实际使用的查询凭证渠道，非订阅渠道时以警示色标注（数据口径可能不符）。"
          ]
        },
        {
          "title": "变更",
          "items": [
            "**内置渠道以 ZCode 客户端配置为准（只读）**：插件不再支持启停/切换内置渠道，同一时间只展示当前生效的一个内置渠道（其余内置渠道不再重复出现）；在客户端切换后回来刷新即可。",
            "**对话凭证跟随客户端激活渠道**：插件注入的模型凭证跟随 ZCode 客户端当前选中渠道（API Key 模式 / 订阅套餐），避免\"按量 key 配套餐模型\"的计费错渠道。"
          ]
        },
        {
          "title": "修复",
          "items": [
            "**凭证缺失不再阻断启动（issue #4）**：config.json 中找不到可用凭证时插件直接报错拦死主流程；现在降级为环境提醒条提示补配（登录 ZCode 客户端或添加 API Key 型模型），其余功能不受影响。",
            "**打开损坏会话时全部请求超时**：恢复坏会话触发 app-server 忙窗口后请求全部超时挂死；现在超时自动重试自愈，会话照常打开。",
            "**切换渠道后思考深度消失**：渠道切换后模型名相同但渠道不同时，选中模型未重新兜底导致思考深度档位不渲染；现在自动迁移并重建。",
            "**模型下拉空列表无法刷新**：无可用模型时下拉置灰点不开，只能去设置页刷新；现在可打开下拉并直接点「刷新模型列表」。",
            "**输入历史写入失败（kvSave 单值过大）**：历史输入积累过多后发送消息报错；现在按预算自动从最旧裁剪。",
            "**「重新检测」结果延迟**：环境检测可能吃到 30 秒缓存显示旧状态（如刚禁用渠道仍显示凭证正常）；现在每次点击都读取最新状态。",
            "**套餐用量查询空凭证请求**：订阅 oauth 模式下查询会发出空 Authorization 头导致必然失败；现在跳过空 key 渠道改用有效回退凭证。"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Added",
          "items": [
            "**App usage stats**: A new \"App usage\" tab in Settings → Usage (opened by default) — aggregated from local session data with no API Key required, covering third-party models (DeepSeek etc.); supports 7-day / 30-day / all ranges, with six stat cards, a daily token chart (top models), a model table (with third-party badges) and a tool-call table.",
            "**Drag files into the input box**: Files dragged from the OS into the input box automatically become file chips (same as pasted paths).",
            "**Builtin channel resolution badge**: The builtin channel card in Settings → Models shows \"Client selected\" (the channel active in the ZCode client) or \"Fallback\" (auto-fallback when the selected channel has no valid credential), making the effective channel's origin clear at a glance.",
            "**Plan usage credential hint**: The GLM plan usage page shows which provider's key was used for the query; non-subscription channels are highlighted with a warning color (data may not match)."
          ]
        },
        {
          "title": "Changed",
          "items": [
            "**Builtin channels now follow the ZCode client config (read-only)**: The plugin no longer toggles or switches builtin channels, and only the single active builtin channel is shown (no more duplicates); switch in the client, then refresh here.",
            "**Conversation credentials follow the active client channel**: The injected model credential now follows the channel selected in the ZCode client (API Key mode / subscription plan), avoiding cross-channel billing mistakes."
          ]
        },
        {
          "title": "Fixed",
          "items": [
            "**Missing credentials no longer block startup (issue #4)**: The plugin used to fail hard when no usable credential was found in config.json; it now degrades to an environment notice prompting login to the ZCode client or adding an API Key provider, leaving other features intact.",
            "**All requests timing out when opening a corrupted session**: Resuming a bad session triggered an app-server busy window where every request timed out; timeouts now retry automatically and the session opens normally.",
            "**Thinking level lost after switching channels**: When the same model name existed on a different channel, the selected model wasn't re-resolved and the thinking level stopped rendering; it now migrates and rebuilds automatically.",
            "**Model dropdown unusable when the list is empty**: With no available models the dropdown was greyed out and required the settings page to refresh; it now opens with an in-dropdown refresh action.",
            "**Input history write failure (kvSave value too large)**: Sending messages failed after history accumulated beyond the storage limit; history is now pruned from the oldest within a budget.",
            "**Stale \"re-check\" results**: Environment checks could serve a 30-second cache showing outdated state (e.g. credentials shown as fine right after disabling the provider); every explicit re-check now reads fresh state.",
            "**Empty-credential plan usage requests**: In subscription oauth mode the usage query sent an empty Authorization header and always failed; blank-key channels are now skipped in favor of a valid fallback credential."
          ]
        }
      ]
    }
  },
  {
    "version": "0.2.5",
    "date": "2026-08-27",
    "zh": {
      "sections": [
        {
          "title": "新增",
          "items": [
            "**提示词润色**：设置 → 基础设置 → 行为开启（默认关闭）后，输入框出现 ✨ 润色按钮——点击让 AI 优化当前输入，对比确认后替换。走常驻通道（响应更快、不产生额外会话记录）；可配置润色专用模型（默认跟随会话模型，所选模型失效时自动回退默认）；润色弹窗显示实际使用的模型；按钮悬浮有功能说明。",
            "**输入框粘贴图片**：剪贴板截图/图片直接 Ctrl+V 粘贴发送（自动压缩：最长边 1280、单图 ≤900KB）；当前套餐模型不支持图像输入时自动追加附图说明，引导 AI 用读图工具查看。",
            "**模型列表增强**：模型下拉底部新增「刷新模型列表」（ZCode 客户端侧改配置后无需再切设置页）；支持视觉输入的模型显示视觉徽章；刷新后当前模型已被删除时自动切换到可用模型。",
            "**模型 provider 启停多标签同步**：设置页启用/停用模型 provider 后，所有打开的插件标签页即时同步生效。",
            "**工具权限审批弹窗**：「变更前询问」权限模式下，工具调用会弹出审批窗口（工具名/理由/输入预览/风险级/倒计时），选择后继续执行；此前该模式会弹协议错误且工具被自动拒绝。"
          ]
        },
        {
          "title": "修复",
          "items": [
            "**快速切换模型时思考档位报错**：模型切换在途的一瞬间旧模型的思考档位会残留下发，触发 `[-32603] Unsupported reasoning effort` 报错。现在切换期间挡住旧档位，新模型档位就绪后再恢复。"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Added",
          "items": [
            "**Prompt enhancer**: Enable in Settings → Basic → Behavior (off by default) to show the ✨ enhance button in the input box — click to let AI polish your input, then apply after review. Uses the resident channel (faster, no extra session records); a dedicated model can be configured (defaults to the session model, auto-falls back to the default model if unavailable); the dialog shows the model actually used; the button has a hover tooltip.",
            "**Paste images into the input box**: Paste screenshots/images directly with Ctrl+V (auto-compressed: max edge 1280, ≤900KB per image); when the current plan's model doesn't accept image input, an attachment note is appended automatically, guiding AI to view images with its vision tools.",
            "**Model list enhancements**: A \"Refresh model list\" action at the bottom of the model dropdown (no need to open settings after changing providers in the ZCode client); vision-capable models show a vision badge; if the current model was removed after refresh, it auto-switches to an available one.",
            "**Multi-tab sync of model provider enablement**: Enabling/disabling a model provider in settings now syncs to all open plugin tabs instantly.",
            "**Tool permission approval dialog**: Under the \"ask before changes\" permission mode, tool calls now show an approval dialog (tool name/reason/input preview/risk level/countdown) and continue after your choice; previously this mode raised a protocol error and tools were auto-denied."
          ]
        },
        {
          "title": "Fixed",
          "items": [
            "**Thinking-level error when switching models quickly**: During an in-flight model switch, the old model's thinking level could leak and trigger `[-32603] Unsupported reasoning effort`. Old levels are now blocked during the switch and restored once the new model's levels are ready."
          ]
        }
      ]
    }
  },
  {
    "version": "0.2.4",
    "date": "2026-08-26",
    "zh": {
      "sections": [
        {
          "title": "修复",
          "items": [
            "**切换 Qwen 模型频繁触发自动上下文清理**：切到 Qwen 等自定义 provider 后每次请求都被压缩、响应变慢，反复 3 次后报「Autocompact stopped」。根因：模型切换时只传了 `modelId`，服务端用残缺模型定义覆盖完整定义，导致上下文窗口归零。现在切模型时携带完整定义（上下文容量、最大输出、能力位）。",
            "**压缩指示器滞后读数复活卡死**：`/compact` 压缩结束后指示器永久卡住，下一回合用户只看到转圈。根因：回合结束时读到的服务端清算数据带 ~1.3s 滞后，把已结束的压缩回合「复活」，下一回合被守卫吞掉。现在读数按 turnId 校验滞后，复活不再发生。",
            "**看门狗误判后台任务等待为流中断**：Bash 后台化后进度事件被拦截，回合静默超过 60s 即被判死，长任务被提前掐断。现在服务端活跃回合信号豁免判死，并放宽判死阈值到 ~140s（对合法慢响应更宽容）。",
            "**后台任务识别误报致徽标永久残留**：普通命令的输出里若恰好包含 `background with ID: xxx` 字样（如 git diff/diff 到源码注释），会被误认为后台任务，徽标永久残留。识别判据收紧为「官方动作前缀 + 标准 UUID 形态任务 ID」双条件，占位/短 ID 一律拒绝。"
          ]
        },
        {
          "title": "新增",
          "items": [
            "**后台任务指示器**：工具卡片行内显示「后台运行中」徽标 + 真实运行时间（秒级跳动）；任务完成后徽标变为「后台完成」并定格耗时。连续 Bash 聚组卡头部显示「后台运行中 N 个」计数。",
            "**历史消息静态识别「后台完成」徽标**：重装 IDE 或重载会话后，历史消息中的后台任务也能识别并显示「后台完成」徽标（不计时）。"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Fixed",
          "items": [
            "**Qwen model switching repeatedly triggers autocompact**: After switching to Qwen or other custom providers, every request was compressed and slowed down, failing with \"Autocompact stopped\" after 3 consecutive compressions. Root cause: model switching only passed `modelId`, causing the server to overwrite complete model definitions with incomplete ones, zeroing the context window. Now the full definition (context window, max output, capability flags) is carried on switch.",
            "**Compact indicator stuck after turn ends**: `/compact` indicator permanently frozen, next turn showed only a spinner. Root cause: server-side settlement data arrived with ~1.3s lag, \"reviving\" an ended compact turn, whose guard then swallowed the next turn. Readings are now validated against turnId to prevent revival.",
            "**Watchdog falsely flags background task wait as stream interruption**: After `run_in_background` Bash, progress events are intercepted and silence beyond 60s tripped the watchdog, killing long tasks early. Now server-active turn signal exempts the watchdog, and the threshold is relaxed to ~140s (more tolerant of legitimately slow responses).",
            "**Background task false positive leaves permanent badge**: When a command's output happened to contain `background with ID: xxx` (e.g. from grep/diff against source comments), it was treated as a background task and the badge stuck forever. Detection tightened to require both the official action prefix and a standard-UUID task ID; placeholder/short IDs are rejected."
          ]
        },
        {
          "title": "Added",
          "items": [
            "**Background task indicator**: Inline \"Running in background\" badge with live elapsed time (ticks per second) on tool cards; flips to \"Background completed\" with frozen duration when done. Grouped Bash cards show \"N running in background\" count at the header.",
            "**Historical messages static \"Background completed\" badge**: After IDE restart or session reload, past background tasks in message history are also recognized and shown with a static badge (no duration)."
          ]
        }
      ]
    }
  },
  {
    "version": "0.2.3.1",
    "date": "2026-08-25",
    "zh": {
      "sections": [
        {
          "title": "修复",
          "items": [
            "**会话列表兼容新版 ZCode CLI（0.16.5+）**：新版 CLI 不再把工作区路径规范化为系统分隔符后落库，导致重启 IDE 后当天新建的会话从会话列表消失（数据未丢，仅查询不命中）。会话列表查询现同时兼容正/反斜杠两种存储形态，并向后兼容旧版 CLI。",
            "**归档列表跨项目混入**：特定时序下（如 IDE 重启初期）归档列表可能显示其他项目的归档会话。归档查询现强制限定当前项目，不再回退全库。",
            "**会话标题刷新后回退会话 id（会话运行中）**：会话处于运行中时刷新会话列表，标题可能被服务端返回的空值覆盖，回退显示为会话 id 前缀（如 `sess_37b3cf8`），且随会话运行状态反复闪变。现在空标题会沿用上一帧的完整标题，不再闪变；服务端权威标题仍由标题更新事件 / 后续刷新正常生效。",
            "**移除弃用 API 调用**：移除回合结束通知中的弃用 `setListener` 调用（纯文本通知下从不触发的死代码），消除 Marketplace 兼容性校验告警。"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Fixed",
          "items": [
            "**Session list compatibility with new ZCode CLI (0.16.5+)**: the new CLI no longer normalizes workspace path separators when persisting sessions, which made newly created sessions disappear from the session list after restarting the IDE (data was intact, only the query missed). The session list now queries both slash forms and stays backward-compatible with older CLIs.",
            "**Cross-project entries in the archived list**: under certain timing (e.g. right after IDE restart), the archived list could show archived sessions from other projects. Archive queries are now hard-scoped to the current project instead of falling back to the whole database.",
            "**Session title falling back to the session id while the session is running**: when a session is active, refreshing the session list could overwrite its title with an empty value from the server, showing the session-id prefix (e.g. `sess_37b3cf8`) and flickering as the session's running state changed. Empty titles now keep the previously known full title instead of flickering; server-authoritative titles still apply via title-updated events / later refreshes.",
            "**Removed a deprecated API call**: removed the deprecated `setListener` call in the turn-end notification (dead code that never fired for plain-text bodies), clearing the Marketplace verifier warning."
          ]
        }
      ]
    }
  },
  {
    "version": "0.2.3",
    "date": "2026-08-24",
    "zh": {
      "sections": [
        {
          "title": "Added",
          "items": [
            "**上下文压缩（/compact）全程可视**：压缩中显示状态提示，完成后生成摘要卡片（书本图标），点击弹窗查看摘要全文",
            "**提示词润色与子智能体引用**：输入框新增「润色」按钮（在独立临时会话中处理，不污染项目会话列表）；`@` 可引用 ZCode 客户端配置的子智能体，子智能体定义与客户端数据互通",
            "**版本更新弹窗（What's New）**：升级后首次启动自动弹窗展示新版本改动，CHANGELOG 随之双语化",
            "**归档与 ZCode 客户端同源**：插件与客户端共用归档索引，支持恢复客户端归档的历史会话",
            "**过程可视化增强**：AI 写入大文件时实时显示流式行数进度；超长用户消息默认折叠、点击查看全文；斜杠下拉按「命令 / 技能」分组",
            "**对话结束通知与浏览器数据管理**：回合完成发送系统通知（可在设置关闭）；内嵌浏览器支持清除浏览数据与查看站点概览"
          ]
        },
        {
          "title": "Fixed",
          "items": [
            "**app-server 进程换代后发消息无限转圈**：CLI 自动升级或重启后订阅簿记失效，现按进程实例自动失效并重新订阅",
            "**计划审批意见反馈错位**：拒绝计划时填写的反馈意见曾钉在流式输出尾部，现固定显示于审批卡之后，后续修订内容自然衔接",
            "**关闭项目后 AI 回合变僵尸自主续跑**：关闭项目窗口时强制停止 app-server 遗留回合",
            "**版本更新弹窗每次重启误弹**：已读标记读取竞态修复，仅在升级后首次启动弹出"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Added",
          "items": [
            "**Fully visible context compaction (/compact)**: a status hint shows while compacting, a summary card (book icon) appears when done, and clicking it opens the full summary in a dialog",
            "**Prompt polish & subagent references**: the input box gains a \"Polish\" button (runs in a detached temporary session that never pollutes the project session list); `@` references subagents configured in the ZCode client, with subagent definitions shared with the client",
            "**What's New dialog**: after upgrading, the new version's changes are shown once on first launch; CHANGELOG became bilingual along the way",
            "**Unified archive with the ZCode client**: the plugin and the client share one archive index; sessions archived by the client can be restored inside the plugin",
            "**Richer progress visualization**: streaming line-count progress while the AI writes large files; overlong user messages collapse by default with a full-text dialog; the slash dropdown is grouped into commands / skills",
            "**Turn-finished notifications & browser data management**: a system notification fires when a turn completes (disableable in Settings); the embedded browser supports clearing browsing data and a site overview"
          ]
        },
        {
          "title": "Fixed",
          "items": [
            "**Messages spinning forever after app-server process replacement**: subscription bookkeeping went stale after the CLI auto-upgraded or restarted; it is now invalidated per process instance and re-subscribed automatically",
            "**Plan-review feedback misplaced**: feedback typed when rejecting a plan used to be pinned at the tail of the streaming output; it now sits right after the approval card with subsequent revisions flowing naturally",
            "**Zombie AI turns after closing a project**: closing the project window now forcibly stops leftover app-server turns",
            "**What's New dialog reappearing on every restart**: a read-marker race was fixed; it only shows once after an upgrade"
          ]
        }
      ]
    }
  },
  {
    "version": "0.2.2",
    "date": "2026-08-21",
    "zh": {
      "sections": [
        {
          "title": "Fixed",
          "items": [
            "**子代理完成后状态持续显示「运行中」**：后台子代理完成（或前台子代理返回）后，底部 Agent 标签与聊天区子代理卡片长时间停在转圈状态、直到整个回合结束才刷新——现通过多层完成信号（子会话结束事件 / 权威状态轮询兜底）秒级收口，并修复过期状态快照把「已完成」覆盖回「运行中」的显示回退",
            "**审批/提问弹窗误触导致会话卡死**：弹窗出现期间双击按钮或误触遮罩会触发重复应答，使回合悬挂并接连报错——现弹窗期间按钮防误触、遮罩不再误拒，新增 5 分钟超时倒计时（最后 60 秒红色警示，五语言）；回合终止时自动废弃挂起弹窗，悬挂回合自动停止并恢复重发",
            "**记忆设置文案**：设置页「记忆」条目描述补齐五语言，开关说明去掉 ZCode 客户端菜单路径（插件内无此入口）"
          ]
        },
        {
          "title": "Added",
          "items": [
            "**环境自检增强**：新增内嵌浏览器（browser-use 宿主）健康检测项，异常时顶栏提醒条给出修复入口；macOS 下 Node.js 安装路径免配置自动探测"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Fixed",
          "items": [
            "**Subagent status stuck on \"running\" after completion**: after a background subagent finished (or a foreground one returned), the bottom Agent tab and the in-chat subagent card kept spinning until the whole turn ended — completion is now finalized within seconds via multiple signals (child-session end events plus authoritative status polling as a fallback), and a display regression where stale snapshots overwrote \"completed\" back to \"running\" is fixed",
            "**Mis-taps on approval/question dialogs hanging the session**: double-clicking buttons or accidentally hitting the overlay while a dialog was up triggered duplicate responses, hanging the turn and causing cascading errors — buttons are now protected against mis-taps while a dialog is open and the overlay no longer rejects accidentally; a 5-minute timeout countdown was added (red warning in the last 60 seconds, five languages); pending dialogs are discarded automatically when the turn terminates, and hung turns auto-stop and restore for resending",
            "**Memory settings copy**: the Settings \"Memory\" entry now has descriptions in all five languages, and the toggle hint no longer references ZCode client menu paths (which don't exist inside the plugin)"
          ]
        },
        {
          "title": "Added",
          "items": [
            "**Environment check improvements**: new health probe for the embedded browser (browser-use host), with a fix entry point in the top banner when abnormal; Node.js install locations are auto-detected on macOS without manual configuration"
          ]
        }
      ]
    }
  },
  {
    "version": "0.2.1",
    "date": "2026-08-19",
    "zh": {
      "sections": [
        {
          "title": "Fixed",
          "items": [
            "**插件会话的自动记忆（MEMORY.md）从未生效**：`requestRuntimePreferences` 应答被硬编码为全 false，ZCode 客户端开启的「工作区记忆」对插件创建的所有会话一律无效——现与客户端共用 `~/.zcode/v2/setting.json` 同一份配置，设置页「记忆」条目新增「工作区记忆」开关（双向同步、新建会话生效），`nativeSearchEnhancements` / `askUserQuestionAutoResolution` 两项偏好一并恢复跟随客户端配置",
            "**CLI 升级/重启后恢复会话无限转圈自动收尾**：ZCode 桌面端自动更新会杀掉插件依赖的 app-server 进程，恢复后的回合在服务端真实执行但事件流零下发，界面只认终止帧导致无限转圈——新增流式静默对账看门狗（60 秒无事件即静默探测服务端快照），回合已完成自动落地收尾、流丢失自动收尾并提示重发",
            "**冷会话发送失败自动恢复**：send 撞 `-32004 Session is not active`（升级/重启后新进程未激活会话）时自动 resume 后重试一次，不再需要手动从历史记录重开；该错误同时追加中文提示与操作引导（五语言）"
          ]
        }
      ]
    },
    "en": {
      "sections": [
        {
          "title": "Fixed",
          "items": [
            "**Automatic memory (MEMORY.md) never took effect for plugin sessions**: the `requestRuntimePreferences` response was hard-coded to all false, so \"workspace memory\" enabled in the ZCode client was ignored by every session the plugin created — the plugin now shares the same `~/.zcode/v2/setting.json` as the client, the Settings \"Memory\" entry gained a \"Workspace memory\" toggle (two-way sync, applied to newly created sessions), and the `nativeSearchEnhancements` / `askUserQuestionAutoResolution` preferences follow the client configuration again",
            "**Restored sessions spinning forever after CLI upgrade/restart now settle automatically**: the ZCode desktop app's auto-update kills the app-server process the plugin depends on; restored turns actually ran on the server but emitted zero events, leaving the UI spinning forever because it only accepted terminal frames — a streaming-silence watchdog was added (silently probes the authoritative server snapshot after 60 seconds without events): completed turns are finalized automatically, and lost streams are closed with a resend hint",
            "**Automatic recovery for cold-session send failures**: when send hits `-32004 Session is not active` (the new process hasn't activated the session after upgrade/restart), the plugin now resumes once and retries automatically instead of requiring a manual reopen from history; the error also gains a localized hint with guidance (five languages)"
          ]
        }
      ]
    }
  },
  {
    "version": "0.2.0",
    "date": "2026-08-18",
    "zh": {
      "sections": [
        {
          "title": "对话",
          "items": [
            "流式输出：思考过程 / 正文 / 工具调用实时渲染，Markdown / Mermaid / 代码高亮",
            "思考耗时统计、消息排队（生成中回车自动排队，排队卡片可立即发送 / 删除）",
            "Ctrl+F 会话内搜索（大小写 / 整词 / 正则）、消息锚点导航（用户消息圆点定位 + hover 预览）"
          ]
        },
        {
          "title": "多任务",
          "items": [
            "多标签页并行会话（每标签独立上下文互不串扰），重启 IDE 自动恢复",
            "会话列表 / 重命名 / 搜索 / 批量多选删除"
          ]
        },
        {
          "title": "过程可视",
          "items": [
            "任务清单（TodoWrite）实时进度",
            "子代理（Agent）面板与执行过程 / 最终报告弹窗",
            "文件改动统计（点击在编辑器打开、行内 diff 前后对比）",
            "AskUserQuestion 交互弹窗、计划模式（ExitPlanMode）审批弹窗"
          ]
        },
        {
          "title": "内嵌浏览器 · browser-use 宿主",
          "items": [
            "Header 一键在聊天区右侧展开浏览器分栏：多 tab（全局共享、跨会话沿用）、后退 / 前进 / 刷新 / 地址栏 / 自由尺寸 / DevTools / 外部打开",
            "插件作为宿主实现 ZCode app-server 的 browser-use 反向协议（`interaction/browserList` / `browserExecute`），AI 的浏览器工具零配置落到内嵌 JCEF 浏览器执行",
            "导航与采集：newTab / navigate / screenshot / evaluate，截图直接回传模型",
            "playwright 定位器透传：getByRole / getByText / label / testid / and / or / nth / css 链等选择器引擎，ARIA 树 DOM 快照供 AI 读取",
            "CUA 鼠标键盘：坐标点击 / 输入 / 拖拽 / 滚动 / 组合按键，JS 对话框自动挂起处理",
            "tab 生命周期：markDeliverable / markHandoff / finalize 标记与回读，tab.close 真关闭",
            "自由尺寸：DevTools 设备工具栏形态——虚拟屏居中信箱、缩放档、尺寸持久化",
            "playwright 能力不可用时优雅降级（title / get_visible_dom / screenshot 组合），链路始终可用"
          ]
        },
        {
          "title": "运行时控制",
          "items": [
            "模型下拉切换、权限模式（build / edit / plan / yolo）与思考级别（随模型动态）调整",
            "待命态（未建会话）可预选模式与思考级别，建会话即生效",
            "上下文容量圆环（含用量构成与缓存命中）、5 小时 / 每周额度查询"
          ]
        },
        {
          "title": "设置中心",
          "items": [
            "七页签：基础（主题 / 字体 / 语言 / 自定义配色 + 环境路径）、模型（provider 分组只读清单，路径跟随数据目录迁移）、用量（额度卡片 + 模型 / 工具用量曲线与明细表）、记忆（AGENTS.md 指令记忆 + 自动记忆）、技能（全局 / 项目 / 插件三来源扫描，行内启用禁用）、MCP（服务器清单 / 工具列表 / 连接日志）、其他（输入历史补全开关与历史记录管理）"
          ]
        },
        {
          "title": "环境检测",
          "items": [
            "启动自检 Node.js（≥18）/ ZCode CLI / 登录凭证三件套，异常时顶栏提醒条逐项给出修复入口与重新检测",
            "路径可手动配置，留空自动探测；Windows 下 CLI 自动探测覆盖单用户安装（`%LOCALAPPDATA%\\Programs\\ZCode`）与全局安装（`%ProgramFiles%\\ZCode`、`%ProgramFiles(x86)%\\ZCode`）三类位置"
          ]
        },
        {
          "title": "IDE 集成",
          "items": [
            "项目视图 / 编辑器标签右键发送文件、编辑器右键发送选中代码到输入框（Ctrl+Alt+K）、复制选区引用（路径 + 行号）",
            "文件、记忆、技能、MCP 配置均可一键在编辑器打开"
          ]
        },
        {
          "title": "输入增强",
          "items": [
            "`@` 引用文件（chip + 补全，粘贴绝对路径自动转 chip）、`/` 调用技能、长文本粘贴折叠",
            "输入历史回溯与前缀幽灵补全（Tab 采纳）；单条历史长度上限 2000 字符，避免超长内容撑爆存储"
          ]
        },
        {
          "title": "多语言",
          "items": [
            "简体中文 / English / 日本語 / 한국어 / 繁體中文，跟随 IDE 界面语言自动切换"
          ]
        },
        {
          "title": "兼容性",
          "items": [
            "IntelliJ Platform 2024.1 ~ 2026.3（sinceBuild 241 / untilBuild 263.*），JDK 17",
            "2026.2 起 JCEF API 剥离为独立捆绑插件，已声明可选依赖 `com.intellij.modules.jcef` 兼容"
          ]
        }
      ],
      "intro": "首个稳定发布版本。把 [ZCode](https://zcode.z.ai/cn) 编码助手带进 JetBrains IDE：不切终端、不离开编辑器，会话、对话、模型与任务管理都在一个工具窗口里完成，AI 的 browser-use 还能直接驱动插件内嵌浏览器干活。\n> 社区第三方插件，与 ZCode / Z.ai 官方无关。使用前需本机安装 ZCode CLI 并完成登录。"
    },
    "en": {
      "sections": [
        {
          "title": "Conversation",
          "items": [
            "Streaming output: reasoning / text / tool calls rendered live, with Markdown / Mermaid / syntax highlighting",
            "Reasoning-time tracking and message queuing (press Enter while generating to queue; queued cards can be sent or deleted immediately)",
            "Ctrl+F in-conversation search (case / whole word / regex) and message anchor navigation (dot markers on user messages with hover preview)"
          ]
        },
        {
          "title": "Multitasking",
          "items": [
            "Multi-tab parallel sessions (each tab has its own isolated context), auto-restored on IDE restart",
            "Session list / rename / search / multi-select bulk delete"
          ]
        },
        {
          "title": "Process visibility",
          "items": [
            "TodoWrite checklist with live progress",
            "Subagent (Agent) panel with execution process and final-report dialog",
            "File-change stats (click to open in editor, inline before/after diff)",
            "AskUserQuestion interactive dialog and plan-mode (ExitPlanMode) approval dialog"
          ]
        },
        {
          "title": "Embedded browser · browser-use host",
          "items": [
            "One click in the header opens a browser pane beside the chat: multiple tabs (globally shared across sessions), back / forward / reload / address bar / free sizing / DevTools / open externally",
            "The plugin acts as the host implementing ZCode app-server's browser-use reverse protocol (`interaction/browserList` / `browserExecute`), so AI browser tools land in the embedded JCEF browser with zero configuration",
            "Navigation & capture: newTab / navigate / screenshot / evaluate; screenshots go straight back to the model",
            "Playwright locator pass-through: getByRole / getByText / label / testid / and / or / nth / css chains and other selector engines; ARIA-tree DOM snapshots for the AI to read",
            "CUA mouse & keyboard: coordinate clicks / typing / drag / scroll / key combos, with JS dialogs auto-suspended and handled",
            "Tab lifecycle: markDeliverable / markHandoff / finalize flags with readback, tab.close really closes",
            "Free sizing: DevTools device-toolbar style — centered letterboxed virtual screen, zoom steps, persisted size",
            "Graceful degradation when Playwright capabilities are unavailable (title / get_visible_dom / screenshot combo), keeping the pipeline usable"
          ]
        },
        {
          "title": "Runtime control",
          "items": [
            "Model dropdown switching, permission mode (build / edit / plan / yolo) and thinking level (model-dependent) adjustment",
            "Standby state (no session yet) can preselect mode and thinking level, applied when the session is created",
            "Context-capacity ring (with usage breakdown and cache hits), 5-hour / weekly quota lookup"
          ]
        },
        {
          "title": "Settings hub",
          "items": [
            "Seven tabs: Basic (theme / font / language / custom colors + env paths), Models (read-only provider-grouped list, path follows the data directory), Usage (quota cards + model / tool usage charts and detail tables), Memory (AGENTS.md instruction memory + automatic memory), Skills (global / project / plugin source scanning with inline enable/disable), MCP (server list / tool list / connection logs), Other (input-history completion toggle and history management)"
          ]
        },
        {
          "title": "Environment check",
          "items": [
            "Startup self-check for Node.js (≥18) / ZCode CLI / login credentials; the top banner lists per-item fix entry points and re-check when abnormal",
            "Paths are manually configurable or auto-detected when left empty; on Windows, CLI auto-detection covers per-user installs (`%LOCALAPPDATA%\\Programs\\ZCode`) and machine-wide installs (`%ProgramFiles%\\ZCode`, `%ProgramFiles(x86)%\\ZCode`)"
          ]
        },
        {
          "title": "IDE integration",
          "items": [
            "Right-click a file in Project View / editor tab to send it, right-click a selection in the editor to send code to the input box (Ctrl+Alt+K), copy a selection reference (path + line numbers)",
            "Files, memory, skills and MCP configs all open in the editor with one click"
          ]
        },
        {
          "title": "Input enhancements",
          "items": [
            "`@` file references (chips + completion, pasted absolute paths auto-convert to chips), `/` to invoke skills, long-paste folding",
            "Input history recall and prefix ghost completion (Tab to accept); per-entry history capped at 2000 characters to keep storage lean"
          ]
        },
        {
          "title": "Localization",
          "items": [
            "简体中文 / English / 日本語 / 한국어 / 繁體中文, following the IDE UI language automatically"
          ]
        },
        {
          "title": "Compatibility",
          "items": [
            "IntelliJ Platform 2024.1 ~ 2026.3 (sinceBuild 241 / untilBuild 263.*), JDK 17",
            "Since 2026.2 the JCEF APIs are split into a standalone bundled plugin; an optional `com.intellij.modules.jcef` dependency keeps compatibility"
          ]
        }
      ],
      "intro": "First stable release. Brings the [ZCode](https://zcode.z.ai/cn) coding assistant into JetBrains IDEs: no terminal switching, no leaving the editor — sessions, conversations, models and task management all live in one tool window, and the AI's browser-use can drive the plugin's embedded browser directly.\n> Community third-party plugin, not affiliated with ZCode / Z.ai. Install the ZCode CLI locally and sign in before use."
    }
  }
]
