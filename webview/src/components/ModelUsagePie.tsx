/**
 * 模型用量环形图（2.0.6：官方 AppUsageModelUsagePieChart 源码级对齐）
 *
 * 官方规格（packages/ui/src/settings/usage-stats/AppUsageModelUsagePieChart.tsx）：
 * - 卡 `section space-y-3 rounded-xl bg-surface p-4`，标题「模型用量」
 * - 左 donut：innerRadius 56% / outerRadius 86% / paddingAngle 2°，
 *   中心叠字 = 总量(compact) + "tokens"
 * - 右图例：色块 size-2.5 + 模型名 mono + 占比 + tokens 值
 * - 色板 --color-usage-chart-1..6；官方用 recharts，插件侧 SVG 自绘同几何
 *   （与 LineChart 同路线：零 recharts 依赖）
 * - 数据源：appUsage.dailyModelUsage 按模型聚合；top6 之外合并「其他」
 */

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import { fmtBig } from '@/utils/format'

const PALETTE = ['var(--chart-line-1)', 'var(--chart-line-2)', 'var(--chart-line-3)', 'var(--chart-line-4)', 'var(--chart-line-5)', 'var(--chart-line-6)']

interface Slice {
  modelId: string
  total: number
  share: number // 0-100
  color: string
}

function compactTokens(n: number): string {
  if (n >= 1e8) return `${(n / 1e8).toFixed(n >= 1e9 ? 0 : 1)}亿`
  if (n >= 1e4) return `${(n / 1e4).toFixed(n >= 1e5 ? 0 : 1)}万`
  return String(n)
}

export function ModelUsagePie() {
  const { t } = useTranslation()
  const appUsage = useStore((s) => s.appUsage)

  const { slices, total } = useMemo(() => {
    const agg = new Map<string, number>()
    for (const d of appUsage?.dailyModelUsage ?? []) {
      for (const m of d.models ?? []) {
        if (!m.modelId || !m.totalTokens) continue
        agg.set(m.modelId, (agg.get(m.modelId) ?? 0) + m.totalTokens)
      }
    }
    const entries = [...agg.entries()].sort((a, b) => b[1] - a[1])
    const sum = entries.reduce((n, [, v]) => n + v, 0)
    if (!sum) return { slices: [] as Slice[], total: 0 }
    const top = entries.slice(0, 6)
    const rest = entries.slice(6).reduce((n, [, v]) => n + v, 0)
    const out: Slice[] = top.map(([modelId, v], i) => ({
      modelId,
      total: v,
      share: (v / sum) * 100,
      color: PALETTE[i % PALETTE.length],
    }))
    if (rest > 0) {
      out.push({ modelId: t('usage.modelChart.other'), total: rest, share: (rest / sum) * 100, color: 'var(--text-muted)' })
    }
    return { slices: out, total: sum }
  }, [appUsage, t])

  if (!slices.length) return null

  // 官方几何：R=86，innerR=56%×R… recharts 百分比基于外径：inner=0.56*86≈48
  const R = 86
  const R_INNER = 48
  const C = 100 // 圆心
  const PAD = 2 // paddingAngle 度
  let acc = -90 // 从 12 点方向起

  const arcs = slices.map((s) => {
    const angle = (s.share / 100) * 360
    const start = acc + PAD / 2
    const end = acc + angle - PAD / 2
    acc += angle
    return { ...s, start, end }
  })

  const arcPath = (r1: number, r2: number, a1: number, a2: number) => {
    const rad = (d: number) => ((d - 0) * Math.PI) / 180
    const x1 = C + r2 * Math.cos(rad(a1)), y1 = C + r2 * Math.sin(rad(a1))
    const x2 = C + r2 * Math.cos(rad(a2)), y2 = C + r2 * Math.sin(rad(a2))
    const x3 = C + r1 * Math.cos(rad(a2)), y3 = C + r1 * Math.sin(rad(a2))
    const x4 = C + r1 * Math.cos(rad(a1)), y4 = C + r1 * Math.sin(rad(a1))
    const large = a2 - a1 > 180 ? 1 : 0
    return `M ${x1} ${y1} A ${r2} ${r2} 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A ${r1} ${r1} 0 ${large} 0 ${x4} ${y4} Z`
  }

  return (
    <section className="usage-view__section usage-view__pie-card">
      <h3 className="usage-view__section-title">{t('usage.modelChart.title')}</h3>
      <div className="usage-view__pie-body">
        <div className="usage-view__pie-donut">
          <svg viewBox="0 0 200 200" width={200} height={200} role="img" aria-label={t('usage.modelChart.title')}>
            {arcs.map((a) => (
              <path key={a.modelId} d={arcPath(R_INNER, R, a.start, a.end)} fill={a.color}>
                <title>{`${a.modelId} ${a.share.toFixed(1)}% · ${fmtBig(a.total)}`}</title>
              </path>
            ))}
          </svg>
          <div className="usage-view__pie-center">
            <div className="usage-view__pie-center-value">{compactTokens(total)}</div>
            <div className="usage-view__pie-center-unit">tokens</div>
          </div>
        </div>
        <ul className="usage-view__pie-legend">
          {slices.map((s) => (
            <li key={s.modelId} className="usage-view__pie-legend-row">
              <span className="usage-view__pie-swatch" style={{ background: s.color }} />
              <span className="usage-view__pie-name" title={s.modelId}>{s.modelId}</span>
              <span className="usage-view__pie-share">{s.share.toFixed(1)}%</span>
              <span className="usage-view__pie-value">{fmtBig(s.total)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
