/**
 * 高级配置视图（设置页「高级」tab，P0-3）
 *
 * 官方 config.json 白名单键的读写面板，数据流经 JS 桥两个 op（Kotlin ZCodeCliConfigStore）：
 *   - zcodeConfigRead            → { values: { key: JSON值|null } }（null = 未配置走 CLI 默认）
 *   - zcodeConfigWrite {updates} → { ok, applied, rejected }（类型不符/非白名单键被拒）
 *
 * 键面（官方 DefaultRuntimeConfig 为默认值来源，Kotlin 白名单 20 键全覆盖）：
 *   权限：permission.mode（auto|plan|edit|build|yolo 下拉）、autoApproveHighRisk /
 *         allowMediumRiskInAuto（开关）、allowedTools / disallowedTools（字符串列表）
 *   并发：toolConcurrency.maxConcurrency（数字）
 *   功能：features.compact / rewind / subagent / memory / skill / mcp（六开关）
 *   技能：skills.enabled / includeInstructions（开关）、metadataBudget（数字）、
 *         roots（字符串列表）
 *   记忆：memory.use（开关）
 *   界面：ui.theme（dark|light|auto）、ui.locale（下拉；CLI 侧自身配置）
 *   日志：logging.level（下拉）
 *
 * 保存按钮批量提交**差集**（只写改过的键，未动的键不重写）；被 rejected 的键行内
 * 红字提示。改动写盘后对**新启动的 CLI 进程**生效（运行中的会话不热加载）。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import '../styles/advanced-settings.less'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** 字段种类 → 控件形态（list = 逗号分隔的字符串列表，写盘为 JSON 数组）*/
type FieldKind = 'select' | 'toggle' | 'number' | 'list'

interface FieldDef {
  key: string
  kind: FieldKind
  /** CLI 默认值（官方 DefaultRuntimeConfig）*/
  def: unknown
  /** 下拉选项（select 专用）*/
  options?: string[]
}

interface SectionDef {
  id: string
  icon: string
  fields: FieldDef[]
}

/** 键面分组（顺序即渲染顺序；官方 ConfigKey 白名单子集）*/
const SECTIONS: SectionDef[] = [
  {
    id: 'permission',
    icon: 'codicon-shield',
    fields: [
      { key: 'permission.mode', kind: 'select', def: 'build', options: ['auto', 'plan', 'edit', 'build', 'yolo'] },
      { key: 'permission.allowedTools', kind: 'list', def: [] },
      { key: 'permission.disallowedTools', kind: 'list', def: [] },
      { key: 'permission.autoApproveHighRisk', kind: 'toggle', def: false },
      { key: 'permission.allowMediumRiskInAuto', kind: 'toggle', def: false },
    ],
  },
  {
    id: 'concurrency',
    icon: 'codicon-sync',
    fields: [
      { key: 'toolConcurrency.maxConcurrency', kind: 'number', def: 10 },
    ],
  },
  {
    id: 'features',
    icon: 'codicon-symbol-event',
    fields: [
      { key: 'features.compact', kind: 'toggle', def: true },
      { key: 'features.rewind', kind: 'toggle', def: true },
      { key: 'features.subagent', kind: 'toggle', def: true },
      { key: 'features.memory', kind: 'toggle', def: true },
      { key: 'features.skill', kind: 'toggle', def: true },
      { key: 'features.mcp', kind: 'toggle', def: true },
    ],
  },
  {
    id: 'skills',
    icon: 'codicon-library',
    fields: [
      { key: 'skills.enabled', kind: 'toggle', def: true },
      { key: 'skills.includeInstructions', kind: 'toggle', def: true },
      { key: 'skills.metadataBudget', kind: 'number', def: 20000 },
      { key: 'skills.roots', kind: 'list', def: [] },
    ],
  },
  {
    id: 'memory',
    icon: 'codicon-notebook',
    fields: [
      { key: 'memory.use', kind: 'toggle', def: true },
    ],
  },
  {
    id: 'ui',
    icon: 'codicon-paintcan',
    fields: [
      { key: 'ui.theme', kind: 'select', def: 'auto', options: ['auto', 'dark', 'light'] },
      { key: 'ui.locale', kind: 'select', def: 'auto', options: ['auto', 'en-US', 'zh-CN'] },
    ],
  },
  {
    id: 'logging',
    icon: 'codicon-output',
    fields: [
      { key: 'logging.level', kind: 'select', def: 'info', options: ['debug', 'info', 'warn', 'error'] },
    ],
  },
]

const ALL_FIELDS = SECTIONS.flatMap((s) => s.fields)

/** 展示值归一：null（未配置）落 CLI 默认；畸形值保持原样只读展示 */
function displayValue(raw: unknown, def: unknown): unknown {
  return raw === null || raw === undefined ? def : raw
}

/** 逗号分隔文本 → 去重后的非空串列表（写盘形态）*/
function parseListText(s: string): string[] {
  return [...new Set(s.split(/[,，\n]/).map((x) => x.trim()).filter(Boolean))]
}

/** 读取值 → 列表（畸形值安全降级为空数组）*/
function toStrList(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
}

export function AdvancedSettingsView() {
  const { t } = useTranslation()
  const config = useStore((s) => s.zcodeConfig)
  const loading = useStore((s) => s.zcodeConfigLoading)
  const loadError = useStore((s) => s.zcodeConfigError)
  const rejectedKeys = useStore((s) => s.zcodeConfigRejected)
  const savedAt = useStore((s) => s.zcodeConfigSavedAt)
  const loadZcodeConfig = useStore((s) => s.loadZcodeConfig)
  const writeZcodeConfig = useStore((s) => s.writeZcodeConfig)

  /** 编辑草稿（key → 展示值；null 槽位未加载完不渲染控件）*/
  const [draft, setDraft] = useState<Record<string, unknown> | null>(null)
  /** 读取快照（差集计算基准：草稿 vs 快照+默认）*/
  const loadedRef = useRef<Record<string, unknown> | null>(null)
  const [saving, setSaving] = useState(false)
  const [savedFlash, setSavedFlash] = useState(false)

  useEffect(() => {
    if (config === null) {
      loadZcodeConfig()
      return
    }
    // 读取落地（或重读刷新）：重建草稿与快照基准
    if (loadedRef.current === null || loadedRef.current !== config) {
      loadedRef.current = config
      const next: Record<string, unknown> = {}
      for (const f of ALL_FIELDS) {
        const v = displayValue(config[f.key], f.def)
        // 列表键：数组 ↔ 逗号分隔文本（控件是文本框）
        next[f.key] = f.kind === 'list' ? toStrList(v).join(', ') : v
      }
      setDraft(next)
    }
  }, [config, loadZcodeConfig])

  // 保存成功反馈（savedAt 变化 → 短暂闪「已保存」；失败态由 rejectedKeys 行内提示）
  useEffect(() => {
    if (!savedAt) return
    setSaving(false)
    setSavedFlash(true)
    const timer = setTimeout(() => setSavedFlash(false), 2500)
    return () => clearTimeout(timer)
  }, [savedAt])

  /** 差集：只提交与读取快照（含默认值折算）不同的键 */
  const diff = useMemo(() => {
    if (!draft || !loadedRef.current) return {}
    const loaded = loadedRef.current
    const out: Record<string, unknown> = {}
    for (const f of ALL_FIELDS) {
      if (f.kind === 'list') {
        // 列表键：草稿文本解析成数组后比对（清空 = 显式写 []，区别于未配置走默认）
        const cur = parseListText(String(draft[f.key] ?? ''))
        const base = toStrList(displayValue(loaded[f.key], f.def))
        if (cur.join('\u0000') !== base.join('\u0000')) out[f.key] = cur
        continue
      }
      const base = displayValue(loaded[f.key], f.def)
      const cur = draft[f.key]
      if (cur !== base) out[f.key] = cur
    }
    return out
  }, [draft])

  const dirty = Object.keys(diff).length > 0
  const rejected = new Set(rejectedKeys)

  const setField = useCallback((key: string, value: unknown) => {
    setDraft((d) => (d ? { ...d, [key]: value } : d))
  }, [])

  const handleSave = () => {
    if (!dirty || saving) return
    setSaving(true)
    writeZcodeConfig(diff)
    // 兜底：10s 无回包解锁（Kotlin 异常走全局 error 栏；部分拒绝也由回包收口）
    setTimeout(() => setSaving(false), 10_000)
  }

  const handleReload = () => {
    loadedRef.current = null
    loadZcodeConfig()
  }

  return (
    <div className="advanced-settings">
      <section className="advanced-settings__section">
        <h3 className="advanced-settings__title">{t('settings.advanced.title')}</h3>
        <p className="advanced-settings__desc">{t('settings.advanced.desc')}</p>

        {loadError && <div className="advanced-settings__error">{loadError}</div>}

        {loading && !draft ? (
          <div className="advanced-settings__loading">
            <span className="codicon codicon-loading codicon-modifier-spin" />
            {t('settings.advanced.loading')}
          </div>
        ) : draft ? (
          <>
            {SECTIONS.map((sec) => (
              <div key={sec.id} className="advanced-settings__group">
                <div className="advanced-settings__group-header">
                  <span className={cx('codicon', sec.icon)} />
                  <span className="advanced-settings__group-label">{t(`settings.advanced.groups.${sec.id}`)}</span>
                </div>
                {sec.fields.map((f) => (
                  <FieldRow
                    key={f.key}
                    field={f}
                    value={draft[f.key]}
                    rejected={rejected.has(f.key)}
                    isDefault={config?.[f.key] == null}
                    onChange={(v) => setField(f.key, v)}
                  />
                ))}
              </div>
            ))}

            <div className="advanced-settings__actions">
              {savedFlash && !dirty && (
                <span className="advanced-settings__saved">
                  <span className="codicon codicon-check" />
                  {t('settings.advanced.saved')}
                </span>
              )}
              {rejectedKeys.length > 0 && (
                <span className="advanced-settings__rejected-summary">
                  {t('settings.advanced.rejectedSummary', { keys: rejectedKeys.join(', ') })}
                </span>
              )}
              <div className="advanced-settings__actions-spacer" />
              <button type="button" className="advanced-settings__btn" onClick={handleReload}>
                <span className="codicon codicon-refresh" />
                {t('settings.advanced.reload')}
              </button>
              <button
                type="button"
                className="advanced-settings__btn advanced-settings__btn--primary"
                onClick={handleSave}
                disabled={!dirty || saving}
              >
                <span className={cx('codicon', saving ? 'codicon-loading codicon-modifier-spin' : 'codicon-save')} />
                {t('settings.advanced.save')}
              </button>
            </div>
            <small className="advanced-settings__hint">
              <span className="codicon codicon-info" />
              <span>{t('settings.advanced.hint')}</span>
            </small>
          </>
        ) : null}
      </section>
    </div>
  )
}

/** 单行配置项：标签 + 控件（下拉/开关/数字），rejected 行内红字 */
function FieldRow({
  field,
  value,
  rejected,
  isDefault,
  onChange,
}: {
  field: FieldDef
  value: unknown
  rejected: boolean
  /** 当前生效值来自 CLI 默认（config 未配置该键）*/
  isDefault: boolean
  onChange: (v: unknown) => void
}) {
  const { t } = useTranslation()
  const label = t(`settings.advanced.keys.${field.key.replace(/\./g, '_')}`)
  return (
    <div className={cx('advanced-settings__row', rejected && 'rejected')}>
      <span className="advanced-settings__row-label" title={field.key}>
        {label}
        {isDefault && <span className="advanced-settings__row-default">{t('settings.advanced.defaultTag')}</span>}
      </span>
      <span className="advanced-settings__row-control">
        {field.kind === 'toggle' ? (
          <button
            type="button"
            role="switch"
            aria-checked={value === true}
            className={cx('advanced-settings__switch', value === true && 'on')}
            onClick={() => onChange(!(value === true))}
          >
            <span className="advanced-settings__switch-knob" />
          </button>
        ) : field.kind === 'select' ? (
          <select
            className="advanced-settings__select"
            value={typeof value === 'string' ? value : String(value ?? '')}
            onChange={(e) => onChange(e.target.value)}
          >
            {(field.options ?? []).map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
            {/* 当前值不在选项内（畸形/新版本值）：原样保留一个选项防 select 跳变 */}
            {typeof value === 'string' && !(field.options ?? []).includes(value) && (
              <option value={value}>{value}</option>
            )}
          </select>
        ) : field.kind === 'list' ? (
          <input
            className="advanced-settings__list"
            type="text"
            value={typeof value === 'string' ? value : ''}
            placeholder={t('settings.advanced.listPlaceholder')}
            spellCheck={false}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : (
          <input
            className="advanced-settings__number"
            type="number"
            min={1}
            value={typeof value === 'number' ? value : Number(value ?? 0)}
            onChange={(e) => {
              const n = Number(e.target.value)
              if (Number.isFinite(n) && n >= 1) onChange(Math.floor(n))
            }}
          />
        )}
      </span>
      {rejected && <span className="advanced-settings__row-error">{t('settings.advanced.rejected')}</span>}
    </div>
  )
}
