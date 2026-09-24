/**
 * 子智能体管理面板 V2（设置页「子智能体」条目，P0-5 官方语义对齐）
 *
 * 数据：agentsScanV2（含 scope/builtin/保留名/启停态/全字段面 fields/warnings）。
 * 渲染：scope 徽标（user 蓝 / project 紫）、保留名警示条、project scope 的
 *       permissionMode 字段禁用+说明（官方 sanitizeProjectAgentProfile 会剥除）、
 *       warnings 逐条展示、启停开关（agentsSetEnabledV2）。
 * 编辑：官方 frontmatter 全字段面（background/memory/permissionMode/maxTurns/
 *       mcpServers/skills 新增）+ Markdown 正文；保存走 agentsWriteV2。
 * 提示：改动将在新会话生效（官方无热加载，运行中的会话继续用旧 profile）。
 *
 * 与旧 AgentListView 并存：输入框选择器仍用 V1（subagentDefs），本页是 V2 数据源。
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import { sendToJava } from '@/ipc/bridge'
import type { AgentDefV2, AgentInfoV2 } from '@/types/messages'
import { AgentColorDot, AGENT_COLORS } from './AgentSelect'
import '../styles/skill-list-view.less'
import '../styles/agent-list-view.less'
import '../styles/agent-list-view-v2.less'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** name 校验（zcode.cjs 实测正则，与文件名一致）*/
const NAME_RE = /^[a-z0-9][a-z0-9._-]{0,127}$/

/** 设置页「可用工具」勾选项 = CLI 内置工具（与 V1 一致）*/
const BUILTIN_TOOLS = ['Read', 'Grep', 'Glob', 'Bash', 'Edit', 'Write', 'WebFetch', 'WebSearch', 'TodoWrite']

type Scope = 'user' | 'project'

/** 编辑弹窗表单状态（V2：新字段 background/memory/permissionMode/maxTurns/mcpServers/skills）*/
interface AgentFormV2 {
  scope: Scope
  name: string
  description: string
  color: string
  /** 'inherit' = 跟随主 Agent */
  model: string
  /** 'all' = 继承全部工具；'custom' = 仅勾选的 tools */
  toolsMode: 'all' | 'custom'
  tools: string[]
  systemPrompt: string
  injectAgentsMd: boolean
  // ---- V2 新字段 ----
  background: boolean
  /** '' = 未设置（写盘省略）*/
  memory: '' | 'user' | 'project' | 'local'
  /** '' = 未设置；project scope 下禁用（官方剥除）*/
  permissionMode: '' | 'auto' | 'plan'
  /** '' = 未设置 */
  maxTurns: string
  /** 逗号分隔（写入时拆分）*/
  mcpServers: string
  skills: string
  // ---- 原样透传（编辑不清空官方/客户端定义的内容）----
  thoughtLevel: string | null
  disallowedTools: string[]
  /** 扫描时的 background 原值（undefined=未配置）：决定写盘时如何序列化开关 */
  scannedBackground: boolean | undefined
}

const emptyForm = (scope: Scope): AgentFormV2 => ({
  scope,
  name: '',
  description: '',
  color: 'blue',
  model: 'inherit',
  toolsMode: 'all',
  tools: [],
  systemPrompt: '',
  injectAgentsMd: true,
  background: false,
  memory: '',
  permissionMode: '',
  maxTurns: '',
  mcpServers: '',
  skills: '',
  thoughtLevel: null,
  disallowedTools: [],
  scannedBackground: undefined,
})

const formFromAgent = (a: AgentInfoV2): AgentFormV2 => ({
  scope: a.scope,
  name: a.name,
  description: a.description,
  color: a.fields.color ?? 'blue',
  model: a.fields.model ?? 'inherit',
  toolsMode: (a.fields.tools?.length ?? 0) > 0 ? 'custom' : 'all',
  tools: [...(a.fields.tools ?? [])],
  systemPrompt: a.fields.systemPrompt ?? '',
  injectAgentsMd: a.fields.injectAgentsMd !== false,
  background: a.fields.background === true,
  memory: a.fields.memory ?? '',
  // project scope 官方会剥除该字段：读回恒空（编辑器同步禁用，不会误显示可编辑）
  permissionMode: a.scope === 'user' ? (a.fields.permissionMode ?? '') : '',
  maxTurns: a.fields.maxTurns != null ? String(a.fields.maxTurns) : '',
  mcpServers: (a.fields.mcpServers ?? []).join(', '),
  skills: (a.fields.skills ?? []).join(', '),
  thoughtLevel: a.fields.thoughtLevel ?? null,
  disallowedTools: [...(a.fields.disallowedTools ?? [])],
  scannedBackground: a.fields.background,
})

/** 逗号分隔文本 → 去重后的非空串列表 */
function parseList(s: string): string[] {
  return [...new Set(
    s.split(/[,，\n]/).map((x) => x.trim()).filter(Boolean),
  )]
}

/** 表单 → agentsWriteV2 载荷（扁平形态，对齐 Kotlin writeResponse；未设置/跟随的键省略）*/
function serializeAgent(form: AgentFormV2): AgentDefV2 {
  const agent: AgentDefV2 = {
    name: form.name.trim(),
    description: form.description.trim(),
    systemPrompt: form.systemPrompt,
  }
  if (form.model !== 'inherit') agent.model = form.model
  if (form.color) agent.color = form.color
  if (form.toolsMode === 'custom') agent.tools = [...form.tools]
  if (form.disallowedTools.length > 0) agent.disallowedTools = [...form.disallowedTools]
  if (form.thoughtLevel) agent.thoughtLevel = form.thoughtLevel
  if (form.maxTurns !== '') {
    const n = Number(form.maxTurns)
    if (Number.isFinite(n) && n >= 1) agent.maxTurns = Math.floor(n)
  }
  // background 三态保持：扫描未配置且开关未开 → 省略；开 → true；原本 true 被关 → false
  if (form.background) agent.background = true
  else if (form.scannedBackground === true) agent.background = false
  if (form.memory !== '') agent.memory = form.memory
  // project scope 官方 sanitize 剥除该字段：不随载荷发送（编辑器也禁用，防切作用域后残留）
  if (form.permissionMode !== '' && form.scope === 'user') agent.permissionMode = form.permissionMode
  const mcp = parseList(form.mcpServers)
  if (mcp.length > 0) agent.mcpServers = mcp
  const skills = parseList(form.skills)
  if (skills.length > 0) agent.skills = skills
  // injectAgentsMd 默认 true：显式 false 或扫描已有值时写入（防给全部文件加冗余键）
  if (form.injectAgentsMd === false) agent.injectAgentsMd = false
  return agent
}

/** warning 条目 → 展示文本（宽容：字符串或 {code,message}）*/
function warningText(w: string | { code?: string; message?: string }): string {
  if (typeof w === 'string') return w
  return w.message ?? w.code ?? ''
}

/** 新建/编辑弹窗（官方 frontmatter 全字段面）*/
function AgentEditDialogV2({
  initial,
  originalName,
  onClose,
}: {
  initial: AgentFormV2
  /** 编辑前的名称（null = 新建）；编辑态锁定作用域 */
  originalName: string | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const saveAgentV2 = useStore((s) => s.saveAgentV2)
  const models = useStore((s) => s.models)
  const savedSignal = useStore((s) => s.agentV2SavedSignal)
  const saveError = useStore((s) => s.agentsV2Error)
  const [form, setForm] = useState<AgentFormV2>(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const savedAtRef = useRef(0)

  // 写盘成功回包（agentV2SavedSignal）→ 关闭弹窗
  useEffect(() => {
    if (saving && savedSignal && savedSignal.at >= savedAtRef.current) {
      onClose()
    }
  }, [savedSignal, saving, onClose])

  const modelIds = useMemo(() => [...new Set(models.map((m) => m.modelId))].sort(), [models])

  const nameInvalid = form.name.length > 0 && !NAME_RE.test(form.name)
  const maxTurnsInvalid = form.maxTurns !== '' && !(Number.isFinite(Number(form.maxTurns)) && Number(form.maxTurns) >= 1)
  const canSave =
    !!form.name.trim() &&
    !nameInvalid &&
    !!form.description.trim() &&
    !!form.systemPrompt.trim() &&
    !(form.toolsMode === 'custom' && form.tools.length === 0) &&
    !maxTurnsInvalid &&
    !saving

  const handleSave = () => {
    if (!canSave) return
    setSaving(true)
    setError(null)
    savedAtRef.current = Date.now()
    saveAgentV2(
      form.scope,
      serializeAgent(form),
      originalName ?? undefined,
    )
    // 兜底：5s 无回包解锁并提示可重试（Kotlin 异常另有 agentsV2Error 全局提示）
    setTimeout(() => {
      setSaving((s) => {
        if (s) setError(t('agents.edit.saveTimeout'))
        return false
      })
    }, 5000)
  }

  return (
    <div className="modal-overlay" role="presentation" onClick={saving ? undefined : onClose}>
      <div
        className="modal-content agent-edit-dialog agent-edit-dialog--v2"
        role="dialog"
        aria-label={t(originalName ? 'agents.edit.titleEdit' : 'agents.edit.titleNew')}
        onClick={(e) => e.stopPropagation()}
      >
        <h3>{t(originalName ? 'agents.edit.titleEdit' : 'agents.edit.titleNew')}</h3>

        <div className="agent-edit-dialog__grid">
          <label className="agent-edit-dialog__field">
            <span className="agent-edit-dialog__label">{t('agents.edit.scope')}</span>
            <select
              value={form.scope}
              disabled={!!originalName}
              onChange={(e) => setForm((f) => ({ ...f, scope: e.target.value as Scope }))}
            >
              <option value="user">{t('skills.scope.user')}</option>
              <option value="project">{t('skills.scope.project')}</option>
            </select>
          </label>

          <label className="agent-edit-dialog__field">
            <span className="agent-edit-dialog__label">{t('agents.edit.name')}</span>
            <input
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="my-agent"
              spellCheck={false}
            />
            {nameInvalid && <span className="agent-edit-dialog__error">{t('agents.edit.nameInvalid')}</span>}
          </label>

          <div className="agent-edit-dialog__field">
            <span className="agent-edit-dialog__label">{t('agents.edit.color')}</span>
            <div className="agent-edit-dialog__colors">
              {Object.entries(AGENT_COLORS).map(([key, hex]) => (
                <button
                  key={key}
                  type="button"
                  className={cx('agent-edit-dialog__color', form.color === key && 'selected')}
                  style={{ background: hex }}
                  title={key}
                  onClick={() => setForm((f) => ({ ...f, color: key }))}
                />
              ))}
            </div>
          </div>

          <label className="agent-edit-dialog__field">
            <span className="agent-edit-dialog__label">{t('agents.edit.model')}</span>
            <select
              value={form.model}
              onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
            >
              <option value="inherit">{t('agents.edit.modelInherit')}</option>
              {modelIds.map((id) => (
                <option key={id} value={id}>{id}</option>
              ))}
            </select>
          </label>

          <label className="agent-edit-dialog__field">
            <span className="agent-edit-dialog__label">{t('agents.agentsV2.edit.maxTurns')}</span>
            <input
              type="number"
              min={1}
              value={form.maxTurns}
              onChange={(e) => setForm((f) => ({ ...f, maxTurns: e.target.value }))}
              placeholder={t('agents.agentsV2.edit.unsetPlaceholder')}
            />
            {maxTurnsInvalid && <span className="agent-edit-dialog__error">{t('agents.agentsV2.edit.maxTurnsInvalid')}</span>}
          </label>

          <label className="agent-edit-dialog__field">
            <span className="agent-edit-dialog__label">{t('agents.agentsV2.edit.memory')}</span>
            <select
              value={form.memory}
              onChange={(e) => setForm((f) => ({ ...f, memory: e.target.value as AgentFormV2['memory'] }))}
            >
              <option value="">{t('agents.agentsV2.edit.memoryInherit')}</option>
              <option value="user">user</option>
              <option value="project">project</option>
              <option value="local">local</option>
            </select>
          </label>

          <label className="agent-edit-dialog__field">
            <span className="agent-edit-dialog__label">{t('agents.agentsV2.edit.permissionMode')}</span>
            <select
              value={form.permissionMode}
              disabled={form.scope === 'project'}
              onChange={(e) => setForm((f) => ({ ...f, permissionMode: e.target.value as AgentFormV2['permissionMode'] }))}
            >
              <option value="">{t('agents.agentsV2.edit.permissionModeInherit')}</option>
              <option value="auto">auto</option>
              <option value="plan">plan</option>
            </select>
            {form.scope === 'project' && (
              <span className="agent-edit-dialog__hint">{t('agents.agentsV2.edit.permissionModeStripped')}</span>
            )}
          </label>
        </div>

        <label className="agent-edit-dialog__field">
          <span className="agent-edit-dialog__label">{t('agents.edit.description')}</span>
          <input
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder={t('agents.edit.descriptionPlaceholder')}
          />
        </label>

        <div className="agent-edit-dialog__grid">
          <label className="agent-edit-dialog__field">
            <span className="agent-edit-dialog__label">{t('agents.agentsV2.edit.mcpServers')}</span>
            <input
              value={form.mcpServers}
              onChange={(e) => setForm((f) => ({ ...f, mcpServers: e.target.value }))}
              placeholder={t('agents.agentsV2.edit.listPlaceholder')}
              spellCheck={false}
            />
          </label>
          <label className="agent-edit-dialog__field">
            <span className="agent-edit-dialog__label">{t('agents.agentsV2.edit.skills')}</span>
            <input
              value={form.skills}
              onChange={(e) => setForm((f) => ({ ...f, skills: e.target.value }))}
              placeholder={t('agents.agentsV2.edit.listPlaceholder')}
              spellCheck={false}
            />
          </label>
        </div>

        <div className="agent-edit-dialog__field">
          <span className="agent-edit-dialog__label">
            {t('agents.edit.tools')}
            <span className="agent-edit-dialog__hint">{t('agents.edit.toolsHint')}</span>
          </span>
          <select
            value={form.toolsMode}
            onChange={(e) =>
              setForm((f) => ({
                ...f,
                toolsMode: e.target.value as 'all' | 'custom',
                ...(e.target.value === 'custom' && f.tools.length === 0
                  ? { tools: [...BUILTIN_TOOLS] }
                  : null),
              }))
            }
          >
            <option value="all">{t('agents.edit.toolsAllOption')}</option>
            <option value="custom">{t('agents.edit.toolsCustomOption')}</option>
          </select>
          {form.toolsMode === 'custom' && (
            <>
              <div className="agent-edit-dialog__tools">
                {BUILTIN_TOOLS.map((tool) => {
                  const checked = form.tools.includes(tool)
                  return (
                    <label key={tool} className={cx('agent-edit-dialog__tool', checked && 'checked')}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setForm((f) => ({
                            ...f,
                            tools: checked ? f.tools.filter((x) => x !== tool) : [...f.tools, tool],
                          }))
                        }
                      />
                      {tool}
                    </label>
                  )
                })}
              </div>
              <span className="agent-edit-dialog__hint">
                {form.tools.length === 0
                  ? t('agents.edit.toolsCustomEmpty')
                  : t('agents.edit.toolsSelected', { count: form.tools.length })}
              </span>
            </>
          )}
        </div>

        <label className="agent-edit-dialog__field agent-edit-dialog__field--grow">
          <span className="agent-edit-dialog__label">{t('agents.edit.systemPrompt')}</span>
          <textarea
            value={form.systemPrompt}
            onChange={(e) => setForm((f) => ({ ...f, systemPrompt: e.target.value }))}
            rows={8}
            placeholder={t('agents.edit.systemPromptPlaceholder')}
          />
        </label>

        <label className="agent-edit-dialog__switch">
          <input
            type="checkbox"
            checked={form.injectAgentsMd}
            onChange={(e) => setForm((f) => ({ ...f, injectAgentsMd: e.target.checked }))}
          />
          <span>{t('agents.edit.injectAgentsMd')}</span>
          <span className="agent-edit-dialog__hint">{t('agents.edit.injectAgentsMdHint')}</span>
        </label>

        <label className="agent-edit-dialog__switch">
          <input
            type="checkbox"
            checked={form.background}
            onChange={(e) => setForm((f) => ({ ...f, background: e.target.checked }))}
          />
          <span>{t('agents.agentsV2.edit.background')}</span>
          <span className="agent-edit-dialog__hint">{t('agents.agentsV2.edit.backgroundHint')}</span>
        </label>

        {(error || (saving === false && saveError && savedAtRef.current > 0)) && (
          <div className="agent-edit-dialog__error agent-edit-dialog__error--block">
            {error ?? saveError}
          </div>
        )}

        <div className="modal-actions">
          <button className="modal-btn" onClick={onClose} disabled={saving} type="button">
            {t('common.confirm.cancel')}
          </button>
          <button
            className="modal-btn modal-btn-primary"
            onClick={handleSave}
            disabled={!canSave}
            type="button"
          >
            <span className={cx('codicon', saving ? 'codicon-loading codicon-modifier-spin' : '')} />
            {t('common.actions.save')}
          </button>
        </div>
      </div>
    </div>
  )
}

/** 单张子智能体卡片（V2：scope 徽标着色 / 保留名警示 / 启停开关 / warnings）*/
function AgentCardV2({
  agent,
  expanded,
  onToggleExpand,
  onEdit,
  onDelete,
}: {
  agent: AgentInfoV2
  expanded: boolean
  onToggleExpand: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const setAgentEnabledV2 = useStore((s) => s.setAgentEnabledV2)
  const f = agent.fields
  const modelHint = f.model ?? t('agents.card.modelInherit')
  const toolsCount = f.tools?.length ?? 0

  return (
    <div className={cx('skill-card agent-card agent-card--v2', expanded && 'expanded', !agent.enabled && 'disabled')}>
      <div className="skill-card__header" onClick={onToggleExpand}>
        <AgentColorDot color={f.color} />
        <span className="skill-card__name">{agent.name}</span>
        <span className={cx('agent-v2-scope', `agent-v2-scope--${agent.scope}`)}>
          <span
            className={cx(
              'codicon',
              agent.scope === 'user' ? 'codicon-globe' : 'codicon-device-desktop',
            )}
          />
          {t(agent.scope === 'user' ? 'skills.scope.user' : 'skills.scope.project')}
        </span>
        {agent.builtin && <span className="agent-v2-tag agent-v2-tag--builtin">{t('agents.agentsV2.card.builtin')}</span>}
        {agent.reservedName && <span className="agent-v2-tag agent-v2-tag--reserved">{t('agents.agentsV2.card.reserved')}</span>}
        <span className="skill-card__path" title={agent.path}>{modelHint}</span>
        <span className="agent-card__tools-hint">
          {toolsCount === 0 ? t('agents.card.allTools') : t('agents.card.toolsCount', { count: toolsCount })}
        </span>
        {/* 启停开关：官方仅 user 作用域支持禁用（agents-state.json disabledAgentIds），
            点击不冒泡到卡片展开 */}
        {agent.scope === 'user' && (
          <button
            type="button"
            role="switch"
            aria-checked={agent.enabled}
            className={cx('agent-v2-switch', agent.enabled && 'on')}
            onClick={(e) => {
              e.stopPropagation()
              setAgentEnabledV2(agent.scope, agent.name, !agent.enabled)
            }}
            title={t(agent.enabled ? 'agentsV2.card.disableTitle' : 'agentsV2.card.enableTitle')}
          >
            <span className="agent-v2-switch__knob" />
          </button>
        )}
        <span className={cx('codicon skill-card__chevron', expanded && 'open', 'codicon-chevron-right')} />
      </div>

      {(agent.reservedName || (agent.warnings?.length ?? 0) > 0) && (
        <div className="agent-v2-warnings">
          {agent.reservedName && (
            <div className="agent-v2-warnings__item agent-v2-warnings__item--reserved">
              <span className="codicon codicon-alert" />
              {t('agents.agentsV2.card.reservedWarning')}
            </div>
          )}
          {(agent.warnings ?? []).map((w, i) => {
            const text = warningText(w)
            if (!text) return null
            return (
              <div key={i} className="agent-v2-warnings__item">
                <span className="codicon codicon-warning" />
                {text}
              </div>
            )
          })}
        </div>
      )}

      {expanded && (
        <div className="skill-card__body">
          <div className="skill-card__row">
            <span className="skill-card__row-label">{t('skills.card.descLabel')}</span>
            <span className="skill-card__row-value">{agent.description}</span>
          </div>
          <div className="skill-card__row">
            <span className="skill-card__row-label">{t('agents.edit.systemPrompt')}</span>
            <pre className="agent-card__prompt">{agent.fields.systemPrompt ?? t('agents.agentsV2.card.noBody')}</pre>
          </div>
          {toolsCount > 0 && (
            <div className="skill-card__row">
              <span className="skill-card__row-label">{t('agents.edit.tools')}</span>
              <span className="skill-card__row-value">{(f.tools ?? []).join(', ')}</span>
            </div>
          )}
          <div className="skill-card__row">
            <span className="skill-card__row-label">{t('agents.agentsV2.card.fields')}</span>
            <span className="skill-card__row-value agent-v2-fields">
              {f.maxTurns != null && <span>maxTurns: {f.maxTurns}</span>}
              {f.background === true && <span>{t('agents.agentsV2.card.backgroundOn')}</span>}
              {f.memory && <span>memory: {f.memory}</span>}
              {f.permissionMode && <span>permissionMode: {f.permissionMode}</span>}
              {(f.mcpServers?.length ?? 0) > 0 && <span>mcp: {f.mcpServers!.join(', ')}</span>}
              {(f.skills?.length ?? 0) > 0 && <span>skills: {f.skills!.join(', ')}</span>}
              {f.injectAgentsMd === false && <span>{t('agents.card.notInjected')}</span>}
              {f.thoughtLevel && <span>thought: {f.thoughtLevel}</span>}
            </span>
          </div>
          <div className="skill-card__actions">
            {agent.path && (
              <button
                className="skill-card__action"
                onClick={() => sendToJava({ op: 'openFile', filePath: agent.path!, line: 1 })}
                title={t('skills.card.openTitle')}
              >
                <span className="codicon codicon-go-to-file" />
                {t('skills.card.openInEditor')}
              </button>
            )}
            {!agent.builtin && (
              <>
                <button className="skill-card__action" onClick={onEdit} title={t('agents.card.editTitle')}>
                  <span className="codicon codicon-edit" />
                  {t('agents.card.edit')}
                </button>
                <button
                  className="skill-card__action skill-card__action--danger"
                  onClick={onDelete}
                  title={t('agents.card.deleteTitle')}
                >
                  <span className="codicon codicon-trash" />
                  {t('agents.card.delete')}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export function AgentListViewV2() {
  const { t } = useTranslation()
  const agents = useStore((s) => s.agentsV2)
  const loading = useStore((s) => s.agentsV2Loading)
  const error = useStore((s) => s.agentsV2Error)
  const loadAgentsV2 = useStore((s) => s.loadAgentsV2)
  const deleteAgent = useStore((s) => s.deleteAgent)

  const [query, setQuery] = useState('')
  const [expandedKey, setExpandedKey] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ form: AgentFormV2; originalName: string | null } | null>(null)
  const [deleting, setDeleting] = useState<AgentInfoV2 | null>(null)

  useEffect(() => {
    if (agents === null) loadAgentsV2()
  }, [agents, loadAgentsV2])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return agents ?? []
    return (agents ?? []).filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        (a.fields.systemPrompt ?? '').toLowerCase().includes(q),
    )
  }, [agents, query])

  return (
    <div className="skill-list-view agent-list-view agent-list-view--v2">
      <div className="skill-list-view__toolbar">
        <div className="skill-list-view__tabs">
          <span className="agent-list-view__title">{t('agents.agentsV2.title')}</span>
        </div>
        <div className="skill-list-view__search">
          <span className="codicon codicon-search" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('agents.searchPlaceholder')}
            spellCheck={false}
          />
        </div>
        <button
          className="skill-list-view__refresh"
          onClick={() => loadAgentsV2()}
          title={t('skills.toolbar.rescan')}
        >
          <span className="codicon codicon-refresh" />
        </button>
        <button
          className="agent-list-view__new"
          onClick={() => setEditing({ form: emptyForm('user'), originalName: null })}
          title={t('agents.new')}
        >
          <span className="codicon codicon-add" />
          {t('agents.new')}
        </button>
      </div>

      <p className="agent-list-view__desc">{t('agents.agentsV2.desc')}</p>
      <p className="agent-list-view__desc agent-list-view__desc--warn">{t('agents.agentsV2.reloadHint')}</p>

      {error && <div className="agent-v2-error">{error}</div>}

      {visible.length === 0 ? (
        <div className="skill-list-view__empty">
          <span className="codicon codicon-robot" />
          <span>{loading || agents === null ? t('skills.list.scanning') : t('agents.empty')}</span>
        </div>
      ) : (
        <div className="skill-list-view__list">
          {visible.map((a) => {
            const key = `${a.scope}:${a.name}`
            return (
              <AgentCardV2
                key={key}
                agent={a}
                expanded={expandedKey === key}
                onToggleExpand={() => setExpandedKey(expandedKey === key ? null : key)}
                onEdit={() => setEditing({ form: formFromAgent(a), originalName: a.name })}
                onDelete={() => setDeleting(a)}
              />
            )
          })}
        </div>
      )}

      {editing && (
        <AgentEditDialogV2
          initial={editing.form}
          originalName={editing.originalName}
          onClose={() => setEditing(null)}
        />
      )}

      {deleting && (
        <div className="modal-overlay" role="presentation" onClick={() => setDeleting(null)}>
          <div
            className="modal-content agent-delete-dialog"
            role="dialog"
            aria-label={t('agents.delete.title')}
            onClick={(e) => e.stopPropagation()}
          >
            <h3>{t('agents.delete.title')}</h3>
            <p className="agent-delete-dialog__message">
              {t('agents.delete.message', { name: deleting.name })}
            </p>
            <div className="modal-actions">
              <button className="modal-btn" onClick={() => setDeleting(null)} type="button">
                {t('common.confirm.cancel')}
              </button>
              <button
                className="modal-btn modal-btn-danger"
                onClick={() => {
                  deleteAgent(deleting.scope, deleting.name)
                  setDeleting(null)
                }}
                type="button"
              >
                {t('agents.delete.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
