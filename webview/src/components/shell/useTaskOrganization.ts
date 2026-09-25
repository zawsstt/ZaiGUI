/**
 * useTaskOrganization — 侧栏任务组织状态（M3：分组 7 色 + 置顶 + 视图）
 *
 * 官方侧栏任务三视图（分组/工作区/时间线）中，插件为单工作区形态：
 * - 分组视图：具名分组（7 色枚举）+ 未分组兜底区，分组可折叠；置顶区永远在最上
 * - 时间线视图：按 updatedAt 归桶（今天 / 最近 7 天 / 更早）
 * - 组织元数据全在插件侧 kv（listSessions 无此字段；官方是 task 元数据的扩展位）
 *
 * 数据面刻意做成纯函数 + hook 两层：分组/归桶计算可单测，hook 只管 kv 读写。
 */

import { useCallback, useEffect, useState } from 'react'
import { getPersisted, setPersisted } from '@/utils/persist'
import type { SessionInfo } from '@/types/messages'

export type TaskGroupColor = 'gray' | 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple'

/** 官方 7 色枚举（灰红橙黄绿蓝紫）；取 Tailwind 400 系保证双主题下均可见 */
export const TASK_GROUP_COLORS: Record<TaskGroupColor, string> = {
  gray: '#9ca3af',
  red: '#f87171',
  orange: '#fb923c',
  yellow: '#facc15',
  green: '#4ade80',
  blue: '#60a5fa',
  purple: '#a78bfa',
}

export interface TaskGroup {
  id: string
  name: string
  color: TaskGroupColor
}

export type TaskView = 'grouped' | 'timeline'

const GROUPS_KV = 'pluginShell.taskGroups'
const ASSIGN_KV = 'pluginShell.taskGroupAssign'
const PINNED_KV = 'pluginShell.pinnedTasks'
const VIEW_KV = 'pluginShell.taskView'

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = getPersisted(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function genId(): string {
  return `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
}

export interface TaskOrganization {
  view: TaskView
  setView: (v: TaskView) => void
  groups: TaskGroup[]
  assign: Record<string, string>
  pinned: string[]
  /** 分组折叠态（groupId → 折叠） */
  collapsed: Record<string, boolean>
  toggleGroupCollapsed: (id: string) => void
  createGroup: (name: string, color: TaskGroupColor) => TaskGroup
  renameGroup: (id: string, name: string) => void
  deleteGroup: (id: string) => void
  assignToGroup: (sessionId: string, groupId: string | null) => void
  togglePinned: (sessionId: string) => void
}

export function useTaskOrganization(): TaskOrganization {
  const [view, setViewState] = useState<TaskView>(() =>
    readJson<TaskView>(VIEW_KV, 'grouped'),
  )
  const [groups, setGroups] = useState<TaskGroup[]>(() => readJson<TaskGroup[]>(GROUPS_KV, []))
  const [assign, setAssign] = useState<Record<string, string>>(() => readJson(ASSIGN_KV, {}))
  const [pinned, setPinned] = useState<string[]>(() => readJson<string[]>(PINNED_KV, []))
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  // kv 写穿（persist 在 JCEF 下走 IDE PropertiesComponent，dev/mock 走 localStorage）
  useEffect(() => setPersisted(VIEW_KV, JSON.stringify(view)), [view])
  useEffect(() => setPersisted(GROUPS_KV, JSON.stringify(groups)), [groups])
  useEffect(() => setPersisted(ASSIGN_KV, JSON.stringify(assign)), [assign])
  useEffect(() => setPersisted(PINNED_KV, JSON.stringify(pinned)), [pinned])

  const setView = useCallback((v: TaskView) => setViewState(v), [])

  const toggleGroupCollapsed = useCallback((id: string) => {
    setCollapsed((c) => ({ ...c, [id]: !c[id] }))
  }, [])

  const createGroup = useCallback((name: string, color: TaskGroupColor): TaskGroup => {
    const g: TaskGroup = { id: genId(), name: name.trim().slice(0, 24) || '分组', color }
    setGroups((gs) => [...gs, g])
    return g
  }, [])

  const renameGroup = useCallback((id: string, name: string) => {
    setGroups((gs) => gs.map((g) => (g.id === id ? { ...g, name: name.trim().slice(0, 24) || g.name } : g)))
  }, [])

  const deleteGroup = useCallback((id: string) => {
    setGroups((gs) => gs.filter((g) => g.id !== id))
    // 该组成员回落未分组
    setAssign((a) => {
      const next = { ...a }
      for (const k of Object.keys(next)) if (next[k] === id) delete next[k]
      return next
    })
  }, [])

  const assignToGroup = useCallback((sessionId: string, groupId: string | null) => {
    setAssign((a) => {
      const next = { ...a }
      if (groupId == null) delete next[sessionId]
      else next[sessionId] = groupId
      return next
    })
  }, [])

  const togglePinned = useCallback((sessionId: string) => {
    setPinned((p) => (p.includes(sessionId) ? p.filter((x) => x !== sessionId) : [...p, sessionId]))
  }, [])

  return {
    view,
    setView,
    groups,
    assign,
    pinned,
    collapsed,
    toggleGroupCollapsed,
    createGroup,
    renameGroup,
    deleteGroup,
    assignToGroup,
    togglePinned,
  }
}

/** 分组视图结构：置顶区 + 各具名分组 + 未分组（保持 sessions 原序） */
export interface GroupedTasks {
  pinned: SessionInfo[]
  groups: Array<{ group: TaskGroup; tasks: SessionInfo[] }>
  ungrouped: SessionInfo[]
}

export function buildGroupedTasks(sessions: SessionInfo[], org: TaskOrganization): GroupedTasks {
  const byId = new Map(sessions.map((s) => [s.sessionId, s]))
  const pinnedSet = new Set(org.pinned)
  const pinnedTasks = org.pinned.map((id) => byId.get(id)).filter((s): s is SessionInfo => !!s)
  const knownGroupIds = new Set(org.groups.map((g) => g.id))

  const groupTasks = new Map<string, SessionInfo[]>()
  const ungrouped: SessionInfo[] = []
  for (const s of sessions) {
    if (pinnedSet.has(s.sessionId)) continue
    const gid = org.assign[s.sessionId]
    // 指向已删除分组的成员回落未分组（kv 残留的自愈）
    if (gid && knownGroupIds.has(gid)) {
      if (!groupTasks.has(gid)) groupTasks.set(gid, [])
      groupTasks.get(gid)!.push(s)
    } else {
      ungrouped.push(s)
    }
  }

  return {
    pinned: pinnedTasks,
    // 空分组保留显示（官方行为：分组是容器，不因空而消失）
    groups: org.groups.map((group) => ({ group, tasks: groupTasks.get(group.id) ?? [] })),
    ungrouped,
  }
}

/** 时间线视图结构：今天 / 最近 7 天 / 更早 */
export interface TimelineBuckets {
  key: 'today' | 'week' | 'older'
  tasks: SessionInfo[]
}

export function buildTimelineBuckets(sessions: SessionInfo[]): TimelineBuckets[] {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const weekAgo = startOfToday - 6 * 86400_000
  const today: SessionInfo[] = []
  const week: SessionInfo[] = []
  const older: SessionInfo[] = []
  for (const s of sessions) {
    const ts = s.updatedAt ?? 0
    if (ts >= startOfToday) today.push(s)
    else if (ts >= weekAgo) week.push(s)
    else older.push(s)
  }
  return [
    { key: 'today', tasks: today },
    { key: 'week', tasks: week },
    { key: 'older', tasks: older },
  ]
}
