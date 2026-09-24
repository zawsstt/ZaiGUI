/**
 * 使用统计页活跃度官方真值接线（monitor credit-usage/activity，Kotlin 随 appUsage
 * 响应附带 activitySummary/activitySeries）元素级断言：
 *   - 有 activitySummary → 统计行 5 格全出（含官方独有的「累计使用时长」格），
 *     五值全取官方（与本地推导值不同也以官方为准）；峰值 tooltip = 官方 peakDailyTokensDate
 *   - 有 activitySeries → 热力图按日格消费官方 series（tooltip 为官方日总量，
 *     与本地 dailyModelUsage 不同也以官方为准）
 *   - 无 activitySummary/activitySeries（无凭证/HTTP 失败）→ 回退现有前端推导：
 *     4 格、无累计使用时长格
 *   - 仅 activitySummary 无 series → 统计行官方、热力图回退本地按日
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, act } from '@testing-library/react'

vi.mock('@/ipc/bridge', () => ({
  sendToJava: () => {},
  openExternalUrl: () => {},
}))

vi.stubGlobal('ResizeObserver', class {
  observe() {}
  unobserve() {}
  disconnect() {}
})

import '@/i18n/config'
import { useStore } from '@/store/useStore'
import { UsageView } from '@/components/UsageView'
import { fmtBig } from '@/utils/format'
import type { ActivitySeriesPoint, AppUsageData } from '@/types/messages'

const DAY = 86400000

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 28 天按日数据（与 usage-official.spec 同源；本地推导合计=1423万、峰值=94万、连续=6 天） */
const UP_VOLUME = [
  340000, 0, 420000, 510000, 380000, 0, 460000,
  520000, 440000, 0, 580000, 610000, 470000, 530000,
  600000, 550000, 0, 680000, 720000, 640000, 590000,
  0, 820000, 760000, 910000, 870000, 940000, 890000,
]

function appUsageFixture(official?: {
  summary?: AppUsageData['activitySummary']
  series?: AppUsageData['activitySeries']
}): AppUsageData {
  const noon = new Date()
  noon.setHours(12, 0, 0, 0)
  return {
    range: 'all',
    source: 'agent-db',
    generatedAt: Date.now(),
    summary: {
      totalTokens: UP_VOLUME.reduce((n, v) => n + v, 0),
      activeDays: UP_VOLUME.filter((v) => v > 0).length,
    },
    ...(official?.summary != null ? { activitySummary: official.summary } : {}),
    ...(official?.series != null ? { activitySeries: official.series } : {}),
    dailyModelUsage: UP_VOLUME.map((v, idx) => ({
      date: iso(new Date(noon.getTime() - (UP_VOLUME.length - 1 - idx) * DAY)),
      models: v > 0 ? [{ modelId: 'GLM-5.2', totalTokens: v }] : [],
    })),
  }
}

/** 官方 series：30 天窗口、与本地不同的量纲（昨日官方 235 万 vs 本地 94 万），今日 123 万 */
function officialSeriesFixture(): ActivitySeriesPoint[] {
  const noon = new Date()
  noon.setHours(12, 0, 0, 0)
  return Array.from({ length: 30 }, (_, idx) => {
    const date = iso(new Date(noon.getTime() - (29 - idx) * DAY))
    const v = idx === 29 ? 1230000 : idx === 28 ? 2345678 : 100000 + idx * 30000
    return { date, totalTokens: v, modelCallCount: Math.round(v / 4000), mcpCalls: Math.round(v / 25000) }
  })
}

beforeEach(() => {
  useStore.setState({
    appUsage: null,
    appUsageError: null,
    appUsageRange: '7d',
    quota: null,
    quotaLoading: false,
    quotaFetchedAt: 0,
    usageProvider: null,
    usageError: null,
    usageRange: '7d',
    customStart: null,
    customEnd: null,
    modelUsage: null,
    toolUsage: null,
  })
})

afterEach(() => cleanup())

function renderView(appUsage: AppUsageData) {
  const utils = render(<UsageView />)
  act(() => {
    useStore.setState({ appUsage })
  })
  return utils
}

describe('UsageView 活跃度官方真值（credit-usage/activity）', () => {
  it('有 activitySummary → 5 格全出（含累计使用时长），五值取官方而非本地推导', () => {
    const { container } = renderView(
      appUsageFixture({
        summary: {
          totalTokens: 88880000,
          peakDailyTokens: 12345678,
          peakDailyTokensDate: '2026-05-20',
          totalUsageDurationMs: 46 * 3600000 + 20 * 60000,
          currentStreakDays: 9,
          longestStreakDays: 21,
        },
      }),
    )
    const cells = [...container.querySelectorAll('.usage-view__activity-cell')]
    expect(cells).toHaveLength(5) // 官方 5 格（累计使用时长仅官方值可展示）
    const values = cells.map((c) => c.querySelector('.usage-view__activity-value')!.textContent)
    // 全取官方：与本地推导（1423万/94万/6天/6天）均不同，逐格对官方值格式化断言
    expect(values[0]).toBe(fmtBig(88880000))
    expect(values[1]).toBe(fmtBig(12345678))
    expect(values[2]).toBe('46 小时 20 分钟')
    expect(values[3]).toBe('9 天')
    expect(values[4]).toBe('21 天')
    // 官方标签顺序：累计Token/峰值Token/累计使用时长/当前连续/最长连续
    const labels = cells.map((c) => c.querySelector('.usage-view__activity-label > span')!.textContent)
    expect(labels).toEqual(['累计 Token 数', '峰值 Token 数', '累计使用时长', '当前连续天数', '最长连续天数'])
    // 峰值日期 tooltip = 官方 peakDailyTokensDate（非本地推导日期）
    const info = container.querySelector('.usage-view__info-icon') as HTMLElement
    expect(info.getAttribute('title')).toBe('峰值日期：2026-05-20')
  })

  it('有 activitySeries → 热力图按日格消费官方 series（非本地 dailyModelUsage）', () => {
    const { container } = renderView(appUsageFixture({ series: officialSeriesFixture() }))
    // daily 档：昨日官方 2345678（本地同日=940000），tooltip 取官方量纲
    const noon = new Date()
    noon.setHours(12, 0, 0, 0)
    const yesterday = iso(new Date(noon.getTime() - DAY))
    const cells = [...container.querySelectorAll('.usage-view__heat-cell')] as HTMLElement[]
    const yCell = cells.find((c) => (c.getAttribute('title') ?? '').startsWith(yesterday))
    expect(yCell).toBeTruthy()
    expect(yCell!.getAttribute('title')).toContain(fmtBig(2345678))
    expect(yCell!.getAttribute('title')).not.toContain(fmtBig(940000))
    // 今日官方 123 万
    const today = iso(noon)
    const tCell = cells.find((c) => (c.getAttribute('title') ?? '').startsWith(today))
    expect(tCell!.getAttribute('title')).toContain(fmtBig(1230000))
    // 趋势统计卡仍走本地按日真值（含第三方模型口径），官方 series 不串扰
    const stats = [...container.querySelectorAll('.usage-view__stat-value')].map((v) => v.textContent)
    expect(stats[0]).toBe('519万') // 近 7 天本地 Σ（与 usage-official.spec 同口径）
  })

  it('无官方字段（无凭证/HTTP 失败）→ 回退本地推导 4 格，无累计使用时长格', () => {
    const { container } = renderView(appUsageFixture())
    const cells = [...container.querySelectorAll('.usage-view__activity-cell')]
    expect(cells).toHaveLength(4)
    const values = cells.map((c) => c.querySelector('.usage-view__activity-value')!.textContent)
    expect(values[0]).toBe('1423万')
    expect(values[1]).toBe('94万')
    expect(values[2]).toBe('6 天')
    expect(values[3]).toBe('6 天')
    expect(screen.queryByText('累计使用时长')).toBeNull()
  })

  it('仅 activitySummary 无 series → 统计行官方、热力图回退本地按日', () => {
    const { container } = renderView(
      appUsageFixture({
        summary: { totalTokens: 88880000, totalUsageDurationMs: 3600000, currentStreakDays: 3, longestStreakDays: 7 },
      }),
    )
    expect(container.querySelectorAll('.usage-view__activity-cell')).toHaveLength(5)
    // 无官方 series → 热力图仍消费本地 dailyModelUsage（今日=890000）
    const noon = new Date()
    noon.setHours(12, 0, 0, 0)
    const today = iso(noon)
    const tCell = ([...container.querySelectorAll('.usage-view__heat-cell')] as HTMLElement[]).find((c) =>
      (c.getAttribute('title') ?? '').startsWith(today),
    )
    expect(tCell!.getAttribute('title')).toContain(fmtBig(890000))
  })
})
