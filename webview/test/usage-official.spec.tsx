/**
 * 用量统计页官方化（docs/style-spec-official.md §3）元素级对齐：
 *   - 页头「使用统计」+ 剩余额度胶囊（🛡 N 次重置额度 · 剩余 X天X小时，取自 quota.limits；
 *     无 quota/无重置时间 → 胶囊隐藏，不造假）
 *   - 官方横排额度三卡：进度条颜色按卡序固定 蓝#5b8def/绿#45b881/橙#ec8b33
 *   - Token 活动热力图：仅由 dailyModelUsage 按日真值驱动，每日/每周切换
 *   - 统计卡官方化：大数字 + 标签 + 红绿涨跌（▲绿/▼红，近 7 天 vs 前 7 天按日推导；
 *     无前 7 天数据时不出徽章）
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
import type { AppUsageData, QuotaData } from '@/types/messages'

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
    range: '30d',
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
    modelUsage: null,
    toolUsage: null,
  })
})

afterEach(() => cleanup())

/**
 * 渲染后再注入 store 数据：UsageView 挂载 effect 会调 loadAppUsage()（清空 appUsage），
 * sendToJava 为 noop 无回包，先 set 的 appUsage 会在挂载时被清掉，故渲染后再补。
 */
function renderView(state: { appUsage?: AppUsageData | null; quota?: QuotaData | null; quotaFetchedAt?: number }) {
  const utils = render(<UsageView />)
  act(() => {
    useStore.setState(state)
  })
  return utils
}

describe('UsageView 官方化（规格§3）', () => {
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

  it('官方横排额度三卡：进度条颜色按卡序 蓝/绿/橙', () => {
    const { container } = renderView({ appUsage: appUsageFixture(UP_VOLUME), quota: quotaFixture })
    fireEvent.click(screen.getByText('GLM 套餐用量'))
    const cards = container.querySelectorAll('.quota-card')
    expect(cards).toHaveLength(3)
    const fills = [...container.querySelectorAll('.quota-card__bar-fill')] as HTMLElement[]
    expect(fills[0].style.background).toContain('rgb(91, 141, 239)') // #5b8def
    expect(fills[1].style.background).toContain('rgb(69, 184, 129)') // #45b881
    expect(fills[2].style.background).toContain('rgb(236, 139, 51)') // #ec8b33
    // 大数字百分比（22/700 官方样式）
    expect(container.querySelector('.quota-card__pct')!.textContent).toBe('86%')
  })

  it('Token 活动热力图：按日真值渲染，每日/每周切换可用', () => {
    const { container } = renderView({ appUsage: appUsageFixture(UP_VOLUME) })
    // 26 周 × 7 天网格 + 图例 5 格；有数据的格子落在近 28 天窗口
    expect(container.querySelectorAll('.usage-view__heat-cell').length).toBeGreaterThan(100)
    fireEvent.click(screen.getByText('每周'))
    // 每周视图：一列一格（26 周）+ 图例 5 格
    expect(container.querySelectorAll('.usage-view__heat-cell').length).toBe(31)
  })

  it('统计卡官方化：近 7 天 > 前 7 天 → ▲ 绿涨跌', () => {
    const { container } = renderView({ appUsage: appUsageFixture(UP_VOLUME) })
    expect(container.querySelector('.usage-view__stat-value')).toBeTruthy()
    const delta = container.querySelector('.usage-view__delta.is-up')
    expect(delta).toBeTruthy()
    // 近 7 天 5.19M vs 前 7 天 3.78M → ▲37%
    expect(delta!.textContent).toBe('▲37%')
  })

  it('近 7 天 < 前 7 天 → ▼ 红涨跌', () => {
    const downVolume = [...Array(21).fill(500000), 0, 100000, 120000, 90000, 110000, 130000, 100000]
    const { container } = renderView({ appUsage: appUsageFixture(downVolume) })
    const delta = container.querySelector('.usage-view__delta.is-down')
    expect(delta).toBeTruthy()
    // 近 7 天 0.65M vs 前 7 天 3.5M → ▼81%
    expect(delta!.textContent).toBe('▼81%')
    expect(container.querySelector('.usage-view__delta.is-up')).toBeNull()
  })

  it('仅 7 天数据（无前 7 天窗口）→ 无涨跌徽章（不造假）', () => {
    const weekVolume = UP_VOLUME.slice(-7)
    const { container } = renderView({ appUsage: appUsageFixture(weekVolume) })
    expect(container.querySelector('.usage-view__delta')).toBeNull()
  })
})
