# 官方设置页·全部分区实现规格（源码提取）

> 来源：foxland/ZCode/packages/ui/src 逐文件提取（2026-09-26）。
> 姊妹篇 docs/official-spec-five-surfaces.md 已覆盖：空态、Composer 底栏、侧栏、设置页左导航、模型设置双栏页。
> 本篇覆盖**其余全部分区**；每区给出来源文件、结构树、Tailwind 类名原文、zh-CN 词条（key + 原文）、lucide 图标、空/加载态。
> 与预期不符处均如实标注「未找到/未使用」，不臆造。

---

## 0. 通用页骨架与共享控件

来源：
- `D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\SettingsPage.tsx`
- `D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\SettingsPageParts.tsx`
- `D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\SettingsHeaderBreadcrumb.tsx`

### 0.1 右内容区骨架（SettingsPage L1553-1952）
- 整页栅格：`relative grid h-screen min-h-full w-full grid-cols-[68px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] lg:grid-cols-[268px_minmax(0,1fr)]`
- 右列外层 `section`：`flex min-h-0 flex-col` + 桌面 `p-1 pl-0 pt-0`（Web `p-0`）
- 面板框 `data-settings-panel-frame`：`relative flex flex-col min-h-0 h-full border border-border bg-background` + Windows `rounded-[5px]`，其余 `rounded-xl`
- 面包屑行：`flex h-12 shrink-0` > `min-w-0 flex-1 [app-region:drag]`（右上角让位 `mr-12`，内联窗控平台 `mr-[134px]`）内嵌 `SettingsHeaderBreadcrumb`
- 滚动主区：`<main className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">`
- 内容列 `SETTINGS_FRAME_CONTENT_CLASSNAME`：`mx-auto w-full max-w-4xl px-4 pb-8 pt-0 lg:px-8 lg:pb-10`，本页再加 `flex flex-col gap-8`；子分区容器 `space-y-8`
- 大标题：`<h2 className="text-2xl font-semibold tracking-tight text-foreground lg:text-3xl">`（文案 = contentTitleId ?? titleId）
- Beta 徽章：`inline-flex h-6 items-center rounded-full border border-sky-500 px-2 text-ui-xs font-semibold tracking-normal text-sky-500 dark:border-sky-400 dark:text-sky-400`（仅 automations 有 titleBadgeId=`settings.automations.betaBadge`="Beta"）
- 左栏「返回工作区」钮（L1400）：`Button ghost size="lg"` `m-1 w-[calc(100%-0.5rem)] justify-start gap-2 rounded-xl px-1.5 text-foreground-subtle hover:bg-surface-hover hover:text-foreground max-lg:m-1 max-lg:size-10 max-lg:justify-center max-lg:px-0` + ArrowLeft size-4 + 词条 `workspace.backToWorkspace`
- 左栏底部 Rocket 引导钮（L1509）：`SettingsSidebarButton` + `mt-4 border border-dashed border-border hover:border-border-hover`，词条 `settings.onboarding`="引导"

### 0.2 设置项行 SettingsRow（SettingsPageParts L109-146）
- 行容器：`border-t border-border px-4 py-3 first:border-t-0`
- 网格：默认 `grid grid-cols-[minmax(0,1fr)_192px] items-center gap-4`；`controlLayout="wide"` 时 `grid-cols-1 sm:grid-cols-[minmax(0,1fr)_280px]`
- label：`text-ui-base font-medium text-foreground`；description：`mt-1 text-ui-base leading-6 text-foreground-subtle`
- 控件列：`flex w-full flex-nowrap items-center justify-end gap-2`；detail 非 wide 时另起 `mt-3`
- 组卡 SettingsGroupCard：`Card overflow-hidden rounded-xl border border-border bg-card py-0 shadow-none`（CardContent `space-y-0 px-0`）
- SettingsBadge：`rounded-md bg-surface px-2.5 py-1 text-ui-base font-medium text-foreground-subtle`
- 页内通用开关 = `Switch` 组件；下拉 = `Select` + `SelectTrigger size="lg"`（常规宽度 `w-[260px] min-w-0 justify-between`）
- 主题三档下拉项（settingsPageConfig THEME_MODES）：system=Monitor / zai-dark=Moon / zai-light=Sun，icon size-4

### 0.3 资源列表三件套
- `SettingsResourceGroupHeader`：`h3` `flex h-7 items-center gap-1.5 text-ui-base font-medium text-foreground` + 计数 `text-ui-sm font-normal text-foreground-subtle`；有 actions 时外层 `flex flex-wrap items-center justify-between gap-3`
- `SettingsResourceList`：容器 `overflow-hidden rounded-xl bg-surface`，行间 `h-px bg-border/50`
- `SettingsResourceHeaderActions`（SettingsResourceHeaderActions.tsx）：`flex flex-wrap items-center gap-2`；更多=MoreHorizontal `Button outline icon-md`（菜单项 Import=SquareArrowRightEnter / Export=Download）；刷新=RefreshCcw `Button outline icon-md`（refreshing 时 Loader2 animate-spin，tooltip 词条 `common.refresh`="刷新"）；新建=`Button default size="default"` `rounded-lg` + Plus（词条 `settings.create.action`="新建"）
- 搜索框 `SettingsSearchInput`：容器 `relative` + Search size-4 `pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground-subtle`；Input `h-9 rounded-xl pl-9`（type=search）；清除=X `Button ghost icon-sm` `absolute right-1 top-1/2 -translate-y-1/2 rounded-full text-foreground-subtle`，词条 `settings.search.clear`="清空搜索"
- 空/加载三态（PluginInstallEmptyState.tsx，`CONTAINER_CLASS_NAME = "rounded-xl border border-dashed border-border bg-transparent px-4 py-10 text-center"`）：
  - PluginLoadingState：CONTAINER + `text-ui-base text-foreground-subtle`（词条 `common.loading`="加载中..." / `common.connecting`="连接中..."）
  - PluginSearchEmptyState：同上
  - PluginInstallEmptyState：`flex flex-col items-center justify-center gap-3` + 标题 `text-ui-base font-medium text-foreground` + 描述 `text-ui-sm text-foreground-subtle` + actions `flex flex-wrap items-center justify-center gap-2`
- 表单壳与动作条：`SettingsFormActions` = `flex flex-col gap-2 pt-1 sm:flex-row sm:items-center` + 右侧 `flex items-center justify-end gap-2 sm:ml-auto`；`SettingsFormTextarea` 包 textarea（常用 `font-mono text-ui-base`）
- 作用域徽章 `SettingsScopeBadge`：`Badge variant="secondary"` `rounded-full border-border bg-surface text-ui-sm`，图标 size-3.5：workspace=Folder / user=UserRound / default=CircleDashed；词条 `settings.scope.user`="用户" / `settings.scope.workspace`="工作区" / `settings.scope.default`="默认" / `settings.scope.label`="作用域"
- 通用状态点 `StatusDot`：spinning=Loader2Icon `size-3 animate-spin`，否则 CircleIcon `size-2 fill-current`；tone：green=text-green-500 / amber=text-yellow-500 / red=text-red-500 / muted=text-muted-foreground / subtle=text-foreground-subtle
- 详情页分段切换 `SettingsSegmentedTabs`：TabsList `flex h-8 rounded-full bg-surface p-0.5 group-data-horizontal/tabs:h-8`；Trigger `h-7 flex-none rounded-full border-transparent bg-transparent px-2.5 text-ui-base font-medium text-foreground-subtle data-active:border-transparent data-active:bg-background data-active:text-foreground data-active:shadow-none dark:data-active:*`
- 分区跳转子状态销毁：`settingsSectionNavigationVersion` 作为各分区 `key`，切分区即重建（编辑视图不会残留）

---

## 1. 使用统计（第一优先：应用用量 + 个人套餐）

来源：
- `D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\SettingsPage.tsx`（tab 组装 L137-214、L1640-1646）
- `D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\UsageStatsSection.tsx`
- `D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\usage-stats\`（AppUsagePanel / UsageHeatmap / UsageHeatmapCells / usageStatsUiParts / UsageStatsErrorNotice / UsageChartLoadBoundary / appUsageChartPalette / AppUsageDailyModelTrendChart / AppUsageModelUsagePieChart / CodingPlanUsagePanel）
- `D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\hooks\useUsageStats.ts`
- `D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\shared\src\usage-stats.ts`

### 1.1 页头 tab（真实形态）
- 大标题右侧、与标题同行：`SettingsUsageProviderTabs` = `flex items-center gap-1.5`，每 tab 一个 `SegmentPill`：`rounded-full px-3 py-1 text-ui-base font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-input-border-focused`，active `bg-selected text-foreground`，非 active `text-foreground-subtle hover:bg-hover hover:text-foreground`
- tab 列表：固定首项 `settings.usage.tab.appUsage`="应用用量"（id="app"）；其余为 Coding Plan 来源 tab（默认 `settings.usage.tab.codingPlan`="个人套餐"，多个人来源/团队来源时显示来源名）。无套餐来源时 Coding Plan tab 不渲染，回退 app
- ⚠️ 与预期差异：没有「套餐用量」这个 tab 文案；官方是「个人套餐」。tab 不是 TabsList 而是 SegmentPill 胶囊按钮（data-testid=`TID_SETTINGS_USAGE_TAB`+id）

### 1.2 应用用量 AppUsagePanel（真实形态，⚠️ 无六张指标卡网格）
结构（`space-y-5`，自上而下）：
1. **累计汇总条 `AppUsageLifetimeSummaryStrip`**：`section flex flex-col overflow-hidden rounded-xl bg-surface sm:flex-row sm:items-center`；5 格，格间 `hidden h-7 w-px bg-border sm:block`；每格 `min-w-0 flex-1 px-4 py-3 text-center`，数值 `truncate text-ui-lg font-medium text-foreground`，标签 `mt-1 truncate text-ui-base text-foreground-subtle`。五项：
   - `settings.usage.lifetimeTotalTokens`="累计 Token 数"（formatSummaryCompactTokenUsage，zh 下数字与万亿单位间加空格）
   - `settings.usage.lifetimePeakTokens`="峰值 Token 数"
   - `settings.usage.longestSession`="最长聊天时长"（formatAppUsageDuration：X 天 X 小时 X 分，词条 `settings.usage.duration.day/hour/minute`）
   - `settings.usage.currentStreak`="当前连续天数"（`{n} 天`）
   - `settings.usage.longestStreak`="最长连续天数"
   - ⚠️ 用户预期的六卡（tokens 用量/会话数量/消息数量/活跃天数/最常用模型+占比）**不是当前组件形态**；词条 `settings.usage.totalTokens`="tokens 用量"、`settings.usage.sessions`="会话数量"、`settings.usage.messages`="消息数量"、`settings.usage.activeDays`="活跃天数"、`settings.usage.favoriteModel`="最常用模型"、`settings.usage.favoriteModelShare`="占比 {share}" 在 zh-CN/en-US 中存在但**当前源码无组件引用**（仅 currentStreak 被汇总条使用）
2. **活跃热力图 UsageHeatmap**（`lifetimeSnapshot.heatmap.weeks.length > 0` 才渲染）：
   - 卡容器 `space-y-4` > `rounded-xl bg-surface px-3 py-3`；头行 `mb-3 flex items-center justify-between gap-3`：标题 h3 `min-w-0 truncate text-ui-base font-medium text-foreground` 词条 `settings.usage.heatmapTitle`="Token 活动"；右侧模式 Tabs（同 USAGE_STATS_TABS 类，见下）：每日/每周/累计（`settings.usage.heatmap.range.daily/weekly/cumulative`）
   - 52 周网格：`grid w-full gap-x-0.5` + `gridTemplateColumns: repeat(52, minmax(0,1fr))`；每列 `flex min-w-0 flex-col gap-1`；每格 `aspect-square w-full min-w-0 rounded-[4px] border transition-transform hover:scale-110 hover:border-border-border-hover`（有用量 `border-border`，无 `border-transparent`；weekly/cumulative 模式整列 hover `group-hover/usage-heatmap-column:border-border-hover`）
   - 5 档色阶：`--color-usage-heatmap-0..4`（level 0-4，`levelForValue = ceil(value/max*4)` 截 1..4）；Ⓐ 蓝色系由主题变量定义（styles.css，未在组件内写死颜色）
   - 月份标签行：`mt-3 grid w-full gap-x-0.5` 同列数，每标签 `min-w-0 truncate text-ui-sm text-foreground-subtle` + `gridColumn: span {n}`；最多显示 12 个月
   - tooltip：ControlHintTooltip 包整列或单格；文案 `settings.usage.heatmapCell`="{date}\n{tokens} tokens · {turns} 轮消息"、`heatmapToolCell`="{date}\n{tokens} tokens · {tools} 次工具"、weekly/cumulative 变体（`heatmapWeeklyCell`/`heatmapWeeklyToolCell`/`heatmapCumulativeCell`/`heatmapCumulativeToolCell`）
   - ⚠️ 「较少 □□□□□ 较多」图例：词条存在（`settings.usage.heatmap.less`="较少" / `settings.usage.heatmap.more`="较多" / `settings.usage.heatmap.intensity`="峰值强度"）但**当前源码无任何组件渲染该图例**（未找到）
3. **时间范围行**：`flex flex-wrap items-center justify-between gap-2`；左 label `text-ui-base font-medium text-foreground` 词条 `settings.usage.appUsageRangeTitle`="时间范围"；右 segmented `AppUsageRangeTabs`（`shrink-0`）：
   - TabsList `USAGE_STATS_TABS_LIST_CLASS` = `flex h-7 rounded-full bg-surface p-0.5 group-data-horizontal/tabs:h-7`
   - Trigger `USAGE_STATS_TABS_TRIGGER_CLASS` = `h-6 flex-none justify-center rounded-full border-transparent bg-transparent px-2.5 py-0 text-ui-sm font-medium text-foreground-subtle data-active:border-transparent data-active:bg-background data-active:text-foreground data-active:shadow-none dark:data-active:*`
   - 选项 `APP_USAGE_RANGES`=["all","7d","30d"]，UI 过滤掉 "all"，只显示 `settings.usage.range.7d`="近 7 日" / `settings.usage.range.30d`="近 30 日"
   - ⚠️ “切换统计周期”tooltip：**未找到**（无 tooltip 包裹）
4. **每日 Token 趋势图 AppUsageDailyModelTrendChart**（lazy + UsageChartLoadBoundary）：`section space-y-3 rounded-xl bg-surface p-4`；标题 `text-ui-base font-medium text-foreground` 词条 `settings.usage.dailyChartTitle`="每日 Token 趋势图"；图例行 `mb-3 flex flex-wrap items-center gap-x-3 gap-y-2`（色块 `size-2.5 rounded-sm` + `truncate text-foreground-subtle`，top 6 模型，色 `--color-usage-chart-1..6`）；Recharts LineChart，`ChartContainer h-60 w-full`，margin {top:8,right:24,left:24}，Line strokeWidth=2 dot=false activeDot r=4，Y 轴隐藏、X 轴稀疏刻度；tooltip 数值 `font-mono font-medium tabular-nums` + 单位 tokens（`settings.usage.tokenUnit`="tokens"）；空态/零用量 → UsageEmptyState
5. **模型用量饼图 AppUsageModelUsagePieChart**（lazy）：`section space-y-3 rounded-xl bg-surface p-4`；标题词条 `settings.usage.modelChartTitle`="模型用量"；`grid gap-4 px-3 py-3 md:grid-cols-2`：左环形图（`relative mx-auto h-56 w-full max-w-64 md:h-64 md:max-w-72`，Pie innerRadius 56% outerRadius 86% paddingAngle 2 stroke surface 2px，中心叠字 `text-ui-sm font-semibold`/`text-foreground-subtle`=总量+tokens）；右图例列表 `grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-b border-border/70 py-2 last:border-b-0`（色块 size-2.5 + 模型名 `font-mono text-ui-sm` + 占比 `formatPercent` + 次行 tokens 值 `col-start-2`）
6. **刷新钮**：`flex justify-end` > `Button outline size="sm" h-8 rounded-md bg-background` + RefreshCcw size-3.5 + `settings.usage.refresh`="刷新"
- 空/加载态 `UsageEmptyState`：`rounded-xl border border-dashed border-border px-4 py-10 text-center` > 标题 `text-ui-base font-medium text-foreground` + 描述 `mt-2 text-ui-base text-foreground-subtle`；加载 `settings.usage.loadingTitle`="正在统计中" + `settings.usage.appUsageLoadingDescription`="正在读取本地应用会话历史，可能需要一点时间。"；空 `settings.usage.emptyTitle`="还没有可展示的数据" + `settings.usage.emptyDescription`="当前区间暂无可展示的用量数据。"
- 错误条 UsageStatsErrorNotice：`flex w-fit min-w-0 items-center gap-1.5 text-ui-base`；团队套餐业务错误 InfoIcon size-3 text-warning + 文字 text-warning；凭据错误 AlertTriangle text-warning + 按钮 `Button outline size="sm" h-7 rounded-md bg-background` 词条 `settings.usage.checkApiKey`="检查账号"（点击跳 modelProvider）；普通错误 text-destructive

### 1.3 个人套餐 CodingPlanUsagePanel（Tab2 形态）
结构（`space-y-5`）：
1. **剩余额度 CodingPlanQuotaCards**：头行左 h3 `text-ui-lg font-medium text-foreground` 词条 `settings.usage.quotaTitle`="剩余额度" + 重置机会徽章；右 `text-ui-base text-foreground-subtle` 最近刷新时间（`settings.usage.lastRefreshTime`="最近刷新时间：{time}"）+ `Button ghost icon-sm` RefreshCw size-3.5（aria `settings.usage.refresh`）
   - 布局 `flex flex-col gap-3 lg:flex-row`；每卡 `min-w-0 flex-1 rounded-xl bg-surface/70 p-4`：标签行 `flex min-h-5 min-w-0 items-center gap-1`（`text-ui-base text-foreground`；serverMcp 卡带 InfoIcon 按钮 size-4，tooltip `sidebar.usage.plan.zcodeMcpDescription`="ZCode 预置插件 MCP 每日合计额度"）→ 数值行 `mt-1 flex items-baseline gap-1.5`（`text-ui-xl font-semibold` 百分比 + 重置时间 `text-ui-base text-foreground-subtle`）→ 进度条 `mt-3 h-2 overflow-hidden rounded-full bg-background` > 填充 `min-w-2 h-full rounded-full transition-[width] duration-500 ease-out`（色 usage-chart-1/2/3/5）
   - 四类卡：`settings.usage.entitlementFiveHourUsage`="5 小时剩余" / `entitlementWeeklyUsage`="每周剩余" / `entitlementMonthlyMcpUsage`="工具调用" / `entitlementServerMcpUsage`="ZCode MCP"
2. **活跃度 CodingPlanActivitySection**：`section space-y-4` > h3 `text-ui-lg font-medium` 词条 `settings.usage.activityTitle`="活跃度"；同款五格汇总条（累计 Token 数/峰值 Token 数[带 InfoIcon tooltip 峰值日期 formatFullDay]/累计使用时长 `settings.usage.totalUsageDuration`/当前连续天数/最长连续天数）；热力图复用 UsageHeatmap（countMetric="tools"）
3. **用量趋势 CodingPlanUsageTrendsSection**：`section space-y-5`；头行 h3 `text-ui-lg font-medium` 词条 `settings.usage.trendsTitle`="用量趋势" + 右侧 CodingPlanRangeSelector（SegmentedTabs：`settings.usage.codingPlanRange.7d`="近 7 日"/`30d`="近 30 日"）
   - 明细区 `CodingPlanUsageDetailSection`：卡 `rounded-xl bg-surface/70 p-3`；控制行：积分/用量 SegmentedTabs（`codingPlanMetric.credits`="积分消耗"/`usage`="用量消耗"，仅积分数据存在时）+ 分隔 `h-4 w-px bg-border` + 模型/工具 SegmentedTabs（`codingPlanSubject.model`="模型"/`tool`="工具"）；系列图例行（消耗总量按钮 + 最多 8 个系列复选，复选框 `flex size-4 rounded border`，选中色=系列色+Check size-3，最多选 3）；CodingPlanUsageBarChart
   - 积分摘要三卡 `CodingPlanUsageDetailSummary`：`grid gap-3 sm:grid-cols-3`，卡 `rounded-xl bg-surface/70 p-4`（值 `text-ui-lg font-medium` + 标签 `mt-1 text-ui-base text-foreground-subtle` + 环比 `text-success`/`text-destructive`）；词条 `settings.usage.cacheHitRate`="Cache 命中率" / `creditsTotal`="积分总数" / `averageDailyCredits`="日均积分"
4. **系统健康度 CodingPlanHealthSection**：h3 `settings.usage.healthTitle`="系统健康度" + 右 `settings.usage.healthRange.7d`="近 7 日"；卡 `rounded-xl bg-surface/70 p-3` > CodingPlanUsageLineChart（两序列 `healthProMaxDecode`="Max&Pro 高峰期平均 Decode 速度"/`healthLiteDecode`="Lite 高峰期平均 Decode 速度"）
- 无来源空态：`settings.usage.codingPlanCurrentConnectionTitle`="当前连接方式未使用编程套餐" + description="将当前工作区模型连接方式切换为个人套餐或团队套餐后，即可在这里查看对应额度和用量。"

### 1.4 数据源字段（协议层）
- hook：`useAppUsageStats(range)` → `usageStatsService.getAppUsageSnapshot({range, timeZone})`；`useCodingPlanUsageStats(range, opts)` → `getCodingPlanUsageSnapshot(...)`（模块级 WeakMap TTL 缓存 in-flight 合并）
- `AppUsageSnapshot`（zod schema，source="agent-db"）：`{ range, generatedAt, timeZone, summary, heatmap, dailyModelUsage[], models[], tools[] }`
- `appUsageSummarySchema`：totalTokens/inputTokens/outputTokens/reasoningTokens/cacheCreationTokens/cacheReadTokens/cacheHitRate/totalSessions/totalTurns/toolCallCount/toolErrorRate/modelErrorRate/avgTimeToFirstTokenMs/avgTurnDurationMs/activeDays/currentStreakDays/longestSessionMs/longestStreakDays/peakDayTokens/favoriteModel{modelId,totalTokens,share}|null
- `appUsageHeatmapCellSchema`：{date, level:0|1|2|3|4, totalTokens, turnCount, toolCallCount}；week={weekIndex, days:(cell|null)[]}；heatmap={startDate,endDate,maxTokens,weeks}
- `appUsageModelUsageSchema`：{modelId|null, totalTokens, inputTokens, outputTokens, requestCount, share}
- 图表色：`--color-usage-chart-1..6`（appUsageChartPalette APP_USAGE_MODEL_CHART_COLORS）
- 工具计数说明（源码注释）：Coding Plan 远端只提供 mcpCalls，App Usage 才有真实消息轮数 → UsageHeatmap countMetric 默认 "turns"

---

## 2. 记忆（Memory）

来源：`D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\MemorySettingsSection.tsx`、`MemorySettingsViewer.tsx`
图标：无分区级 icon（导航 Brain，见 five-surfaces §4）。

结构（`space-y-6`）：
1. 开关卡 SettingsGroupCard > SettingsRow：label `settings.memory.workspaceMemory`="工作区记忆"，description `settings.memoryDescription`="在工作区中保存并复用长期上下文，新会话生效。开启后可能增加模型调用和 Token 成本。"；控件 Switch（testId `TID_SETTINGS_MEMORY_SWITCH`）
2. 非桌面提示：`rounded-xl border border-dashed border-border bg-transparent px-4 py-8 text-center text-ui-base text-foreground-subtle` 词条 `settings.memory.viewer.localOnly`="记忆详情仅支持在本地桌面端查看，请前往本地桌面端的"记忆"设置。"
3. Viewer（memoryEnabled 且桌面端）：`section space-y-4`
   - 工具行：`flex min-w-0 flex-wrap items-center justify-between gap-3`；左=PluginScopeMenu（项目切换，workspace 选项）+ 分隔 `h-4 w-px bg-border` + 计数 `text-ui-sm text-foreground-subtle`（`settings.memory.viewer.memoryCount.one/other`="{count} 条记忆"）；右=SettingsSearchInput `containerClassName="w-full sm:w-64"` placeholder `settings.memory.viewer.searchPlaceholder`="搜索记忆文件…"
   - 搜索空态：PluginSearchEmptyState `settings.memory.viewer.searchEmpty`="没有匹配的记忆文件。"
   - 列表头：h3 `text-ui-base font-medium text-foreground` 词条 `settings.memory.viewer.files`="文件" + SettingsResourceHeaderActions（刷新，label `settings.memory.viewer.refresh`="刷新"）
   - 文件行：`flex min-w-0 items-center hover:bg-hover`；图标格 `flex size-9 shrink-0 items-center justify-center rounded-xl bg-background`（FileDisplayIcon size-4）；名称 `block truncate text-ui-base font-medium text-foreground`；更新时间 `mt-0.5 block truncate text-ui-sm text-foreground-subtle`（formatMemoryUpdatedAt：刚刚/今天 {time}/{weekday} {time}/{date} {time}）；右侧 WorkspaceEditorButtonGroup `mr-3 shrink-0`
- 加载/空态：同 dashed 容器；`settings.memory.viewer.loading`="正在加载记忆…" / `settings.memory.viewer.empty`="暂无已保存的工作区记忆"；错误用 Alert 组件直出
- 排序：项目顺序以 settings.json recentProjects 为准（slug 匹配、歧义丢弃），打开中的 workspace 只补充未持久化项

---

## 3. 技能（SkillsSection）

来源：`D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\SkillsSection.tsx`（由 PluginsSection mode="skill" 承载；设置页无独立 Skills 入口）
图标：WandSparkles size-4（行头像 fallback）。

结构（`space-y-4`）：
- 远端同步钮（连接远端 target 时）：`flex justify-end` > `Button outline icon-lg` UploadCloud size-3.5，tooltip `settings.skills.remoteSync.open`="同步 Skill"；远端提示条 `rounded-lg border border-border bg-card px-3 py-2 text-ui-base text-foreground-subtle` 词条 `settings.skills.remoteContext`="当前远端工作区：{target}"
- 诊断条（diagnostics>0）：`overflow-hidden rounded-lg border border-amber-500/40 bg-amber-500/10 text-ui-base text-foreground`；头按钮 ChevronDown/Right size-3.5 + AlertTriangle size-3.5 text-amber-500 + `flex-1 truncate font-medium`（`settings.skills.diagnostics.summary`="技能加载诊断：{errorCount} 个错误，{warningCount} 个警告"）；展开列表 `space-y-1 border-t border-amber-500/30 px-3 py-2`，severity 徽标 `text-ui-xs font-semibold uppercase tracking-wide`（error=text-destructive/warning=text-amber-500）
- 用户级限制条：`rounded-lg border border-border bg-card px-3 py-2 text-ui-base text-foreground-subtle` 词条 `settings.skills.userScopeDesktopOnly`="当前阶段用户级技能仅支持桌面端。"
- 列表区 `space-y-6` > section `space-y-4`：SettingsResourceGroupHeader（`settings.plugin.skills.installed`="已安装"+计数）+ actions=SettingsResourceHeaderActions（刷新/导入[MoreHorizontal 菜单]/新建 skill-creator 引导）
- 技能行（`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 transition-colors hover:bg-hover`）：
  - 头像：plugin 作用域=PluginStoreAvatar size-9 bg-background；否则 `flex size-9 shrink-0 items-center justify-center rounded-xl bg-background text-foreground-subtle` + WandSparkles size-4
  - 名称 `truncate text-ui-base font-medium text-foreground`；描述 `mt-0.5 truncate text-ui-sm text-foreground-subtle`（无则 `settings.skills.noDescription`="暂无描述"）
  - 右侧（非插件技能）：Switch（启用开关）+ 删除 `Button ghost icon-sm text-foreground-subtle hover:bg-destructive/10 hover:text-destructive` + Trash2 size-3.5（`common.delete`="删除"）
- 空态 PluginInstallEmptyState：`settings.plugin.skills.emptyInstalledTitle`="尚未安装技能" + `emptyInstalledDescription`="新建技能，或从外部 Agent 导入已有技能。"；按钮组：新建 `Button default lg` + Plus + `settings.plugin.skills.newSkill`="新建技能"；导入 `Button outline lg` + Import + `settings.skills.import.action`="导入"
- 详情 = Dialog（非页面导航）：`DialogContent max-h-[min(80vh,640px)] max-w-xl overflow-hidden p-0`；头 `border-b border-popover-border px-4 pt-4 pb-3` 标题 `truncate pr-8 text-ui-lg`；体 `min-h-0 space-y-4 overflow-auto px-4 py-5`；两列字段 `grid grid-cols-2 gap-x-6 gap-y-3`（范围/状态/版本/Slug/发布时间/Owner ID[col-span-2]/路径[col-span-2，Button link mono + ExternalLink size-3]）；词条：detail.description="描述"、detail.scope="范围"、detail.status="状态"、detail.enabled="已启用"、detail.disabled="已停用"、detail.version="版本"、detail.slug="Slug"、detail.publishedAt="发布时间"、detail.ownerId="Owner ID"、detail.path="文件路径"、detail.openPath="打开"；scope 标签：`settings.skills.scope.personal`="个人" / `scope.plugin`="插件" / `scope.workspaceFallback`="项目"

---

## 4. 子智能体（SubagentsSection）

来源：`D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\SubagentsSection.tsx`
图标：Bot size-4（行头像 fallback）、Trash2 size-3.5、Check（工具复选）、Plus。

### 4.1 列表态（`space-y-6`）
- 工具行：PluginScopeMenu（用户/各本地 workspace，仅 Local）+ 分隔 `hidden h-4 w-px bg-border sm:block` + 标题行 `flex h-7 items-center gap-1 px-3 text-ui-base font-medium text-foreground`（`settings.subagents.title`="子智能体" + 计数 `text-ui-sm text-foreground-subtle`）+ SettingsSearchInput（`w-full sm:ml-auto sm:w-64`，placeholder `settings.subagents.searchPlaceholder`="搜索子智能体..."）
- 错误条：`rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-ui-base text-destructive`；模型加载失败同款 + 重试 Button ghost sm（`common.retry`="重试"，`settings.subagents.modelLoadFailed`="模型列表加载失败。"）
- 分组 section（各 `space-y-4`）：`settings.subagents.group.user`="已安装" / `group.builtIn`="内置子智能体" / 插件组（插件名）；每组 SettingsResourceGroupHeader + 右侧 SettingsResourceHeaderActions（刷新/新建）
- 行 `AgentListRow`（`grid items-center gap-3 px-4 py-3 transition-colors hover:bg-hover`，列 [auto_minmax(0,1fr)_auto]，有模型覆盖控件时响应式加列）：
  - 头像 PluginStoreAvatar size-9 bg-background（fallback Bot size-4）+ 右下角色点 `-bottom-1 -right-1 size-3.5 rounded-full border border-card bg-card p-px`
  - 名称 `truncate text-ui-base font-medium text-foreground` + AgentBadge（模型徽标/`settings.subagents.toolsCount`="{count} 个工具"，全部工具=`settings.subagents.tools.all`）；描述 `mt-0.5 line-clamp-2 text-ui-sm text-foreground-subtle`（`settings.subagents.noDescription`="暂无描述"）
  - 右侧：行内模型覆盖控件（继承默认 `settings.subagents.model.defaultMain`="继承默认"/选择模型 `model.select`）+ Switch（aria `settings.subagents.toggleAria`）+ 删除 `Button ghost icon-md` + Trash2 size-3.5（仅用户可编辑项）
- 空态：PluginInstallEmptyState title=`settings.subagents.empty`="没有找到子智能体" description=`addDescription`；按钮 `Button default lg` + Plus + `settings.create.action`="新建"

### 4.2 新建/编辑整页（isFormView）
- SettingsBreadcrumbReporter + 页头：h3 `text-ui-xl font-semibold text-foreground`（`settings.subagents.edit`="编辑子智能体"/`addNew`="新建子智能体"）+ 描述 `text-ui-base text-foreground-subtle`
- 表单 `form space-y-3 rounded-xl border border-border p-4`：
  - 右上作用域：label `text-ui-base text-foreground-subtle`（`settings.scope.label`）+ PluginScopeMenu（编辑时 disabled）
  - 三列行 `grid gap-3 md:grid-cols-[minmax(12rem,14rem)_auto_minmax(0,1fr)] md:items-start`：名称 Input size="lg"（placeholder "code-reviewer"）+ 错误 `text-ui-base text-destructive`；颜色单选 `relative inline-grid w-56 grid-cols-8 rounded-lg border border-input-border bg-input p-1` + 滑块 `pointer-events-none absolute top-1 size-6 rounded-full border border-border-hover bg-surface shadow-xs transition-[left]` + 色点 `size-3.5 rounded-full`；模型=ModelConfigSelect（trigger `h-8 w-fit max-w-full min-w-0 justify-between rounded-lg border border-input-border bg-input px-3 py-1.5 ...`）+ SubagentReasoningField
  - 描述 Input；可用工具：Select（`settings.subagents.form.tools.mode.all`="默认所有权限"/`custom`="自定义可用工具"）+ 自定义时 `rounded-lg border border-border bg-card p-1` > `grid max-h-72 gap-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3` 的 ToolCheckbox（`flex min-w-0 items-center gap-3 rounded-md px-2 py-2 hover:bg-surface-hover`，复选框 `flex size-4 rounded-sm border` 选中 `border-primary bg-primary text-primary-foreground` + Check size-3.5，高危工具尾点 `size-1.5 rounded-full bg-destructive`）
  - 系统提示词 SettingsFormTextarea rows=3 `max-h-56 min-h-16 resize-y`
  - 注入 AGENTS.md 行：`flex items-center justify-between gap-4 rounded-lg border border-border bg-card px-3 py-2.5`（label `text-ui-base font-medium` + Switch）
  - SettingsFormActions：左删除 `Button link lg px-0 text-destructive`（Trash2 size-3.5）+ 右保存 `Button default lg`（`common.save`="保存"/`common.saving`="保存中..."）+ 取消 `Button ghost lg`
- 校验词条：`form.validation.nameLength`="长度必须在 {min} 到 {max} 个字符之间"（3-50）、`nameCharacters`="仅允许使用字母、数字和连字符"、`descriptionRequired`="描述不能为为空"（原文"描述不能为空"）、`promptRequired`="系统提示词不能为空"、`modelUnavailable`="保存前请选择可用模型"、`thoughtLevelUnavailable`="请选择当前模型支持的推理档位"
- 描述词条：`settings.subagents.addDescription`="填写子智能体名称、工具和系统提示词，保存后返回列表。"；`editDescription`="修改子智能体配置，保存后返回列表。"

---

## 5. 插件能力外壳（PluginsSection：插件/MCP/技能/命令 四合一）

来源：`D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\PluginsSection.tsx`、`InstalledPluginManagement.tsx`
说明：SettingsPage 按 activeSection 分别渲染 `<PluginsSection>`（无 mode=plugin/mcp/skill/command 四种）；mode=plugin 时才显示三个 tab。

- 顶部工具行（编辑器未开时）：PluginScopeMenu + 分隔 `hidden h-4 w-px bg-border sm:block` + 搜索框；mode=plugin 用 TabsList `variant="line" className="h-7 max-w-full gap-1 overflow-x-auto p-0"`，Trigger `h-7 flex-none rounded-full px-3 hover:bg-hover data-active:!bg-selected data-active:hover:!bg-hover after:hidden`，tab 文案+计数（选中计数 `text-ui-sm text-foreground-subtle`，未选 `text-ui-sm text-foreground-subtlest`）；tab 词条 `settings.plugin.tab.plugins`="插件" / `tab.mcps`="MCP" / `tab.skills`="技能" / `tab.commands`="命令"
- 非 plugin 模式：标题行 `flex h-7 items-center gap-1 px-3 text-ui-base font-medium text-foreground`（tab 名+计数）
- 无工作区提示 EmptyState：`rounded-xl border border-dashed border-border px-4 py-8 text-center text-ui-base text-foreground-subtle` 词条 `settings.plugin.noWorkspace`="请先打开工作区以管理能力。"

### 5.1 插件 tab（PluginList，section `space-y-6` aria-labelledby）
- 头行：h3（同上组头样式，`settings.plugin.plugins.installed`="已安装"+计数）+ 右侧：远端同步钮 UploadCloud `Button outline icon-md`（`settings.plugins.remoteSync.open`="同步 Plugin"）、SettingsResourceHeaderActions（刷新）、user 作用域追加「浏览插件」`Button outline`（`settings.plugin.plugins.browse`="浏览插件"，testId TID_PLUGIN_STORE_BROWSE，点击 requestPluginStoreOpen 返回商店）+ PluginAddMenu（新建/添加市场）
- workspace 作用域提示：`rounded-lg border border-border bg-card px-3 py-2 text-ui-sm text-foreground-subtle` 词条 `settings.plugins.scope.workspaceHint`="这里的修改仅影响当前工作区，并会覆盖 User 默认。"
- 插件行（`group/plugin-row flex min-w-0 items-center gap-3 px-4 py-3 transition-colors hover:bg-hover`）：
  - PluginStoreAvatar size-9 bg-background；名称 `min-w-0 truncate text-ui-base font-medium text-foreground` + PluginStoreUpdateBadge；描述 `mt-0.5 line-clamp-1 text-ui-sm text-foreground-subtle`；作用域徽章 SettingsScopeBadge（label：`settings.plugins.scope.userDefault`="User 默认"/`inheritedUser`="继承 User 默认"/`workspaceOverride`="本工作区覆盖"）
  - 右侧：更新钮 PluginStoreUpdateButton；MoreHorizontal 菜单 `Button ghost icon-sm text-foreground-subtle opacity-0 group-hover/plugin-row:opacity-100`（更新=RefreshCw size-4 / 恢复 User 默认=RotateCcw / 卸载=Trash2 destructive）；Switch（toggle 词条 `settings.plugins.toggle.enable/disable/pending/enabled/disabled/workspaceEnabled/workspaceDisabled`）+ 切换中 Loader2 size-4 animate-spin
- 内置插件组：h3 `settings.plugin.plugins.builtIn`="内置"+计数，同款行
- 不可用电脑占位行：`overflow-hidden rounded-xl bg-surface` > 行 `flex min-w-0 items-center gap-3 px-4 py-3 text-foreground-subtle`（Monitor 图标格 `size-9 rounded-lg bg-background` + 标题/描述 + 徽章 `rounded-md bg-background px-2 py-1 text-ui-xs font-medium text-foreground-subtle`）；词条 `settings.computerUse.unsupported.badge`="当前环境不可用" 等
- 空态：`settings.plugin.plugins.emptyInstalledTitle`="尚未安装插件" + `emptyInstalledDescription`="浏览并安装插件，以添加 MCP、技能及更多能力。" + 浏览插件按钮
- 详情：复用 PluginStoreDetailView 整页 + 高级区（PluginStoreAdvancedSection：警告 PluginWarningList、根路径 PluginDetailRow、PluginHookDetails、PluginConfigControls）；面包屑 SettingsBreadcrumbReporter
- 卸载确认 PluginUninstallConfirmDialog
- InstalledPluginManagement 提供 PluginDetailRow/PluginHookDetails/PluginWarningList（label `text-ui-base font-medium`+值 `break-words text-ui-base text-foreground-subtle` 形态）

### 5.2 market 入口形态
- 设置页插件 tab 的「浏览插件」「添加市场」都调用 `requestPluginStoreOpen({returnScopeKey:"user", intent})` 然后 `onBack()` 离开设置页；返回时经 `pluginNavigationOrigin === "plugin-store"` 显示面包屑「插件」并保留详情层级
- 商店本体（PluginStorePage/ListView/DetailView/Card）属商店页，不在本篇展开

---

## 6. MCP 服务器（McpSettingsSection + McpServerList + McpServerForm）

来源：`D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\McpSettingsSection.tsx`、`McpServerList.tsx`、`McpServerForm.tsx`、`mcpSettingsShared.ts`
说明：由 PluginsSection mode="mcp" 承载（导航项 icon=Cable，标题 `settings.mcpTitle`="MCP 服务器"）。

### 6.1 列表（`space-y-4`）
- 远端同步钮/提示条同插件（`settings.mcp.remoteContext`="当前远端工作区：{target}"、`settings.mcp.remoteSync.open`）
- section（`space-y-4`，data-mcp-plugin-group="installed"）：SettingsResourceGroupHeader（`settings.plugin.mcp.installed`="已安装"+计数）+ actions=SettingsResourceHeaderActions（刷新[refreshingStatusList]/导入[MoreHorizontal 菜单，`settings.mcp.import.open`="从外部 Agent 导入 MCP 服务器"]/新建）
- `McpServerItem` 行（`grid cursor-default grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 transition-colors` + 可编辑 hover:bg-hover）：
  - 头像格 `relative flex size-9 shrink-0 items-center justify-center rounded-xl bg-background text-foreground-subtle` + Cable size-4 + 右下角状态点 `absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full bg-background`
  - `McpStatusDot`：connected=text-green-500 CircleIcon size-2.5 fill-current；connecting=Loader2Icon size-3 animate-spin text-yellow-500；error=text-red-500；disabled/unknown=text-foreground-subtlest；tooltip=失败原因/`settings.mcp.status.connectedReason`="已连接并可用。"/`connectingReason`="正在连接 MCP runtime。"/`disconnectedReason`="MCP 服务器当前未连接。"/`unknownReason`="暂时无法获取 MCP 服务器状态。"
  - 名称 `truncate text-ui-base font-medium text-foreground` + ScopeBadge（hideMetadata 时不显示）+ 工具数 pill `inline-flex rounded-md bg-surface px-1.5 py-0.5 text-ui-sm text-foreground-subtle ring-1 ring-border`（`settings.mcp.status.toolCount`="{count} 个工具"）
  - 描述 `mt-1 truncate text-ui-sm text-foreground-subtle`（`{type} · {url}` 或 `{type} · {command} {args}`）；error 时 McpFailurePresentation（`settings.mcp.failure.config_invalid`="MCP 配置无效，请检查服务器配置。"等）
  - 右侧：授权钮 `Button link size="sm" text-sky-500 hover:text-sky-600 dark:text-sky-400` + ExternalLink size-4（`settings.mcp.oauth.openAuthorization`="打开授权"）+ Switch
- 插件 MCP 组（PluginMcpServerList）：同布局；状态标签来自 `settings.mcp.plugin.active`="插件内置"/`connecting`/`connected`/`disconnected`/`disabled`="插件未启用"/`unavailable`="未加载"/`authorizationRequired`="需要授权" 等
- 空态（McpServerList 内置）：`overflow-hidden rounded-xl border border-dashed border-border` > `flex flex-col items-center justify-center gap-3 px-4 py-10 text-center` + 标题 `settings.mcp.emptyTitle`="还没有 MCP 服务器" + 描述 `emptyDescription`="添加一个 MCP 服务器，让 Agent 获得额外能力。" + `Button outline size="sm"` + Plus size-4 + `settings.mcp.create.open`="新建 MCP 服务器"
- 完全空态 PluginInstallEmptyState：`settings.plugin.mcp.emptyInstalledTitle`="尚未安装 MCP 服务器" + `emptyInstalledDescription`="手动新建服务器，或导入已有配置。"，按钮：新建 `settings.plugin.mcp.newServer`="新建 MCP 服务器"、导入 `settings.mcp.import.action`="导入"

### 6.2 表单（McpServerForm，编辑视图）
- 外层 `div space-y-4 rounded-xl border border-border p-4`；面包屑+页头 h3 `text-ui-xl font-semibold text-foreground`（`settings.mcp.form.createTitle`="新建 MCP 服务器"/`editTitle`="编辑 MCP 服务器"）+ 描述 `text-ui-base text-foreground-subtle`
- 字段 label `McpFormFieldLabel`：`mb-1 block text-ui-base font-medium text-foreground-subtle`
- 表单模式：名称 Input（编辑时 disabled，placeholder "my-mcp-server"）+ 右上作用域 McpScopeMenu；类型 Select `w-48`（stdio="stdio（本地命令）"/HTTP/SSE="SSE（Server-Sent Events）"）；超时 Input number placeholder "30000"（label `settings.mcp.form.timeoutMs`="超时时间 MS"）；协议版本 Select（`protocolVersion.auto`="自动（推荐）"/`legacy`="兼容旧版"/`modern`="v2"，value "2026-07-28"）；stdio：命令 Input（placeholder "npx"）+ 参数 Input（placeholder "-y @modelcontextprotocol/server-memory"，label `settings.mcp.form.args`="参数（空格分隔）"）；http/sse：URL Input（placeholder "https://mcp.example.com/mcp"）
- 折叠环境变量/请求头：触发钮 `flex items-center gap-1 text-ui-base text-foreground-subtle hover:text-foreground` + ChevronDown/Up size-3.5（label `settings.mcp.form.envOptional`="环境变量（可选）"/`headersOptional`="请求头（可选）"）；SettingsFormTextarea rows=4 font-mono（placeholder `{\n  "MY_API_KEY": "your-key"\n}`）
- JSON 模式：完整配置 SettingsFormTextarea rows=16 font-mono + 粘贴提示 `text-ui-base text-foreground-subtle`（pasteHintPrefix/Middle/Suffix，code 片段 `{"server-name": {...}}` / `{"mcpServers": {"server-name": {...}}}`）
- SettingsFormActions：左删除 link destructive + 保存 `Button size="lg"`（disabled=!canSave）+ 取消 ghost

---

## 7. 钩子（HooksSection + HooksList + HookForm）

来源：`D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\HooksSection.tsx`、`HooksList.tsx`、`HookForm.tsx`
图标：Anchor size-4（行头像/导航）、ShieldCheck size-3.5、Download size-3、Trash2 size-3.5、Plus。

### 7.1 列表（`space-y-6`，data-testid="hooks-settings-section"）
- 工具行：PluginScopeMenu + 分隔线 + 标题行（`settings.hooks.title`="钩子"+计数）+ SettingsSearchInput（placeholder `settings.hooks.searchPlaceholder`="搜索钩子..."）
- 信任通知 WorkspaceHookTrustNotice：词条 `settings.hooks.review.notice`="钩子可在沙盒外运行，因此，请审查最近安装或修改的所有钩子"
- 分组 HooksList：Installed=`settings.hooks.group.installed`="已安装" / Legacy=`settings.hooks.group.legacy`="旧版" / 插件组（插件名+PluginStoreAvatar）；每组头行 h3 + installed 组挂 SettingsResourceHeaderActions（刷新/新建）
- 行 `HookItemFrame`：`grid cursor-default grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]` + hover:bg-hover；图标格 `flex size-9 shrink-0 items-center justify-center rounded-lg bg-background text-foreground-subtle` + Anchor size-4
- 内容 HookContent：事件名 `truncate text-ui-base font-medium text-foreground`（可带 Badge `bg-surface text-foreground-subtle`=`settings.hooks.scopeUnknown`="作用域未知"）+ 命令 `mt-1 truncate font-mono text-ui-sm text-foreground-subtle`
- 已安装行右侧：信任钮 `Button outline size="sm"` + ShieldCheck size-3.5（`settings.hooks.review.trust`="信任"；不可用 title=`settings.hooks.review.unavailable`）+ Switch（未信任强制 off+disabled）
- 旧版行右侧：导入 `Button outline size="sm"` + Download size-3（`settings.hooks.import`="导入"；成功 toast `settings.hooks.imported`="Hook 已导入"）
- 空态：PluginInstallEmptyState `settings.plugin.hooks.emptyInstalledTitle`="尚未安装钩子" + `emptyInstalledDescription`="新建钩子，以在任务生命周期事件中运行命令。" + 新建钮（`settings.hooks.add`="新建钩子"）

### 7.2 表单 HookForm（`space-y-4`，data-testid="hooks-form"）
- 页头 h3 `text-ui-xl font-semibold text-foreground`（新建/编辑）+ 描述 `settings.hooks.description`="管理任务生命周期钩子，在特定事件发生时自动执行命令。"
- 表单壳 `space-y-3 rounded-xl border border-border p-4`；字段：事件 Select `w-full md:w-48`（`settings.hooks.event`="事件"）、运行方式 Select（`settings.hooks.type`="运行方式"，`type.process`="进程"/`type.command`="Shell 命令"）、匹配器 Input（`settings.hooks.matcher`="匹配器"）、命令 Input（`settings.hooks.command`="命令"）、参数 SettingsFormTextarea（`settings.hooks.args`="参数"，placeholder `settings.hooks.argsPlaceholder`="每行一个 argv 参数"）、超时（`settings.hooks.timeout`="超时时间（秒）"）、启用 Switch（`settings.hooks.enabled`="已启用"）、自定义 JSON 字段（校验 `settings.hooks.customJsonObjectError`="自定义字段必须是 JSON object。"）；右上作用域菜单
- 删除确认：`settings.hooks.delete`="删除钩子" + `settings.hooks.deleteDescription`="确定删除 {event} 钩子吗？"

---

## 8. 命令（CommandsSection + CommandCard + CommandForm）

来源：`D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\CommandsSection.tsx`、`CommandCard.tsx`、`CommandForm.tsx`
说明：由 PluginsSection mode="command" 承载（导航项 icon=Terminal，标题 `settings.commands.title`="命令"；分区描述 `settings.commands.description`="管理 ZCode Agent 的 .md 命令文件。命令可通过 /command-name 在聊天中调用。"）。

- 列表态：section `space-y-4` + SettingsResourceGroupHeader（`settings.plugin.commands.installed`="已安装"+计数）+ SettingsResourceHeaderActions（刷新/导入/新建）；插件命令按 `pluginName@marketplace` 分组
- `CommandCard` 行：`grid cursor-default grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 transition-colors`（可编辑 hover:bg-hover）；头像 fallback `flex size-9 ... rounded-xl bg-background text-foreground-subtle` + Terminal size-4；名称 + 参数提示 `text-ui-base text-foreground-subtlest`；描述 `mt-0.5 line-clamp-2 text-ui-sm text-foreground-subtle`（`settings.commands.noDescription`="暂无描述"）；右侧 Switch + 编辑入口
- 空态：`settings.plugin.commands.emptyInstalledTitle`="尚未安装命令" + `emptyInstalledDescription`="新建命令，或从外部 Agent 导入已有命令。" + 新建钮 `settings.create.action`="新建"；搜索空 `settings.plugin.commands.searchEmpty`="没有匹配的命令"
- 表单 CommandForm：`form space-y-3 rounded-xl border border-border p-4`；名称 Input（placeholder "my-command"）+ 作用域菜单；描述 Input（`form.description.label`="描述（可选）"，placeholder "在命令选择器中显示的简短描述"）；参数提示 Input（`form.argumentHint.label`="参数提示（可选）"，placeholder "例如 <file-path>"）；提示词 SettingsFormTextarea `min-h-28`（placeholder "填写调用该命令时发送的提示词..."）；删除 link destructive；页头同 Subagent/MCP（h3 text-ui-xl，`settings.commands.addNew`="新建命令"/`edit`="编辑命令"）

---

## 9. 自动化（AutomationsSection + AutomationEditView + OffPeak 子区）

来源：`D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\AutomationsSection.tsx`、`AutomationEditView.tsx`、`OffPeakTaskList.tsx`、`OffPeakEditView.tsx`、`OffPeakHistoryTab.tsx`、`AutomationDesignPrimitives.tsx`、`saved-workflows/AutomationsPageTitleSwitch.tsx`
导航：标题 `settings.automations.title`="自动化" + Beta 徽章 `settings.automations.betaBadge`="Beta"。

### 9.1 列表态
- 页头 `flex flex-col gap-3`：页标题切换 AutomationsPageTitleSwitch（h1 `text-[30px] font-medium leading-[34px] tracking-[0.114px] text-foreground`）+ 切换钮组 `flex items-baseline gap-5`（`automations.pageTab.automation`="自动化" / `workflow`="工作流"，选中态胶囊）
- 副标题 `text-ui-base leading-5 text-foreground-subtlest`：有任务 `automations.description.populated`="按计划运行任务，或在需要时随时执行。"，无任务 `automations.description`="创建定时任务，或排队在闲时算力空闲时后台执行。"；工作流 tab 用 `workflows.hub.description`
- tab 行 `mt-8 flex items-center justify-between`：左 tab 胶囊 `rounded-full px-3 py-1 text-ui-base font-medium`（选中 `bg-selected text-foreground`，未选 `text-foreground-subtle hover:bg-hover hover:text-foreground`）＝`offPeak.tabs.scheduled`="定时任务"/`idle`="闲时任务"；右侧：刷新 `Button outline size="icon"`（AutomationRefreshIcon size-3.5，tooltip 刷新/刷新中）+ 创建下拉（通过对话/手动）+ 闲时创建钮 `offPeak.createButton`="创建闲时任务"
- 状态筛选 `mt-3 flex flex-wrap items-center gap-1.5`：小胶囊 `rounded-full px-2.5 py-0.5 text-ui-sm font-medium`（`automations.statusFilter.all/inProgress/completed/failed`="全部/进行中/已完成/失败"；空 `statusFilter.empty`="没有符合条件的任务"）
- Keep-awake 提示条（任务卡前/空态后）：全局开关镜像（keepAwakeWhileRunning）
- **定时任务双列卡**：区头 h2 `text-ui-base font-medium leading-5 text-foreground-subtle`（`automations.createdLabel`="已创建任务"）；网格 `grid grid-cols-1 auto-rows-[132px] gap-x-4 gap-y-4 lg:grid-cols-2`（>8 张 `max-h-[1198px] overflow-y-auto overscroll-contain lg:max-h-[606px]`）
- **卡**：`group relative flex h-full min-h-0 cursor-pointer gap-3 overflow-hidden rounded-xl border border-card-border bg-background p-3 text-left transition-colors`（completed `opacity-60`，其余 hover:bg-hover）；标题 `block truncate pr-12 text-ui-base font-medium leading-5 text-foreground`；prompt 摘要 `text-wrap-phrase line-clamp-2 h-10 text-ui-base font-normal leading-5 text-foreground-subtle`；底行 `mt-auto flex h-6 min-w-0 items-center gap-2`（状态文字+AutomationScheduleBadge 胶囊 + 次数 pill `inline-flex shrink-0 whitespace-nowrap rounded-md bg-surface px-1.5 py-0.5 text-ui-base font-normal text-foreground-subtle`）；右上 `absolute right-3 top-3` busy Spinner + AutomationActionsMenu（`flex size-6 items-center justify-center rounded-md opacity-100 hover:bg-hover md:opacity-0 md:group-hover:opacity-100`，菜单 `w-[190px]`：立即运行/重新开始/暂停/继续/编辑/删除 destructive）
- 状态图标与文案：`automations.lifecycle.active/paused/completed/failed`="运行中/已暂停/已完成/已失败"（失败前缀 TriangleAlert size-4 text-destructive；调度胶囊 `rounded-md bg-success/10 py-0.5 pl-1 pr-2 text-success`）；`automations.nextRun`="下次运行 {when}"、`automations.runCount`="{count} 次"
- **空态大卡**：`flex h-[226px] w-full items-center justify-center rounded-2xl border border-card-border bg-background px-4` > `flex translate-y-2 flex-col items-center gap-5`（文案 `automations.empty.title`="还没有定时任务" + 创建按钮组）
- 分隔线 `data-automations-task-template-separator`：`flex w-full flex-col py-2` > `h-px w-full bg-card-border`
- **模板双列卡**（闲时 `offPeak.templates.sectionTitle`="闲时任务模板"/定时 `automations.moreIdeas`="定时任务模板"）：`grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2`；模板按钮 `flex h-full min-h-[114px] w-full flex-col gap-2 overflow-hidden rounded-xl border border-card-border bg-background p-3 text-left transition-colors hover:bg-hover`（图标+标题行、描述 line-clamp-2、底部 `offPeak.form.soonestAvailable`="最早可用时段"或 cron 摘要）；骨架 AutomationTemplateSkeletonGrid；无模板 `min-h-[114px] ... rounded-xl border border-card-border bg-background` + `automations.templates.unavailable`="无可用模板"
- 无工作区提示：`rounded-lg border border-card-border bg-card px-3 py-2 text-ui-base text-foreground-subtle`（`automations.noWorkspace`="打开一个工作区以管理它的定时任务。"）

### 9.2 编辑视图 AutomationEditView
- 外层 `SETTINGS_FRAME_CONTENT_CLASSNAME` + `flex flex-col gap-6`；SettingsBreadcrumbReporter（当前标题）；页头 h1 `data-testid="automation-edit-title" text-ui-xl font-semibold text-foreground`（`automations.form.createTitle`="新建定时任务"/`editTitle`="编辑定时任务"）+ 副标题 `text-ui-base text-foreground-subtle`（`automations.edit.createSubtitle`="配置任务的执行时间、指令和运行方式。"/`editSubtitle`="调整此任务的执行时间、指令和运行方式。"）
- tab 行：AutomationSettingsHistoryTabs（`automations.edit.tab.settings`="设置"/`history`="历史"）+ 右上操作：编辑态保存钮 `inline-flex h-8 items-center rounded-lg border-0 bg-white px-3 text-ui-base font-medium text-black shadow-none`；立即运行 `bg-white/[0.06] text-foreground hover:bg-white/10` + AutomationRunNowIcon size-4；MoreHorizontal 菜单（暂停/继续、删除 destructive）；创建态 `Button default size="lg"`（`automations.edit.createButton`="创建定时任务"）
- 表单 `form id="automation-edit-form" space-y-4`；通用字段行 `AUTOMATION_FORM_FIELD_CLASSNAME = "flex flex-col gap-1.5"`；label `text-ui-base font-normal leading-5 text-foreground-subtle`
  - 状态行（编辑态）：胶囊 `inline-flex h-8 max-w-full items-center gap-1 rounded-lg bg-card pl-2 pr-4 text-ui-base leading-5 text-foreground` + 状态点 `size-1.5 rounded-full`（AUTOMATION_STATUS_DOT_CLASS）
  - 任务标题 Input `h-9 rounded-xl bg-input px-3`（maxLength 200，placeholder `automations.edit.titlePlaceholder`="未命名定时任务"，label `automations.form.title.label`="任务标题"）
  - 调度栏：`relative flex h-9 flex-nowrap items-center gap-1 overflow-hidden rounded-xl border border-input-border bg-input py-1 pl-[7px] pr-9 text-ui-base leading-5 text-foreground`（频率 Select + tag，右侧删除钮）；添加调度钮 `flex h-9 w-full items-center gap-1 rounded-xl border bg-input px-2`（`scheduledPreview.addSchedule`）+ 频率菜单 `w-[148px] p-1.5`（`automations.frequency.hourly/daily/weekdays/weekly/monthly/custom`="每小时/每天/每工作日/每周/每月/自定义"，custom 打开 CustomRepeatDialog：周期/时间/结束 EndDatePicker 等）；label `automations.form.schedule.label`="计划"
  - 其余：执行 workspace/模型（ModelConfigSelect）/思考档/权限模式/指令 Textarea/maxRuns/完成通知等，同字段行形态
- 历史 tab：运行记录表（RUNS_PAGE_SIZE=8 分页）＋列 `automations.runs.col.triggered/status/duration`；OffPeakHistoryTab 表格：`overflow-x-auto rounded-[8px]` > `table w-full text-left text-ui-base font-normal leading-snug tracking-[-0.08px]`；thead `bg-surface text-foreground-subtle`，tr `h-[30px] border-b border-border`，列=指令/触发时间/状态/耗时；行 `h-[46px] transition-colors hover:bg-surface-hover`

### 9.3 OffPeak 子区
- OffPeakTaskList：空态 `rounded-[10px] border border-card-border px-3 py-3 text-ui-base text-foreground-subtle`（`offPeak.list.empty`="还没有闲时任务。创建一个，让它在算力空闲时免费执行。"）；卡片与定时卡同构（`rounded-xl border border-card-border bg-background p-3`、底部 `gap-[10px]`、位置/状态胶囊 `rounded-[6px] bg-idle-task-surface ... text-idle-task`）；右上菜单（暂停 `offPeak.action.pause`="暂停"/继续 `offPeak.action.continue`/取消 `offPeak.action.cancel`="取消任务"/删除）
- OffPeakEditView：复用 AutomationEditView 骨架；专属字段：绑定会话提示 `offPeak.boundSession.hint`="任务将在该会话中执行；执行期间停止会话会取消任务。"、任务标题（`offPeak.form.titleLabel`="任务标题"）、任务指令（`offPeak.form.instructionsLabel`="任务指令"）、模型/思考档（`offPeak.thought.high/max/off/...`="高/最高/关闭…"）、保持电脑运行（`offPeak.form.keepAwakeLabel`="保持电脑运行"，提示 `offPeak.form.keepAwakeHint`）、完全访问建议 toast `offPeak.form.fullAccessHint`="建议权限切换为完全访问，以减少任务失败率"、高峰警告 `offPeak.edit.peakHoursWarning`="此任务会在高峰时段运行，可能导致执行出错。"；提交钮 `offPeak.create.submit`="创建闲时任务"/`offPeak.edit.save`="保存"；丢弃确认 `offPeak.discard.title/description/confirm`
- 额度/服务错误 toast：`offPeak.error.quota`="闲时任务额度已用完，请稍后再试。"/`unavailable`/`generic`

---

## 10. 浏览器控制（BrowserSettingsSection）

来源：`D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\BrowserSettingsSection.tsx`
说明：`space-y-5`；开关实质是切换官方 Browser Use 插件（OFFICIAL_BROWSER_USE_PLUGIN_ID）。

- 分组一（隐式）SettingsGroupCard：
  - 开关行：`settings.browser.control.title`="开启内置浏览器控制" + `control.description`="启用 Browser Use 官方插件，让新会话可以通过内置浏览器访问和操作网页。"；Switch；toast `control.enabledToast`="已开启内置浏览器控制"/`disabledToast`="已关闭内置浏览器控制"
  - 导入行（非 Windows）：`settings.browser.import.title`="导入 Chrome 登录状态" + description（一次性带入登录状态文案）+ BrowserOperationButton（`import.action`="导入浏览器数据"）；结果 detail `text-ui-base text-foreground-subtle`；失败 toast `settings.browser.import.failed`="Chrome 浏览器数据导入失败。"
- 分组二「安全」：区头 `text-ui-base font-medium text-foreground-subtle`（`settings.browser.security.section`="安全"，仅桌面端）；行：`settings.embeddedBrowserAllowInsecureCertificates`="忽略证书校验" + Switch（保存后 toast 需重启）
- 分组三「浏览器数据」：区头（`settings.browser.data.section`="浏览器数据"）；非桌面提示 `rounded-lg border border-border bg-surface px-4 py-3 text-ui-base text-foreground-subtle`（`settings.browser.desktopOnly`="浏览器数据只能在 ZCode 桌面端管理。"）；行1 清缓存（`clearCache.title`="清除内置浏览器缓存" + description + `clearCache.action`="清除缓存"）；行2 清全部（`clearAll.title`="清除全部浏览器数据" + `clearAll.action`="清除全部"，Button variant="destructive"）+ AlertDialog 确认（`clearAll.confirmTitle`="清除全部内置浏览器数据？" + `confirmAction`，执行中 LoaderCircle size-4 animate-spin）
- 清理失败 toast：`settings.browser.clear.failed`="内置浏览器数据清理失败。"

---

## 11. 电脑控制（ComputerUseSection）

来源：`D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\ComputerUseSection.tsx`
说明：`space-y-4`；仅桌面端出现在导航（createSettingsPageConfig isDesktop 门控）。

- 不可用整卡（远端/Linux）：`rounded-lg border border-warning/40 bg-warning/10 p-4 text-ui-base text-warning` > `font-medium` 标题 `settings.computerUse.unsupported.title`="当前环境暂不支持电脑控制" + `mt-1 text-ui-sm text-foreground-subtle` 描述（`unsupported.remoteDescription`="Computer Use 暂不支持 SSH、WSL、Docker 或其他远端环境。…" / `linuxDescription`="Computer Use 暂不支持 Linux 桌面环境。…"）
- 总开关卡 SettingsGroupCard：
  - `settings.computerUse.toggleLabel`="启用电脑控制" + `toggleDescription`="开启后将启用电脑控制及其 MCP 与技能。"；Switch（开/关 zcode-cua 插件）
  - 输入框入口行：`composerEntry.label`="在输入框显示电脑操作按钮" + description（开启时 `composerEntry.description`="关闭后输入框不再显示电脑操作按钮。"，未开启时 `composerEntry.requiresEnabled`="需先开启电脑控制，才能在输入框显示该按钮。"，Switch disabled）
- macOS 权限卡（cuaEnabled 且本机 Mac）：两行 `controlLayout="wide"` SettingsRow：
  - `cuaPermission.perm.accessibility`="辅助功能 (Accessibility)"（purpose="读取/驱动 UI 元素 + 合成键鼠输入"）
  - `cuaPermission.perm.screenRecording`="屏幕录制 (Screen Recording)"（purpose="截屏"）
  - 权限徽章：granted `cuaPermission.status.granted`="已授权" / stale="授权状态需要重新确认"（附重启 Helper 钮 `cuaPermission.modal.restartButton`="重启 Helper"）/ missing="未授权"（附打系统设置 link `text-sky-500 hover:text-sky-600` + ExternalLink size-4，`chat.cuaPermission.openAccessibility`="打开辅助功能设置"/`openScreenRecording`="打开屏幕录制设置"）/ unknown="未知"
- macOS 版本地板卡：`rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-warning`（`cuaPermission.osFloorTitle`="电脑控制功能需要 macOS {minimum} 或更高版本（当前约为 macOS {current}）" + `osFloorDescription`="请先升级系统后再使用。授权设置在低版本系统上无法完成。"）

---

## 12. 键盘快捷键（ShortcutSettingsSection）

来源：`D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\ShortcutSettingsSection.tsx`、`ShortcutBindingRow.tsx`、`ShortcutSearchBar.tsx`
说明：`space-y-4`，data-testid="settings-shortcuts-section"。

- 搜索条 ShortcutSearchBar：文本搜索 + 「按键搜索」（armed 时独占键盘）+ 右侧「全部恢复默认」`Button outline` + RotateCcw size-4（`mr-2 size-4`；`settings.shortcuts.resetAll`="全部恢复默认"，确认弹窗 `resetAllConfirmTitle`="恢复全部默认快捷键？"/`resetAllConfirmDescription`="将清除所有自定义键位覆盖，全部命令回到默认绑定。"）
- 表格：容器 `overflow-hidden rounded-xl border border-border`；表头 `grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_80px_72px] bg-surface px-4 py-3 text-ui-sm text-foreground-subtle`，列=命令/按键绑定/作用域/操作（`columnHeaderCommand`="命令"、`columnHeaderBinding`="按键绑定"、`columnHeaderScope`="作用域"、`columnHeaderActions`="操作"）
- 行 ShortcutBindingRow：命令名（`settings.shortcuts.command.*` 词条，如 newTask="新建任务"、composerSend="发送消息"、toggleSidebar="切换左侧栏"、openSettings="打开设置"、zoomIn="放大" 等）；键帽可录制（录制态 `settings.shortcuts.recording`="按下新组合…"，提示 `recordingHint`="Esc 取消 · Backspace 恢复默认 · 冲突后直接重按新组合"）；冲突 `conflictReserved`="该组合为系统保留键位"/`conflictOccupied`="已被「{command}」占用"/抢绑 `stealConfirm`="仍要绑定（原命令将失效）"；作用域列 `scopeComposer`="输入框"/`scopeGlobal`="全局"/`desktopOnly`="仅桌面端生效"；未分配 `notSet`="未分配"
- 搜索空态：`border-t border-border px-4 py-8 text-center text-ui-sm text-foreground-subtle`（`searchEmpty`="没有匹配的命令"/`keySearchEmpty`="没有命令绑定 {keys}"）

---

## 13. 常规（GeneralSection）

来源：`D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settingsPageHelpers.tsx`（GeneralSectionContent L48-889、GeneralSectionHeader L891-901）
导航：`settings.systemTitle`="常规"；标题下徽章行 `GeneralSectionHeader`：`mt-4 flex flex-wrap gap-2` + SettingsBadge（当前语言 `settings.locale.{zh-CN|en-US|system}`）。

全部为 SettingsGroupCard + SettingsRow 组合（`space-y-4` 分组间距），分组顺序：
1. 界面语言 Select `w-[260px]`（`settings.locale`="界面语言"；选项 system="系统默认"/zh-CN/en-US）
2. 界面模式 Select `w-full sm:w-64`（`settings.interfaceMode`="界面模式"，coding="编程模式"/office="办公模式"，description="办公模式侧重操作摘要与结果；编程模式显示命令、输出和代码变更详情。"）+ ProactiveSuggestionsSetting
3. 终端组：继承系统终端 Profile Switch（`settings.terminalProfile`）；终端字体 Input `max-w-[520px] font-mono` + 保存 `Button size="lg"`（dirty 才可用，label `settings.dataBaseDirSave`="保存"，placeholder "留空自动继承，例如 MesloLGS NF, monospace"）；集成终端 Shell Select `w-[260px]`（仅 win32；`integratedTerminalShell.auto`="自动选择"）；增强 Find 和 Grep Switch（`settings.nativeSearchEnhancements`）
4. 网络组：HTTP 代理 / 不使用代理的地址 / 自定义证书 三行（Input + 保存钮同上形态，placeholder 与重启提示词条见 `settings.httpProxy*`；保存 toast `settings.httpProxySavedHint`="网络代理设置已保存，重启应用后生效"）
5. 桌面/通知组：Chrome 硬件加速 Switch；接受预览版更新 Switch；自动下载并安装更新 Switch；任务通知 Switch；通知声音 Switch（disabled 依赖通知）；关闭窗口时隐藏到托盘 Switch（仅 Windows）；保持电脑运行 Switch（`settings.keepAwakeWhileRunning`="保持电脑运行"）
6. 对话组：交互行为 Select `w-[260px]`（`zcodeInteractionBehavior.option.queue`="队列"/`guide`="引导"）；提问自动继续 Switch；完整保留模型 I/O Switch；显示思考过程 Switch；显示待办 Switch；分组探索工具/分组终端命令/分组文件更改 Switch ×3
7. 任务组：自动归档旧任务 Switch；归档保留时长 Select `w-[260px]` disabled 随开关（`taskAutoArchiveDays.option.{3|7|14|30}`="3 天后归档"等）
8. 存储：数据存储路径 DataBaseDirControl（`settings.dataBaseDir`="数据存储路径"，description 含".zcode/v2 不可更改"；复制中 `dataBaseDirCopying`="正在复制数据，请勿关闭应用…"）
9. 引导：`settings.onboarding`="引导" + description="重新选择职业、界面模式和使用偏好。数据迁移可在迁移设置中操作。" + `Button outline size="lg"`（`settings.onboardingOpen`="打开引导"）

---

## 14. 外观（AppearanceSection）

来源：`D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settingsCodePreview.tsx`、`settings/SettingsPageParts.tsx`（ThemeSelect/ThemePreviewCard）
导航：`settings.appearanceTitle`="外观"。

- 区块一「界面设置」：标题 `h3 text-ui-lg font-semibold text-foreground`（`settings.appearance.interfaceTitle`="界面设置"）+ 描述 `mt-1 text-ui-base leading-6 text-foreground-subtle`；卡 SettingsGroupCard：
  - 界面主题 Select `w-[260px]`（`settings.themeMode`="界面主题"；选项带 icon size-4：Monitor/Moon/Sun，`themeMode.system`="系统"/`zai-light`="浅色"/`zai-dark`="深色"）
  - 界面字号 FontSizeInput：`relative w-28` + Input number `pr-8 text-right tabular-nums [appearance:textfield]`（隐藏 spinner）+ 右侧 `px` 后缀 `pointer-events-none absolute inset-y-0 right-2 ... text-ui-lg text-foreground-subtle`（min/max 来自 lib/uiFontSize）
- 区块二「代码设置」：标题 `settings.appearance.codeTitle`="代码设置" + codeDescription；卡内 `[&_[data-slot=select-trigger]]:w-full`：
  - 浅色/深色代码主题 ThemeSelect（`SelectTrigger size="lg" w-64 min-w-0 justify-between`，shiki 主题列表）；显示行号 Switch；长行自动换行 Switch；代码字号 FontSizeInput（12–20）
- 区块三「代码预览」：标题 `h3 text-ui-base font-semibold text-foreground`（`settings.previewSectionTitle`="代码预览"）+ previewDescription；`grid gap-4 sm:grid-cols-2` 双 ThemePreviewCard（`overflow-hidden rounded-xl border border-border bg-card`；头 `flex items-center justify-between gap-3 border-b border-border px-4 py-3`：标题 `text-ui-base font-semibold` + 主题名 `text-ui-base text-foreground-subtle` + 徽章 `rounded-md px-2.5 py-1 text-ui-xs font-medium`（active `bg-selected text-foreground`，否则 `bg-surface text-foreground-subtle`；`settings.previewBadge.active`="当前生效"/light="浅色"/dark="深色"）；内嵌 CodeBlock 预览，light 预览 `ring-1 ring-black/5`、dark `ring-1 ring-white/8`）

---

## 15. 已保存的工作流（SavedWorkflowsSection，自动化「工作流」页）

来源：`D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\settings\saved-workflows\SavedWorkflowsSection.tsx`
说明：由 AutomationsSection pageTab="workflow" 承载，共享页头（AutomationsPageTitleSwitch）。

- 外层 `SETTINGS_FRAME_CONTENT_CLASSNAME` + `flex flex-col`；区头 `mt-8 flex items-center justify-between`：h2 `text-ui-base font-medium leading-5 text-foreground-subtle`（`workflows.hub.sectionTitle`="已保存的工作流" + 总数 `ml-1 font-normal text-foreground-subtlest`）+ 刷新 `Button outline size="icon"`（AutomationRefreshIcon size-3.5，`workflows.hub.refresh`="刷新"）
- 加载：`mt-8 flex h-40 items-center justify-center` + Spinner size-5
- 无工作区：`mt-8 text-ui-base text-foreground-subtlest`（`workflows.hub.noWorkspace`="打开一个项目以查看它的工作流。"）
- 空态大卡（同自动化）：`mt-8 flex h-[226px] w-full items-center justify-center rounded-2xl border border-card-border bg-background px-4` > 标题 `workflows.hub.empty.title`="已打开的项目里还没有保存的工作流" + 提示 `max-w-[420px] text-ui-base leading-5 text-foreground-subtlest`（`empty.hint`）+ 通过对话创建钮（Plus size-4 + `workflows.hub.createViaChat`="通过对话创建"）
- 列表：分组（当前项目 `workflows.hub.group.current`="当前" / 全局 `global.title`="全局"，全局 hint="对所有项目可见"）；卡 SavedWorkflowCard（运行钮 `card.run`="运行"、菜单 `card.menu`="更多操作"：查看详情/在对话里修订/复制路径/提升为全局/移到项目…/删除工作流；参数 chips `argsMore`="+{count}"；上次运行 `lastRun.never`="尚未运行"/`completed`="已完成"/`errored`="出错"/`running`="运行中"/`stopped`="已停止"）
- 详情视图 SavedWorkflowDetailView + 运行历史 SavedWorkflowRunHistoryPanel + 启动弹窗 SavedWorkflowLaunchDialog（参数表单 savedWorkflowArgsForm）

---

## 16. 引导（Onboarding）

来源：`D:\Users\ex_xiejr5\Desktop\foxland\ZCode\packages\ui\src\onboarding\`（OnboardingDialog.tsx、OnboardingDialogParts.tsx、OnboardingFlowParts.tsx、OnboardingHeader.tsx、OnboardingModeSelector.tsx、OnboardingOccupationGrid.tsx、OccupationOnboarding.tsx、OnboardingAgentsFileStep.tsx 等）
入口：设置左栏 Rocket 钮与常规页「打开引导」→ store `setNewUserOnboardingOpen(true)`。

- Dialog：`h-[calc(100vh-6rem)] max-w-4xl max-h-168 overflow-hidden rounded-2xl p-0`；sr-only DialogTitle/Description（`onboarding.dialog.title`/`onboarding.dialog.description`，步骤态 `onboarding.step.{key}`/`onboarding.stepDescription.{key}`）
- 左侧步骤栏 OnboardingWizardSidebar（md+）：`aside hidden w-56 shrink-0 flex-col gap-2 p-1 md:flex` > `flex h-full flex-col gap-4 rounded-xl border border-border bg-surface p-4`；标签 `text-ui-base font-medium uppercase tracking-wide text-foreground-subtle`（`onboarding.wizard.label`）；步骤行：序号/完成 CheckIcon size-4 + 标题
- 右侧内容 `flex min-h-0 min-w-0 flex-1 flex-col gap-5 overflow-hidden p-6`；头 OnboardingWizardHeader：`text-lg font-medium text-foreground` + `text-ui-base leading-6 text-foreground-subtle`
- 底部 OnboardingWizardFooter：`flex items-center justify-between gap-3`；左 helper `min-w-0 truncate text-ui-base text-foreground-subtle`（`onboarding.footer.helper`）；右按钮组（返回 `h-10 min-w-0 px-5`）
- 步骤体：模式选择 OnboardingModeSelector（编程/办公等）、职业网格 OnboardingOccupationGrid、AGENTS.md 步骤 OnboardingAgentsFileStep（确认 `onboarding.agentsFile.confirmTitle/confirmAction`）、迁移步骤（关闭确认 `onboarding.migration.confirmCloseTitle/...Confirm`）

---

## 附：未找到/未使用 速查
| 预期项 | 结论 |
| --- | --- |
| 使用统计「套餐用量」tab | 未找到；官方 tab=「应用用量」+「个人套餐」(来源 label) |
| 六张指标卡 3×2（火焰图标等） | 未找到该形态；实际为五格横向汇总条（无图标）。相关词条存在但未被组件引用 |
| 「切换统计周期」tooltip | 未找到 |
| 热力图「较少□□□□□较多」图例 | 词条在（heatmap.less/more/intensity），但当前无组件渲染图例 |
| 热力图 5 档蓝色阶 | 属实：`--color-usage-heatmap-0..4`，level 由 `ceil(value/max*4)` 计算 |
| 应用用量时间范围选项 | 「近 7 日/近 30 日」（"全部时间"选项存在但被过滤）；label「时间范围」右对齐 segmented |
