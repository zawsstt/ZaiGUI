/**
 * SessionSidebar — 侧栏任务列表（M2 基础版，M3 官方 TaskList 形态化）
 *
 * 官方参照（packages/ui/src/WorkspaceSidebar.tsx + TaskList.tsx，Apache-2.0）：
 * - 顶栏：侧栏开关（PanelLeft）+「任务」标题
 * - 新建任务（官方 NewTaskButtonGroup 语义：secondary 全宽按钮）
 * - 搜索框（客户端过滤标题）
 * - 任务列表复用存量 SessionItem（Less 变量已按 zai 真值重校，视觉一致）
 * - 归档折叠分区（展开时懒加载归档列表；还原/删除，删除走确认弹窗）
 * - 右键上下文菜单：跳转到所在 Tab / 新 Tab 打开 / 归档（承接 HistoryView 的能力）
 * - 底部：设置入口（打开覆盖层）
 *
 * M3 待补：三视图（分组 7 色/工作区/时间线）、dnd 排序、官方 TaskListItem 视觉。
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PanelLeftIcon, PlusIcon, SearchIcon, SettingsIcon, ChevronDownIcon } from 'lucide-react'
import type { SessionInfo } from '@/types/messages'
import { SessionItem } from '@/components/SessionItem'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import type { SidebarApi } from './PluginShellLayout'

interface Props extends SidebarApi {
  sessions: SessionInfo[]
  currentSessionId: string | null
  archivedSessions: SessionInfo[]
  archivedLoading: boolean
  /** 空会话时置灰新建（再建只会堆空会话） */
  newSessionDisabled: boolean
  onNewSession: () => void
  onSelect: (session: SessionInfo) => void
  onArchive: (sessionId: string) => void
  onRestore: (sessionId: string) => void
  onDeleteArchived: (sessionId: string) => void
  onLoadArchived: () => void
  /** 跳转到会话所在标签页（多 Tab 定位） */
  onLocate: (sessionId: string) => void
  /** 在新标签页打开会话（按 sessionId） */
  onOpenNewTab: (sessionId: string) => void
  onOpenSettings: () => void
}

interface CtxMenuState {
  x: number
  y: number
  session: SessionInfo
}

export function SessionSidebar({
  collapsed: _collapsed,
  toggle,
  sessions,
  currentSessionId,
  archivedSessions,
  archivedLoading,
  newSessionDisabled,
  onNewSession,
  onSelect,
  onArchive,
  onRestore,
  onDeleteArchived,
  onLoadArchived,
  onLocate,
  onOpenNewTab,
  onOpenSettings,
}: Props) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [ctxMenu, setCtxMenu] = useState<CtxMenuState | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SessionInfo | null>(null)
  const ctxMenuRef = useRef<HTMLDivElement>(null)

  // 展开归档分区时懒加载（与 HistoryView 的 onLoadArchived 同语义）
  useEffect(() => {
    if (archiveOpen) onLoadArchived()
  }, [archiveOpen, onLoadArchived])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return sessions
    return sessions.filter((s) => (s.title || s.sessionId).toLowerCase().includes(q))
  }, [sessions, search])

  // 右键菜单关闭：点击外部 / Esc / 滚动 / 失焦
  useEffect(() => {
    if (!ctxMenu) return
    const close = (e: MouseEvent) => {
      if (!ctxMenuRef.current?.contains(e.target as Node)) setCtxMenu(null)
    }
    const closeKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(null)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', closeKey)
    window.addEventListener('blur', () => setCtxMenu(null))
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', closeKey)
    }
  }, [ctxMenu])

  const ctxSession = ctxMenu?.session

  return (
    <div className="flex h-full flex-col bg-sidebar text-foreground select-none">
      {/* 顶栏：侧栏开关 + 任务标题 */}
      <div className="flex h-9 flex-none items-center gap-1 px-2">
        <button
          type="button"
          onClick={toggle}
          className="flex h-6 w-6 items-center justify-center rounded-md text-foreground-subtle hover:bg-hover hover:text-foreground"
          aria-label={t('shell.toggleSidebar')}
          title={t('shell.toggleSidebar')}
        >
          <PanelLeftIcon className="size-4" />
        </button>
        <span className="ml-1 flex-1 truncate text-ui-sm font-medium">{t('shell.tasksHeader')}</span>
      </div>

      {/* 新建任务 */}
      <div className="flex-none px-2 pb-2">
        <button
          type="button"
          onClick={onNewSession}
          disabled={newSessionDisabled}
          title={newSessionDisabled ? t('shell.newSessionDisabled') : t('shell.newTask')}
          className="flex h-7 w-full items-center gap-1.5 rounded-md border border-transparent bg-secondary px-2 text-ui-base text-foreground transition-colors hover:bg-secondary/80 disabled:pointer-events-none disabled:opacity-50"
        >
          <PlusIcon className="size-3.5" />
          {t('shell.newTask')}
        </button>
      </div>

      {/* 搜索 */}
      <div className="flex-none px-2 pb-2">
        <div className="flex h-7 items-center gap-1.5 rounded-md border border-input-border bg-input px-2 focus-within:border-input-border-focused">
          <SearchIcon className="size-3.5 flex-none text-foreground-subtlest" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('shell.searchPlaceholder')}
            className="w-full min-w-0 bg-transparent text-ui-caption text-foreground outline-none placeholder:text-foreground-subtlest"
            spellCheck={false}
          />
        </div>
      </div>

      {/* 任务列表 */}
      <ul className="min-h-0 flex-1 overflow-y-auto px-1 pb-1">
        {filtered.length === 0 ? (
          <li className="px-3 py-6 text-center text-ui-sm text-foreground-subtlest">
            {search.trim() ? t('shell.emptyNoMatch') : t('shell.emptyNoSession')}
          </li>
        ) : (
          filtered.map((s) => (
            <div
              key={s.sessionId}
              onContextMenu={(e) => {
                e.preventDefault()
                setCtxMenu({ x: e.clientX, y: e.clientY, session: s })
              }}
            >
              <SessionItem
                session={s}
                active={s.sessionId === currentSessionId}
                onSelect={onSelect}
                onArchive={onArchive}
              />
            </div>
          ))
        )}
      </ul>

      {/* 归档分区（折叠态；展开懒加载） */}
      <div className="flex-none border-t border-border">
        <button
          type="button"
          onClick={() => setArchiveOpen((v) => !v)}
          className="flex h-8 w-full items-center gap-1 px-3 text-ui-sm text-foreground-subtle transition-colors hover:bg-hover hover:text-foreground"
          aria-expanded={archiveOpen}
        >
          <ChevronDownIcon
            className={`size-3.5 transition-transform ${archiveOpen ? '' : '-rotate-90'}`}
          />
          {t('shell.archivedHeader')}
          {archivedSessions.length > 0 && (
            <span className="ml-auto text-ui-xs text-foreground-subtlest">
              {archivedSessions.length}
            </span>
          )}
        </button>
        {archiveOpen && (
          <ul className="max-h-56 overflow-y-auto px-1 pb-1">
            {archivedLoading ? (
              <li className="px-3 py-3 text-center text-ui-sm text-foreground-subtlest">
                {t('shell.archivedLoading')}
              </li>
            ) : archivedSessions.length === 0 ? (
              <li className="px-3 py-3 text-center text-ui-sm text-foreground-subtlest">
                {t('shell.archivedEmpty')}
              </li>
            ) : (
              archivedSessions.map((s) => (
                <SessionItem
                  key={s.sessionId}
                  session={s}
                  active={false}
                  variant="archived"
                  onSelect={() => {}}
                  onRestore={onRestore}
                  onDelete={(id) => {
                    const target = archivedSessions.find((x) => x.sessionId === id)
                    if (target) setDeleteTarget(target)
                  }}
                />
              ))
            )}
          </ul>
        )}
      </div>

      {/* 底部：设置入口 */}
      <div className="flex h-9 flex-none items-center border-t border-border px-2">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex h-6 w-6 items-center justify-center rounded-md text-foreground-subtle transition-colors hover:bg-hover hover:text-foreground"
          aria-label={t('shell.settings')}
          title={t('shell.settings')}
        >
          <SettingsIcon className="size-4" />
        </button>
      </div>

      {/* 右键上下文菜单（承接 HistoryView 的跳转/新 Tab 能力；官方 menu 样式） */}
      {ctxMenu && (
        <div
          ref={ctxMenuRef}
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          className="fixed z-50 min-w-40 rounded-md border border-popover-border bg-popover py-1 text-popover-foreground shadow-md"
          role="menu"
        >
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center px-2 py-1.5 text-left text-ui-caption transition-colors hover:bg-menu-hover"
            onClick={() => {
              if (ctxSession) onLocate(ctxSession.sessionId)
              setCtxMenu(null)
            }}
          >
            {t('shell.ctxLocate')}
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center px-2 py-1.5 text-left text-ui-caption transition-colors hover:bg-menu-hover"
            onClick={() => {
              if (ctxSession) onOpenNewTab(ctxSession.sessionId)
              setCtxMenu(null)
            }}
          >
            {t('shell.ctxNewTab')}
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center px-2 py-1.5 text-left text-ui-caption transition-colors hover:bg-menu-hover"
            onClick={() => {
              if (ctxSession) onArchive(ctxSession.sessionId)
              setCtxMenu(null)
            }}
          >
            {t('shell.ctxArchive')}
          </button>
        </div>
      )}

      {/* 归档删除确认（软删；承接 HistoryView 的 danger modal 语义） */}
      {deleteTarget && (
        <ConfirmDialog
          title={t('shell.deleteConfirmTitle')}
          message={t('shell.deleteConfirmMessage', { title: deleteTarget.title || deleteTarget.sessionId.slice(0, 12) })}
          confirmText={t('shell.deleteConfirmOk')}
          onConfirm={() => {
            if (deleteTarget) onDeleteArchived(deleteTarget.sessionId)
            setDeleteTarget(null)
          }}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  )
}
