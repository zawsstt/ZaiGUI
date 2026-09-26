/**
 * 使用统计页（设置页「用量查询」条目）——按官方 CodingPlanUsagePanel 同构布局复刻
 * （官方源码：ZCode/packages/ui/src/settings/usage-stats/CodingPlanUsagePanel.tsx 等）
 *
 * 官方结构（单流，无多 tab）：
 *   页头（「使用统计」+ 剩余额度胶囊 + 最近刷新时间/刷新按钮）
 *   → 剩余额度：三额度卡横排（官方卡内结构，见 QuotaCards）
 *   → 活跃度：统计行（累计Token数/峰值Token数[峰值日期 tooltip]/当前连续天数/
 *     最长连续天数）+ Token 活动热力图（UsageHeatmap 算法复刻：
 *     每日/每周/累计三档 segmented、少→多图例、52 周对齐周日格网、月份标签行）
 *   → 用量趋势：近7日/近30日 segmented（官方 codingPlanRange 取值）+ 3 张统计卡
 *     （大数字 + ▼红/▲绿涨跌徽章，官方 CodingPlanUsageDetailSummary 卡样式）+
 *     图表卡（模型/工具 segmented + 官方图例复选 chip 行 + 面积折线图）
 *
 * 数据接线（诚实渲染，不造假；推导项均注明官方来源差异）：
 *   - 额度：store.quota（getQuota → monitor /api/monitor/usage/quota/limit）
 *   - 活跃度统计行/热力图：官方真值优先——appUsage.activitySummary（credit-
 *     usage/activity 365 天 summary，Kotlin 随 getAppUsage 响应附带）命中时直接
 *     采用（含官方独有的「累计使用时长」格），activitySeries 供按日格网；缺省
 *     （无凭证/HTTP 失败）回退 appUsage.dailyModelUsage 本地按日推导：
 *       累计Token=sum、峰值=max day（日期=首个 argmax）、当前/最长连续=按日连续推导；
 *       累计使用时长（官方 totalUsageDurationMs）无按日口径可推导 → 回退时该格隐藏。
 *     趋势统计卡/模型曲线仍走本地按日真值（官方 series 只含 GLM 网关侧 token，
 *     本地含第三方直连模型，按日切片口径更全）。
 *   - 工具曲线：store.toolUsage（getToolUsage → monitor tool-usage），
 *     近7日/近30日切换联动 setUsageRange 重拉。
 *   - 官方「积分消耗/用量消耗」metric 档与第 4 张「ZCode MCP」额度卡需
 *     credit-usage/entitlement 数据，协议未提供 → 按官方无数据分支隐藏。
 */

import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import type { ActivitySummary, ActivitySeriesPoint, ToolUsageData, UsageRange } from '@/types/messages'
import { fmtBig, fmtTime, fmtResetTime } from '@/utils/format'
import { QuotaCards } from './QuotaCards'
import { LineChart } from './LineChart'
import { ModelUsagePie } from './ModelUsagePie'
import type { ChartSeries } from './LineChart'
import '../styles/usage-view.less'

/** 条件 className 拼接 */
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

const DAY_MS = 86400000

/** 本地日期 yyyy-MM-dd */
function localISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** GLM 家族模型（图例 chip 里给第三方模型加徽章用）*/
const isGlmModel = (modelId?: string) => !!modelId && modelId.toLowerCase().includes('glm')

/** 稳定空数组占位（避免每次渲染新引用打断 useMemo 依赖，导致选中态 effect 循环） */
const EMPTY_DAILY: { date?: string; models?: { modelId?: string; totalTokens?: number }[] }[] = []
const EMPTY_TOOL_LIST: NonNullable<ToolUsageData['toolDataList']> = []
const EMPTY_STRINGS: string[] = []

/** 订阅制渠道（两家 coding-plan）：凭证来源提示不标「非订阅渠道」警示 */
const SUBSCRIPTION_PROVIDERS = new Set(['builtin:bigmodel-coding-plan', 'builtin:zai-coding-plan'])

// ============ 官方 segmented（usageStatsUiParts USAGE_STATS_TABS_* 的 less 等价） ============

function Segmented<T extends string>({
  value,
  options,
  onChange,
  'aria-label': ariaLabel,
}: {
  value: T
  options: { key: T; label: string }[]
  onChange: (v: T) => void
  'aria-label'?: string
}) {
  return (
    <div className="usage-view__seg" role="tablist" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.key}
          role="tab"
          aria-selected={value === o.key}
          className={cx('usage-view__seg-btn', value === o.key && 'active')}
          onClick={() => onChange(o.key)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ============ 页头：剩余额度胶囊（官方页头基准，用户确认 §3.1） ============

/**
 * 剩余额度胶囊：`🛡 N 次重置额度 · 剩余 X天X小时`，描边圆角胶囊。
 * 字段取自现有 quota：N = quota.limits 中带 nextResetTime 的路数；
 * 时限 = 最近一次重置时间（min nextResetTime）的倒计时。
 * 无 quota / 无重置时间 / 已过期 → 整个胶囊隐藏，不造假。
 */
function QuotaPill() {
  const { t } = useTranslation()
  const quota = useStore((s) => s.quota)
  const resets = (quota?.limits ?? []).filter((l) => !!l.nextResetTime)
  if (resets.length === 0) return null
  const nextTs = Math.min(...resets.map((l) => l.nextResetTime!))
  const ms = nextTs - Date.now()
  if (ms <= 0) return null
  const days = Math.floor(ms / DAY_MS)
  const hours = Math.floor((ms % DAY_MS) / 3600000)
  const time = `${days}${t('usage.header.day')}${hours}${t('usage.header.hour')}`
  return (
    <span
      className="usage-view__quota-pill"
      title={t('usage.quota.resetAt', { time: fmtResetTime(nextTs) })}
    >
      <span className="codicon codicon-shield" />
      {t('usage.header.resetCredits', { count: resets.length })}
      <span className="usage-view__quota-pill-sep">·</span>
      {t('usage.header.resetIn', { time })}
    </span>
  )
}

// ============ 按日真值 → 官方 activity/趋势字段的推导（数据层接线核心） ============

/** dailyModelUsage → Map<yyyy-MM-dd, 当日 token 总量>（按日真值聚合） */
function buildDayTotals(daily: { date?: string; models?: { modelId?: string; totalTokens?: number }[] }[] | undefined) {
  const totals = new Map<string, number>()
  for (const d of daily ?? []) {
    if (!d.date) continue
    totals.set(
      d.date,
      (totals.get(d.date) ?? 0) + (d.models ?? []).reduce((n, m) => n + (m.totalTokens ?? 0), 0),
    )
  }
  return totals
}

/** 官方 activitySeries → Map<yyyy-MM-dd, totalTokens>（date 防御性取前 10 位，兼容带时间的形态） */
function buildOfficialDayTotals(series: ActivitySeriesPoint[] | null | undefined) {
  const totals = new Map<string, number>()
  for (const p of series ?? []) {
    if (!p.date) continue
    const key = p.date.slice(0, 10)
    totals.set(key, (totals.get(key) ?? 0) + (p.totalTokens ?? 0))
  }
  return totals
}

function dateKeyToUtcDayIndex(dateKey: string): number | null {
  const date = new Date(`${dateKey}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime())) return null
  return Math.floor(date.getTime() / DAY_MS)
}

function utcDayIndexToDateKey(dayIndex: number): string {
  return new Date(dayIndex * DAY_MS).toISOString().slice(0, 10)
}

/**
 * 活跃度摘要推导（回退口径：官方 activitySummary 缺省时使用）。
 * 官方来源：monitor credit-usage/activity 的 summary totalTokens/peakDailyTokens/
 * peakDailyTokensDate/currentStreakDays/longestStreakDays；
 * 这里由 appUsage.dailyModelUsage 按日真值推导同义字段。
 */
function deriveActivitySummary(dayTotals: Map<string, number>) {
  let totalTokens = 0
  let peakTokens = 0
  let peakDate: string | null = null
  const activeDates: string[] = []
  for (const [date, tokens] of dayTotals) {
    totalTokens += tokens
    if (tokens > peakTokens) {
      // 官方 peakDailyTokensDate 由服务端给出；推导口径：首个最大值所在日
      peakTokens = tokens
      peakDate = date
    }
    if (tokens > 0) activeDates.push(date)
  }
  activeDates.sort()

  // 最长连续：按日连续推导（排序后扫描连续段）
  let longestStreak = 0
  let run = 0
  let prevIndex: number | null = null
  for (const date of activeDates) {
    const idx = dateKeyToUtcDayIndex(date)
    run = idx != null && prevIndex === idx - 1 ? run + 1 : 1
    prevIndex = idx
    if (run > longestStreak) longestStreak = run
  }

  // 当前连续：以「今天有活动，否则昨天」为锚向过去计数（今天还没用不算断更）
  const todayKey = localISO(new Date())
  let anchor = dateKeyToUtcDayIndex(todayKey)
  if (anchor != null && (dayTotals.get(todayKey) ?? 0) <= 0) anchor -= 1
  let currentStreak = 0
  while (anchor != null && (dayTotals.get(utcDayIndexToDateKey(anchor)) ?? 0) > 0) {
    currentStreak += 1
    anchor -= 1
  }
  return { totalTokens, peakTokens, peakDate, currentStreakDays: currentStreak, longestStreakDays: longestStreak }
}

/** 近 N 天（含今天）按日切片；返回升序 [date, tokens][] */
function sliceWindow(dayTotals: Map<string, number>, days: number): [string, number][] {
  const noon = new Date()
  noon.setHours(12, 0, 0, 0) // 正午锚点，避免 DST 日期漂移
  const out: [string, number][] = []
  for (let off = days - 1; off >= 0; off--) {
    const date = localISO(new Date(noon.getTime() - off * DAY_MS))
    out.push([date, dayTotals.get(date) ?? 0])
  }
  return out
}

/**
 * 窗口涨跌（官方 summary.trend 由 credit-usage/usage-detail 服务端返回；
 * 我们由按日真值推导：近 N 天 vs 前 N 天，前窗无数据/为 0 → null 不出徽章）。
 */
function windowDelta(dayTotals: Map<string, number>, days: number): number | null {
  const cur = sliceWindow(dayTotals, days).reduce((n, [, v]) => n + v, 0)
  let prev = 0
  let seen = false
  for (const [date, v] of slicePrevWindow(dayTotals, days)) {
    if (dayTotals.has(date)) {
      prev += v
      seen = true
    }
  }
  if (!seen || prev <= 0) return null
  return (cur - prev) / prev
}

/** 前 N 天窗口（不含今天，紧邻 sliceWindow）*/
function slicePrevWindow(dayTotals: Map<string, number>, days: number): [string, number][] {
  const noon = new Date()
  noon.setHours(12, 0, 0, 0)
  const out: [string, number][] = []
  for (let off = days * 2 - 1; off >= days; off--) {
    const date = localISO(new Date(noon.getTime() - off * DAY_MS))
    out.push([date, dayTotals.get(date) ?? 0])
  }
  return out
}

// ============ Token 活动热力图（官方 UsageHeatmap/UsageHeatmapCells 算法复刻） ============

const HEATMAP_DISPLAY_WEEK_COUNT = 52 // 官方 HEATMAP_DISPLAY_WEEK_COUNT
const HEATMAP_DAYS_PER_WEEK = 7
const HEATMAP_VISIBLE_MONTH_LABEL_COUNT = 12

/** 官方 levelForTokens：value/max → 0..4（ceil(v/max*4)，夹 1..4） */
function levelForTokens(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0
  return Math.min(4, Math.max(1, Math.ceil((value / max) * 4)))
}

/** 官方 filledRowsForValue：每周/累计视图自底向上填充的行数（1..7） */
function filledRowsForValue(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0
  return Math.min(HEATMAP_DAYS_PER_WEEK, Math.max(1, Math.ceil((value / max) * HEATMAP_DAYS_PER_WEEK)))
}

interface HeatColumn {
  key: string
  monthDate: string
  /** weekly/cumulative 档整列 tooltip（daily 档在每格上） */
  tooltip: string | null
  /** 7 格 level 0..4 */
  levels: number[]
  dates: string[]
  /** daily 档每格 tokens（tooltip 用） */
  tokens: number[]
}

type HeatT = (key: string, values?: Record<string, string | number>) => string

/**
 * 官方 buildDisplayHeatmapWeeks + buildHeatmapDisplayColumns：
 * 以数据最晚日所在周为终点向前补齐 52 个自然周（首行=周日对齐，无数据补 0 格），
 * daily=逐日档；weekly/cumulative=按周聚合（累计=逐周 running sum），整列自底向上填色。
 */
function buildHeatColumns(dayTotals: Map<string, number>, mode: 'daily' | 'weekly' | 'cumulative', t: HeatT): HeatColumn[] {
  const dated = [...dayTotals.keys()]
    .map((date) => ({ date, idx: dateKeyToUtcDayIndex(date) }))
    .filter((x): x is { date: string; idx: number } => x.idx != null)
  if (dated.length === 0) return []

  const endIdx = Math.max(...dated.map((x) => x.idx))
  const endWeekStart = endIdx - new Date(endIdx * DAY_MS).getUTCDay()
  const startIdx = endWeekStart - (HEATMAP_DISPLAY_WEEK_COUNT - 1) * HEATMAP_DAYS_PER_WEEK

  const weeks: { dates: string[]; tokens: number[] }[] = []
  for (let w = 0; w < HEATMAP_DISPLAY_WEEK_COUNT; w++) {
    const dates: string[] = []
    const tokens: number[] = []
    for (let d = 0; d < HEATMAP_DAYS_PER_WEEK; d++) {
      const date = utcDayIndexToDateKey(startIdx + w * HEATMAP_DAYS_PER_WEEK + d)
      dates.push(date)
      tokens.push(dayTotals.get(date) ?? 0)
    }
    weeks.push({ dates, tokens })
  }

  const weeklyTotals = weeks.map((w) => w.tokens.reduce((n, v) => n + v, 0))
  const values =
    mode === 'weekly'
      ? weeklyTotals
      : weeklyTotals.reduce<number[]>((acc, v) => {
          acc.push((acc.at(-1) ?? 0) + v)
          return acc
        }, [])
  const maxValue = Math.max(0, ...values)
  const dailyMax = Math.max(0, ...[...dayTotals.values()])

  return weeks.map((week, wi) => {
    // 官方 resolveHeatmapColumnMonthDate：周内含 1 日优先归入新月，否则用周首日
    const monthDate = week.dates.find((d) => d.endsWith('-01')) ?? week.dates[0]
    const weekEndDate = week.dates[HEATMAP_DAYS_PER_WEEK - 1]
    if (mode === 'daily') {
      return {
        key: `daily-${wi}`,
        monthDate,
        tooltip: null,
        levels: week.tokens.map((v) => levelForTokens(v, dailyMax)),
        dates: week.dates,
        tokens: week.tokens,
      }
    }
    const value = values[wi] ?? 0
    const filled = filledRowsForValue(value, maxValue)
    return {
      key: `${mode}-${wi}`,
      monthDate: monthDate || weekEndDate,
      tooltip:
        mode === 'weekly'
          ? t('usage.heat.weekCell', { date: weekEndDate, tokens: fmtBig(value) })
          : t('usage.heat.cumCell', { date: weekEndDate, tokens: fmtBig(value) }),
      levels: week.dates.map((_, d) =>
        d >= HEATMAP_DAYS_PER_WEEK - filled ? levelForTokens(value, maxValue) : 0,
      ),
      dates: week.dates,
      tokens: week.tokens,
    }
  })
}

/** 官方 buildHeatmapMonthLabels：按列月份分组 span，最多显示最近 12 个月（多余起始月隐藏文字保对齐） */
function buildMonthLabels(columns: HeatColumn[], lang: string): { key: string; label: string; span: number }[] {
  const labels: { key: string; label: string; span: number }[] = []
  const fmt = new Intl.DateTimeFormat(lang, { timeZone: 'UTC', month: 'short' })
  for (const col of columns) {
    const monthKey = col.monthDate.slice(0, 7)
    const last = labels.at(-1)
    if (last?.key === monthKey) last.span += 1
    else
      labels.push({
        key: monthKey,
        label: fmt.format(new Date(`${col.monthDate}T00:00:00.000Z`)),
        span: 1,
      })
  }
  const hidden = Math.max(0, labels.length - HEATMAP_VISIBLE_MONTH_LABEL_COUNT)
  for (let i = 0; i < hidden; i++) labels[i].label = ''
  return labels
}

/** Token 活动热力图（官方样式：卡片 + 标题 + 三档 segmented + 52 周格网 + 月份行 + 少→多图例） */
function TokenHeatmap({ dayTotals }: { dayTotals: Map<string, number> }) {
  const { t, i18n } = useTranslation()
  const [mode, setMode] = useState<'daily' | 'weekly' | 'cumulative'>('daily')

  const columns = useMemo(
    () => buildHeatColumns(dayTotals, mode, t as unknown as HeatT),
    [dayTotals, mode, t],
  )
  const monthLabels = useMemo(
    () => buildMonthLabels(columns, i18n.resolvedLanguage ?? 'zh'),
    [columns, i18n.resolvedLanguage],
  )
  if (dayTotals.size === 0) return null

  return (
    <div className="usage-view__heat">
      <div className="usage-view__heat-head">
        <span className="usage-view__heat-title">{t('usage.heat.title')}</span>
        <Segmented
          value={mode}
          options={[
            { key: 'daily', label: t('usage.heat.daily') },
            { key: 'weekly', label: t('usage.heat.weekly') },
            { key: 'cumulative', label: t('usage.heat.cumulative') },
          ]}
          onChange={setMode}
          aria-label={t('usage.heat.title')}
        />
      </div>
      {/* 52 周格网：列=周（repeat(52, minmax(0,1fr)) 官方可收缩列宽），行=周日~周六 */}
      <div
        className="usage-view__heat-grid"
        style={{ gridTemplateColumns: `repeat(${HEATMAP_DISPLAY_WEEK_COUNT}, minmax(0, 1fr))` }}
      >
        {columns.map((col) => (
          <div key={col.key} className="usage-view__heat-col" title={col.tooltip ?? undefined}>
            {col.levels.map((lv, di) => (
              <span
                key={di}
                className={cx('usage-view__heat-cell', lv > 0 && `l${lv}`)}
                title={
                  mode === 'daily'
                    ? t('usage.heat.cell', { date: col.dates[di], tokens: fmtBig(col.tokens[di]) })
                    : undefined
                }
              />
            ))}
          </div>
        ))}
      </div>
      {/* 月份标签行（与周列同格网 span 对齐，最多显示最近 12 个月） */}
      <div
        className="usage-view__heat-months"
        style={{ gridTemplateColumns: `repeat(${HEATMAP_DISPLAY_WEEK_COUNT}, minmax(0, 1fr))` }}
      >
      {monthLabels.map((l) => (
        <span key={l.key} className="usage-view__heat-month" style={{ gridColumn: `span ${l.span}` }}>
          {l.label}
        </span>
      ))}
      </div>
      {/* 官方当前源码不再渲染「较少→较多」图例（词条在、无组件引用），2.0.4 对齐移除 */}
    </div>
  )
}

// ============ 活跃度统计行（官方 CodingPlanActivitySection items 复刻） ============

type UsageT = (key: string, values?: Record<string, string | number>) => string

/** 官方 totalUsageDurationMs → 「X 小时 Y 分钟」（累计使用时长格，仅官方值可展示） */
function fmtUsageDuration(ms: number, t: UsageT) {
  const totalMin = Math.max(0, Math.floor(ms / 60000))
  return t('usage.activity.durationHm', { hours: Math.floor(totalMin / 60), minutes: totalMin % 60 })
}

function ActivitySection({
  dayTotals,
  summary,
}: {
  dayTotals: Map<string, number>
  /** 官方 credit-usage/activity summary（缺省回退本地按日推导）*/
  summary?: ActivitySummary | null
}) {
  const { t } = useTranslation()
  const derived = useMemo(() => deriveActivitySummary(dayTotals), [dayTotals])
  if (dayTotals.size === 0) return null

  // 官方 5 项：累计Token数/峰值Token数(带峰值日期 tooltip)/累计使用时长/当前连续/最长连续。
  // 官方 summary 命中 → 全量采用真值（含本地不可推导的累计使用时长）；缺省 → 本地推导
  // （按日口径无 totalUsageDurationMs → 隐藏该格）。
  const items: { label: string; value: string; peakDate?: string | null }[] = [
    {
      label: t('usage.activity.totalTokens'),
      value: fmtBig(summary?.totalTokens ?? derived.totalTokens),
      peakDate: null as string | null,
    },
    {
      label: t('usage.activity.peakTokens'),
      value: fmtBig(summary?.peakDailyTokens ?? derived.peakTokens),
      peakDate: summary?.peakDailyTokensDate?.slice(0, 10) ?? derived.peakDate,
    },
    ...(summary?.totalUsageDurationMs != null
      ? [{ label: t('usage.activity.duration'), value: fmtUsageDuration(summary.totalUsageDurationMs, t as unknown as UsageT) }]
      : []),
    {
      label: t('usage.activity.currentStreak'),
      value: t('usage.activity.days', { value: summary?.currentStreakDays ?? derived.currentStreakDays }),
    },
    {
      label: t('usage.activity.longestStreak'),
      value: t('usage.activity.days', { value: summary?.longestStreakDays ?? derived.longestStreakDays }),
    },
  ]

  return (
    <section className="usage-view__section">
      <h3 className="usage-view__section-title">{t('usage.activity.title')}</h3>
      <div className="usage-view__activity-row">
        {items.map((item, i) => (
          <div key={item.label} className="usage-view__activity-item">
            {i > 0 ? <div aria-hidden="true" className="usage-view__activity-divider" /> : null}
            <div className="usage-view__activity-cell">
              <div className="usage-view__activity-value">{item.value}</div>
              <div className="usage-view__activity-label">
                <span>{item.label}</span>
                {item.peakDate ? (
                  <span
                    className="usage-view__info-icon codicon codicon-info"
                    tabIndex={0}
                    role="img"
                    aria-label={t('usage.activity.peakDay', { date: item.peakDate })}
                    title={t('usage.activity.peakDay', { date: item.peakDate })}
                  />
                ) : null}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

// ============ 用量趋势（官方 CodingPlanUsageTrendsSection + DetailSection 复刻） ============

/** 官方 MAX_SELECTED_CODING_PLAN_DETAIL_SERIES：图例最多同时选中 3 条 */
const MAX_SELECTED_SERIES = 3

type TrendRange = Extract<UsageRange, '7d' | '30d'>

/** 涨跌徽章（官方 ▼红/▲绿：trend<0 红，否则绿） */
function TrendBadge({ delta, title }: { delta: number | null; title: string }) {
  if (delta == null) return null
  const up = delta >= 0
  return (
    <span className={cx('usage-view__delta', up ? 'is-up' : 'is-down')} title={title}>
      {up ? '▲' : '▼'}
      {Math.abs(delta * 100).toFixed(0)}%
    </span>
  )
}

function TrendsSection({ dayTotals }: { dayTotals: Map<string, number> }) {
  const { t } = useTranslation()
  const appUsage = useStore((s) => s.appUsage)
  const toolUsage = useStore((s) => s.toolUsage)
  const usageError = useStore((s) => s.usageError)
  const usageProvider = useStore((s) => s.usageProvider)
  const setUsageRange = useStore((s) => s.setUsageRange)
  const [range, setRange] = useState<TrendRange>('7d')
  const [subject, setSubject] = useState<'model' | 'tool'>('model')
  const [selected, setSelected] = useState<string[]>([])

  const rangeDays = range === '7d' ? 7 : 30
  const dailySlice = useMemo(() => sliceWindow(dayTotals, rangeDays), [dayTotals, rangeDays])

  // 统计卡（官方 3 张：value 大数字 + label + trend 徽章；trend 由窗口推导，见 windowDelta）
  const sumTokens = dailySlice.reduce((n, [, v]) => n + v, 0)
  const activeDays = dailySlice.filter(([, v]) => v > 0).length
  const deltaSum = useMemo(() => windowDelta(dayTotals, rangeDays), [dayTotals, rangeDays])
  // 活跃天数涨跌：近 N 天活跃天数 vs 前 N 天（前窗无数据 → null）
  const deltaDays = useMemo(() => {
    const prevActive = slicePrevWindow(dayTotals, rangeDays).filter(([, v]) => v > 0).length
    const prevSeen = slicePrevWindow(dayTotals, rangeDays).some(([d]) => dayTotals.has(d))
    if (!prevSeen || prevActive <= 0) return null
    return (activeDays - prevActive) / prevActive
  }, [activeDays, dayTotals, rangeDays])

  const statCards = [
    { label: t('usage.trends.stat.totalTokens'), value: fmtBig(sumTokens), delta: deltaSum },
    { label: t('usage.trends.stat.dailyAvg'), value: fmtBig(Math.round(sumTokens / rangeDays)), delta: deltaSum },
    { label: t('usage.trends.stat.activeDays'), value: t('usage.activity.days', { value: activeDays }), delta: deltaDays },
  ]

  // 模型序列：appUsage 按日切片（含第三方直连模型），按窗口合计降序
  const daily = appUsage?.dailyModelUsage ?? EMPTY_DAILY
  const modelSeries: (ChartSeries & { thirdParty?: boolean })[] = useMemo(() => {
    const byDate = new Map(daily.map((d) => [d.date ?? '', d.models ?? []]))
    const ids = [...new Set(daily.flatMap((d) => (d.models ?? []).map((m) => m.modelId ?? '?')))]
    return ids
      .map((id) => ({
        name: id,
        thirdParty: !isGlmModel(id),
        values: dailySlice.map(([date]) => (byDate.get(date) ?? []).find((m) => m.modelId === id)?.totalTokens ?? 0),
      }))
      .sort((a, b) => b.values.reduce((x, y) => x + y, 0) - a.values.reduce((x, y) => x + y, 0))
  }, [daily, dailySlice])

  // 工具序列：monitor tool-usage 曲线（工具名三级 fallback）
  const toolSeries: ChartSeries[] = useMemo(
    () =>
      (toolUsage?.toolDataList ?? EMPTY_TOOL_LIST)
        .map((d) => ({
          name: d.toolName ?? d.toolNameI18n ?? d.toolCode ?? '?',
          values: d.usageCount ?? [],
        }))
        .sort((a, b) => b.values.reduce((x, y) => x + y, 0) - a.values.reduce((x, y) => x + y, 0)),
    [toolUsage],
  )

  const allSeries: (ChartSeries & { thirdParty?: boolean })[] = useMemo(
    () => (subject === 'model' ? modelSeries : toolSeries),
    [subject, modelSeries, toolSeries],
  )
  const xLabels = subject === 'model' ? dailySlice.map(([d]) => d) : toolUsage?.x_time ?? EMPTY_STRINGS

  // 官方行为：序列/维度变化时默认选前 3 条
  useEffect(() => {
    setSelected(allSeries.slice(0, MAX_SELECTED_SERIES).map((s) => s.name))
  }, [allSeries])

  // 官方 toggleSeries：取消勾选（保底 1 条）/补选（超上限挤出最旧）
  const toggleSeries = (name: string) => {
    setSelected((cur) => {
      if (cur.includes(name)) return cur.length <= 1 ? cur : cur.filter((n) => n !== name)
      if (cur.length >= MAX_SELECTED_SERIES) return [...cur.slice(1), name]
      return [...cur, name]
    })
  }

  const visibleSeries = allSeries.filter((s) => selected.includes(s.name))
  const totalValue = visibleSeries.reduce((n, s) => n + s.values.reduce((x, y) => x + y, 0), 0)
  const unit = subject === 'model' ? t('usage.trends.tokenUnit') : t('usage.trends.timesUnit')

  // 近7日/近30日切换：联动 store 重拉 monitor 工具曲线（模型曲线由本地按日切片，无需重拉）
  const onRangeChange = (r: TrendRange) => {
    setRange(r)
    setUsageRange(r)
  }

  return (
    <section className="usage-view__section">
      <div className="usage-view__trends-head">
        <h3 className="usage-view__section-title">{t('usage.trends.title')}</h3>
        <Segmented
          value={range}
          options={[
            { key: '7d', label: t('usage.range.last7') },
            { key: '30d', label: t('usage.range.last30') },
          ]}
          onChange={onRangeChange}
          aria-label={t('usage.trends.title')}
        />
      </div>

      {/* 统计卡横排（官方 CodingPlanUsageDetailSummary：3 张，大数字 + 标签 + ▼红/▲绿徽章） */}
      <div className="usage-view__stat-grid">
        {statCards.map((c) => (
          <div key={c.label} className="usage-view__stat">
            <div className="usage-view__stat-value">{c.value}</div>
            <div className="usage-view__stat-label">
              <span>{c.label}</span>
              <TrendBadge delta={c.delta} title={t('usage.delta.vsPrevWindow', { days: rangeDays })} />
            </div>
          </div>
        ))}
      </div>

      {/* 图表卡（官方：subject segmented + 图例 chip 行 + 图表）。
          官方 metric 档（积分消耗/用量消耗）需 credit-usage 数据 → 按官方无数据分支隐藏 */}
      <div className="usage-view__chart-card">
        <div className="usage-view__chart-card-head">
          <Segmented
            value={subject}
            options={[
              { key: 'model', label: t('usage.trends.subject.model') },
              { key: 'tool', label: t('usage.trends.subject.tool') },
            ]}
            onChange={setSubject}
            aria-label={t('usage.trends.title')}
          />
          {/* monitor 工具曲线的查询凭证提示（数据口径与本地统计不同，保留诚实标注） */}
          {subject === 'tool' && usageProvider ? (
            <span className="usage-view__cred-hint" title={usageProvider.keyMasked}>
              {t('usage.plan.credHint', { name: usageProvider.name })}
            </span>
          ) : null}
        </div>

        {usageError && subject === 'tool' ? <div className="usage-view__error">{usageError}</div> : null}

        {allSeries.length > 0 ? (
          <>
            {/* 官方图例：消耗总量 chip + 各序列复选 chip（勾选=彩色块+✓，显示区间合计） */}
            <div className="usage-view__legend">
              <span className="usage-view__legend-total">
                <span className="usage-view__legend-name">{t('usage.trends.total')}:</span>
                <span className="usage-view__legend-value">{fmtBig(totalValue)}</span>
                <span className="usage-view__legend-unit">{unit}</span>
              </span>
              {allSeries.slice(0, 8).map((s) => {
                const on = selected.includes(s.name)
                const si = allSeries.indexOf(s)
                const itemTotal = s.values.reduce((x, y) => x + y, 0)
                const color = `var(--chart-line-${(si % 6) + 1})`
                return (
                  <button
                    key={s.name}
                    type="button"
                    aria-pressed={on}
                    className="usage-view__legend-chip"
                    onClick={() => toggleSeries(s.name)}
                  >
                    <span
                      className={cx('usage-view__legend-check', on && 'is-on')}
                      style={on ? { background: color, borderColor: color } : undefined}
                    >
                      <span className="codicon codicon-check" />
                    </span>
                    <span className="usage-view__legend-name">
                      {s.name}
                      {s.thirdParty ? <span className="usage-view__badge">{t('usage.app.thirdParty')}</span> : null}
                    </span>
                    <span className="usage-view__legend-value">{fmtBig(itemTotal)}</span>
                    <span className="usage-view__legend-unit">{unit}</span>
                  </button>
                )
              })}
            </div>
            {visibleSeries.length > 0 ? (
              <LineChart
                series={visibleSeries}
                xLabels={xLabels}
                granularity={subject === 'model' ? 'daily' : toolUsage?.granularity}
                showLegend={false}
              />
            ) : null}
          </>
        ) : subject === 'tool' ? (
          <div className="usage-view__loading">{usageError || t('usage.quota.loading')}</div>
        ) : (
          <div className="usage-view__empty">{t('usage.chart.empty')}</div>
        )}
      </div>
    </section>
  )
}

// ============ 页面装配 ============

export function UsageView() {
  const { t } = useTranslation()
  const appUsage = useStore((s) => s.appUsage)
  const appUsageError = useStore((s) => s.appUsageError)
  const quota = useStore((s) => s.quota)
  const quotaLoading = useStore((s) => s.quotaLoading)
  const usageProvider = useStore((s) => s.usageProvider)
  const quotaFetchedAt = useStore((s) => s.quotaFetchedAt)
  const loadAppUsage = useStore((s) => s.loadAppUsage)
  const loadQuota = useStore((s) => s.loadQuota)
  const loadUsageData = useStore((s) => s.loadUsageData)
  const setAppUsageRange = useStore((s) => s.setAppUsageRange)
  const setUsageRange = useStore((s) => s.setUsageRange)

  // 挂载预拉：活跃度/热力图/趋势需要最宽按日窗口 → appUsage 取 all（官方 activity 为 365 天）；
  // 趋势 7d/30d 窗口在 all 数据上切片推导。额度会话内未拉过才补拉（避免叠加请求）；
  // monitor 工具曲线按默认 7d 拉一次（切换趋势档位时由 setUsageRange 重拉）。
  useEffect(() => {
    if (useStore.getState().appUsageRange !== 'all') setAppUsageRange('all')
    else loadAppUsage()
    if (useStore.getState().quotaFetchedAt === 0) loadQuota()
    if (useStore.getState().usageRange !== '7d') setUsageRange('7d')
    else loadUsageData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const dayTotals = useMemo(() => buildDayTotals(appUsage?.dailyModelUsage), [appUsage])
  // 官方真值优先（activitySeries → 365 天按日 token）；缺省回退本地按日聚合。
  // 仅供活跃度统计行/热力图；趋势仍用本地 dayTotals（含第三方模型，切片口径更全）
  const activityTotals = useMemo(
    () => (appUsage?.activitySeries?.length ? buildOfficialDayTotals(appUsage.activitySeries) : dayTotals),
    [appUsage, dayTotals],
  )

  // 官方页头双 tab（SettingsUsageProviderTabs）：应用用量 / 个人套餐（SegmentPill 形态）
  const [usageTab, setUsageTab] = useState<'app' | 'plan'>('app')

  return (
    <div className="usage-view">
      {/* 页头：标题 + 官方双 tab + 剩余额度胶囊 + 最近刷新时间/刷新 */}
      <div className="usage-view__header">
        <h2 className="usage-view__page-title">{t('usage.header.title')}</h2>
        <Segmented
          value={usageTab}
          onChange={setUsageTab}
          aria-label={t('usage.header.title')}
          options={[
            { key: 'app', label: t('usage.tabs.appUsage') },
            { key: 'plan', label: t('usage.tabs.codingPlan') },
          ]}
        />
        <span className="usage-view__header-spacer" />
        <QuotaPill />
        {quotaFetchedAt > 0 && (
          <span className="usage-view__refresh-time">
            {t('usage.quota.lastRefresh', { time: fmtTime(quotaFetchedAt) })}
          </span>
        )}
        <button
          className="usage-view__icon-btn"
          onClick={() => {
            loadQuota()
            loadAppUsage()
            loadUsageData()
          }}
          disabled={quotaLoading}
          title={t('usage.quota.refresh')}
        >
          <span className={cx('codicon codicon-refresh', quotaLoading && 'spin')} />
        </button>
      </div>

      {usageTab === 'plan' ? (
        /* ===== 个人套餐 tab（官方 CodingPlanUsagePanel 数据面）===== */
        <section className="usage-view__section">
          <div className="usage-view__section-head">
            <h3 className="usage-view__section-title">
              {quota?.level ? t('usage.quota.titleWithPlan', { level: quota.level }) : t('usage.quota.title')}
            </h3>
          </div>
          {/* 查询凭证提示：回退链可能落到非订阅渠道（API Key 渠道/第三方），数据口径不同需区分 */}
          {usageProvider && (
            <div
              className={cx(
                'usage-view__cred-hint',
                !SUBSCRIPTION_PROVIDERS.has(usageProvider.id) && 'is-foreign',
              )}
            >
              {SUBSCRIPTION_PROVIDERS.has(usageProvider.id)
                ? t('usage.plan.credHint', { name: usageProvider.name })
                : t('usage.plan.credForeign', { name: usageProvider.name })}
            </div>
          )}
          {quotaLoading && !quota ? (
            <div className="usage-view__loading">{t('usage.quota.loading')}</div>
          ) : quota?.limits?.length ? (
            <QuotaCards limits={quota.limits} />
          ) : (
            <div className="usage-view__empty">{t('usage.quota.empty')}</div>
          )}
        </section>
      ) : (
        <>
          {appUsageError ? <div className="usage-view__error">{appUsageError}</div> : null}

          {/* 应用用量 tab：活跃度五格 + 热力图 + 趋势（按日数据未到时占位，不造假） */}
          {appUsage ? (
            <>
              <ActivitySection dayTotals={activityTotals} summary={appUsage.activitySummary} />
              <TokenHeatmap dayTotals={activityTotals} />
              <TrendsSection dayTotals={dayTotals} />
              {/* 官方 AppUsagePanel 第四张图：模型用量环形图（无数据自隐藏） */}
              <ModelUsagePie />
            </>
          ) : !appUsageError ? (
            <div className="usage-view__loading">{t('usage.quota.loading')}</div>
          ) : null}
        </>
      )}
    </div>
  )
}
