/**
 * SessionRow — 官方 TaskListItem 形态的任务行（M3）
 *
 * 参照 packages/ui/src/TaskListItem.tsx（Apache-2.0）的视觉骨架：
 * - rounded-lg 行体，「列表留白 + 行自带圆角态」——active bg-selected / hover bg-surface-hover，
 *   不画分隔线（官方注释原话：深色侧栏里 divide-y 像被两条边框夹住）
 * - 前置指示槽 size-4：running 转圈 / 其余不渲染（错误/未读态数据源缺省，M4 后补）
 * - 标题 text-ui-base + fork/goal 徽标；右侧相对时间 text-foreground-subtle
 * - hover 浮现归档按钮（两击确认：首击变 ✓，3s 未确认自动复位——沿用存量交互语义）
 *
 * 未移植：pin 按钮（由「已固定」分区承担语义）、工作流 run 行、移动端标识、
 * 拖拽分屏（v4 专属，插件无对应面）。
 */

import { memo, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LoaderIcon } from 'lucide-react'
import type { SessionInfo } from '@/types/messages'
import { relativeTime } from '@/utils/time'

interface Props {
  session: SessionInfo
  active: boolean
  onSelect: (session: SessionInfo) => void
  /** 归档（可逆；两击确认） */
  onArchive?: (sessionId: string) => void
}

function SessionRowInner({ session, active, onSelect, onArchive }: Props) {
  const { t } = useTranslation()
  const [confirming, setConfirming] = useState(false)
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (confirmTimer.current) clearTimeout(confirmTimer.current)
  }, [])

  const handleArchive = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!onArchive) return
    if (!confirming) {
      setConfirming(true)
      confirmTimer.current = setTimeout(() => setConfirming(false), 3000)
      return
    }
    if (confirmTimer.current) clearTimeout(confirmTimer.current)
    setConfirming(false)
    onArchive(session.sessionId)
  }

  const title = session.title || session.sessionId.slice(0, 12)
  const running = session.status === 'running'

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(session)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect(session)
        }
      }}
      className={`group/row flex cursor-pointer items-center gap-2 rounded-lg py-1 pl-2.5 pr-1 transition-colors ${
        active ? 'bg-selected' : 'hover:bg-surface-hover'
      }`}
      data-session-id={session.sessionId}
    >
      {/* 前置指示槽（官方 size-4 同位） */}
      <span className="flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
        {running ? <LoaderIcon className="size-4 animate-spin text-foreground-subtle" /> : null}
      </span>

      <div className="min-w-0 flex-1 truncate text-ui-base text-foreground" title={title}>
        {title}
        {session.sessionKind === 'fork' && (
          <span
            className="codicon codicon-git-branch ml-1 align-middle"
            style={{ fontSize: '11px', color: 'var(--text-tertiary)' }}
            title={t('history.forkedSession')}
          />
        )}
        {session.goalTarget && (
          <span
            className="codicon codicon-target ml-1 align-middle"
            style={{ fontSize: '11px', color: 'var(--text-tertiary)' }}
            title={t('history.goalSession')}
          />
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {/* 相对时间：hover 归档按钮在场时让位隐藏（官方 metadata 让位语义） */}
        <span
          className={`text-ui-sm text-foreground-subtle ${confirming ? 'hidden' : 'group-hover/row:hidden'}`}
        >
          {relativeTime(session.updatedAt)}
        </span>
        {onArchive && (
          <button
            type="button"
            onClick={handleArchive}
            title={confirming ? t('history.confirmArchiveAgain') : t('history.archive')}
            className={`flex size-6 items-center justify-center rounded-md text-foreground-subtle transition-colors hover:bg-hover hover:text-foreground ${
              confirming ? '' : 'hidden group-hover/row:flex'
            }`}
          >
            {confirming ? (
              <span style={{ color: 'var(--success)' }}>✓</span>
            ) : (
              <span className="codicon codicon-archive" style={{ fontSize: '13px' }} />
            )}
          </button>
        )}
      </div>
    </div>
  )
}

export const SessionRow = memo(SessionRowInner)
