/**
 * 后台任务统一面板（P1-W2B；ChatHeader 顶栏入口的浮层）
 *
 * 聚合展示运行中/最近结束的后台任务（五类：agent/bash/workflow/dynamic_workflow/
 * monitor_mcp，分类徽标 + 状态徽标 + 相对开始时间 + 会话短号），支持取消
 * （backgroundTaskCancel，透传 sessionId 供服务端定位）。
 * 数据双源：
 *   - backgroundTasksSnapshot 快照（打开即拉 + 5s 轮询，Kotlin 聚合权威）
 *   - background_task_* 事件增量（store 在会话过滤前归并进同一账本，实时补快照盲区）
 */

import { useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import { sendToJava } from '@/ipc/bridge'
import { useTick } from '@/hooks/useTick'
import type { BackgroundTaskItem } from '@/types/messages'
import '../styles/bg-tasks-panel.less'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** 快照轮询间隔（面板打开期间）*/
const POLL_INTERVAL_MS = 5000

/** 任务种类 → 徽标图标/配色 */
const KIND_ICON: Record<BackgroundTaskItem['kind'], string> = {
  agent: 'codicon-robot',
  bash: 'codicon-terminal',
  workflow: 'codicon-circuit-board',
  dynamic_workflow: 'codicon-repo-forked',
  monitor_mcp: 'codicon-eye',
}

/** 相对时长（与 ScheduledMessages 倒计时同风格）*/
function fmtElapsed(ms: number): string {
  if (ms < 60_000) return `${Math.max(1, Math.floor(ms / 1000))}s`
  const totalMin = Math.floor(ms / 60_000)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

function TaskRow({ task }: { task: BackgroundTaskItem }) {
  const { t } = useTranslation()
  const cancellingId = useStore((s) => s.bgTaskCancellingId)
  const cancelBgTask = useStore((s) => s.cancelBgTask)
  const now = useTick(task.status === 'running', 1000)
  const running = task.status === 'running'
  const elapsed = task.startedAt != null ? (running ? now : Date.now()) - task.startedAt : null

  return (
    <div className={cx('bgt-row', !running && 'ended', task.status === 'failed' && 'failed')}>
      <span className={cx('codicon bgt-row__kind-icon', KIND_ICON[task.kind] ?? 'codicon-stack')} title={task.kind} />
      <div className="bgt-row__main">
        <div className="bgt-row__head">
          <span className="bgt-row__kind">{t(`chat.bgTasks.kinds.${task.kind}`)}</span>
          <span className="bgt-row__title" title={task.title}>{task.title}</span>
        </div>
        <div className="bgt-row__meta">
          <span className={cx('bgt-row__status', task.status)} title={task.statusDetail}>
            {t(`chat.bgTasks.status.${task.status}`)}
          </span>
          {elapsed != null && <span className="bgt-row__time">⏱ {fmtElapsed(Math.max(0, elapsed))}</span>}
          {task.sessionId && (
            <button
              className="bgt-row__session"
              title={t('chat.bgTasks.gotoSession')}
              onClick={() => sendToJava({ op: 'gotoSession', sessionId: task.sessionId! })}
            >
              {task.sessionId.slice(-8)}
            </button>
          )}
        </div>
      </div>
      {running && (
        <button
          className="bgt-row__cancel"
          disabled={cancellingId === task.taskId}
          title={t('chat.bgTasks.cancel')}
          onClick={() => cancelBgTask(task.taskId, task.sessionId)}
        >
          <span className={cx('codicon', cancellingId === task.taskId ? 'codicon-loading spin' : 'codicon-debug-stop')} />
        </button>
      )}
    </div>
  )
}

export function BackgroundTasksPanel() {
  const { t } = useTranslation()
  const open = useStore((s) => s.bgTaskPanelOpen)
  const tasks = useStore((s) => s.bgTaskList)
  const loading = useStore((s) => s.bgTaskListLoading)
  const error = useStore((s) => s.bgTaskListError)
  const loadBgTasks = useStore((s) => s.loadBgTasks)
  const setBgTaskPanelOpen = useStore((s) => s.setBgTaskPanelOpen)

  // 打开期间轮询快照（对账事件增量的盲区；关闭即停）
  useEffect(() => {
    if (!open) return
    loadBgTasks(true)
    const timer = setInterval(() => loadBgTasks(true), POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [open, loadBgTasks])

  const { running, ended } = useMemo(() => {
    const list = tasks ?? []
    const sorted = [...list].sort((a, b) => (b.startedAt ?? b.updatedAt ?? 0) - (a.startedAt ?? a.updatedAt ?? 0))
    return {
      running: sorted.filter((x) => x.status === 'running'),
      ended: sorted.filter((x) => x.status !== 'running'),
    }
  }, [tasks])

  if (!open) return null

  return (
    <div className="bgt-overlay" onClick={() => setBgTaskPanelOpen(false)}>
      <div className="bgt-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t('chat.bgTasks.title')}>
        <div className="bgt-panel__header">
          <span className="codicon codicon-stack" />
          <span className="bgt-panel__title">{t('chat.bgTasks.title')}</span>
          {running.length > 0 && <span className="bgt-panel__count">{running.length}</span>}
          <div className="bgt-panel__spacer" />
          <button
            className="bgt-panel__icon-btn"
            onClick={() => loadBgTasks()}
            disabled={loading}
            title={t('chat.bgTasks.refresh')}
          >
            <span className={cx('codicon', loading ? 'codicon-loading spin' : 'codicon-refresh')} />
          </button>
          <button className="bgt-panel__icon-btn" onClick={() => setBgTaskPanelOpen(false)} title={t('chat.bgTasks.close')}>
            <span className="codicon codicon-close" />
          </button>
        </div>

        {error && <div className="bgt-panel__error">{t('chat.bgTasks.loadFailed', { error })}</div>}

        <div className="bgt-panel__body">
          {tasks === null ? (
            <div className="bgt-panel__loading">
              <span className="codicon codicon-loading spin" /> {t('chat.bgTasks.loading')}
            </div>
          ) : running.length === 0 && ended.length === 0 ? (
            <div className="bgt-panel__empty">
              <span className="codicon codicon-stack" />
              <div>{t('chat.bgTasks.empty')}</div>
              <span className="bgt-panel__empty-hint">{t('chat.bgTasks.emptyHint')}</span>
            </div>
          ) : (
            <>
              {running.length > 0 && (
                <>
                  <div className="bgt-panel__group">{t('chat.bgTasks.groupRunning')}</div>
                  {running.map((x) => <TaskRow key={x.taskId} task={x} />)}
                </>
              )}
              {ended.length > 0 && (
                <>
                  <div className="bgt-panel__group">{t('chat.bgTasks.groupEnded')}</div>
                  {ended.map((x) => <TaskRow key={x.taskId} task={x} />)}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/** 顶栏入口按钮 + 浮层（ChatHeader chat 视图挂载；按钮带运行数徽标）*/
export function BackgroundTasksHeaderButton() {
  const { t } = useTranslation()
  const open = useStore((s) => s.bgTaskPanelOpen)
  const tasks = useStore((s) => s.bgTaskList)
  const setBgTaskPanelOpen = useStore((s) => s.setBgTaskPanelOpen)
  const running = (tasks ?? []).filter((x) => x.status === 'running').length

  return (
    <button
      className={cx('icon-button', open && 'active')}
      onClick={() => setBgTaskPanelOpen(!open)}
      data-tooltip={t('chat.bgTasks.title')}
      style={{ position: 'relative' }}
    >
      <span className="codicon codicon-stack" />
      {running > 0 && <span className="bgt-header-badge">{running}</span>}
    </button>
  )
}
