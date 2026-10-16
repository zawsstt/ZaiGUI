/**
 * WorkflowRunCard — 消息流内嵌的 DWF 工作流运行卡片
 * （2.2.10：按官方 ZCode 客户端 WorkflowRunDigest/WorkflowTimeline/WorkflowAgentPill
 *  源码逐结构移植——卡壳/表头/站台行/药丸/产物条的形状与类名与官方一致）
 *
 * 官方结构（ZCode/packages/ui/src/components/workflow-timeline/）：
 * - 卡壳：wf-motion wf-arrive + rounded-xl border-border/70 bg-card/70 px-3.5 pb-2 pt-1.5
 * - 表头 WorkflowCardHeader：lucide Workflow 图标 + 种类词（live 时 animated-gradient-text
 *   扫光）+ 名字（foreground-subtle）+ 右侧细节串（tabular-nums foreground-subtlest）+
 *   停止（SquareIcon）/ 详情（Maximize2Icon）ghost 图标钮
 * - 站台行 WorkflowStationRow：站宽 168 / 站距 24；灯 size-2.5 mx-3（running=bg-warning
 *   心跳 wf-lamp-running / done=bg-success / failed=bg-destructive ring / pending=空环），
 *   站头 text-ui-caption font-medium，分数 font-mono tabular-nums；站间轨
 *   wf-ink border-t border-foreground-subtlest（ml10 mr-6）
 * - 药丸 WorkflowAgentPill：h-8 rounded-full bg-surface pl-2 pr-2.5 gap-2；头像=瓦片脸
 *   （20 格圆角方块 rx7 + 双胶囊眼，九色环按序取色）；名字截断；尾槽 14px 放状态标记
 *   （running=LoaderCircle 转圈 / done=CircleCheck / failed=CircleX），wf-mark 弹入
 * - 产物条 WorkflowArtifactStrip：一行产物药丸
 *
 * 数据源：store.dwfRuns（toolCallId 关联）+ dwfRunEvents 事件桶；运行中 3s 轮询增量。
 */

import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import {
  CircleCheckIcon,
  CircleXIcon,
  LoaderCircleIcon,
  Maximize2Icon,
  SquareIcon,
  Workflow,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import type { DwfRunEvent } from '@/types/messages'
import '../styles/workflow-run-card.less'

/* ============ 官方几何常量（timeline-geometry.ts 同值） ============ */
const STATION_WIDTH = 168
const STATION_GAP = 24
const STATION_PITCH = STATION_WIDTH + STATION_GAP
const RAIL_ROW = 24
const PILL_HEIGHT = 32
const PILL_GAP = 6

/* ============ 官方九色环（WorkflowAgentFace.FACE_COLORS 同值） ============ */
const FACE_COLORS = [
  '#54B9A6',
  '#F19D38',
  '#6464EF',
  '#885CF5',
  '#3C82F6',
  '#ED712E',
  '#EB4699',
  '#5BC67A',
  '#EA4045',
] as const

/** 名字散列选色（31 进制取模；官方 avatarColor 同法） */
function avatarColor(name: string, index?: number): string {
  if (index !== undefined && index >= 0) {
    return FACE_COLORS[((index % FACE_COLORS.length) + FACE_COLORS.length) % FACE_COLORS.length]
  }
  let hash = 0
  for (const ch of name) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) % 360
  return FACE_COLORS[hash % FACE_COLORS.length]
}

/** 瓦片脸（官方 WorkflowAgentFace 的静态版）：圆角方块机身 + 双胶囊眼 */
function AgentFace({ color, className }: { color: string; className?: string }) {
  return (
    <svg aria-hidden className={`wf-face overflow-visible ${className ?? ''}`} viewBox="0 0 20 20">
      <rect fill={color} height={20} rx={7} width={20} />
      {[7, 13].map((x) => (
        <rect key={x} fill="#ffffff" x={x} y={6} width={4} height={6} rx={2} />
      ))}
    </svg>
  )
}

/* ============ 状态词汇（官方 STATUS_DOT 同值） ============ */
type StepStatus = 'pending' | 'running' | 'done' | 'failed'

function lampClass(status: StepStatus): string {
  switch (status) {
    case 'done':
      return 'bg-success'
    case 'failed':
      return 'bg-destructive ring-2 ring-destructive/30'
    case 'running':
      return 'animate-pulse bg-warning motion-reduce:animate-none'
    default:
      return 'border-[1.5px] border-foreground-subtlest bg-transparent'
  }
}

/* ============ 事件折叠（journal RunEvent 词汇，见 dynamic-workflow types.d.ts） ============ */

interface ActorView {
  key: string
  name: string
  status: StepStatus
  /** 九色环取色序号：actor 出生序 */
  index: number
}

interface StationView {
  name: string
  status: StepStatus
  /** 本站已终态 / 已观察到 的子代理数（官方 fraction） */
  fraction?: { settled: number; observed: number }
}

interface RunView {
  title: string
  status: string
  stations: StationView[]
  /** 每站的药丸列（按站名归组） */
  actorsByStation: Map<string, ActorView[]>
  artifacts: string[]
  activeActors: number
  seenActors: number
  donePhases: number
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v !== '' ? v : undefined
}

function actorKeyOf(ref: unknown): string | null {
  if (!ref || typeof ref !== 'object') return null
  const r = ref as { siteId?: unknown; ordinal?: unknown }
  if (typeof r.siteId !== 'string') return null
  return `${r.siteId}@${String(r.ordinal)}`
}

function foldEvents(
  events: DwfRunEvent[] | undefined,
  fallbackTitle: string,
  runStatus: string | undefined,
): RunView {
  const stationNames: string[] = []
  const stationSeen = new Set<string>()
  let currentPhase: string | undefined
  const actorOrder: string[] = []
  const actorNames = new Map<string, string>()
  const actorStation = new Map<string, string>()
  const actorNode = new Map<string, string[]>() // actorKey → 名下 instanceKey 列表
  const nodeActor = new Map<string, string>() // instanceKey → actorKey
  const nodeSettled = new Map<string, StepStatus>() // instanceKey → outcome
  const artifacts: string[] = []

  for (const ev of events ?? []) {
    const p = (ev.payload ?? {}) as Record<string, unknown>
    switch (ev.type) {
      case 'run-launched': {
        if (Array.isArray(p.phaseNames)) {
          for (const n of p.phaseNames) {
            if (typeof n === 'string' && n && !stationNames.includes(n)) stationNames.push(n)
          }
        }
        break
      }
      case 'phase-entered': {
        const name = str(p.name)
        if (name) {
          currentPhase = name
          if (!stationSeen.has(name)) {
            stationSeen.add(name)
            if (!stationNames.includes(name)) stationNames.push(name)
          }
        }
        break
      }
      case 'actor-created': {
        const key = actorKeyOf(p.actor)
        if (key) {
          if (!actorOrder.includes(key)) actorOrder.push(key)
          actorNames.set(key, str(p.name) ?? key)
          const phase = str(p.phaseName)
          if (phase) actorStation.set(key, phase)
          if (!actorNode.has(key)) actorNode.set(key, [])
        }
        break
      }
      case 'node-queued': {
        const ik = actorKeyOf(p.instance)
        const ak = actorKeyOf(p.actor)
        if (ik && ak) {
          nodeActor.set(ik, ak)
          const list = actorNode.get(ak) ?? []
          if (!list.includes(ik)) list.push(ik)
          actorNode.set(ak, list)
        }
        break
      }
      case 'node-settled': {
        const ik = actorKeyOf(p.instance)
        if (!ik) break
        const outcome = str(p.outcome)
        nodeSettled.set(ik, outcome === 'failed' ? 'failed' : outcome === 'cancelled' ? 'done' : 'done')
        break
      }
      case 'report': {
        const item = p.item
        if (typeof item === 'string' && item) artifacts.push(item.slice(0, 120))
        else if (item && typeof item === 'object') {
          const o = item as Record<string, unknown>
          const s = str(o.summary) ?? str(o.conclusion) ?? str(o.area)
          if (s) artifacts.push(s.slice(0, 120))
        }
        break
      }
      case 'artifact-published': {
        const a = p.artifact
        if (a && typeof a === 'object') {
          const t = str((a as Record<string, unknown>).title)
          if (t) artifacts.push(t)
        }
        break
      }
      default:
        break
    }
  }

  // actor → 站（取出生时最近的 phase-entered 阶段名；phaseName 缺席时挂最后已知站）
  const actorsByStation = new Map<string, ActorView[]>()
  actorOrder.forEach((key, i) => {
    const station = actorStation.get(key) ?? currentPhase ?? stationNames[0] ?? ''
    const nodes = actorNode.get(key) ?? []
    let status: StepStatus = 'pending'
    if (nodes.length > 0) {
      const settledOutcomes = nodes.map((ik) => nodeSettled.get(ik))
      if (settledOutcomes.every((o) => o !== undefined)) {
        status = settledOutcomes.some((o) => o === 'failed') ? 'failed' : 'done'
      } else {
        status = 'running'
      }
    } else if (runStatus && runStatus !== 'running' && runStatus !== 'pending') {
      // run 已终态而 actor 无节点：视为已跳过
      status = 'done'
    }
    const list = actorsByStation.get(station) ?? []
    list.push({ key, name: actorNames.get(key) ?? key, status, index: i })
    actorsByStation.set(station, list)
  })

  // 站状态：最后一次 phase-entered = 当前站（running）；它之前的站依据 actor 终态推 done
  const curIdx = currentPhase ? Math.max(0, stationNames.indexOf(currentPhase)) : stationNames.length - 1
  const runLive = !runStatus || runStatus === 'running' || runStatus === 'pending'
  const stations: StationView[] = stationNames.map((name, i) => {
    const actors = actorsByStation.get(name) ?? []
    const settled = actors.filter((a) => a.status === 'done' || a.status === 'failed').length
    const status: StepStatus =
      i < curIdx || (!runLive && i <= curIdx)
        ? actors.some((a) => a.status === 'failed')
          ? 'failed'
          : 'done'
        : i === curIdx
          ? runLive
            ? 'running'
            : 'done'
          : 'pending'
    return {
      name,
      status,
      ...(actors.length > 0 ? { fraction: { settled, observed: actors.length } } : {}),
    }
  })

  const allActors = [...actorsByStation.values()].flat()
  return {
    title: fallbackTitle,
    status: runStatus ?? 'running',
    stations,
    actorsByStation,
    artifacts,
    activeActors: allActors.filter((a) => a.status === 'running').length,
    seenActors: allActors.length,
    donePhases: stations.filter((s) => s.status === 'done').length,
  }
}

/* ============ 药丸（官方 WorkflowAgentPill 结构精简） ============ */

function AgentPill({ actor }: { actor: ActorView }) {
  const color = avatarColor(actor.name, actor.index)
  const style = { '--wf-avatar': color } as CSSProperties
  return (
    <span
      className="wf-pill wf-agent-pill wf-arrive flex h-8 min-w-0 items-center gap-2 rounded-full bg-surface pl-2 pr-2.5 text-ui-sm"
      data-agent-status={actor.status}
      style={style}
      title={actor.name}
    >
      <AgentFace color={color} className="size-4 shrink-0" />
      <span
        className={`wf-pill-name min-w-0 flex-1 truncate ${
          actor.status === 'pending' ? 'text-foreground-subtle' : 'text-foreground'
        }`}
      >
        {actor.name}
      </span>
      {actor.status !== 'pending' && (
        <span
          className={`wf-mark flex size-3.5 shrink-0 items-center justify-center ${
            actor.status === 'failed' ? 'text-destructive' : 'text-foreground-subtle'
          }`}
          key={actor.status}
          aria-hidden="true"
        >
          {actor.status === 'running' ? (
            <LoaderCircleIcon className="size-3.5 animate-spin motion-reduce:animate-none" />
          ) : actor.status === 'done' ? (
            <CircleCheckIcon className="size-3.5" />
          ) : (
            <CircleXIcon className="size-3.5" />
          )}
        </span>
      )}
    </span>
  )
}

/* ============ 主组件 ============ */

interface Props {
  /** CreateWorkflow 工具调用的 callID（关联 dwfRuns[].toolCallId） */
  callId: string
  /** 工具输入里解析出的工作流名（run 事件迟到时的标题兜底） */
  inputName?: string
}

export function WorkflowRunCard({ callId, inputName }: Props) {
  const { t } = useTranslation()
  const dwfRuns = useStore((s) => s.dwfRuns)
  const eventBucket = useStore((s) => s.dwfRunEvents)
  const loadDwfRuns = useStore((s) => s.loadDwfRuns)
  const loadDwfRunEvents = useStore((s) => s.loadDwfRunEvents)
  const [expanded, setExpanded] = useState(true)

  const run = useMemo(
    () => dwfRuns?.find((r) => r.toolCallId === callId) ?? null,
    [dwfRuns, callId],
  )
  const runId = run?.runId
  const events = runId ? eventBucket[runId]?.events : undefined

  useEffect(() => {
    loadDwfRuns(true)
  }, [loadDwfRuns])
  useEffect(() => {
    if (runId) loadDwfRunEvents(runId)
  }, [runId, loadDwfRunEvents])
  useEffect(() => {
    if (!run || (run.status !== 'running' && run.status !== 'pending')) return
    const iv = setInterval(() => {
      loadDwfRuns(true)
      if (runId) loadDwfRunEvents(runId)
    }, 3000)
    return () => clearInterval(iv)
  }, [run?.status, runId, loadDwfRuns, loadDwfRunEvents])

  const view = useMemo(
    () => foldEvents(events, run?.label ?? inputName ?? t('chat.workflow.untitled'), run?.status),
    [events, run?.label, run?.status, inputName, t],
  )

  const live = run?.status === 'running' || run?.status === 'pending' || !run
  const kind = live
    ? t('chat.workflow.running')
    : run?.status === 'completed'
      ? t('chat.workflow.completed')
      : t('chat.workflow.stopped')

  // 官方细节串：工作态「N 个子代理工作中 · d/K 步 · P 个产物」；终态「N 个子代理 · …」
  const detailParts: string[] = []
  if (live) {
    if (view.activeActors > 0) detailParts.push(t('chat.workflow.actorsWorking', { n: view.activeActors }))
  } else {
    detailParts.push(t('chat.workflow.actors', { n: view.seenActors }))
  }
  if (view.stations.length > 0) {
    detailParts.push(
      t('chat.workflow.stepsFmt', { done: view.donePhases, total: view.stations.length }),
    )
  }
  if (view.artifacts.length > 0) {
    detailParts.push(t('chat.workflow.artifacts', { n: view.artifacts.length }))
  }
  const detail = detailParts.join(' · ')

  // 站台行与药丸列的画布尺寸（官方 timelineWidth/height 同式）
  const n = view.stations.length
  const width = n === 0 ? 0 : (n - 1) * STATION_PITCH + STATION_WIDTH
  // 折叠态只收药丸列、保留站台行作为进度概览（官方 digest 折叠语义）
  const maxPills = expanded
    ? Math.max(0, ...view.stations.map((s) => (view.actorsByStation.get(s.name) ?? []).length))
    : 0
  const pillsTop = RAIL_ROW + 8
  const pillsHeight = maxPills === 0 ? 0 : maxPills * PILL_HEIGHT + (maxPills - 1) * PILL_GAP
  const height = pillsTop + pillsHeight + 8
  const hasRail = n > 0

  const onToggle = () => setExpanded((v) => !v)

  return (
    <section
      aria-label={kind}
      className="wf-motion wf-arrive flex w-full min-w-0 flex-col gap-1 rounded-xl border border-border/70 bg-card/70 px-3.5 pb-2 pt-1.5"
      data-workflow-run-id={runId ?? undefined}
      data-workflow-run-status={run?.status ?? 'absent'}
    >
      {/* ===== 表头（官方 WorkflowCardHeader） ===== */}
      <div
        className="flex min-w-0 cursor-pointer items-center gap-2 text-ui-base"
        onClick={(e) => {
          // 官方：点空白区切换折叠；子控件各自执行（hitsControl 语义）
          if ((e.target as Element).closest('button') === null) onToggle()
        }}
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            if ((e.target as Element).closest('button') === null) {
              e.preventDefault()
              onToggle()
            }
          }
        }}
      >
        <Workflow className="size-4 shrink-0 text-foreground-subtle" />
        <span className="shrink-0 whitespace-nowrap font-medium">
          <span className="wf-swap" key={kind}>
            <span className={live ? 'animated-gradient-text' : 'text-foreground'}>{kind}</span>
          </span>
        </span>
        <span
          className="min-w-0 flex-1 truncate text-foreground-subtle"
          title={view.title}
        >
          {view.title}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {detail.length > 0 && (
            <span className="hidden text-ui-base tabular-nums text-foreground-subtlest sm:inline">
              {detail}
            </span>
          )}
          {live && (
            <button
              className="wf-icon-btn flex size-6 items-center justify-center rounded-md text-foreground-subtle transition-colors hover:bg-hover hover:text-foreground"
              title={t('chat.workflow.stop')}
              aria-label={t('chat.workflow.stop')}
              type="button"
              onClick={(e) => e.stopPropagation()}
            >
              <SquareIcon className="size-3.5 fill-current" />
            </button>
          )}
          <button
            className="wf-icon-btn flex size-6 items-center justify-center rounded-md text-foreground-subtle transition-colors hover:bg-hover hover:text-foreground"
            title={t('chat.workflow.toggle')}
            aria-label={t('chat.workflow.toggle')}
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onToggle()
            }}
          >
            <Maximize2Icon className="size-3.5" />
          </button>
        </span>
      </div>

      {/* ===== 站台行 + 药丸列（官方 WorkflowTimeline 无带分支，横滚） ===== */}
      {hasRail && (
        <div className="wf-scroller w-full min-w-0 overflow-x-auto overflow-y-hidden">
          <div className="relative" style={{ width, height }}>
            {/* 站台行：灯 + 站头 + 站间轨 */}
            <div className="absolute left-0 flex w-full" style={{ height: RAIL_ROW, top: 0 }}>
              {view.stations.map((s, i) => (
                <div
                  className="wf-station flex h-6 min-w-0 items-center"
                  data-station-status={s.status}
                  key={`${s.name}-${i}`}
                  style={{ width: i < n - 1 ? STATION_PITCH : STATION_WIDTH }}
                >
                  <span
                    aria-hidden="true"
                    className={`wf-lamp size-2.5 shrink-0 rounded-full mx-3 ${lampClass(s.status)} ${
                      s.status === 'running' ? 'wf-lamp-running motion-reduce:animate-none' : ''
                    }`}
                    data-lamp={s.status}
                  />
                  <span
                    className="flex h-6 min-w-0 shrink items-center gap-2 rounded-md text-left"
                    title={s.name}
                  >
                    <span
                      className={`truncate text-ui-caption font-medium ${
                        s.status === 'pending' ? 'text-foreground-subtle' : 'text-foreground'
                      }`}
                    >
                      {s.name}
                    </span>
                    {s.fraction && (
                      <span className="flex shrink-0 items-center gap-1.5 font-mono text-ui-xs tabular-nums text-foreground-subtlest">
                        <span className="text-ui-sm">
                          {s.fraction.settled}/{s.fraction.observed}
                        </span>
                      </span>
                    )}
                  </span>
                  {i < n - 1 && (
                    <span
                      aria-hidden="true"
                      className="wf-ink relative h-0 min-w-3 flex-1 rounded-full border-t border-foreground-subtlest"
                      style={{ marginLeft: 10, marginRight: -6 }}
                    />
                  )}
                </div>
              ))}
            </div>

            {/* 药丸列：每站一列，列宽=站宽，挂站下方（折叠态收起） */}
            {expanded && view.stations.map((s, i) => {
              const actors = view.actorsByStation.get(s.name) ?? []
              if (actors.length === 0) return null
              return (
                <div
                  className="absolute flex flex-col"
                  key={`pills-${s.name}-${i}`}
                  style={{ gap: PILL_GAP, left: i * STATION_PITCH, top: pillsTop, width: STATION_WIDTH }}
                >
                  {actors.map((a) => (
                    <AgentPill actor={a} key={a.key} />
                  ))}
                  {/* 超过 5 枚的「还有 n 个」行（官方名册折叠）：这里只在展开态提示 */}
                  {actors.length > 5 && (
                    <span className="px-2 text-ui-xs text-foreground-subtlest">
                      {t('chat.workflow.more', { n: actors.length - 5 })}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ===== 产物条（官方 WorkflowArtifactStrip） ===== */}
      {view.artifacts.length > 0 && (
        <span className="wf-motion flex min-w-0 shrink flex-wrap items-center gap-1.5 pb-0.5 pt-0.5">
          {view.artifacts.slice(0, 3).map((a, i) => (
            <span
              className="wf-pill flex h-8 max-w-64 min-w-0 items-center gap-2 rounded-full bg-surface pl-2 pr-2.5 text-ui-sm"
              key={`${a}-${i}`}
              title={a}
            >
              <span className="wf-pill-avatar flex size-4 shrink-0 items-center justify-center rounded-[5px] bg-foreground-subtlest/25">
                <span className="codicon codicon-checklist text-[10px] text-foreground-subtle" />
              </span>
              <span className="wf-pill-name min-w-0 truncate text-foreground">{a}</span>
            </span>
          ))}
          {view.artifacts.length > 3 && (
            <span className="shrink-0 px-0.5 font-mono text-ui-xs tabular-nums text-foreground-subtlest">
              +{view.artifacts.length - 3}
            </span>
          )}
        </span>
      )}
    </section>
  )
}
