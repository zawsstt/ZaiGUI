/**
 * SessionSidebar — 侧栏任务列表（2.0.3：官方 WorkspaceSidebar 结构对齐）
 *
 * 官方参照（WorkspaceSidebar/TaskList/WorkspaceSidebarFooter，Apache-2.0）：
 * - 顶部动作区四行（`flex flex-col gap-1 px-2 py-2`）：新建任务(MessageCirclePlus)/
 *   搜索(Search，展开过滤输入)/自动化(CalendarClock，跳设置·自动化)/
 *   插件市场(Blocks，跳设置·插件)，行 `h-8 rounded-lg justify-start gap-2 hover:bg-surface-hover`
 * - 任务区工具条：胶囊切换（分组/时间线，`h-7 rounded-full bg-surface p-0.5`，
 *   选中项 `bg-background rounded-full`）+ 右侧 Plus(新建分组)/Archive(归档分区开关)
 * - 任务列表：SessionRow（官方 rounded-lg 行形态）
 * - footer（官方 WorkspaceSidebarFooter）：`px-4 pt-2 pb-4` + 账号钮
 *   （Avatar fallback User + "连接使用"）+ 齿轮（打开设置）
 * - ⌘N/⌘K 快捷键徽章：官方有；插件宿主为 IDE，快捷键被 IDE 占用，不展示不绑定（诚实原则）
 *
 * 未移植：工作区/项目视图（单工作区无意义）、dnd 拖拽排序、ListFilter 筛选（无数据面）。
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  PanelLeftIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  ChevronDownIcon,
  HashIcon,
  HistoryIcon,
  PinIcon,
  TrashIcon,
  MessageCirclePlusIcon,
  CalendarClockIcon,
  BlocksIcon,
  UserIcon,
} from 'lucide-react'
import type { SessionInfo } from '@/types/messages'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import type { SidebarApi } from './PluginShellLayout'
import { NARROW_VIEWPORT_PX } from './PluginShellLayout'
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
  /** 带分区打开设置（自动化=offpeak / 插件=market，官方侧栏两动作行的落点） */
  onOpenSettingsSection: (section: 'offpeak' | 'market') => void
}

interface CtxMenuState {
  x: number
  y: number
  session: SessionInfo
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
  onOpenSettingsSection,
}: Props) {
  const { t } = useTranslation()
  const org = useTaskOrganization()
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [ctxMenu, setCtxMenu] = useState<CtxMenuState | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SessionInfo | null>(null)
  const [groupEditor, setGroupEditor] = useState<
    { mode: 'create' } | { mode: 'edit'; id: string; name: string } | null
  >(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const ctxMenuRef = useRef<HTMLDivElement>(null)

  /** 窄屏（手机抽屉模式）选中会话后自动收抽屉，露出主区（桌面无此需要） */
  const handleSelect = (session: SessionInfo) => {
    onSelect(session)
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.(`(max-width: ${NARROW_VIEWPORT_PX}px)`).matches
    ) {
      toggle()
    }
  }

  // 展开归档分区时懒加载（与 HistoryView 时代同语义）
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

  // 搜索行展开即聚焦；无过滤词时收起
  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus()
  }, [searchOpen])

  const toggleSearch = () => {
    if (searchOpen && !search.trim()) {
      setSearchOpen(false)
    } else {
      setSearchOpen(true)
    }
  }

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
        onSelect={handleSelect}
        onArchive={onArchive}
      />
    </div>
  )

  /** 官方动作行基类（WorkspaceSidebar L1266：h-8 rounded-lg justify-start gap-2）。
   *  2.2.5 可点击性强化：UA 外观重置后按钮失去默认边框，hover 前无法辨认可点——
   *  常态细边框 + hover 提亮；窄屏（手机抽屉）加高触控目标（h-8 → h-10） */
  const actionRow =
    'flex h-8 w-full shrink-0 items-center gap-2 rounded-lg border border-border bg-surface/40 px-2.5 text-left text-ui-base text-foreground transition-colors hover:bg-surface-hover hover:border-border-hover hover:text-foreground max-[640px]:h-10 max-[640px]:text-ui-lg'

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
      {/* 顶栏：侧栏开关（官方在窗口铬具位；工具窗形态放栏顶） */}
      <div className="flex h-9 flex-none items-center px-2">
        <button
          type="button"
          onClick={toggle}
          className="flex h-6 w-6 items-center justify-center rounded-md text-foreground-subtle hover:bg-hover hover:text-foreground"
          aria-label={t('shell.toggleSidebar')}
          title={t('shell.toggleSidebar')}
        >
          <PanelLeftIcon className="size-4" />
        </button>
      </div>

      {/* 顶部动作区（官方四行：flex flex-col gap-1 px-2 py-2） */}
      <div className="flex flex-none flex-col gap-1 px-2 py-1">
        <button
          type="button"
          onClick={onNewSession}
          disabled={newSessionDisabled}
          title={newSessionDisabled ? t('shell.newSessionDisabled') : t('shell.newTask')}
          className={`${actionRow} disabled:pointer-events-none disabled:opacity-50`}
        >
          <MessageCirclePlusIcon className="size-4 shrink-0" />
          <span className="truncate">{t('shell.newTask')}</span>
        </button>
        <button
          type="button"
          onClick={toggleSearch}
          className={`${actionRow} ${searchOpen ? 'bg-selected text-foreground' : ''}`}
          aria-expanded={searchOpen}
        >
          <SearchIcon className="size-4 shrink-0" />
          <span className="truncate">{t('shell.search')}</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenSettingsSection('offpeak')}
          className={actionRow}
        >
          <CalendarClockIcon className="size-4 shrink-0" />
          <span className="truncate">{t('shell.automations')}</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenSettingsSection('market')}
          className={actionRow}
        >
          <BlocksIcon className="size-4 shrink-0" />
          <span className="truncate">{t('shell.pluginsMarket')}</span>
        </button>
        {/* 过滤输入（搜索行展开；官方对应命令中心，插件侧等价为任务过滤） */}
        {searchOpen && (
          <div className="flex h-7 items-center gap-1.5 rounded-lg border border-input-border bg-input px-2 focus-within:border-input-border-focused">
            <SearchIcon className="size-3.5 flex-none text-foreground-subtlest" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && !search.trim()) setSearchOpen(false)
              }}
              placeholder={t('shell.searchPlaceholder')}
              className="w-full min-w-0 bg-transparent text-ui-caption text-foreground outline-none placeholder:text-foreground-subtlest"
              spellCheck={false}
            />
          </div>
        )}
      </div>

      {/* 任务区工具条（官方：胶囊视图切换 + 右侧 Plus/Archive） */}
      <div className="flex h-9 flex-none items-center gap-1 pl-2.5 pr-3">
        <div className="flex h-7 w-fit items-center overflow-hidden rounded-full bg-surface p-0.5">
          <button
            type="button"
            onClick={() => org.setView('grouped')}
            className={`flex h-6 items-center gap-1 rounded-full py-0 pl-1.5 pr-2 text-ui-sm font-medium transition-colors ${
              org.view === 'grouped'
                ? 'bg-background text-foreground'
                : 'text-foreground-subtle hover:text-foreground'
            }`}
            aria-label={t('shell.viewGrouped')}
            title={t('shell.viewGrouped')}
          >
            <HashIcon className="size-3" />
            {t('shell.viewGrouped')}
          </button>
          <button
            type="button"
            onClick={() => org.setView('timeline')}
            className={`flex h-6 items-center gap-1 rounded-full py-0 pl-1.5 pr-2 text-ui-sm font-medium transition-colors ${
              org.view === 'timeline'
                ? 'bg-background text-foreground'
                : 'text-foreground-subtle hover:text-foreground'
            }`}
            aria-label={t('shell.viewTimeline')}
            title={t('shell.viewTimeline')}
          >
            <HistoryIcon className="size-3" />
            {t('shell.viewTimeline')}
          </button>
        </div>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => setGroupEditor({ mode: 'create' })}
          className="flex size-7 items-center justify-center rounded-md text-foreground-subtle transition-colors hover:bg-hover hover:text-foreground"
          aria-label={t('shell.newGroup')}
          title={t('shell.newGroup')}
        >
          <PlusIcon className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setArchiveOpen((v) => !v)}
          className={`flex size-7 items-center justify-center rounded-md text-foreground-subtle transition-colors hover:bg-hover hover:text-foreground ${
            archiveOpen ? 'bg-selected text-foreground' : ''
          }`}
          aria-label={t('shell.archivedHeader')}
          title={t('shell.archivedHeader')}
          aria-expanded={archiveOpen}
        >
          <TrashIcon className="size-3.5" />
        </button>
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

      {/* 归档分区（工具条 Archive 图标开关；展开懒加载） */}
      {archiveOpen && (
        <div className="flex-none border-t border-border">
          <ul className="max-h-56 overflow-y-auto px-2 py-1">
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
                    <TrashIcon className="size-3.5" />
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}

      {/* footer（官方 WorkspaceSidebarFooter：账号钮 + 齿轮） */}
      <div className="flex flex-none items-center gap-2 border-t border-border px-4 pt-2 pb-3">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex h-8 min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-tl-2xl rounded-bl-2xl text-left transition-colors hover:bg-surface-hover"
          title={t('shell.settings')}
        >
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-background text-foreground-subtle">
            <UserIcon className="size-4" />
          </span>
          <span className="truncate text-ui-base font-semibold text-foreground">{t('shell.settings')}</span>
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex size-8 shrink-0 items-center justify-center rounded-lg text-foreground-subtle transition-colors hover:bg-surface-hover hover:text-foreground"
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

      {/* 归档删除确认（软删；danger modal 语义） */}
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
