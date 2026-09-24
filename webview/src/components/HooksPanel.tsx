/**
 * Hooks 配置面板（设置页「Hooks」条目，P1-W2B）
 *
 * 数据流经 JS 桥 hooksConfigRead/Write（Kotlin W2-C 读写官方 config hooks 键，
 * 载荷 = 官方 HooksRuntimeConfig 形态：{ enabled, events, timeoutMs, maxOutputBytes }）：
 *   - 读侧完整展示：全局开关/超时/输出上限 + 按 7 事件（SessionStart…Stop）分组，
 *     每 hook 显示 type（process/command）、命令（process 含 args）、timeout、matcher
 *   - 编辑：受控 JSON 文本 + 结构校验（validateHooksConfigJson），保存走 hooksConfigWrite；
 *     完整表单编辑后置（官方 events 结构自由度高，文本编辑覆盖全字段面）
 *   - 全局开关是独立控件（读侧结构化数据 + 翻转 enabled 整体写回，不经过文本编辑器）
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import { HOOK_EVENT_NAMES, type HooksConfigData, type HookConfigEntry, type HookMatcherEntry } from '@/types/messages'
import '../styles/hooks-panel.less'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** 编辑器未配置时的种子形态（官方 DefaultHooksRuntimeConfig）*/
const SEED: HooksConfigData = { enabled: true, events: {}, timeoutMs: 60000, maxOutputBytes: 32768 }

/** 读侧安全取数：畸形 events 容错为空对象 */
function safeEvents(cfg: HooksConfigData | null): Partial<Record<string, HookMatcherEntry[]>> {
  if (!cfg || !cfg.events || typeof cfg.events !== 'object') return {}
  return cfg.events
}

/** hook 条目的命令展示（process 拼 args）*/
function hookCommand(h: HookConfigEntry): string {
  if (h.type === 'process') return [h.command, ...(h.args ?? [])].join(' ')
  return h.command
}

/** hook 条目的超时（ms → 秒展示）*/
function hookTimeoutMs(h: HookConfigEntry): number | undefined {
  return h.timeoutMs ?? (h.type === 'command' ? h.timeout : undefined)
}

/**
 * JSON 文本 → HooksConfigData（结构校验）。返回 { error } = 不可保存；
 * 校验面：合法 JSON 对象 + events 键 ∈ 7 事件 + 每条 hook 有 type(command|process) 且
 * command 非空。多余字段不拒（官方演进字段透传保真）。
 */
export function validateHooksConfigJson(text: string): { data?: HooksConfigData; error?: string } {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (e) {
    return { error: (e as Error).message }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { error: 'root must be an object' }
  }
  const o = parsed as Record<string, unknown>
  const events = (o.events && typeof o.events === 'object' && !Array.isArray(o.events)) ? o.events : {}
  const validEvents = new Set<string>(HOOK_EVENT_NAMES)
  const outEvents: Partial<Record<string, HookMatcherEntry[]>> = {}
  for (const [k, v] of Object.entries(events)) {
    if (!validEvents.has(k)) return { error: `unknown event: ${k}` }
    if (!Array.isArray(v)) return { error: `events.${k} must be an array` }
    const matchers: HookMatcherEntry[] = []
    for (const m of v) {
      if (!m || typeof m !== 'object') return { error: `events.${k} entry must be an object` }
      const mo = m as Record<string, unknown>
      if (!Array.isArray(mo.hooks) || mo.hooks.length === 0) return { error: `events.${k} entry requires non-empty hooks` }
      const hooks: HookConfigEntry[] = []
      for (const h of mo.hooks) {
        if (!h || typeof h !== 'object') return { error: `events.${k} hook must be an object` }
        const ho = h as Record<string, unknown>
        if (ho.type !== 'command' && ho.type !== 'process') return { error: `events.${k} hook type must be command|process` }
        if (typeof ho.command !== 'string' || ho.command.trim() === '') return { error: `events.${k} hook requires non-empty command` }
        hooks.push(h as HookConfigEntry)
      }
      matchers.push({ ...(typeof mo.matcher === 'string' ? { matcher: mo.matcher } : {}), hooks })
    }
    outEvents[k as (typeof HOOK_EVENT_NAMES)[number]] = matchers
  }
  return {
    data: {
      enabled: o.enabled === true,
      events: outEvents,
      maxOutputBytes: typeof o.maxOutputBytes === 'number' ? o.maxOutputBytes : 32768,
      timeoutMs: typeof o.timeoutMs === 'number' ? o.timeoutMs : 60000,
    },
  }
}

/** 单个 hook 条目行（事件组内）*/
function HookEntryRow({ hook }: { hook: HookConfigEntry }) {
  const { t } = useTranslation()
  const timeout = hookTimeoutMs(hook)
  return (
    <div className={cx('hooks-entry', hook.enabled === false && 'off')}>
      <span className={cx('codicon hooks-entry__icon', hook.type === 'process' ? 'codicon-terminal' : 'codicon-terminal-cmd')} title={hook.type} />
      <span className="hooks-entry__type">{hook.type === 'process' ? t('settings.hooks.typeProcess') : t('settings.hooks.typeCommand')}</span>
      <code className="hooks-entry__command" title={hookCommand(hook)}>{hookCommand(hook)}</code>
      {hook.type === 'command' && hook.async && <span className="hooks-entry__tag">async</span>}
      {hook.statusMessage && <span className="hooks-entry__tag" title={hook.statusMessage}>{hook.statusMessage}</span>}
      {timeout != null && (
        <span className="hooks-entry__timeout" title={t('settings.hooks.timeoutTitle')}>{Math.round(timeout / 1000)}s</span>
      )}
      {hook.enabled === false && <span className="hooks-entry__disabled">{t('settings.hooks.entryDisabled')}</span>}
    </div>
  )
}

export function HooksPanel() {
  const { t } = useTranslation()
  const config = useStore((s) => s.hooksConfig)
  const loading = useStore((s) => s.hooksConfigLoading)
  const error = useStore((s) => s.hooksConfigError)
  const savedAt = useStore((s) => s.hooksConfigSavedAt)
  const loadHooksConfig = useStore((s) => s.loadHooksConfig)
  const writeHooksConfig = useStore((s) => s.writeHooksConfig)

  /** 编辑草稿（JSON 文本）：null = 未进入编辑态（跟随读取快照）*/
  const [draft, setDraft] = useState<string | null>(null)
  /** 首次加载是否已发起（防 null 配置回包后重复拉取）*/
  const requestedRef = useRef(false)
  const loadedRef = useRef<HooksConfigData | null | undefined>(undefined)
  const [saving, setSaving] = useState(false)
  const [savedFlash, setSavedFlash] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)

  useEffect(() => {
    // 挂载后拉一次（hooksConfig=null 可能是"未配置"的真实态，不能据此反复重拉）
    if (!requestedRef.current && !loading) {
      requestedRef.current = true
      loadHooksConfig()
      return
    }
    // 读取落地（或重读刷新）：草稿未脏时跟随权威值；脏草稿保留等用户处理
    if (loadedRef.current !== config) {
      loadedRef.current = config
      if (draft === null) {
        setDraft(JSON.stringify(config ?? SEED, null, 2))
      }
    }
  }, [config, loading, loadHooksConfig, draft])

  useEffect(() => {
    if (!savedAt) return
    setSaving(false)
    setSavedFlash(true)
    const timer = setTimeout(() => setSavedFlash(false), 2500)
    return () => clearTimeout(timer)
  }, [savedAt])

  const events = safeEvents(config)
  const totalHooks = useMemo(
    () => Object.values(events).reduce((acc, arr) => acc + (arr?.length ?? 0), 0),
    [events],
  )

  const draftDirty = draft !== null && draft !== JSON.stringify(config ?? SEED, null, 2)

  const handleToggleEnabled = () => {
    // 全局开关：基于读侧结构化数据整体写回（不经文本编辑器）
    const base = config ?? SEED
    writeHooksConfig({ ...base, enabled: !base.enabled })
    setSaving(true)
    setTimeout(() => setSaving(false), 10_000)
  }

  const handleSave = () => {
    if (draft === null || saving) return
    const v = validateHooksConfigJson(draft)
    if (v.error || !v.data) {
      setEditError(t('settings.hooks.jsonInvalid', { error: v.error ?? '' }))
      return
    }
    setEditError(null)
    setSaving(true)
    writeHooksConfig(v.data)
    setTimeout(() => setSaving(false), 10_000)
  }

  const handleReload = () => {
    loadedRef.current = undefined
    setDraft(null)
    setEditError(null)
    loadHooksConfig()
  }

  return (
    <div className="hooks-panel">
      <section className="hooks-panel__section">
        <h3 className="hooks-panel__title">{t('settings.hooks.title')}</h3>
        <p className="hooks-panel__desc">{t('settings.hooks.desc')}</p>

        {error && <div className="hooks-panel__error">{t('settings.hooks.loadFailed', { error })}</div>}

        {loading && config === null && loadedRef.current === undefined ? (
          <div className="hooks-panel__loading">
            <span className="codicon codicon-loading spin" /> {t('settings.hooks.loading')}
          </div>
        ) : (
          <>
            {/* 全局态行：开关 + 超时/上限/条目数 */}
            <div className="hooks-panel__global">
              <button
                type="button"
                role="switch"
                aria-checked={(config ?? SEED).enabled}
                className={cx('hooks-panel__switch', (config ?? SEED).enabled && 'on')}
                onClick={handleToggleEnabled}
                disabled={saving}
                title={t('settings.hooks.enabledTitle')}
              >
                <span className="hooks-panel__switch-knob" />
              </button>
              <span className="hooks-panel__global-label">{t('settings.hooks.enabled')}</span>
              <span className="hooks-panel__meta">
                {t('settings.hooks.globalTimeout', { sec: Math.round((config ?? SEED).timeoutMs / 1000) })}
              </span>
              <span className="hooks-panel__meta">
                {t('settings.hooks.maxOutput', { kb: Math.round((config ?? SEED).maxOutputBytes / 1024) })}
              </span>
              <span className="hooks-panel__meta">{t('settings.hooks.totalHooks', { count: totalHooks })}</span>
              {config === null && <span className="hooks-panel__default-tag">{t('settings.hooks.notConfigured')}</span>}
            </div>

            {/* 读侧：7 事件分组完整展示 */}
            <div className="hooks-panel__groups">
              {HOOK_EVENT_NAMES.map((ev) => {
                const matchers = events[ev] ?? []
                const count = matchers.reduce((acc, m) => acc + m.hooks.length, 0)
                return (
                  <div key={ev} className={cx('hooks-panel__group', count === 0 && 'empty')}>
                    <div className="hooks-panel__group-header">
                      <span className="codicon codicon-zap" />
                      <span className="hooks-panel__group-name">{t(`settings.hooks.events.${ev}`)}</span>
                      <span className="hooks-panel__group-count">{count}</span>
                    </div>
                    {count === 0 ? (
                      <div className="hooks-panel__group-empty">{t('settings.hooks.noHooks')}</div>
                    ) : (
                      matchers.map((m, mi) => (
                        <div key={mi} className="hooks-panel__matcher">
                          {m.matcher && (
                            <div className="hooks-panel__matcher-label">
                              <span className="codicon codicon-filter" title={t('settings.hooks.matcherTitle')} />
                              <code>{m.matcher}</code>
                            </div>
                          )}
                          {m.hooks.map((h, hi) => <HookEntryRow key={hi} hook={h} />)}
                        </div>
                      ))
                    )}
                  </div>
                )
              })}
            </div>

            {/* 编辑器：受控 JSON 文本 + 结构校验 */}
            <div className="hooks-panel__editor">
              <div className="hooks-panel__editor-header">
                <span className="hooks-panel__editor-label">{t('settings.hooks.editorTitle')}</span>
                <span className="hooks-panel__editor-hint">{t('settings.hooks.editorHint')}</span>
              </div>
              <textarea
                className={cx('hooks-panel__textarea', editError && 'invalid')}
                value={draft ?? ''}
                spellCheck={false}
                onChange={(e) => {
                  setDraft(e.target.value)
                  if (editError) setEditError(null)
                }}
              />
              {editError && <div className="hooks-panel__editor-error">{editError}</div>}
              <div className="hooks-panel__actions">
                {savedFlash && !draftDirty && (
                  <span className="hooks-panel__saved">
                    <span className="codicon codicon-check" /> {t('settings.hooks.saved')}
                  </span>
                )}
                <div className="hooks-panel__actions-spacer" />
                <button type="button" className="hooks-panel__btn" onClick={handleReload} disabled={loading}>
                  <span className="codicon codicon-refresh" /> {t('settings.hooks.reload')}
                </button>
                <button
                  type="button"
                  className="hooks-panel__btn hooks-panel__btn--primary"
                  onClick={handleSave}
                  disabled={!draftDirty || saving}
                >
                  <span className={cx('codicon', saving ? 'codicon-loading spin' : 'codicon-save')} /> {t('settings.hooks.save')}
                </button>
              </div>
              <small className="hooks-panel__hint">
                <span className="codicon codicon-info" /> {t('settings.hooks.hint')}
              </small>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
