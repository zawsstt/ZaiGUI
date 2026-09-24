/**
 * 额度卡片列表（官方横排卡样式，docs/style-spec-official.md §3.2；UsageView 专用）
 *
 * 横向等宽多列（quota 三路：unit 3=每 5 小时 / 6=每周 / 5=MCP 每月，有几路渲染几张卡）：
 *   标题 → 大数字百分比（22px/700）→ 小字重置时间 → 卡底 4px 圆角满宽进度条
 *
 * 进度条颜色语义固定按卡序（官方即此三色）：蓝 #5b8def / 绿 #45b881 / 橙 #ec8b33。
 * 注：额度 API（quota/limit）对 5 小时/每周等档位只返回 percentage，
 * 没有 currentValue/usage 的可靠总量口径，故只展示百分比 + 重置时间，
 * 不展示「已用/总量」。与「工具用量」不同——后者有调用次数。
 */

import { useTranslation } from 'react-i18next'
import type { QuotaLimit } from '@/types/messages'
import { limitTitle, fmtResetTime } from '@/utils/format'
import '../styles/quota-view.less'

interface Props {
  limits: QuotaLimit[]
}

/** 官方三色，按卡序固定（超出 3 张循环取色，现网最多 3 路） */
const CARD_COLORS = ['#5b8def', '#45b881', '#ec8b33']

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
            <span className="quota-card__title">{limitTitle(limit)}</span>
            <span className="quota-card__pct">{pct.toFixed(0)}%</span>
            {limit.nextResetTime ? (
              <span className="quota-card__reset">{t('usage.quota.resetAt', { time: fmtResetTime(limit.nextResetTime) })}</span>
            ) : null}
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
