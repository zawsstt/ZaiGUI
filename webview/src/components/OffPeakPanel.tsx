/**
 * 闲时任务面板（设置页「闲时任务」条目，P1-W2B；风格对齐 ScheduledMessages）
 *
 * 数据流经 JS 桥 offPeak* op（Kotlin W2-C 宿主化官方 offPeak/create|list 反向 RPC）：
 *   - offPeakList → { items: [{ id, prompt, schedule?, nextRunAt?, status }] }
 *   - offPeakCreate { prompt, schedule? } → { ok, message? }（成功后重拉清单）
 * 列表：状态徽标（queued/paused/running/completed/failed/cancelled）+ 计划 +
 *       下次运行时间 + 单行省略 prompt；新建表单：prompt 必填 + 可选计划描述。
 */

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import type { OffPeakTaskItem } from '@/types/messages'
import '../styles/offpeak-panel.less'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** 下次运行时间（ISO 串或 epoch 毫秒）→ 展示文本（今天/明天 HH:mm、跨天 M/d HH:mm，对齐 ScheduledMessages formatFireTime 风格）*/
function fmtNextRun(v: string | number | undefined, t: (k: string) => string): string | null {
  if (v == null) return null
  const ts = typeof v === 'number' ? v : Date.parse(v)
  if (!Number.isFinite(ts)) return null
  const d = new Date(ts)
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const now = new Date()
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const dayDiff = Math.round((startOfDay(d) - startOfDay(now)) / 86_400_000)
  if (dayDiff === 0) return `${t('settings.offpeak.today')} ${hhmm}`
  if (dayDiff === 1) return `${t('settings.offpeak.tomorrow')} ${hhmm}`
  return `${d.getMonth() + 1}/${d.getDate()} ${hhmm}`
}

/** 状态 → 配色（queued/paused 中性、running 蓝、completed 绿、failed/cancelled 红）*/
function statusClass(status: string): string {
  switch (status) {
    case 'running': return 'running'
    case 'completed': return 'done'
    case 'failed':
    case 'cancelled': return 'fail'
    case 'paused': return 'paused'
    default: return 'queued'
  }
}

function OffPeakRow({ item }: { item: OffPeakTaskItem }) {
  const { t } = useTranslation()
  const nextRun = fmtNextRun(item.nextRunAt, (k) => t(k))
  return (
    <div className={cx('opq-row', `opq-row--${statusClass(item.status)}`)}>
      <span className="codicon codicon-moon opq-row__icon" />
      <div className="opq-row__main">
        <div className="opq-row__meta">
          <span className={cx('opq-row__status', statusClass(item.status))}>
            {t(`settings.offpeak.status.${item.status}`, { defaultValue: item.status })}
          </span>
          {item.schedule && <span className="opq-row__schedule" title={item.schedule}>{item.schedule}</span>}
          {nextRun && <span className="opq-row__next">{t('settings.offpeak.nextRun', { time: nextRun })}</span>}
        </div>
        <span className="opq-row__prompt" title={item.prompt}>{item.prompt.replace(/\n/g, ' ')}</span>
      </div>
    </div>
  )
}

export function OffPeakPanel() {
  const { t } = useTranslation()
  const items = useStore((s) => s.offPeakItems)
  const loading = useStore((s) => s.offPeakLoading)
  const error = useStore((s) => s.offPeakError)
  const creating = useStore((s) => s.offPeakCreating)
  const notice = useStore((s) => s.offPeakNotice)
  const loadOffPeak = useStore((s) => s.loadOffPeak)
  const createOffPeak = useStore((s) => s.createOffPeak)

  const [prompt, setPrompt] = useState('')
  const [schedule, setSchedule] = useState('')

  useEffect(() => {
    if (items === null && !loading) loadOffPeak()
  }, [items, loading, loadOffPeak])

  const handleCreate = () => {
    if (creating) return
    const text = prompt.trim()
    if (!text) return
    createOffPeak(text, schedule.trim() || undefined)
    // 提交后清表单（失败提示由 offPeakNotice 呈现；清单由回包重拉）
    setPrompt('')
    setSchedule('')
  }

  return (
    <div className="offpeak-panel">
      <div className="offpeak-panel__toolbar">
        <span className="offpeak-panel__hint">{t('settings.offpeak.hint')}</span>
        <button
          className="offpeak-panel__icon-btn"
          onClick={() => loadOffPeak()}
          disabled={loading}
          title={t('settings.offpeak.refresh')}
        >
          <span className={cx('codicon', loading ? 'codicon-loading spin' : 'codicon-refresh')} />
        </button>
      </div>

      {/* 新建表单：prompt 必填 + 可选计划 */}
      <div className="offpeak-panel__form">
        <textarea
          className="offpeak-panel__textarea"
          value={prompt}
          placeholder={t('settings.offpeak.promptPlaceholder')}
          spellCheck={false}
          onChange={(e) => setPrompt(e.target.value)}
        />
        <input
          className="offpeak-panel__schedule"
          type="text"
          value={schedule}
          placeholder={t('settings.offpeak.schedulePlaceholder')}
          spellCheck={false}
          onChange={(e) => setSchedule(e.target.value)}
        />
        <button
          className="offpeak-panel__btn offpeak-panel__btn--primary"
          onClick={handleCreate}
          disabled={creating || prompt.trim() === ''}
        >
          <span className={cx('codicon', creating ? 'codicon-loading spin' : 'codicon-add')} />
          {creating ? t('settings.offpeak.creating') : t('settings.offpeak.create')}
        </button>
        {notice && <div className="offpeak-panel__notice">{notice}</div>}
      </div>

      {error && <div className="offpeak-panel__error">{t('settings.offpeak.loadFailed', { error })}</div>}

      {loading && items === null ? (
        <div className="offpeak-panel__loading">
          <span className="codicon codicon-loading spin" /> {t('settings.offpeak.loading')}
        </div>
      ) : (items ?? []).length === 0 ? (
        <div className="offpeak-panel__empty">
          <span className="codicon codicon-moon" />
          <div>{t('settings.offpeak.empty')}</div>
        </div>
      ) : (
        <div className="offpeak-panel__list">
          {(items ?? []).map((it) => <OffPeakRow key={it.id} item={it} />)}
        </div>
      )}
    </div>
  )
}
