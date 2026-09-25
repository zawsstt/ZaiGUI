/**
 * 使用统计页官方同构布局（官方 CodingPlanUsagePanel 结构复刻）元素级断言：
 *   - 页头「使用统计」+ 剩余额度胶囊（🛡 N 次重置额度 · 剩余 X天X小时，取自 quota.limits；
 *     无 quota/无重置时间 → 胶囊隐藏，不造假）
 *   - 剩余额度三卡（官方卡内结构：标题行/5 小时剩余·每周剩余·工具调用 + 大数字% +
 *     重置时间 + 底部进度条）；进度条颜色按卡序固定 蓝#5b8def/绿#45b881/橙#ec8b33
 *   - 活跃度统计行（官方字段，前端由 dailyModelUsage 推导：累计=sum/峰值=max+日期
 *     tooltip/当前连续、最长连续=按日连续推导）
 *   - Token 活动热力图（官方 UsageHeatmap 算法：52 周×7 天格网 + 月份标签行 +
 *     每日/每周/累计三档 + 少→多图例）
 *   - 用量趋势：近7日/近30日 segmented（官方取值）+ 3 张统计卡（大数字 + ▼红/▲绿
 *     涨跌徽章，近 N 天 vs 前 N 天按日推导，无前窗数据不出徽章）+ 模型/工具
 *     segmented + 官方图例复选 chip + 面积折线图
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react'

vi.mock('@/ipc/bridge', () => ({
  sendToJava: () => {},
  openExternalUrl: () => {},
}))

/** jsdom 无 ResizeObserver，装空实现让 LineChart 挂载走通 */
vi.stubGlobal('ResizeObserver', class {
  observe() {}
  unobserve() {}
  disconnect() {}
})

import '@/i18n/config'
import { useStore } from '@/store/useStore'
import { UsageView } from '@/components/UsageView'
import type { AppUsageData, QuotaData, ToolUsageData } from '@/types/messages'

const DAY = 86400000

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 28 天按日数据（下标 0 = 27 天前 … 27 = 今天；0 = 当天无使用）：近 7 天总量 > 前 7 天 → ▲ */
const UP_VOLUME = [
  340000, 0, 420000, 510000, 380000, 0, 460000,
  520000, 440000, 0, 580000, 610000, 470000, 530000,
  600000, 550000, 0, 680000, 720000, 640000, 590000,
  0, 820000, 760000, 910000, 870000, 940000, 890000,
]

function appUsageFixture(volume: number[]): AppUsageData {
  const noon = new Date()
  noon.setHours(12, 0, 0, 0)
  return {
    range: 'all',
    source: 'agent-db',
    generatedAt: Date.now(),
    summary: {
      totalTokens: volume.reduce((n, v) => n + v, 0),
      totalSessions: 18,
      totalTurns: 142,
      activeDays: volume.filter((v) => v > 0).length,
    },
    models: [{ modelId: 'GLM-5.2', totalTokens: volume.reduce((n, v) => n + v, 0), requestCount: 98, share: 1 }],
    tools: [],
    dailyModelUsage: volume.map((v, idx) => ({
      date: iso(new Date(noon.getTime() - (volume.length - 1 - idx) * DAY)),
      models: v > 0 ? [{ modelId: 'GLM-5.2', totalTokens: v }] : [],
    })),
  }
}

const quotaFixture: QuotaData = {
  level: 'Max',
  limits: [
    { type: 'TOKENS_LIMIT', unit: 3, percentage: 86, nextResetTime: Date.now() + 3 * 3600 * 1000 },
    { type: 'TOKENS_LIMIT', unit: 6, percentage: 64, nextResetTime: Date.now() + 5 * DAY },
    { type: 'TIME_LIMIT', unit: 5, percentage: 32, nextResetTime: Date.now() + 12 * DAY },
  ],
}

const toolUsageFixture: ToolUsageData = {
  granularity: 'daily',
  x_time: ['2026-09-18', '2026-09-19', '2026-09-20', '2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24'],
  toolSummaryList: [
    { toolName: '读取文件', totalUsageCount: 312 },
    { toolName: '运行命令', totalUsageCount: 148 },
    { toolName: '编辑文件', totalUsageCount: 96 },
  ],
  toolDataList: [
    { toolName: '读取文件', totalUsageCount: 312, usageCount: [40, 52, 48, 35, 20, 8, 70] },
    { toolName: '运行命令', totalUsageCount: 148, usageCount: [18, 25, 22, 16, 10, 4, 35] },
    { toolName: '编辑文件', totalUsageCount: 96, usageCount: [10, 18, 15, 12, 6, 2, 22] },
  ],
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

/**
 * 渲染后再注入 store 数据：UsageView 挂载 effect 会调 loadAppUsage()（清空 appUsage），
 * sendToJava 为 noop 无回包，先 set 的 appUsage 会在挂载时被清掉，故渲染后再补。
 */
function renderView(state: {
  appUsage?: AppUsageData | null
  quota?: QuotaData | null
  quotaFetchedAt?: number
  toolUsage?: ToolUsageData | null
}) {
  const utils = render(<UsageView />)
  act(() => {
    useStore.setState(state)
  })
  return utils
}

describe('UsageView 官方同构布局', () => {
  it('页头「使用统计」+ 剩余额度胶囊（N 次重置额度 · 剩余 X天X小时）', () => {
    const { container } = renderView({ appUsage: appUsageFixture(UP_VOLUME), quota: quotaFixture, quotaFetchedAt: Date.now() })
    expect(screen.getByText('使用统计')).toBeTruthy()
    const pill = container.querySelector('.usage-view__quota-pill')
    expect(pill).toBeTruthy()
    // 三路额度都带 nextResetTime → 计数 3；最近一次重置为 3 小时后
    expect(pill!.textContent).toContain('3 次重置额度')
    expect(pill!.textContent).toContain('剩余')
    expect(pill!.textContent).toContain('小时')
  })

  it('无 quota → 胶囊诚实隐藏，页头标题仍在', () => {
    const { container } = renderView({ appUsage: appUsageFixture(UP_VOLUME), quota: null })
    expect(screen.getByText('使用统计')).toBeTruthy()
    expect(container.querySelector('.usage-view__quota-pill')).toBeNull()
  })

  it('官方横排额度三卡：官方标题文案 + 卡内结构 + 进度条颜色按卡序 蓝/绿/橙', async () => {
    const { container } = renderView({ appUsage: appUsageFixture(UP_VOLUME), quota: quotaFixture })
    // 2.0.4 起额度卡在「个人套餐」tab（官方 SettingsUsageProviderTabs 双 tab）
    fireEvent.click(await screen.findByRole('tab', { name: '个人套餐' }))
    const cards = container.querySelectorAll('.quota-card')
    expect(cards).toHaveLength(3)
    // 官方标题：5 小时剩余 / 每周剩余 / 工具调用
    expect(container.querySelector('.quota-card__title')!.textContent).toBe('5 小时剩余')
    expect([...container.querySelectorAll('.quota-card__title')].map((x) => x.textContent)).toEqual([
      '5 小时剩余',
      '每周剩余',
      '工具调用',
    ])
    // 官方基线行：大数字百分比 + 重置时间小字
    expect(container.querySelector('.quota-card__pct')!.textContent).toBe('86%')
    expect(container.querySelector('.quota-card__reset')!.textContent).toContain('重置')
    const fills = [...container.querySelectorAll('.quota-card__bar-fill')] as HTMLElement[]
    expect(fills[0].style.background).toContain('rgb(91, 141, 239)') // #5b8def
    expect(fills[1].style.background).toContain('rgb(69, 184, 129)') // #45b881
    expect(fills[2].style.background).toContain('rgb(236, 139, 51)') // #ec8b33
    expect(fills[0].style.width).toBe('86%')
  })

  it('活跃度统计行：累计/峰值(含日期 tooltip)/当前连续/最长连续 由按日真值推导', () => {
    const { container } = renderView({ appUsage: appUsageFixture(UP_VOLUME) })
    const cells = [...container.querySelectorAll('.usage-view__activity-cell')]
    expect(cells).toHaveLength(4) // 累计使用时长不可推导 → 官方 5 格隐藏 1 格
    const values = cells.map((c) => c.querySelector('.usage-view__activity-value')!.textContent)
    // 累计=Σ(1423万)；峰值=940000(94万)；当前连续=6 天(idx22..27)；最长连续=6 天
    expect(values[0]).toBe('1423万')
    expect(values[1]).toBe('94万')
    expect(values[2]).toBe('6 天')
    expect(values[3]).toBe('6 天')
    // 峰值日期 tooltip：官方 InfoIcon + formatFullDay 等价（峰值日=昨天）
    const noon = new Date()
    noon.setHours(12, 0, 0, 0)
    const peakDate = iso(new Date(noon.getTime() - DAY))
    const info = container.querySelector('.usage-view__info-icon')
    expect(info).toBeTruthy()
    expect(info!.getAttribute('title')).toBe(`峰值日期：${peakDate}`)
    // 官方标签文案
    const labels = cells.map((c) => c.querySelector('.usage-view__activity-label > span')!.textContent)
    expect(labels).toEqual(['累计 Token 数', '峰值 Token 数', '当前连续天数', '最长连续天数'])
  })

  it('Token 活动热力图：52 周×7 天格网 + 月份标签行 + 每日/每周/累计三档', () => {
    const { container } = renderView({ appUsage: appUsageFixture(UP_VOLUME) })
    // daily 档：52*7=364 格（2.0.4 起图例按官方当前源码移除）
    expect(container.querySelectorAll('.usage-view__heat-cell')).toHaveLength(364)
    // 月份标签行：≥12 组（52 周跨 13 个月，最多显示最近 12 个）
    const months = container.querySelectorAll('.usage-view__heat-month')
    expect(months.length).toBeGreaterThanOrEqual(12)
    expect([...months].some((m) => m.textContent !== '')).toBe(true)
    // 每日档格子 tooltip 含日期与 tokens
    const titled = [...container.querySelectorAll('.usage-view__heat-cell')] as HTMLElement[]
    const cellWithTitle = titled.find((c) => c.getAttribute('title'))
    expect(cellWithTitle).toBeTruthy()
    expect(cellWithTitle!.getAttribute('title')).toContain('tokens')
    // 累计档：格数不变，整列 tooltip 为官方「截至 {date} 当周累计」
    fireEvent.click(screen.getByText('累计'))
    expect(container.querySelectorAll('.usage-view__heat-cell')).toHaveLength(364)
    const col = container.querySelector('.usage-view__heat-col') as HTMLElement
    expect(col.getAttribute('title')).toContain('当周累计')

  })

  it('用量趋势：默认近 7 日 + 3 张统计卡（Token 消耗总量 ▲37% / 日均 / 活跃天数）', () => {
    const { container } = renderView({ appUsage: appUsageFixture(UP_VOLUME) })
    expect(screen.getByText('用量趋势')).toBeTruthy()
    // 多个 segmented（热力图三档在 DOM 前）→ 按文字找趋势档按钮并校验 active 态
    const range7 = screen.getByText('近 7 日')
    expect(range7.className).toContain('active')
    const stats = container.querySelectorAll('.usage-view__stat')
    expect(stats).toHaveLength(3)
    const values = [...stats].map((s) => s.querySelector('.usage-view__stat-value')!.textContent)
    // 近 7 天 Σ=5.19M → 519万；日均 741429 → 74.1万；活跃 6 天
    expect(values[0]).toBe('519万')
    expect(values[1]).toBe('74.1万')
    expect(values[2]).toBe('6 天')
    // 近 7 天 5.19M vs 前 7 天 3.78M → ▲37%（涨）
    const badges = [...container.querySelectorAll('.usage-view__delta')]
    expect(badges[0].textContent).toBe('▲37%')
    expect(badges[0].className).toContain('is-up')
    // 活跃天数 6 vs 6 → ▲0%（官方 0 也走绿档）
    expect(badges[2].textContent).toBe('▲0%')
  })

  it('近 7 天 < 前 7 天 → ▼ 红涨跌', () => {
    const downVolume = [...Array(21).fill(500000), 0, 100000, 120000, 90000, 110000, 130000, 100000]
    const { container } = renderView({ appUsage: appUsageFixture(downVolume) })
    const badges = [...container.querySelectorAll('.usage-view__delta')]
    expect(badges.length).toBeGreaterThan(0)
    expect(badges[0].textContent).toBe('▼81%')
    expect(badges[0].className).toContain('is-down')
  })

  it('仅 7 天数据（无前 7 天窗口）→ 无涨跌徽章（不造假）', () => {
    const weekVolume = UP_VOLUME.slice(-7)
    const { container } = renderView({ appUsage: appUsageFixture(weekVolume) })
    expect(container.querySelector('.usage-view__delta')).toBeNull()
  })

  it('切近 30 日：窗口重算（Σ=1423万/活跃 23 天），前 30 天无数据 → 无徽章', () => {
    const { container } = renderView({ appUsage: appUsageFixture(UP_VOLUME) })
    fireEvent.click(screen.getByText('近 30 日'))
    const values = [...container.querySelectorAll('.usage-view__stat-value')].map((v) => v.textContent)
    expect(values[0]).toBe('1423万')
    expect(values[2]).toBe('23 天')
    expect(container.querySelector('.usage-view__delta')).toBeNull()
  })

  it('官方图例：消耗总量 chip + 复选 chip（点击取消勾选，保底 1 条）', () => {
    const { container } = renderView({ appUsage: appUsageFixture(UP_VOLUME) })
    // 模型维度默认：消耗总量 chip + GLM-5.2 chip
    const total = container.querySelector('.usage-view__legend-total')!
    expect(total.textContent).toContain('消耗总量')
    expect(total.textContent).toContain('519万')
    expect(total.textContent).toContain('tokens')
    const chips = [...container.querySelectorAll('.usage-view__legend-chip')] as HTMLElement[]
    expect(chips).toHaveLength(1) // fixture 只有 GLM-5.2 一个模型
    expect(chips[0].textContent).toContain('GLM-5.2')
    expect(chips[0].getAttribute('aria-pressed')).toBe('true')
    // 唯一序列不可取消（官方保底 1 条）
    fireEvent.click(chips[0])
    expect(chips[0].getAttribute('aria-pressed')).toBe('true')
    // 面积折线图渲染（LineChart svg）
    expect(container.querySelector('.usage-view__chart-card svg')).toBeTruthy()
  })

  it('工具维度：monitor 工具曲线 chip + 图表（未到数据时 loading 占位）', () => {
    const { container } = renderView({ appUsage: appUsageFixture(UP_VOLUME) })
    fireEvent.click(screen.getByText('工具'))
    // toolUsage 未到 → loading 占位（不造假）
    expect(container.querySelector('.usage-view__chart-card .usage-view__loading')).toBeTruthy()
    // 注入 monitor tool-usage → chip + 图表渲染，单位=次
    act(() => {
      useStore.setState({ toolUsage: toolUsageFixture, usageProvider: { id: 'builtin:bigmodel-coding-plan', name: 'BigModel - Coding Plan' } })
    })
    const chips = [...container.querySelectorAll('.usage-view__legend-chip')]
    expect(chips).toHaveLength(3)
    expect(chips[0].textContent).toContain('读取文件')
    // 官方图例 chip 显示区间序列合计（Σ usageCount = 40+52+48+35+20+8+70 = 273）
    expect(chips[0].textContent).toContain('273')
    expect(chips[0].textContent).toContain('次')
    expect(container.querySelector('.usage-view__chart-card svg')).toBeTruthy()
  })
})
