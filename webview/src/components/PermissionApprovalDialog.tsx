/**
 * 工具权限审批弹窗（「变更前询问」/default 模式）
 *
 * 服务端 interaction/requestPermission 反向请求：文件写入/命令执行前 app-server
 * 请求宿主批准（issue #2：旧版插件未实现该协议，请求被回 -32601 → AI 的操作
 * 全部被拒 → 反复重试后会话停止）。Java 端推 {op:"permissionRequest"}，
 * 本组件渲染选项，应答走 askUserResponse 通道（answer = optionId）。
 *
 * 选项由服务端生成（zcode.cjs t5()：allow_once / allow_project / deny），
 * 本组件只渲染 kind/name/description，不硬编码选项语义——服务端加选项自动生效。
 *
 * P1-W2B 应答增强（向后兼容的附加字段，Kotlin 透传给 permissionUpdates/
 * sessionPermissionUpdates/decision.reason）：允许类决策携带 scope 选择
 * （once=仅本次 / session=本会话记住，官方 always allow in session /
 * project=本项目记住）；拒绝类决策可选填 denyReason（plan/workflow 反馈通道）。
 *
 * P2 DWF（W3-B）CreateWorkflow/AmendWorkflow 特殊视图：payload.workflow 在场
 * （title/description/mermaid/script 宽容提取，至少一字段才渲染区块）时展示
 * 专属预览（名称、说明、mermaid 图、script 折叠代码块）；noAlwaysAllow=true
 * 隐藏 scope 记忆选择器（官方 no-always-allow 形态，仅允许一次/拒绝）。
 */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { DwfWorkflowApprovalInfo, PermissionOption, PermissionScope } from '@/types/messages'
import { sendToJava } from '@/ipc/bridge'
import { DialogCountdown } from './DialogCountdown'
import { MermaidBlock } from './MermaidBlock'
import '../styles/permission-dialog.less'
import '../styles/dwf-panel.less'

interface Props {
  requestId: string
  toolName: string
  reason: string
  options: PermissionOption[]
  /** 工具输入（Write 的 file_path/content、Bash 的 command 等）*/
  input?: unknown
  riskLevel?: string
  /** Java 侧应答超时时刻（epoch 毫秒）*/
  deadlineMs?: number
  /** P2 DWF：CreateWorkflow/AmendWorkflow 预览（宽容提取；至少一字段才渲染区块）*/
  workflow?: DwfWorkflowApprovalInfo
  /** P2 DWF：官方 no-always-allow 形态标记——隐藏 scope 记忆选择器 */
  noAlwaysAllow?: boolean
  onClose: () => void
}

/** 输入摘要单行上限：超长截断（弹窗信息密度控制，全文在工具卡可见）*/
const VALUE_LIMIT = 300
/** 摘要最多展示字段数（其余折叠进「更多参数」计数）*/
const MAX_FIELDS = 6
/** 优先展示的常见字段（顺序即展示顺序）*/
const PRIORITY_FIELDS = ['file_path', 'filePath', 'path', 'command', 'cmd', 'pattern', 'url', 'query', 'content']

interface InputRow {
  label: string
  value: string
  priority: number
}

/** 从工具输入提取人可读摘要行：常见字段优先，其余字符串/数值字段次之 */
function summarizeInput(input: unknown): InputRow[] {
  if (typeof input !== 'object' || input === null) {
    if (input == null) return []
    return [{ label: 'input', value: String(input).slice(0, VALUE_LIMIT), priority: 99 }]
  }
  const rows: InputRow[] = []
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    let value: string
    if (typeof v === 'string') value = v
    else if (typeof v === 'number' || typeof v === 'boolean') value = String(v)
    else continue // 嵌套结构（数组/对象）不进摘要，避免弹窗膨胀
    if (!value) continue
    rows.push({
      label: k,
      value: value.length > VALUE_LIMIT ? value.slice(0, VALUE_LIMIT) + '…' : value,
      priority: PRIORITY_FIELDS.indexOf(k) >= 0 ? PRIORITY_FIELDS.indexOf(k) : 50,
    })
  }
  return rows.sort((a, b) => a.priority - b.priority)
}

/**
 * 服务端 reason → 本地化。服务端只发英文：常量精确匹配 + 两个带插值的模板
 * （zcode.cjs mode.build.* 规则层取值集，2026-08-26 定案）；未匹配显示原文
 * （规则配置自定义 reason 等扩展场景，保真优先）。
 */
function localizeReason(reason: string, t: ReturnType<typeof useTranslation>['t']): string {
  if (reason === 'Critical risk tools require explicit approval')
    return t('app.permissionApproval.reasons.criticalRisk')
  if (reason === 'High risk tools require explicit approval')
    return t('app.permissionApproval.reasons.highRisk')
  if (reason === 'Tool has side effects and requires approval')
    return t('app.permissionApproval.reasons.sideEffect')
  let m = reason.match(/^Tool (\S+) requires approval$/)
  if (m) return t('app.permissionApproval.reasons.toolRequires', { tool: m[1] })
  m = reason.match(/^MCP tool (\S+) executes through an external server$/)
  if (m) return t('app.permissionApproval.reasons.mcpExternal', { tool: m[1] })
  return reason
}

/** CreateWorkflow 审批专属区块：徽标 + 名称 + 说明 + mermaid 预览 + script 折叠代码块 */
function WorkflowApprovalBlock({ workflow }: { workflow: DwfWorkflowApprovalInfo }) {
  const { t } = useTranslation()
  const [scriptOpen, setScriptOpen] = useState(false)
  const mermaid = typeof workflow.mermaid === 'string' ? workflow.mermaid.trim() : ''
  const script = typeof workflow.script === 'string' ? workflow.script : ''

  return (
    <div className="dwf-approval">
      <span className="dwf-approval__badge">
        <span className="codicon codicon-repo-forked" /> {t('app.permissionApproval.workflow.badge')}
      </span>
      {workflow.title && <div className="dwf-approval__title">{workflow.title}</div>}
      {workflow.description && <div className="dwf-approval__desc">{workflow.description}</div>}
      {mermaid && (
        <div className="dwf-approval__mermaid">
          <MermaidBlock code={mermaid} />
        </div>
      )}
      {script && (
        <>
          <button
            type="button"
            className="dwf-approval__script-toggle"
            aria-expanded={scriptOpen}
            onClick={() => setScriptOpen((v) => !v)}
          >
            <span className={`codicon codicon-chevron-${scriptOpen ? 'down' : 'right'}`} />
            {t('app.permissionApproval.workflow.scriptToggle', { count: script.split('\n').length })}
          </button>
          {scriptOpen && (
            <div className="dwf-approval__script">
              <pre><code>{script}</code></pre>
            </div>
          )}
        </>
      )}
      <div className="dwf-approval__no-always">{t('app.permissionApproval.workflow.noAlways')}</div>
    </div>
  )
}

export function PermissionApprovalDialog({
  requestId,
  toolName,
  reason,
  options,
  input,
  riskLevel,
  deadlineMs,
  workflow,
  noAlwaysAllow,
  onClose,
}: Props) {
  const { t } = useTranslation()
  const rows = summarizeInput(input)
  const shown = rows.slice(0, MAX_FIELDS)
  const restCount = rows.length - shown.length

  // P1-W2B 应答增强：scope（允许类生效范围）与 denyReason（拒绝理由）的本地草稿
  const [scope, setScope] = useState<PermissionScope>('once')
  const [denyReason, setDenyReason] = useState('')
  const hasAllowOpt = options.some((o) => o.kind.startsWith('allow') || o.optionId.startsWith('allow'))
  const hasDenyOpt = options.some((o) => o.kind === 'deny' || o.optionId === 'deny')
  // P2 DWF：workflow 预览至少一字段才渲染（Kotlin 宽容提取失败时是空壳对象，
  // 渲染空区块只会误导——没有预览的 CreateWorkflow 审批退回普通表单）
  const hasWorkflowPreview = !!(workflow && (workflow.title || workflow.description || workflow.mermaid || workflow.script))
  // noAlwaysAllow：官方 no-always-allow 形态（CreateWorkflow/AmendWorkflow 在 legacy
  // v3 wire 上被裁成 allow_once/deny）——隐藏「记住范围」（记住无从谈起）
  const showScope = hasAllowOpt && !noAlwaysAllow

  /** 服务端 optionId → 本地化按钮文案（allow_once/allow_project/deny 为稳定枚举；
   *  未知 optionId（服务端扩展选项）fallback 服务端原文）*/
  const optionName = (opt: PermissionOption): string =>
    t(`app.permissionApproval.options.${opt.optionId}`, { defaultValue: opt.name })
  const optionDesc = (opt: PermissionOption): string =>
    t(`app.permissionApproval.optionDesc.${opt.optionId}`, { defaultValue: opt.description || opt.name })
  /** 输入字段名 → 常见字段本地化，协议字段名 fallback 原文 */
  const fieldLabel = (label: string): string =>
    t(`app.permissionApproval.fields.${label}`, { defaultValue: label })

  /** 选项按钮样式：允许类绿色、拒绝红色、其余中性 */
  const btnClass = (opt: PermissionOption): string => {
    if (opt.kind === 'deny' || opt.optionId === 'deny') return 'perm-dialog__btn--deny'
    if (opt.kind.startsWith('allow')) return 'perm-dialog__btn--allow'
    return 'perm-dialog__btn--neutral'
  }

  /** 主选项（允许一次）放大为主按钮；拒绝类排最后 */
  const sorted = [...options].sort((a, b) => {
    const rank = (o: PermissionOption): number => {
      if (o.optionId === 'allow_once' || o.kind === 'allow_once') return 0
      if (o.kind === 'deny' || o.optionId === 'deny') return 2
      return 1
    }
    return rank(a) - rank(b)
  })

  const handleChoose = (opt: PermissionOption) => {
    // P1-W2B 附加字段（向后兼容）：允许类带 scope（含显式 once）；拒绝类带非空 denyReason
    const isAllow = opt.kind.startsWith('allow') || opt.optionId.startsWith('allow')
    const isDeny = opt.kind === 'deny' || opt.optionId === 'deny'
    sendToJava({
      op: 'askUserResponse',
      requestId,
      action: 'accept',
      answer: opt.optionId,
      ...(isAllow ? { scope } : {}),
      ...(isDeny && denyReason.trim() !== '' ? { denyReason: denyReason.trim() } : {}),
    })
    onClose()
  }

  const riskLabel = riskLevel === 'critical'
    ? t('app.permissionApproval.riskCritical')
    : riskLevel === 'high' ? t('app.permissionApproval.riskHigh') : null

  return (
    // dock 形态：底部停靠非模态（对齐询问/计划审批弹窗）——放行消息区交互，
    // 用户可回看工具卡上下文再决定；倒计时与应答逻辑不变
    <div className="ask-user-overlay ask-user-overlay--dock">
      {/* 遮罩不响应点击（与 AskUserDialog 同款纪律）：审批是显式决策，误触遮罩不得改变语义 */}
      <div className="perm-dialog" title={toolName}>
        <div className="perm-dialog__header">
          <span className="perm-dialog__icon">🛡️</span>
          <span className="perm-dialog__title">{t('app.permissionApproval.title')}</span>
          <span className="perm-dialog__tool">{toolName}</span>
          {riskLabel && <span className="perm-dialog__risk">{riskLabel}</span>}
          <DialogCountdown deadlineMs={deadlineMs} />
        </div>

        <div className="perm-dialog__body">
          {reason && <div className="perm-dialog__reason">{localizeReason(reason, t)}</div>}
          {/* P2 DWF：CreateWorkflow/AmendWorkflow 专属预览（mermaid 图 + script 折叠代码块），
              排在普通输入摘要之前——脚本预览是这次审批的核心决策依据 */}
          {hasWorkflowPreview && workflow && <WorkflowApprovalBlock workflow={workflow} />}
          {shown.length > 0 && (
            <div className="perm-dialog__input">
              {shown.map((row) => (
                <div key={row.label} className="perm-dialog__input-row">
                  <span className="perm-dialog__input-label">{fieldLabel(row.label)}</span>
                  <span className="perm-dialog__input-value">{row.value}</span>
                </div>
              ))}
              {restCount > 0 && (
                <div className="perm-dialog__input-more">{t('app.permissionApproval.moreFields', { count: restCount })}</div>
              )}
            </div>
          )}
          {/* P1-W2B：允许类决策的生效范围（once/session/project，官方三档语义）；
              P2 DWF noAlwaysAllow=true 时隐藏（CreateWorkflow 仅允许/拒绝）*/}
          {showScope && (
            <div className="perm-dialog__scope" role="radiogroup" aria-label={t('app.permissionApproval.scope.label')}>
              <span className="perm-dialog__scope-label">{t('app.permissionApproval.scope.label')}</span>
              <div className="perm-dialog__scope-options">
                {(['once', 'session', 'project'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={scope === s}
                    className={`perm-dialog__scope-opt ${scope === s ? 'active' : ''}`}
                    onClick={() => setScope(s)}
                    title={t(`app.permissionApproval.scope.${s}Hint`)}
                  >
                    {t(`app.permissionApproval.scope.${s}`)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {/* P1-W2B：拒绝理由（可选，透传 decision.reason 反馈给 AI）*/}
          {hasDenyOpt && (
            <div className="perm-dialog__deny-reason">
              <input
                type="text"
                className="perm-dialog__deny-input"
                value={denyReason}
                placeholder={t('app.permissionApproval.denyReason.placeholder')}
                spellCheck={false}
                maxLength={500}
                onChange={(e) => setDenyReason(e.target.value)}
              />
            </div>
          )}
        </div>

        <div className="perm-dialog__footer">
          {sorted.map((opt) => (
            <button
              key={opt.optionId}
              type="button"
              className={`perm-dialog__btn ${btnClass(opt)} ${opt.optionId === 'allow_once' ? 'perm-dialog__btn--primary' : ''}`}
              onClick={() => handleChoose(opt)}
              title={optionDesc(opt)}
            >
              {optionName(opt)}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
