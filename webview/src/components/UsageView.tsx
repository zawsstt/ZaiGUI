/**
 * 用量查询面板（设置页「用量查询」条目）——元素级对齐官方客户端（docs/style-spec-official.md §3）
 *
 * 页头：标题「使用统计」+ 剩余额度胶囊（🛡 N 次重置额度 · 剩余 X天X小时，字段取自
 *   现有 quota.limits[].nextResetTime：N=带重置时间的额度路数，时限=最近一次重置倒计时）
 *   + 最近刷新时间/刷新按钮（原额度区工具条上移到页头，现有功能保留）。
 * 主 tab 两页（segmented 切换样式）：
 *   - 应用用量（默认，在前）：usage/stats（app-server 本地会话聚合）——统计卡官方化
 *     （大数字+标签+红绿涨跌）→ Token 活动热力图（dailyModelUsage 按日真值）→
 *     每日模型曲线 → 模型/工具明细表；覆盖全部模型含第三方直连（DeepSeek/Qwen 等）
 *   - GLM 套餐用量：monitor 三路 HTTP（quota/limit + model-usage + tool-usage），
 *     官方横排额度三卡（见 QuotaCards）→ 模型用量(曲线+表) → 工具用量(曲线+表)
 *
 * 数据语义（诚实渲染，不造假）：
 *   - 活跃度统计行（累计Token/峰值/累计时长/当前连续/最长连续）【规格§3.3】：
 *     appUsage.summary 仅有 totalTokens（已并入统计卡），峰值 Token/累计时长/
 *     当前连续/最长连续在协议（AppUsageSummary）中无字段 → 整行跳过。
 *   - 热力图仅由 dailyModelUsage 真实按日数据驱动，无按日数据不渲染【规格§3.4】。
 *
 * 数据：
 *   - 应用用量：getAppUsage（range: 7d/30d/all，协议口径无自定义区间）
 *   - 额度：getQuota（quota/limit，无参）
 *   - 模型曲线：getModelUsage（startTime/endTime）
 *   - 工具曲线：getToolUsage（startTime/endTime）
 */

import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import type { AppUsageData, AppUsageRange, UsageRange } from '@/types/messages'
import { fmtBig, fmtTime, fmtResetTime } from '@/utils/format'
import { QuotaCards } from './QuotaCards'
import { LineChart } from './LineChart'
import type { ChartSeries } from './LineChart'
import '../styles/usage-view.less'

/** 条件 className 拼接 */
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** 一天的毫秒数（倒计时/热力图窗口共用） */
const DAY_MS = 86400000

/** 本地日期 yyyy-MM-dd */
function localISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** GLM 家族模型（曲线/表里给第三方模型加徽章用）*/
const isGlmModel = (modelId?: string) => !!modelId && modelId.toLowerCase().includes('glm')

/**
 * 近 7 天 vs 前 7 天的 token 涨跌比例（由 dailyModelUsage 按日真值推导；规格§3.5 红绿涨跌）。
 * 协议只有 token 有日粒度数据（无逐日请求/会话数）→ 涨跌徽章只出现在 Token 统计卡；
 * 前 7 天无数据或为 0 时不给徽章（避免除零与无意义的 ∞%）。
 */
function tokenDelta7d(daily: AppUsageData['dailyModelUsage']): number | null {
  if (!daily || daily.length === 0) return null
  const totals = new Map<string, number>()
  for (const d of daily) {
    if (!d.date) continue
    totals.set(d.date, (totals.get(d.date) ?? 0) + (d.models ?? []).reduce((n, m) => n + (m.totalTokens ?? 0), 0))
  }
  if (totals.size === 0) return null
  const noon = new Date()
  noon.setHours(12, 0, 0, 0) // 正午锚点，避免 DST 造成的日期漂移
  const win = (from: number, to: number) => {
    let sum = 0
    let seen = false
    for (let off = from; off <= to; off++) {
      const v = totals.get(localISO(new Date(noon.getTime() - off * DAY_MS)))
      if (v != null) {
        sum += v
        seen = true
      }
    }
    return seen ? sum : null
  }
  const cur = win(0, 6)
  const prev = win(7, 13)
  if (cur == null || prev == null || prev <= 0) return null
  return (cur - prev) / prev
}

/** 用量明细表（模型/工具汇总）*/
function UsageTable({ headers, rows }: { headers: string[]; rows: ReactNode[][] }) {
  if (rows.length === 0) return null
  return (
    <table className="usage-table">
      <thead>
        <tr>
          {headers.map((h, i) => (
            <th key={i}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri}>
            {r.map((c, ci) => (
              <td key={ci} className={ci === 0 ? 'usage-table__name' : 'usage-table__num'}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/**
 * 剩余额度胶囊（规格§3.1）：`🛡 N 次重置额度 · 剩余 X天X小时`，描边圆角胶囊。
 * 字段取自现有 quota：N = quota.limits 中带 nextResetTime 的路数（各额度窗口的重置计划）；
 * 时限 = 最近一次重置时间（min nextResetTime）的倒计时。
 * 无 quota / 无重置时间 / 已过期（等 60s 轮询刷新）→ 整个胶囊隐藏，不造假。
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
    <span className="usage-view__quota-pill" title={t('usage.quota.resetAt', { time: fmtResetTime(nextTs) })}>
      <span className="codicon codicon-shield" />
      {t('usage.header.resetCredits', { count: resets.length })}
      <span className="usage-view__quota-pill-sep">·</span>
      {t('usage.header.resetIn', { time })}
    </span>
  )
}

/** 热力图窗口：26 周（GitHub 年视图裁剪同款；更早的数据看下方趋势曲线/明细表） */
const HEAT_WEEKS = 26

/**
 * Token 活动热力图（规格§3.4）：GitHub 风格——列=周、行=7 天（周日~周六），
 * 色阶取 var(--info) 5 档（0=底色，1~4 递进透明度）。数据仅由 appUsage.dailyModelUsage
 * 真实按日 token 聚合驱动；无按日数据时本组件返回 null（调用方也就不渲染），不造假。
 * 每日/每周切换：每周为按日真值的自然周聚合（同色阶）；「累计」无独立口径数据，跳过。
 */
function TokenHeatmap() {
  const { t } = useTranslation()
  const appUsage = useStore((s) => s.appUsage)
  const [mode, setMode] = useState<'daily' | 'weekly'>('daily')

  const dayTotals = new Map<string, number>()
  for (const d of appUsage?.dailyModelUsage ?? []) {
    if (!d.date) continue
    dayTotals.set(d.date, (dayTotals.get(d.date) ?? 0) + (d.models ?? []).reduce((n, m) => n + (m.totalTokens ?? 0), 0))
  }
  if (dayTotals.size === 0) return null

  // 时间窗：以「数据最晚日与今天取小」为锚，向前 26 周并对齐到周日
  const noon = new Date()
  noon.setHours(12, 0, 0, 0)
  const lastDate = [...dayTotals.keys()].sort().pop()!
  const [y, m, d] = lastDate.split('-').map(Number)
  const anchorTs = Math.min(noon.getTime(), new Date(y, m - 1, d, 12).getTime())
  const endTs = anchorTs + (6 - new Date(anchorTs).getDay()) * DAY_MS // 锚点所在周的周六
  const startTs = endTs - (HEAT_WEEKS * 7 - 1) * DAY_MS

  // 列（周）优先展开，供 grid-auto-flow: column 按序填充；窗口恰好覆盖 26 周 × 7 天
  const weeks: { key: string; ts: number; v: number }[][] = []
  let maxDaily = 0
  for (let w = 0; w < HEAT_WEEKS; w++) {
    const week: { key: string; ts: number; v: number }[] = []
    for (let dow = 0; dow < 7; dow++) {
      const ts = startTs + (w * 7 + dow) * DAY_MS
      const v = dayTotals.get(localISO(new Date(ts))) ?? 0
      if (v > maxDaily) maxDaily = v
      week.push({ key: `w${w}d${dow}`, ts, v })
    }
    weeks.push(week)
  }
  const weeklyTotals = weeks.map((week) => week.reduce((n, c) => n + Math.max(0, c.v), 0))
  const maxWeekly = Math.max(...weeklyTotals, 0)
  const levelOf = (v: number, max: number) => (v <= 0 ? 0 : Math.min(4, 1 + Math.floor((v / max) * 3.999)))

  return (
    <section className="usage-view__chart-section">
      <div className="usage-view__chart-head">
        <span className="usage-view__chart-title">{t('usage.heat.title')}</span>
        <div className="usage-view__range-tabs">
          {(['daily', 'weekly'] as const).map((k) => (
            <button
              key={k}
              className={cx('usage-view__range-tab', mode === k && 'active')}
              onClick={() => setMode(k)}
            >
              {k === 'daily' ? t('usage.heat.daily') : t('usage.heat.weekly')}
            </button>
          ))}
        </div>
      </div>
      <div
        className="usage-view__heat-grid"
        style={{ gridTemplateRows: mode === 'daily' ? `repeat(7, 12px)` : '12px' }}
      >
        {weeks.map((week, w) =>
          mode === 'weekly' ? (
            <span
              key={week[0].key}
              className={cx('usage-view__heat-cell', weeklyTotals[w] > 0 && `l${levelOf(weeklyTotals[w], maxWeekly)}`)}
              title={`${t('usage.heat.weekly')} · ${fmtBig(weeklyTotals[w])}`}
            />
          ) : (
            week.map((c) => {
              const lv = levelOf(c.v, maxDaily)
              const date = localISO(new Date(c.ts))
              return (
                <span
                  key={c.key}
                  className={cx('usage-view__heat-cell', lv > 0 && `l${lv}`)}
                  title={c.v > 0 ? `${date} · ${fmtBig(c.v)}` : date}
                />
              )
            })
          ),
        )}
      </div>
      <div className="usage-view__heat-legend">
        <span>{t('usage.heat.less')}</span>
        {[0, 1, 2, 3, 4].map((lv) => (
          <span key={lv} className={cx('usage-view__heat-cell', 'is-swatch', lv > 0 && `l${lv}`)} />
        ))}
        <span>{t('usage.heat.more')}</span>
      </div>
    </section>
  )
}

/** 应用用量 tab（usage/stats：本地聚合，含第三方模型）*/
function AppUsageTab() {
  const { t } = useTranslation()
  const appUsage = useStore((s) => s.appUsage)
  const appUsageRange = useStore((s) => s.appUsageRange)
  const appUsageError = useStore((s) => s.appUsageError)
  const setAppUsageRange = useStore((s) => s.setAppUsageRange)

  const rangeTabs: { key: AppUsageRange; label: string }[] = [
    { key: '7d', label: t('usage.range.last7') },
    { key: '30d', label: t('usage.range.last30') },
    { key: 'all', label: t('usage.app.range.all') },
  ]

  const s = appUsage?.summary
  // 统计卡（规格§3.5 官方样式：大数字+标签+红绿涨跌；值缺省整卡不渲染）。
  // 涨跌仅 Token 卡有（协议只有 token 有日粒度数据，见 tokenDelta7d 注释）。
  const delta = tokenDelta7d(appUsage?.dailyModelUsage)
  const stats: { label: string; value: string; delta?: number | null }[] = [
    { label: t('usage.app.stat.totalTokens'), value: s?.totalTokens != null ? fmtBig(s.totalTokens) : '', delta },
    { label: t('usage.app.stat.requests'), value: s != null && appUsage?.models ? String(appUsage.models.reduce((n, m) => n + (m.requestCount ?? 0), 0)) : '' },
    { label: t('usage.app.stat.sessions'), value: s?.totalSessions != null ? String(s.totalSessions) : '' },
    { label: t('usage.app.stat.turns'), value: s?.totalTurns != null ? String(s.totalTurns) : '' },
    { label: t('usage.app.stat.cacheHit'), value: s?.cacheHitRate != null ? `${(s.cacheHitRate * 100).toFixed(1)}%` : '' },
    { label: t('usage.app.stat.activeDays'), value: s?.activeDays != null ? String(s.activeDays) : '' },
  ].filter((x) => x.value !== '')

  // 每日模型曲线：日期轴对齐补 0，按总量取前 6（调色板 6 色 + 图例，超出的模型看下方明细表）
  const daily = appUsage?.dailyModelUsage ?? []
  const dailyIds = [...new Set(daily.flatMap((d) => (d.models ?? []).map((m) => m.modelId ?? '?')))]
  const topIds = new Set(
    dailyIds
      .map((id) => ({ id, total: daily.reduce((n, d) => n + ((d.models ?? []).find((m) => m.modelId === id)?.totalTokens ?? 0), 0) }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6)
      .map((x) => x.id),
  )
  const series: ChartSeries[] = dailyIds
    .filter((id) => topIds.has(id))
    .map((id) => ({
      name: id,
      values: daily.map((d) => (d.models ?? []).find((m) => m.modelId === id)?.totalTokens ?? 0),
    }))
  const xLabels = daily.map((d) => d.date ?? '')

  const models = appUsage?.models ?? []
  const tools = (appUsage?.tools ?? []).slice().sort((a, b) => (b.callCount ?? 0) - (a.callCount ?? 0))

  return (
    <>
      <section className="usage-view__section">
        <div className="usage-view__section-head">
          <h3 className="usage-view__section-title">{t('usage.app.title')}</h3>
          <span className="usage-view__refresh-time">{t('usage.app.source')}</span>
        </div>

        <div className="usage-view__range-bar">
          <div className="usage-view__range-tabs">
            {rangeTabs.map((r) => (
              <button
                key={r.key}
                className={cx('usage-view__range-tab', appUsageRange === r.key && 'active')}
                onClick={() => setAppUsageRange(r.key)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {appUsageError ? <div className="usage-view__error">{appUsageError}</div> : null}

        {appUsage ? (
          <>
            {stats.length > 0 && (
              <div className="usage-view__stat-grid">
                {stats.map((x) => (
                  <div key={x.label} className="usage-view__stat">
                    <span className="usage-view__stat-value">
                      {x.value}
                      {x.delta != null && (
                        <span
                          className={cx('usage-view__delta', x.delta >= 0 ? 'is-up' : 'is-down')}
                          title={t('usage.delta.vsPrev7d')}
                        >
                          {x.delta >= 0 ? '▲' : '▼'}
                          {Math.abs(x.delta * 100).toFixed(0)}%
                        </span>
                      )}
                    </span>
                    <span className="usage-view__stat-label">{x.label}</span>
                  </div>
                ))}
              </div>
            )}

            {/* 活跃度统计行（规格§3.3：累计Token/峰值/累计时长/当前连续/最长连续 5 格）：
                AppUsageSummary 仅有 totalTokens（已在上方统计卡展示），峰值 Token/累计使用时长/
                当前连续天数/最长连续天数协议无字段 → 整行诚实跳过，不造假数据。 */}

            {/* Token 活动热力图（规格§3.4）：dailyModelUsage 无按日数据时组件返回 null 不渲染 */}
            <TokenHeatmap />

            {series.length > 0 && (
              <section className="usage-view__chart-section">
                <div className="usage-view__chart-head">
                  <span className="usage-view__chart-title">{t('usage.app.model.title')}</span>
                </div>
                <LineChart series={series} xLabels={xLabels} granularity="daily" />
              </section>
            )}

            <section className="usage-view__chart-section">
              <div className="usage-view__chart-head">
                <span className="usage-view__chart-title">{t('usage.app.model.tableTitle')}</span>
              </div>
              <UsageTable
                headers={[
                  t('usage.model.colName'),
                  t('usage.model.colTokens'),
                  t('usage.app.model.colCalls'),
                  t('usage.app.model.colShare'),
                ]}
                rows={models.map((m) => [
                  <span key="n" className="usage-table__model">
                    {m.modelId ?? '-'}
                    {!isGlmModel(m.modelId) && <span className="usage-view__badge">{t('usage.app.thirdParty')}</span>}
                  </span>,
                  fmtBig(m.totalTokens ?? 0),
                  String(m.requestCount ?? 0),
                  m.share != null ? `${(m.share * 100).toFixed(1)}%` : '-',
                ])}
              />
            </section>

            {tools.length > 0 && (
              <section className="usage-view__chart-section">
                <div className="usage-view__chart-head">
                  <span className="usage-view__chart-title">{t('usage.app.tool.title')}</span>
                </div>
                <UsageTable
                  headers={[t('usage.app.tool.colName'), t('usage.app.tool.colCalls'), t('usage.app.tool.colErrRate')]}
                  rows={tools.map((x) => [
                    x.toolName ?? '-',
                    String(x.callCount ?? 0),
                    x.errorRate != null ? `${(x.errorRate * 100).toFixed(1)}%` : '-',
                  ])}
                />
              </section>
            )}
          </>
        ) : (
          !appUsageError && <div className="usage-view__loading">{t('usage.quota.loading')}</div>
        )}
      </section>
    </>
  )
}

/** GLM 套餐用量 tab（monitor HTTP：额度 + 模型/工具曲线）*/
// 订阅制渠道（两家 coding-plan）：凭证来源提示不标「非订阅渠道」警示
const SUBSCRIPTION_PROVIDERS = new Set(['builtin:bigmodel-coding-plan', 'builtin:zai-coding-plan'])

function PlanUsageTab() {
  const { t } = useTranslation()
  const quota = useStore((s) => s.quota)
  const quotaLoading = useStore((s) => s.quotaLoading)
  const usageProvider = useStore((s) => s.usageProvider)
  const usageError = useStore((s) => s.usageError)
  const modelUsage = useStore((s) => s.modelUsage)
  const toolUsage = useStore((s) => s.toolUsage)
  const usageRange = useStore((s) => s.usageRange)
  const customStart = useStore((s) => s.customStart)
  const customEnd = useStore((s) => s.customEnd)
  const loadQuota = useStore((s) => s.loadQuota)
  const setUsageRange = useStore((s) => s.setUsageRange)
  const setUsageDates = useStore((s) => s.setUsageDates)
  const loadUsageData = useStore((s) => s.loadUsageData)

  useEffect(() => {
    loadQuota()
    loadUsageData()
  }, [loadQuota, loadUsageData])

  // date input 范围（today-31 ~ today）
  const now = new Date()
  const todayISO = localISO(now)
  const minD = new Date(now)
  minD.setDate(minD.getDate() - 31)
  const minISO = localISO(minD)

  const onDateChange = (start: string, end: string) => {
    let s = start || todayISO
    let e = end || todayISO
    if (s > todayISO) s = todayISO
    if (s < minISO) s = minISO
    if (e > todayISO) e = todayISO
    if (e < minISO) e = minISO
    if (s > e) s = e
    setUsageDates(s, e)
  }

  // 模型用量派生
  const modelSeries: ChartSeries[] = (modelUsage?.modelDataList ?? []).map((d) => ({
    name: d.modelName ?? '?',
    values: d.tokensUsage ?? [],
  }))
  const modelSummary = modelUsage?.modelSummaryList ?? modelUsage?.modelDataList ?? []
  const modelTotalCalls = modelUsage?.totalUsage?.totalModelCallCount
  const modelTotalTokens = modelUsage?.totalUsage?.totalTokensUsage

  // 工具用量派生（工具名三级 fallback）
  const toolSeries: ChartSeries[] = (toolUsage?.toolDataList ?? []).map((d) => ({
    name: d.toolName ?? d.toolNameI18n ?? d.toolCode ?? '?',
    values: d.usageCount ?? [],
  }))
  const toolSummary = toolUsage?.toolSummaryList ?? toolUsage?.toolDataList ?? []
  const toolTotalCalls = toolSummary.reduce((s, t) => s + (t.totalUsageCount ?? 0), 0)

  const rangeTabs: { key: UsageRange; label: string }[] = [
    { key: 'today', label: t('usage.range.today') },
    { key: '7d', label: t('usage.range.last7') },
    { key: '30d', label: t('usage.range.last30') },
  ]

  return (
    <>
      {/* 额度区（上次刷新/刷新按钮已上移页头，现有功能保留） */}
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
            {usageProvider.keyMasked && (
              <span className="usage-view__cred-key">{usageProvider.keyMasked}</span>
            )}
          </div>
        )}
        {quotaLoading && !quota ? (
          <div className="usage-view__loading">{t('usage.quota.loading')}</div>
        ) : quota?.limits?.length ? (
          <QuotaCards limits={quota.limits} />
        ) : (
          <div className="usage-view__empty">{usageError || t('usage.quota.empty')}</div>
        )}
      </section>

      {/* 用量明细分隔 */}
      <h3 className="usage-view__divider">{t('usage.detail')}</h3>

      {/* 时间范围工具条 */}
      <div className="usage-view__range-bar">
        <div className="usage-view__range-tabs">
          {rangeTabs.map((t) => (
            <button
              key={t.key}
              className={cx('usage-view__range-tab', usageRange === t.key && 'active')}
              onClick={() => setUsageRange(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="usage-view__range-dates">
          <input
            type="date"
            className="usage-view__date-input"
            value={customStart ?? todayISO}
            min={minISO}
            max={todayISO}
            onChange={(e) => onDateChange(e.target.value, customEnd ?? todayISO)}
          />
          <span className="usage-view__date-sep">~</span>
          <input
            type="date"
            className="usage-view__date-input"
            value={customEnd ?? todayISO}
            min={customStart ?? minISO}
            max={todayISO}
            onChange={(e) => onDateChange(customStart ?? todayISO, e.target.value)}
          />
        </div>
      </div>

      {usageError ? <div className="usage-view__error">{usageError}</div> : null}

      {/* 模型用量 */}
      <section className="usage-view__chart-section">
        <div className="usage-view__chart-head">
          <span className="usage-view__chart-title">{t('usage.model.title')}</span>
          <span className="usage-view__chart-summary">
            {modelTotalCalls != null ? t('usage.model.totalCalls', { count: modelTotalCalls }) : ''}
            {modelTotalTokens != null ? ` · ${t('usage.model.totalTokens', { value: fmtBig(modelTotalTokens) })}` : ''}
          </span>
        </div>
        {modelUsage ? (
          <>
            <LineChart
              series={modelSeries}
              xLabels={modelUsage.x_time ?? []}
              granularity={modelUsage.granularity}
            />
            <UsageTable
              headers={[t('usage.model.colName'), t('usage.model.colTokens')]}
              rows={modelSummary.map((m) => [m.modelName ?? '-', fmtBig(m.totalTokens)])}
            />
          </>
        ) : (
          <div className="usage-view__loading">{t('usage.quota.loading')}</div>
        )}
      </section>

      {/* 工具用量 */}
      <section className="usage-view__chart-section">
        <div className="usage-view__chart-head">
          <span className="usage-view__chart-title">{t('usage.tool.title')}</span>
          <span className="usage-view__chart-summary">
            {toolTotalCalls ? t('usage.tool.totalCalls', { count: toolTotalCalls }) : ''}
          </span>
        </div>
        {toolUsage ? (
          <>
            <LineChart
              series={toolSeries}
              xLabels={toolUsage.x_time ?? []}
              granularity={toolUsage.granularity}
            />
            <UsageTable
              headers={[t('usage.tool.colName'), t('usage.tool.colCount')]}
              rows={toolSummary.map((t) => [
                t.toolName ?? t.toolNameI18n ?? t.toolCode ?? '-',
                String(t.totalUsageCount ?? 0),
              ])}
            />
          </>
        ) : (
          <div className="usage-view__loading">{t('usage.quota.loading')}</div>
        )}
      </section>
    </>
  )
}

export function UsageView() {
  const { t } = useTranslation()
  const loadAppUsage = useStore((s) => s.loadAppUsage)
  const loadQuota = useStore((s) => s.loadQuota)
  const quotaLoading = useStore((s) => s.quotaLoading)
  const quotaFetchedAt = useStore((s) => s.quotaFetchedAt)
  const [tab, setTab] = useState<'app' | 'plan'>('app')

  // 应用用量随挂载预拉（tab 切换回来即有数据）；额度仅在会话内从未拉过时补拉——
  // 页头胶囊需要 quota，但 PlanUsageTab 挂载也会 loadQuota，避免叠加双请求
  useEffect(() => {
    loadAppUsage()
    if (useStore.getState().quotaFetchedAt === 0) loadQuota()
  }, [loadAppUsage, loadQuota])

  const mainTabs: { key: 'app' | 'plan'; label: string }[] = [
    { key: 'app', label: t('usage.app.tab') },
    { key: 'plan', label: t('usage.plan.tab') },
  ]

  return (
    <div className="usage-view">
      {/* 页头（规格§3.1）：标题 + 剩余额度胶囊 + 最近刷新时间/刷新 */}
      <div className="usage-view__header">
        <h2 className="usage-view__page-title">{t('usage.header.title')}</h2>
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
          }}
          disabled={quotaLoading}
          title={t('usage.quota.refresh')}
        >
          <span className={cx('codicon codicon-refresh', quotaLoading && 'spin')} />
        </button>
      </div>
      <div className="usage-view__main-tabs">
        {mainTabs.map((x) => (
          <button
            key={x.key}
            className={cx('usage-view__main-tab', tab === x.key && 'active')}
            onClick={() => setTab(x.key)}
          >
            {x.label}
          </button>
        ))}
      </div>
      {tab === 'app' ? <AppUsageTab /> : <PlanUsageTab />}
    </div>
  )
}
