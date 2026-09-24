/**
 * 额度卡片横排（官方 CodingPlanQuotaCards 卡内结构逐元素复刻，UsageView 专用）
 *
 * 官方卡结构（packages/ui/src/settings/usage-stats/CodingPlanUsagePanel.tsx）：
 *   标题行（label）→ 基线行（大数字剩余百分比 + 右侧重置时间小字）→ 底部进度条
 *   （轨道满宽 + 彩色填充，width=剩余%，transition 500ms ease-out）
 *
 * 进度条颜色语义固定按卡序（用户确认的官方截图基准）：
 *   蓝 #5b8def / 绿 #45b881 / 橙 #ec8b33（超出 3 张循环取色）。
 *
 * 数据：quota/limit 的 limits[]（type/unit: TOKENS_LIMIT unit3=每 5 小时 /
 * unit6=每周 / TIME_LIMIT unit5=工具月额度），percentage 即剩余百分比。
 * 官方第 4 张「ZCode MCP」卡来自 entitlement 快照独立字段，协议未提供 → 不渲染（不造假）。
 */

import { useTranslation } from 'react-i18next'
import type { QuotaLimit } from '@/types/messages'
import { fmtResetTime } from '@/utils/format'
import '../styles/quota-view.less'

interface Props {
  limits: QuotaLimit[]
}

/** 官方三色，按卡序固定（超出 3 张循环取色，现网最多 3 路） */
const CARD_COLORS = ['#5b8def', '#45b881', '#ec8b33']

/** 官方额度卡标题（settings.usage.entitlementFiveHourUsage 等三条文案同款） */
function quotaCardTitle(limit: QuotaLimit, t: (k: string) => string): string {
  if (limit.type === 'TIME_LIMIT') return t('usage.quota.monthlyMcp')
  if (limit.unit === 6) return t('usage.quota.weekly')
  return t('usage.quota.fiveHour')
}

export function QuotaCards({ limits }: Props) {
  const { t } = useTranslation()
  if (limits.length === 0) {
    return <div className="quota-view__empty">{t('usage.quota.empty')}</div>
  }
  return (
    <div className="quota-view__cards">
      {limits.map((limit, i) => {
        const pct = Math.min(100, Math.max(0, limit.percentage ?? 0))
        return (
          <div key={i} className="quota-card">
            {/* 官方：标题行（min-h 与操作行对齐；我们无重置操作，仅标题） */}
            <div className="quota-card__head">
              <span className="quota-card__title">{quotaCardTitle(limit, t)}</span>
            </div>
            {/* 官方：大数字 + 基线并排的重置时间小字 */}
            <div className="quota-card__baseline">
              <span className="quota-card__pct">{pct.toFixed(0)}%</span>
              {limit.nextResetTime ? (
                <span className="quota-card__reset">
                  {t('usage.quota.resetAt', { time: fmtResetTime(limit.nextResetTime) })}
                </span>
              ) : null}
            </div>
            <div className="quota-card__bar">
              <div
                className="quota-card__bar-fill"
                style={{ width: `${pct}%`, background: CARD_COLORS[i % CARD_COLORS.length] }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}
