# 官方五界面像素级复刻规格书（源码提取）

> 来源：foxland/ZCode/packages/ui/src 源码逐文件提取（2026-09-26，子智能体全量扫描）。
> 这是 2.0.x「逐页对齐」施工的**唯一蓝图**：每项给出来源文件、结构、类名原文、zh-CN 词条。
> 已实施 ✅ / 待施工 ⬜ 逐项标注；施工完成后在对应条目打勾并附提交号。

## 通用尺寸 token（components/ui/button.tsx）
- `size="sm"`=h-6 px-2；`size="lg"`=h-8 rounded-lg px-2.5；`icon-md`=size-7 rounded-lg；Select `size="lg"`=h-8 rounded-lg pl-3 pr-2 text-ui-base

## 1. 空态 ⬜（部分）
- 问候语（ConversationDraftEmptyState）：六档时段 `hour` 边界 [5,9,12,14,18,23]：
  morningEarly "早上好呀，新的一天开始啦" / morning "上午好呀，有什么想让我帮忙的吗" / noon "中午好呀，要不要先休息一下" / afternoon "下午好呀，接下来交给我吧" / evening "晚上好呀，今天辛苦啦" / lateNight "夜深啦，别忘了照顾好自己哦"
- 容器 `relative mb-10 flex w-full max-w-2xl flex-col items-center justify-center gap-6 text-foreground sm:mb-8`；背景 Z logo `pointer-events-none absolute left-1/2 top-1/2 aspect-[5/4] w-[min(72vw,25rem)] -mt-10 -translate-x-1/2 -translate-y-1/2 text-foreground-subtlest`；问候 `<p>` `relative z-10 w-full px-4 text-center font-medium text-foreground`，字号自适应 20–30px
- 输入卡 surface `rounded-2xl bg-surface shadow-xl/5`；contextHeader 行 `p-1.5 flex min-w-0 flex-wrap items-center gap-0`；内层壳 `relative flex flex-col gap-3 overflow-hidden rounded-2xl border border-input-border bg-input p-3 transition-colors hover:border-input-border-hover focus-within:!border-input-border-focused`
- placeholder（chat.placeholder.newTask）："向 ZCode 提问，使用 @ 添加上下文，使用 / 选择命令或能力"（截图长文案系旧版，源码无）
- 工作区 chip（ChatEmptyState）：`group/workspace-chip relative flex min-w-0 items-center rounded-full hover:bg-surface-hover`；触发器 `Button ghost size="default"` `min-w-0 rounded-full bg-transparent text-ui-base/relaxed hover:bg-transparent max-w-[15rem] pl-3 pr-2`，Folder 图标 size-4 text-foreground-subtle + ChevronDown size-3.5
- 分支 chip（GitBranchSwitcher L172）：`Button ghost` `min-w-0 rounded-full text-ui-base/relaxed max-w-full pl-3 pr-2` + GitBranchIcon size-4
- 推荐 chips（ConversationDraftSuggestedPrompts）：`Button variant="outline" size="lg"` `h-8 min-w-0 justify-start gap-1.5 overflow-hidden rounded-lg px-3 text-left text-ui-caption font-normal leading-4.5 text-foreground`，瀑布进入 index*65ms；容器 `mt-6`

## 2. Composer 底栏 ✅（2.0.2 首批：图标/文案/发送钮）
- 结构（ChatPromptEditor L388）：工具条行 `group/toolbar flex items-end gap-3`；左簇 `flex min-w-0 flex-1 items-center` > `flex shrink-0 items-center gap-1`：[＋][模式][CUA][后台]；右簇 `ml-auto flex shrink-0 items-center justify-end gap-1.5`：[ContextUsage][ModelConfigSelect][ThoughtLevel][发送]
- ＋按钮：`Button ghost size="icon-md"` `gap-1 rounded-lg text-ui-base` + PlusIcon size-4
- 模式触发器（V4ComposerModeControls）：`Button ghost size="sm"` `group/mode size-7 gap-1 rounded-lg p-0 text-ui-base @xl/composer:w-auto @xl/composer:px-2`；yolo 态 `text-warning`；图标 build=Hand / edit=ShieldCheck / plan=NotepadText / yolo=ShieldAlert，size-4；标签 `hidden @xl/composer:inline`；ChevronDown size-3.5
- 模式文案（glm provider）：变更前确认/自动编辑/计划模式/完全访问（zh 已落 2.0.2）
- 模型触发器（ModelConfigSelect L482）：`Button ghost size="default"` `w-fit justify-between gap-1 rounded-lg pl-2 pr-1.5 text-ui-base whitespace-nowrap` + PackageIcon size-4 + ChevronDown size-3.5；菜单底部 "管理模型"
- 思考档触发器（ThoughtLevelCycleControl）：**BrainIcon size-4** + `gap-1 rounded-lg px-1.5 py-1.5 text-ui-base`；标签值 关闭/极低/低/中/高（chat.toolbar.thoughtLevel.value.*）；tooltip "思考级别"
- 发送钮（ConversationComposer L2085）：`Button size="icon-md"` `cursor-pointer gap-1 rounded-lg bg-brand text-ui-base text-foreground-inverse hover:bg-brand/80` + ArrowUpIcon size-4；停止态 `variant="secondary"` + SquareIcon fill-current —— ✅ 2.0.2 落地为 --brand/--brand-foreground（zai 黑白反转）

## 3. 侧栏 ⬜
- 顶部动作区（WorkspaceSidebar L1266；容器 `flex flex-col gap-1 px-2` py-2/3）：
  1) 新建任务（NewTaskButtonGroup）：`group w-full h-8 rounded-lg inline-flex shrink-0 items-center justify-stretch gap-2 overflow-hidden pl-2.5 pr-2.5 hover:bg-surface-hover hover:text-foreground` + MessageCirclePlus h-4 w-4 + "新建任务" + ⌘N 徽章 `ml-auto text-ui-xs text-foreground-subtlest`
  2) 搜索：`Button ghost size="lg"` `w-full justify-start gap-2 text-foreground hover:bg-surface-hover` + Search size-4 + "搜索" + ⌘K
  3) 自动化：同款 + CalendarClock size-4 + "自动化"（激活 `bg-selected text-foreground`）
  4) 插件市场：同款 + Blocks size-4 + "插件市场"
- 任务区工具条（L1018；`pl-2.5 pr-3`）：胶囊 TabsList `relative h-7 w-fit overflow-hidden rounded-full bg-surface p-0.5`，指示器 `absolute inset-y-0.5 left-0 rounded-full bg-background`；Trigger `relative z-10 h-6 py-0 pl-1.5 pr-2 text-ui-sm font-medium text-foreground-subtle` + Hash/Folder size-3（分组/项目）；右侧 Plus / ListFilter size-3.5 / Archive size-3.5
- 节头（WorkspacePurposeSection）：`flex h-7 min-w-0 items-center`；标题 `flex h-7 min-w-0 flex-1 items-center gap-1 px-2.5 text-left text-ui-base font-medium text-foreground-subtlest hover:text-foreground` + ChevronDown/Right size-3.5 hover 浮现；"项目"节尾 Plus size-3.5
- 任务列表 `ul space-y-0.5`；空态 `px-8.5 py-2 text-ui-base text-foreground-subtlest` "暂无任务"；显示更多 `pl-8.5` + text-foreground-subtlest
- footer（WorkspaceSidebarFooter）：`flex shrink-0 flex-col gap-2.5 px-4 pt-2 pb-4`；账号钮 `Button ghost size="lg"` `min-w-0 flex-1 justify-start gap-2 overflow-hidden rounded-tl-2xl rounded-bl-2xl border-0 pl-0` = Avatar + 名字 `truncate text-ui-base font-semibold`（未登录 "连接使用"）；右侧齿轮 `Button ghost size="icon-lg"` Settings size-4（菜单：语言/主题/界面模式/缩放/用量/登录）
- 注：官方侧栏顶部**无**"技能"行；footer 无手机图标（截图系其他版本）

## 4. 设置页导航 ⬜
- 栅格：`relative grid h-screen min-h-full w-full grid-cols-[68px_minmax(0,1fr)] lg:grid-cols-[268px_minmax(0,1fr)]`
- 导航项（SettingsSidebarButton L230）：`flex h-8 w-full items-center gap-2 rounded-xl px-2.5 text-left transition-colors`；选中 `bg-surface-hover text-foreground`；未选 `text-foreground-subtle hover:bg-surface-hover`；图标包裹 `flex size-4 shrink-0`；文字 `truncate text-ui-base`
- 分组标题：`px-2.5 pb-1 text-ui-sm font-medium text-foreground-subtlest`；组间 `space-y-4`
- 三组（settingsPageConfig）：基础设置=常规(Settings2)/外观(Palette)/模型设置(Package)/浏览器控制(Globe2)/电脑控制(Monitor)/键盘快捷键(Keyboard)/工作区搜索范围(FileSearch)；Agent 能力=记忆(Brain)/子智能体(Bot)/插件(Blocks)/MCP 服务器(Cable)/技能(WandSparkles)/命令(Terminal)/自动化(AlarmClock,Beta 徽章)/钩子(Anchor)；数据与统计=使用统计(BarChart3)；追加 引导(Rocket,`mt-4 border border-dashed border-border`)
- 右内容区：面板 `relative flex flex-col min-h-0 h-full border border-border bg-background rounded-xl`；大标题 `text-2xl font-semibold tracking-tight lg:text-3xl`；描述 `text-ui-base leading-6 text-foreground-subtle`（模型页："管理自定义模型供应商，配置后可在聊天时选择使用。"）+ 刷新 `Button outline icon-md` RefreshCcw
- Beta 徽章：`inline-flex h-6 items-center rounded-full border border-sky-500 px-2 text-ui-xs font-semibold text-sky-500`

## 5. 模型设置双栏页 ⬜
- 骨架（SectionLayout）：外层 `space-y-4`；面板 `overflow-clip rounded-xl border border-border bg-card` + `grid min-h-[36rem] grid-cols-[56px_1fr] md:grid-cols-[224px_minmax(0,1fr)]`；左栏 `min-w-0 border-r border-border`；右栏 `relative min-w-0 p-4 pb-20 sm:p-6 sm:pb-24`
- 左栏（Navigation）：aside `px-1.5 py-3 md:py-2 md:px-2`；组头 `flex h-7 items-center justify-between px-2 py-1` + `text-ui-sm font-semibold text-foreground-subtlest`（"智谱"/"自定义供应商"）；条目 `relative box-border flex h-8 w-full items-center gap-2 rounded-lg border px-2 py-1 text-left text-ui-base font-medium transition-colors`；选中 `border-border-hover bg-card-selected text-foreground`，未选 `border-transparent text-foreground hover:border-border-hover/60`；状态点 `size-2 fill-current`（未启用 subtlest/异常 warning/就绪 success）
- 右栏详情头（ProviderFamilyModeHeader）：`flex h-8 min-w-0 flex-wrap items-center justify-between gap-2`；左=ProviderLogo size-5 + `truncate text-ui-lg font-medium`；右=标签 `text-ui-base text-foreground-subtle`（"连接方式"）+ `SelectTrigger size="lg" min-w-0 max-w-fit flex-1`（个人套餐/体验套餐/团队套餐）
- 编程套餐卡（StatusCards L63）：`rounded-xl border border-border bg-surface p-4`；标题 `truncate text-ui-lg font-semibold leading-5`；`my-4 border-t border-border` 分隔；额度小卡 `min-w-0 flex-1 rounded-lg bg-surface p-3`（数值 text-ui-lg font-semibold、进度条 `mt-2 h-1.5 rounded-full bg-secondary`）
- 体验套餐卡（绿渐变）：`min-h-20 rounded-xl border border-border bg-[radial-gradient(circle_at_14%_12%,color-mix(in_srgb,var(--color-success)_24%,var(--color-background)_76%)_0%,color-mix(in_srgb,var(--color-success)_10%,var(--color-surface)_90%)_64%,var(--color-surface)_300%)] p-4`；徽章 pill `rounded-full border border-border bg-background px-2 py-0.5 text-ui-sm` "新用户体验"；主数值 `text-2xl font-bold leading-none`
- 个人（#4099ff 渐变）/团队（#0ea5e9）卡（Detail L874）：同构渐变（success→#4099ff→#0ea5e9）；标题 `text-ui-lg font-medium leading-6`；价格 `mt-1 block text-lg font-semibold leading-6`（"{price} 起"）；描述 `mt-0.5 block text-ui-base leading-5 text-foreground-subtle`（"适合个人开发者，独享 Coding Plan 额度。"/"适合团队协作，支持席位和集中结算。"）；＋添加供应商在页面右上操作区（非左栏底部）
