/**
 * 模型选择下拉（官方客户端结构对齐，style-spec-official §1.3/§1.4）
 *
 * - 触发器：用量环 ◎（SVG 圆环 stroke 2 / r 5.5）+ 当前模型名 + chevron-down。
 *   环色按 store quota 剩余百分比映射：>50 绿 / 20-50 橙 / <20 红；无 quota 数据为灰。
 *   （quota 来自 bigmodel monitor 接口，第三方渠道无数据 → 恒灰，符合"无则灰"语义）
 * - 下拉结构：
 *     标题行「选择模型」+ 当前渠道徽章（个人/团队套餐 PlanBadge）
 *     当前渠道模型平铺（激活项左侧 ✓，名称后跟 meta 徽章：视觉 / 上下文窗口，无则不显示）
 *     其它渠道为子菜单行（渠道名 + 右箭头 >，hover 临时展开 / 点击固定展开）
 *     底部 sticky 入口：刷新模型 + 管理模型（跳设置页 models tab，复用现有路由）
 * - 数据全部来自现有 store（models/quota），缺字段宽容降级（无 plan 不显徽章、
 *   无 contextWindow 不显窗口徽章、无法定位当前渠道时全部按子菜单展示），不造假数据
 * - 外部点击 / Escape 关闭；悬停信息卡（模型三行详情）保留
 *
 * 数据来源：~/.zcode/v2/config.json 的 provider 注册表（setModel 只能切已注册 provider）
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import { fmtTokens } from '@/utils/format'
import type { ModelOption, QuotaData } from '@/types/messages'
import { ModelIcon } from './ModelIcon'
import { PlanBadge, VisionBadge } from './PlanBadge'
import '../styles/input-box.less'

/** 无 quota 数据时的灰色（官方客户端"无数据"档）*/
const RING_COLOR_NO_DATA = '#6b6b68'

/**
 * 模型 meta 可能携带的每分钟对话数（官方截图模型项次级描述行「每分钟对话数: 40」）。
 * 协议 ModelOption、config.json/provider_config.json、zcode-builtin.json 目录目前均未
 * 下发该字段（2026-09-24 核查：官方 packages/ui ModelConfigSelect 渲染项亦无描述行，
 * 无 rateLimit/rpm 字段名可映射）——故缺省时整行不渲染，不造假数据；后端将来下发
 * rpm / rateLimitPerMinute 任一字段即自动点亮。
 */
interface ModelOptionWithRpm extends ModelOption {
  rpm?: number
  rateLimitPerMinute?: number
}

/** 取模型每分钟对话数（rpm / rateLimitPerMinute 先到先得，非正有限数视为无数据）*/
function modelRpm(m: ModelOption): number | null {
  const v = (m as ModelOptionWithRpm).rpm ?? (m as ModelOptionWithRpm).rateLimitPerMinute
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null
}

/**
 * 用量环颜色（官方语义，style-spec-official §1.3）：按剩余百分比三档取色。
 * quota.limits 可能多档（5 小时/每周/MCP），取最小剩余（最紧的一档）代表整体额度。
 */
export function quotaRingColor(quota: QuotaData | null | undefined): string {
  const remainPcts = (quota?.limits ?? [])
    .map((l) => l.percentage)
    .filter((p): p is number => typeof p === 'number' && Number.isFinite(p))
  if (remainPcts.length === 0) return RING_COLOR_NO_DATA
  const remain = Math.min(...remainPcts)
  if (remain > 50) return '#45b881'
  if (remain >= 20) return '#ec8b33'
  return '#e5695e'
}

interface Props {
  /** 当前会话模型（null 时回退到消息 footer 的 modelID）*/
  currentModel: { modelId: string; providerId: string } | null
  onSelect: (modelId: string, providerId: string) => void
  /** 无会话时禁用 */
  disabled?: boolean
  /** 跳设置页「模型」管理（App 层切视图 + 定位 tab，同 AgentSelect 管理入口）*/
  onManageModels?: () => void
}

export function ModelSelect({ currentModel, onSelect, disabled = false, onManageModels }: Props) {
  const { t } = useTranslation()
  const models = useStore((s) => s.models)
  const messages = useStore((s) => s.messages)
  const refreshModels = useStore((s) => s.refreshModels)
  const modelsRefreshing = useStore((s) => s.modelsRefreshing)
  const quota = useStore((s) => s.quota)
  const [open, setOpen] = useState(false)
  /** 点击固定展开的子菜单渠道（再点同一行收起）；hoverChannel 优先级更高 */
  const [pinnedChannel, setPinnedChannel] = useState<string | null>(null)
  const [hoverChannel, setHoverChannel] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  // 展示名：currentModel 优先，回退消息推断的 modelID，再回退「模型」
  const displayName = useMemo(() => {
    if (currentModel) return currentModel.modelId
    // 从消息流推断：最后一条 assistant 消息的 modelID
    for (let i = messages.length - 1; i >= 0; i--) {
      const modelID = messages[i].info.modelID
      if (modelID) return modelID
    }
    return null
  }, [currentModel, messages])

  // 按 provider 分组（保持 config.json 顺序）
  const groups = useMemo(() => {
    const map = new Map<string, ModelOption[]>()
    for (const m of models) {
      const list = map.get(m.providerId) ?? []
      list.push(m)
      map.set(m.providerId, list)
    }
    return [...map.entries()]
  }, [models])

  // 当前渠道：currentModel → 消息推断模型的 provider → 唯一渠道兜底（无会话也能平铺）。
  // 都确定不了（多渠道且未选模型）则全部按子菜单展示，不猜。
  const currentChannelId = useMemo(() => {
    if (currentModel?.providerId) return currentModel.providerId
    if (displayName) {
      const hit = models.find((m) => m.modelId === displayName)
      if (hit) return hit.providerId
    }
    return groups.length === 1 ? groups[0][0] : undefined
  }, [currentModel, displayName, models, groups])

  const currentChannelGroup = useMemo(
    () => groups.find(([pid]) => pid === currentChannelId),
    [groups, currentChannelId],
  )
  const otherGroups = useMemo(
    () => groups.filter(([pid]) => pid !== currentChannelId),
    [groups, currentChannelId],
  )
  const expandedChannel = hoverChannel ?? pinnedChannel

  // 下拉关闭时复位子菜单展开态（下次打开从收起开始）
  useEffect(() => {
    if (!open) {
      setPinnedChannel(null)
      setHoverChannel(null)
    }
  }, [open])

  // 外部点击关闭
  useEffect(() => {
    if (!open) return
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const handleSelect = (modelId: string, providerId: string) => {
    onSelect(modelId, providerId)
    setOpen(false)
  }

  const isCurrent = (m: ModelOption) =>
    currentModel?.modelId === m.modelId && currentModel?.providerId === m.providerId

  // 是否有确定的模型（currentModel 或消息推断的 modelID）
  const hasModel = !!(currentModel || displayName)

  /** 下拉模型项（官方截图两行结构）：✓ → 模型图标 → 名称行（名称+徽章）→ 次级描述行
   * （如「每分钟对话数: 40」，rpm 数据缺失时整行省略）*/
  const renderModelItem = (m: ModelOption, nested = false) => {
    const rpm = modelRpm(m)
    return (
      <div
        key={`${m.providerId}/${m.modelId}`}
        className={`selector-dropdown-item ${isCurrent(m) ? 'is-selected' : ''} ${nested ? 'selector-dropdown-item--nested' : ''}`}
        onClick={() => handleSelect(m.modelId, m.providerId)}
      >
        {isCurrent(m) && (
          <span className="codicon codicon-check selector-dropdown-item-check selector-dropdown-item-check--lead" />
        )}
        <ModelIcon modelId={m.modelId} providerId={m.providerId} size={16} />
        <div className="selector-dropdown-item-text">
          <div className="selector-dropdown-item-main">
            <span className="selector-dropdown-item-name">{m.modelName}</span>
            {m.supportsImages && <VisionBadge />}
            {typeof m.contextWindow === 'number' && m.contextWindow > 0 && (
              <span className="selector-dropdown-item-ctx" title={t('models.contextTitle')}>
                {fmtTokens(m.contextWindow)}
              </span>
            )}
          </div>
          {rpm !== null && (
            <div className="selector-dropdown-item-desc">{t('input.model.rateLimit', { n: rpm })}</div>
          )}
        </div>
      </div>
    )
  }

  // 悬停信息卡：选中模型的三行详情（供应商/模型名/上下文窗口）。JCEF 不渲染原生
  // title 提示，走 createPortal + fixed（ContextRing 同款方案）；仅在选中且能匹配到
  // 模型条目时展示
  const [hovered, setHovered] = useState(false)
  const [tipPos, setTipPos] = useState<{ left: number; bottom: number } | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)

  const currentOption = currentModel
    ? models.find((m) => m.modelId === currentModel.modelId && m.providerId === currentModel.providerId)
    : displayName
      ? models.find((m) => m.modelId === displayName)
      : undefined

  // useMemo 稳定引用：数组字面量每次渲染都是新引用，作 layout effect 依赖会无限重渲染
  const tipLines = useMemo(() => {
    if (!currentOption) return []
    return [
      `${t('input.model.provider')}${currentOption.providerName}`,
      `${t('input.model.model')}${currentOption.modelName}`,
      currentOption.contextWindow
        ? `${t('input.model.contextWindow')}${fmtTokens(currentOption.contextWindow)} tokens`
        : null,
    ].filter((l): l is string => l !== null)
  }, [currentOption, t])

  // 渲染后量宽定位：左对齐按钮、越界右移；弹上方（按钮在底部栏），与下拉同时打开时隐藏
  useLayoutEffect(() => {
    if (!hovered || tipLines.length === 0 || open) {
      setTipPos(null)
      return
    }
    const b = btnRef.current?.getBoundingClientRect()
    const tip = tipRef.current
    if (!b || !tip) return
    const left = Math.max(8, Math.min(b.left, window.innerWidth - tip.offsetWidth - 8))
    const bottom = window.innerHeight - b.top + 6
    // 值未变不重设：setState 新对象同样触发重渲染
    setTipPos((prev) => (prev && prev.left === left && prev.bottom === bottom ? prev : { left, bottom }))
  }, [hovered, open, tipLines])

  return (
    <div className="selector-button-wrap" ref={rootRef}>
      <button
        className="selector-button"
        ref={btnRef}
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        onMouseEnter={() => {
          if (!open) setHovered(true)
        }}
        onMouseLeave={() => setHovered(false)}
      >
        {/* 用量环 ◎：quota 有数据按剩余%取色，无数据灰（官方客户端同位元素）*/}
        <svg className="model-quota-ring" width={13} height={13} viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="5.5" fill="none" stroke={quotaRingColor(quota)} strokeWidth="2" />
        </svg>
        <span
          className={`selector-button-text ${!hasModel ? 'selector-button-text--placeholder' : ''} ${
            hasModel && displayName && /[a-z]/.test(displayName) && !/[A-Z]/.test(displayName)
              ? 'selector-button-text--xheight'
              : ''
          }`}
        >
          {displayName ?? t('input.model.selectModel')}
        </span>
        <span className="codicon codicon-chevron-down selector-button-chevron" />
      </button>

      {/* 悬停信息卡（先隐形渲染量宽，useLayoutEffect 定位后才可见）*/}
      {hovered && tipLines.length > 0 &&
        createPortal(
          <div
            ref={tipRef}
            className="model-info-tip"
            style={
              tipPos
                ? { position: 'fixed', left: tipPos.left, bottom: tipPos.bottom }
                : { position: 'fixed', visibility: 'hidden', top: 0, left: 0 }
            }
          >
            {tipLines.map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </div>,
          document.body,
        )}

      {open && (
        <div className="selector-dropdown">
          {/* 标题行：「选择模型」+ 当前渠道徽章（个人/团队，无 plan 不显）*/}
          <div className="selector-dropdown-header">
            <span className="selector-dropdown-header-title">{t('input.model.title')}</span>
            {currentChannelGroup && <PlanBadge plan={currentChannelGroup[1][0]?.plan} />}
          </div>

          {groups.length === 0 && (
            /* 空态不可禁按钮/不渲染下拉：用户在 Zcode 客户端改完配置回来要能点
               刷新拉新（下拉是刷新入口，置灰会死锁——只能去设置页刷）*/
            <div className="selector-dropdown-empty">{t('models.emptyHint')}</div>
          )}

          {/* 当前渠道模型平铺（无当前渠道时整段省略，全部走子菜单）*/}
          {currentChannelGroup?.[1].map((m) => renderModelItem(m))}

          {/* 其它渠道：子菜单行（渠道名 + 右箭头，hover 临时展开 / 点击固定展开）。
              两个内置套餐渠道名相同，徽章（个人/团队）区分 */}
          {otherGroups.map(([providerId, items]) => {
            const expanded = expandedChannel === providerId
            return (
              <div
                key={providerId}
                className="selector-dropdown-submenu"
                onMouseEnter={() => setHoverChannel(providerId)}
                onMouseLeave={() => setHoverChannel(null)}
              >
                <div
                  className={`selector-dropdown-submenu-row ${expanded ? 'is-expanded' : ''}`}
                  onClick={() => setPinnedChannel((p) => (p === providerId ? null : providerId))}
                >
                  <span className="selector-dropdown-submenu-name">{items[0]?.providerName ?? providerId}</span>
                  <PlanBadge plan={items[0]?.plan} />
                  <span className="codicon codicon-chevron-right selector-dropdown-submenu-arrow" />
                </div>
                {expanded && items.map((m) => renderModelItem(m, true))}
              </div>
            )
          })}

          {/* 底部双入口（sticky 吸底，模型多时不滚出视口）：左=手动刷新（客户端改完
              配置无需切设置页即可拉新），右=管理模型（跳设置页模型管理，增删改自定义渠道） */}
          <div className="selector-dropdown-footer">
            <div
              className={`selector-dropdown-refresh ${modelsRefreshing ? 'is-refreshing' : ''}`}
              onClick={() => {
                if (!modelsRefreshing) refreshModels()
              }}
            >
              <span className="codicon codicon-refresh" />
              <span>{t('input.model.refresh')}</span>
            </div>
            {onManageModels && (
              <div
                className="selector-dropdown-manage"
                onClick={() => {
                  setOpen(false)
                  onManageModels()
                }}
              >
                <span className="codicon codicon-settings-gear" />
                <span>{t('input.model.manage')}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
