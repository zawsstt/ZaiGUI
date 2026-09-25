/**
 * SessionSidebar — 侧栏任务列表（M3：官方形态化）
 *
 * 官方参照（WorkspaceSidebar/TaskList/TaskListItem/GroupedTasks 系列，Apache-2.0）：
 * - 顶栏：侧栏开关 + 视图切换（分组/时间线，segmented 图标钮）
 * - 新建任务 + 搜索（客户端过滤标题）
 * - 分组视图：置顶区 → 具名分组（7 色圆点 + 计数 + 折叠）→ 未分组；
 *   分组管理经右键菜单（移入/移出/重命名）与「新建分组」入口
 * - 时间线视图：今天 / 最近 7 天 / 更早 三桶
 * - 行体 SessionRow（官方 rounded-lg 行形态）
 * - 归档折叠分区（懒加载/还原/删除）
 * - 底部：设置入口
 *
 * 未移植：dnd 拖拽排序/拖入分组（官方 dnd-kit，插件侧列入后续）、工作区视图（单工作区无意义）。
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  PanelLeftIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  ChevronDownIcon,
  ListTreeIcon,
  HistoryIcon,
  PinIcon,
} from 'lucide-react'
import type { SessionInfo } from '@/types/messages'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import type { SidebarApi } from './PluginShellLayout'
import { SessionRow } from './SessionRow'
import {
  useTaskOrganization,
  buildGroupedTasks,
  buildTimelineBuckets,
  TASK_GROUP_COLORS,
  type TaskGroupColor,
} from './useTaskOrganization'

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
  /** 二级页：移入分组的分组清单 */
  page: 'main' | 'assign'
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
  const org = useTaskOrganization()
  const [search, setSearch] = useState('')
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [ctxMenu, setCtxMenu] = useState<CtxMenuState | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SessionInfo | null>(null)
  /** 新建/重命名分组弹窗 */
  const [groupEditor, setGroupEditor] = useState<
    { mode: 'create' } | { mode: 'edit'; id: string; name: string } | null
  >(null)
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

  const grouped = useMemo(() => buildGroupedTasks(filtered, org), [filtered, org])
  const timeline = useMemo(() => buildTimelineBuckets(filtered), [filtered])

  // 右键菜单关闭：点击外部 / Esc / 失焦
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
  const ctxPinned = ctxSession ? org.pinned.includes(ctxSession.sessionId) : false

  const renderRow = (s: SessionInfo) => (
    <div
      key={s.sessionId}
      onContextMenu={(e) => {
        e.preventDefault()
        setCtxMenu({ x: e.clientX, y: e.clientY, session: s, page: 'main' })
      }}
    >
      <SessionRow
        session={s}
        active={s.sessionId === currentSessionId}
        onSelect={onSelect}
        onArchive={onArchive}
      />
    </div>
  )

  const renderGroupHeader = (
    key: string,
    label: string,
    count: number,
    opts: { color?: string; collapsible?: boolean; collapsed?: boolean; onToggle?: () => void } = {},
  ) => (
    <div key={key} className="flex h-7 items-center gap-1.5 px-2.5 text-ui-sm text-foreground-subtle">
      {opts.collapsible ? (
        <button
          type="button"
          onClick={opts.onToggle}
          className="flex h-6 w-4 items-center justify-center rounded-sm hover:bg-hover"
          aria-expanded={!opts.collapsed}
        >
          <ChevronDownIcon className={`size-3 transition-transform ${opts.collapsed ? '-rotate-90' : ''}`} />
        </button>
      ) : (
        <span className="w-4" />
      )}
      {opts.color && (
        <span className="size-2 shrink-0 rounded-full" style={{ background: opts.color }} aria-hidden="true" />
      )}
      <span className="truncate">{label}</span>
      <span className="ml-auto text-ui-xs text-foreground-subtlest">{count}</span>
    </div>
  )

  return (
    <div className="flex h-full flex-col bg-sidebar text-foreground select-none">
      {/* 顶栏：侧栏开关 + 视图切换 */}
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
        <div className="ml-1 flex h-6 items-center rounded-md bg-surface p-0.5">
          <button
            type="button"
            onClick={() => org.setView('grouped')}
            className={`flex h-5 w-6 items-center justify-center rounded-sm transition-colors ${
              org.view === 'grouped' ? 'bg-card text-foreground' : 'text-foreground-subtle hover:text-foreground'
            }`}
            aria-label={t('shell.viewGrouped')}
            title={t('shell.viewGrouped')}
          >
            <ListTreeIcon className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => org.setView('timeline')}
            className={`flex h-5 w-6 items-center justify-center rounded-sm transition-colors ${
              org.view === 'timeline' ? 'bg-card text-foreground' : 'text-foreground-subtle hover:text-foreground'
            }`}
            aria-label={t('shell.viewTimeline')}
            title={t('shell.viewTimeline')}
          >
            <HistoryIcon className="size-3.5" />
          </button>
        </div>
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
      <div className="min-h-0 flex-1 overflow-y-auto pb-1">
        {filtered.length === 0 ? (
          <div className="px-3 py-6 text-center text-ui-sm text-foreground-subtlest">
            {search.trim() ? t('shell.emptyNoMatch') : t('shell.emptyNoSession')}
          </div>
        ) : org.view === 'grouped' ? (
          <>
            {grouped.pinned.length > 0 && (
              <>
                {renderGroupHeader('pinned', t('shell.pinned'), grouped.pinned.length, { collapsible: false })}
                {grouped.pinned.map(renderRow)}
              </>
            )}
            {grouped.groups.map(({ group, tasks }) => (
              <div key={group.id}>
                {renderGroupHeader(`g-${group.id}`, group.name, tasks.length, {
                  color: TASK_GROUP_COLORS[group.color],
                  collapsible: true,
                  collapsed: org.collapsed[group.id],
                  onToggle: () => org.toggleGroupCollapsed(group.id),
                })}
                {!org.collapsed[group.id] && tasks.length === 0 && (
                  <div className="px-8 py-1.5 text-ui-xs text-foreground-subtlest">{t('shell.groupEmpty')}</div>
                )}
                {!org.collapsed[group.id] && tasks.map(renderRow)}
              </div>
            ))}
            {renderGroupHeader('ungrouped', t('shell.ungrouped'), grouped.ungrouped.length, { collapsible: false })}
            {grouped.ungrouped.map(renderRow)}
            <div className="px-2 pt-1">
              <button
                type="button"
                onClick={() => setGroupEditor({ mode: 'create' })}
                className="flex h-6 w-full items-center gap-1.5 rounded-md px-1.5 text-ui-sm text-foreground-subtle transition-colors hover:bg-hover hover:text-foreground"
              >
                <PlusIcon className="size-3" />
                {t('shell.newGroup')}
              </button>
            </div>
          </>
        ) : (
          timeline.map((bucket) => (
            <div key={bucket.key}>
              {renderGroupHeader(`tl-${bucket.key}`, t(`shell.timeline.${bucket.key}`), bucket.tasks.length, {
                collapsible: false,
              })}
              {bucket.tasks.map(renderRow)}
            </div>
          ))
        )}
      </div>

      {/* 归档分区（折叠态；展开懒加载） */}
      <div className="flex-none border-t border-border">
        <button
          type="button"
          onClick={() => setArchiveOpen((v) => !v)}
          className="flex h-8 w-full items-center gap-1 px-3 text-ui-sm text-foreground-subtle transition-colors hover:bg-hover hover:text-foreground"
          aria-expanded={archiveOpen}
        >
          <ChevronDownIcon className={`size-3.5 transition-transform ${archiveOpen ? '' : '-rotate-90'}`} />
          {t('shell.archivedHeader')}
          {archivedSessions.length > 0 && (
            <span className="ml-auto text-ui-xs text-foreground-subtlest">{archivedSessions.length}</span>
          )}
        </button>
        {archiveOpen && (
          <ul className="max-h-56 overflow-y-auto px-2 pb-1">
            {archivedLoading ? (
              <li className="px-3 py-3 text-center text-ui-sm text-foreground-subtlest">
                {t('shell.archivedLoading')}
              </li>
            ) : archivedSessions.length === 0 ? (
              <li className="px-3 py-3 text-center text-ui-sm text-foreground-subtlest">{t('shell.archivedEmpty')}</li>
            ) : (
              archivedSessions.map((s) => (
                <li
                  key={s.sessionId}
                  className="group/arc flex cursor-pointer items-center gap-2 rounded-lg py-1 pl-2.5 pr-1 transition-colors hover:bg-surface-hover"
                  onClick={() => onRestore(s.sessionId)}
                  title={t('history.restore')}
                >
                  <span className="min-w-0 flex-1 truncate text-ui-base text-foreground">
                    {s.title || s.sessionId.slice(0, 12)}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setDeleteTarget(s)
                    }}
                    title={t('shell.deleteConfirmOk')}
                    className="hidden size-6 items-center justify-center rounded-md text-foreground-subtle hover:text-destructive group-hover/arc:flex"
                  >
                    <span className="codicon codicon-trash" style={{ fontSize: '13px' }} />
                  </button>
                </li>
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

      {/* 右键上下文菜单（官方 menu 样式；二级页=移入分组清单） */}
      {ctxMenu && (
        <div
          ref={ctxMenuRef}
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          className="fixed z-50 min-w-44 rounded-md border border-popover-border bg-popover py-1 text-popover-foreground shadow-md"
          role="menu"
        >
          {ctxMenu.page === 'main' ? (
            <>
              <button
                type="button"
                role="menuitem"
                className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-ui-caption transition-colors hover:bg-menu-hover"
                onClick={() => {
                  if (ctxSession) org.togglePinned(ctxSession.sessionId)
                  setCtxMenu(null)
                }}
              >
                <PinIcon className="size-3.5" />
                {ctxPinned ? t('shell.unpin') : t('shell.pin')}
              </button>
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
                onClick={() => setCtxMenu((m) => (m ? { ...m, page: 'assign' } : m))}
              >
                {t('shell.ctxAssignGroup')}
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
            </>
          ) : (
            <>
              <div className="px-2 py-1 text-ui-xs text-foreground-subtlest">{t('shell.ctxAssignGroup')}</div>
              {org.groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-ui-caption transition-colors hover:bg-menu-hover"
                  onClick={() => {
                    if (ctxSession) org.assignToGroup(ctxSession.sessionId, g.id)
                    setCtxMenu(null)
                  }}
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: TASK_GROUP_COLORS[g.color] }}
                  />
                  <span className="truncate">{g.name}</span>
                </button>
              ))}
              <button
                type="button"
                role="menuitem"
                className="flex w-full items-center px-2 py-1.5 text-left text-ui-caption transition-colors hover:bg-menu-hover"
                onClick={() => {
                  if (ctxSession) org.assignToGroup(ctxSession.sessionId, null)
                  setCtxMenu(null)
                }}
              >
                {t('shell.ctxUnassign')}
              </button>
              <button
                type="button"
                role="menuitem"
                className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-ui-caption transition-colors hover:bg-menu-hover"
                onClick={() => setGroupEditor({ mode: 'create' })}
              >
                <PlusIcon className="size-3.5" />
                {t('shell.newGroup')}
              </button>
            </>
          )}
        </div>
      )}

      {/* 新建/重命名分组弹窗（名称 + 7 色选择） */}
      {groupEditor && (
        <GroupEditorDialog
          initialName={groupEditor.mode === 'edit' ? groupEditor.name : ''}
          confirmText={groupEditor.mode === 'edit' ? t('shell.groupRenameOk') : t('shell.groupCreateOk')}
          onCancel={() => setGroupEditor(null)}
          onConfirm={(name, color) => {
            if (groupEditor.mode === 'create') {
              const g = org.createGroup(name, color)
              // 建组后顺手把右键来源会话归入新组（官方拖拽语义的菜单等价物）
              if (ctxSession) org.assignToGroup(ctxSession.sessionId, g.id)
            } else if (groupEditor.mode === 'edit') {
              org.renameGroup(groupEditor.id, name)
            }
            setGroupEditor(null)
            setCtxMenu(null)
          }}
        />
      )}

      {/* 归档删除确认（软删；承接 HistoryView 的 danger modal 语义） */}
      {deleteTarget && (
        <ConfirmDialog
          title={t('shell.deleteConfirmTitle')}
          message={t('shell.deleteConfirmMessage', {
            title: deleteTarget.title || deleteTarget.sessionId.slice(0, 12),
          })}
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

/** 分组编辑弹窗：名称输入 + 7 色圆点选择（官方 7 色枚举） */
function GroupEditorDialog({
  initialName,
  confirmText,
  onCancel,
  onConfirm,
}: {
  initialName: string
  confirmText: string
  onCancel: () => void
  onConfirm: (name: string, color: TaskGroupColor) => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(initialName)
  const [color, setColor] = useState<TaskGroupColor>('blue')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-overlay p-4" onClick={onCancel}>
      <div
        className="w-64 rounded-lg border border-popover-border bg-popover p-3 shadow-md"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 text-ui-sm font-medium text-popover-foreground">{t('shell.groupEditorTitle')}</div>
        <input
          ref={inputRef}
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && name.trim()) onConfirm(name, color)
            else if (e.key === 'Escape') onCancel()
          }}
          maxLength={24}
          placeholder={t('shell.groupNamePlaceholder')}
          className="mb-3 h-7 w-full rounded-md border border-input-border bg-input px-2 text-ui-caption text-foreground outline-none focus:border-input-border-focused"
        />
        <div className="mb-3 flex items-center gap-1.5">
          {(Object.keys(TASK_GROUP_COLORS) as TaskGroupColor[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={t(`shell.groupColor.${c}`)}
              className={`flex size-5 items-center justify-center rounded-full transition-transform ${
                color === c ? 'ring-2 ring-foreground-subtlest ring-offset-1 ring-offset-popover' : ''
              }`}
              style={{ background: TASK_GROUP_COLORS[c] }}
            >
              {color === c && <span className="size-1.5 rounded-full bg-white" />}
            </button>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-6 rounded-md px-2 text-ui-caption text-foreground-subtle transition-colors hover:bg-hover"
          >
            {t('common.confirm.cancel')}
          </button>
          <button
            type="button"
            disabled={!name.trim()}
            onClick={() => name.trim() && onConfirm(name, color)}
            className="h-6 rounded-md bg-primary px-2 text-ui-caption text-primary-foreground transition-colors hover:bg-primary/80 disabled:opacity-50"
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  )
}
