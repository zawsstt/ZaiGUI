/**
 * DWF 动态工作流 run 面板（P2-W3B；ChatHeader 顶栏入口的浮层）
 *
 * 展示当前会话的动态工作流 run（v4 journal-backed 枚举，重启后仍可见）：
 *   - 行：runId 短号 + 状态徽标（五值）+ resumable 标记 + 相对更新时间 +
 *     failureMessage 悬停（errored / provider 停驻）；
 *   - 点击行展开事件时间线（dwfRunEvents，官方 journal sequence 升序；
 *     hasMore 时「加载更多」按 afterSequence 游标增量翻页）；
 *   - resumable 的 run 给「恢复」按钮（dwfResume；resumable 由 CLI 算好，
 *     UI 绝不自行推导——errored 一律不可恢复）。
 * 数据只在面板打开期间拉取（打开即拉 + 手动刷新 + resume 后重拉对齐）。
 */

import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import type { DwfRunEvent, DwfRunItem } from '@/types/messages'
import '../styles/dwf-panel.less'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** 状态 → 徽标配色（running 蓝 / completed 绿 / errored+stopped 红 / pending 中性）*/
function statusClass(status: string | undefined): string {
  switch (status) {
    case 'running': return 'running'
    case 'completed': return 'done'
    case 'errored': return 'failed'
    case 'stopped': return 'stopped'
    default: return 'pending'
  }
}

/** 事件种类 → 时间线图标 */
function eventIcon(type: string): string {
  if (type === 'run-started') return 'codicon-play'
  if (type === 'run-settled') return 'codicon-primitive-square'
  if (type === 'phase-entered') return 'codicon-milestone'
  if (type === 'actor-created') return 'codicon-repo-forked'
  if (type.startsWith('node-')) return 'codicon-circle-filled'
  if (type === 'log') return 'codicon-comment-discussion'
  if (type === 'usage-updated') return 'codicon-pulse'
  if (type === 'report') return 'codicon-graph'
  return 'codicon-chevron-right'
}

/** 事件行摘要文本：log 取 message、phase/actor/node 取 name/actor，其余展示种类名 */
function eventSummary(ev: DwfRunEvent): string {
  const p = ev.payload ?? {}
  if (typeof p.message === 'string' && p.message) return p.message
  if (typeof p.name === 'string' && p.name) return p.name
  if (typeof p.actor === 'string' && p.actor) return p.actor
  return ev.type
}

/** 相对时间（与 BackgroundTasksPanel fmtElapsed 同风格）*/
function fmtTime(ms: number): string {
  const d = new Date(ms)
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const now = new Date()
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const dayDiff = Math.round((startOfDay(d) - startOfDay(now)) / 86_400_000)
  if (dayDiff === 0) return hhmm
  if (dayDiff === -1) return `${hhmm} -1d`
  return `${d.getMonth() + 1}/${d.getDate()} ${hhmm}`
}

/** 单条事件时间线行 */
function EventRow({ ev }: { ev: DwfRunEvent }) {
  return (
    <div className="dwf-event">
      <span className={cx('codicon dwf-event__icon', eventIcon(ev.type))} />
      <span className="dwf-event__type">{ev.type}</span>
      <span className="dwf-event__text" title={eventSummary(ev)}>{eventSummary(ev)}</span>
      <span className="dwf-event__seq" title={`sequence ${ev.sequence}`}>#{ev.sequence}</span>
    </div>
  )
}

/** 展开态的 run 行：头部（可点击收起）+ 事件时间线 + 加载更多 */
function RunRow({ run, expanded, onToggle }: { run: DwfRunItem; expanded: boolean; onToggle: () => void }) {
  const { t } = useTranslation()
  const bucket = useStore((s) => s.dwfRunEvents[run.runId])
  const resumeBusy = useStore((s) => s.dwfResumeBusyRunId === run.runId)
  const loadDwfRunEvents = useStore((s) => s.loadDwfRunEvents)
  const resumeDwfRun = useStore((s) => s.resumeDwfRun)

  // 展开即拉首页事件（收起不拉；已加载过的桶直接复用）
  useEffect(() => {
    if (expanded && !bucket) loadDwfRunEvents(run.runId)
  }, [expanded, bucket, run.runId, loadDwfRunEvents])

  const resumable = run.resumable === true

  return (
    <div className={cx('dwf-run', expanded && 'dwf-run--open', run.status === 'errored' && 'failed')}>
      <div
        className="dwf-run__head"
        role="button"
        aria-expanded={expanded}
        onClick={onToggle}
        title={run.failureMessage ?? run.label ?? run.runId}
      >
        <span className={cx('codicon', expanded ? 'codicon-chevron-down' : 'codicon-chevron-right', 'dwf-run__chevron')} />
        <span className="dwf-run__id" title={run.runId}>{run.runId.slice(-8)}</span>
        <span className={cx('dwf-run__status', statusClass(run.status))}>
          {t(`chat.dwfRuns.status.${run.status ?? 'pending'}`, { defaultValue: run.status })}
        </span>
        {run.stopReason && (
          <span className="dwf-run__stop-reason" title={t(`chat.dwfRuns.stopReason.${run.stopReason}`, { defaultValue: run.stopReason })}>
            {t(`chat.dwfRuns.stopReason.${run.stopReason}`, { defaultValue: run.stopReason })}
          </span>
        )}
        {resumable && <span className="dwf-run__resumable-badge">{t('chat.dwfRuns.resumable')}</span>}
        <span className="dwf-run__spacer" />
        {run.updatedAt != null && <span className="dwf-run__time">{fmtTime(run.updatedAt)}</span>}
        {resumable && (
          <button
            className="dwf-run__resume"
            disabled={resumeBusy}
            title={t('chat.dwfRuns.resumeTitle')}
            onClick={(e) => {
              e.stopPropagation()
              resumeDwfRun(run.runId)
            }}
          >
            <span className={cx('codicon', resumeBusy ? 'codicon-loading spin' : 'codicon-debug-restart')} />
            {resumeBusy ? t('chat.dwfRuns.resuming') : t('chat.dwfRuns.resume')}
          </button>
        )}
      </div>

      {run.failureMessage && (
        <div className="dwf-run__failure" title={run.failureMessage}>{run.failureMessage}</div>
      )}

      {expanded && (
        <div className="dwf-run__timeline">
          {!bucket ? (
            <div className="dwf-run__timeline-state">
              <span className="codicon codicon-loading spin" /> {t('chat.dwfRuns.loadingEvents')}
            </div>
          ) : bucket.error ? (
            <div className="dwf-run__timeline-error">{bucket.error}</div>
          ) : bucket.events.length === 0 && !bucket.loading ? (
            <div className="dwf-run__timeline-state">{t('chat.dwfRuns.noEvents')}</div>
          ) : (
            <>
              {bucket.events.map((ev) => <EventRow key={ev.sequence} ev={ev} />)}
              {bucket.loading && (
                <div className="dwf-run__timeline-state">
                  <span className="codicon codicon-loading spin" /> {t('chat.dwfRuns.loadingEvents')}
                </div>
              )}
              {!bucket.loading && bucket.hasMore && (
                <button className="dwf-run__more" onClick={() => loadDwfRunEvents(run.runId, { more: true })}>
                  {t('chat.dwfRuns.loadMore')}
                </button>
              )}
              {!bucket.loading && !bucket.hasMore && bucket.events.length > 0 && (
                <div className="dwf-run__timeline-end">{t('chat.dwfRuns.eventsEnd')}</div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

export function DwfRunsPanel() {
  const { t } = useTranslation()
  const open = useStore((s) => s.dwfRunsPanelOpen)
  const runs = useStore((s) => s.dwfRuns)
  const loading = useStore((s) => s.dwfRunsLoading)
  const error = useStore((s) => s.dwfRunsError)
  const notice = useStore((s) => s.dwfResumeNotice)
  const sessionId = useStore((s) => s.currentSessionId)
  const loadDwfRuns = useStore((s) => s.loadDwfRuns)
  const setDwfRunsPanelOpen = useStore((s) => s.setDwfRunsPanelOpen)
  const expandedRunId = useStore((s) => s.dwfExpandedRunId)
  const setDwfExpandedRunId = useStore((s) => s.setDwfExpandedRunId)

  // 无会话（待命态）不开面板：run 枚举按会话
  if (!open || !sessionId) return null

  const list = runs ?? []

  return (
    <div className="dwf-overlay" onClick={() => setDwfRunsPanelOpen(false)}>
      <div className="dwf-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t('chat.dwfRuns.title')}>
        <div className="dwf-panel__header">
          <span className="codicon codicon-repo-forked" />
          <span className="dwf-panel__title">{t('chat.dwfRuns.title')}</span>
          <span className="dwf-panel__session" title={sessionId}>{sessionId.slice(-8)}</span>
          <div className="dwf-panel__spacer" />
          <button
            className="dwf-panel__icon-btn"
            onClick={() => loadDwfRuns()}
            disabled={loading}
            title={t('chat.dwfRuns.refresh')}
          >
            <span className={cx('codicon', loading ? 'codicon-loading spin' : 'codicon-refresh')} />
          </button>
          <button className="dwf-panel__icon-btn" onClick={() => setDwfRunsPanelOpen(false)} title={t('chat.dwfRuns.close')}>
            <span className="codicon codicon-close" />
          </button>
        </div>

        {error && <div className="dwf-panel__error">{error}</div>}
        {notice && <div className="dwf-panel__notice">{notice}</div>}

        <div className="dwf-panel__body">
          {runs === null ? (
            <div className="dwf-panel__loading">
              <span className="codicon codicon-loading spin" /> {t('chat.dwfRuns.loading')}
            </div>
          ) : list.length === 0 ? (
            <div className="dwf-panel__empty">
              <span className="codicon codicon-repo-forked" />
              <div>{t('chat.dwfRuns.empty')}</div>
              <span className="dwf-panel__empty-hint">{t('chat.dwfRuns.emptyHint')}</span>
            </div>
          ) : (
            list.map((run) => (
              <RunRow
                key={run.runId}
                run={run}
                expanded={expandedRunId === run.runId}
                onToggle={() => setDwfExpandedRunId(expandedRunId === run.runId ? null : run.runId)}
              />
            ))
          )}
        </div>
      </div>
    </div>
  )
}

/** 顶栏入口按钮 + 浮层（ChatHeader chat 视图挂载，紧邻后台任务入口）*/
export function DwfRunsHeaderButton() {
  const { t } = useTranslation()
  const open = useStore((s) => s.dwfRunsPanelOpen)
  const runs = useStore((s) => s.dwfRuns)
  const setDwfRunsPanelOpen = useStore((s) => s.setDwfRunsPanelOpen)
  const active = (runs ?? []).filter((r) => r.status === 'running' || r.status === 'pending').length

  return (
    <button
      className={cx('icon-button', open && 'active')}
      onClick={() => setDwfRunsPanelOpen(!open)}
      data-tooltip={t('chat.dwfRuns.title')}
      style={{ position: 'relative' }}
    >
      <span className="codicon codicon-repo-forked" />
      {active > 0 && <span className="dwf-header-badge">{active}</span>}
    </button>
  )
}
