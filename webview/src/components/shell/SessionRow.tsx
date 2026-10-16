/**
 * SessionRow — 官方 TaskListItem 形态的任务行（M3；2.0.1 图标统一 lucide）
 *
 * 参照 packages/ui/src/TaskListItem.tsx（Apache-2.0）的视觉骨架：
 * - rounded-lg 行体，「列表留白 + 行自带圆角态」——active bg-selected / hover bg-surface-hover，
 *   不画分隔线；min-h-8（官方默认行 ~32px）
 * - 前置指示槽 size-4：running 转圈 / 其余不渲染（错误/未读态数据源缺省，M4 后补）
 * - 标题 text-ui-base + fork/goal 徽标（lucide size-3.5 inline，与行内文字基线对齐）；
 *   右侧相对时间 text-foreground-subtle
 * - hover 浮现归档按钮（两击确认：首击变 ✓，3s 未确认自动复位——沿用存量交互语义）
 *
 * 2.0.1 修正：行内图标全部 lucide（2.0.0 行内 codicon 字体图标与壳层 lucide SVG
 * 混排，字号/描边/基线三重不一致，真机反馈"像素级对齐有问题"的直接原因）。
 * 未移植：pin 按钮（由「已固定」分区承担语义）、工作流 run 行、拖拽分屏。
 */

import { memo, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LoaderIcon, GitBranchIcon, TargetIcon, ArchiveIcon, CheckIcon } from 'lucide-react'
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
      className={`group/row flex min-h-8 cursor-pointer items-center gap-2 rounded-lg py-1 pl-2.5 pr-1 transition-colors max-[640px]:min-h-10 max-[640px]:py-1.5 max-[640px]:text-ui-lg ${
        active ? 'bg-selected' : 'hover:bg-surface-hover'
      }`}
      data-session-id={session.sessionId}
    >
      {/* 前置指示槽（官方 size-4 同位） */}
      <span className="flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
        {running ? <LoaderIcon className="size-4 animate-spin text-foreground-subtle" /> : null}
      </span>

      <div className="flex min-w-0 flex-1 items-center gap-1" title={title}>
        <span className="truncate text-ui-base leading-5 text-foreground">{title}</span>
        {session.sessionKind === 'fork' && (
          <GitBranchIcon
            className="size-3.5 shrink-0 text-foreground-subtlest"
            aria-label={t('history.forkedSession')}
          />
        )}
        {session.goalTarget && (
          <TargetIcon
            className="size-3.5 shrink-0 text-foreground-subtlest"
            aria-label={t('history.goalSession')}
          />
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {/* 相对时间：hover 归档按钮在场时让位隐藏（官方 metadata 让位语义） */}
        <span
          className={`text-ui-sm leading-5 text-foreground-subtle ${confirming ? 'hidden' : 'group-hover/row:hidden'}`}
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
              <CheckIcon className="size-3.5 text-success" />
            ) : (
              <ArchiveIcon className="size-3.5" />
            )}
          </button>
        )}
      </div>
    </div>
  )
}

export const SessionRow = memo(SessionRowInner)
