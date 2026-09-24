/**
 * 已保存工作流面板（设置页「工作流」tab，P2-W3B）
 *
 * 官方 workflows 前缀方法族的 GUI 中枢（Kotlin ZCodeDwfBridge 转发）：
 *   - 清单（dwfSavedList）：名称 / 描述 / 更新时间 / scope 徽标（project/global），
 *     附 invalid 条目（frontmatter 损坏等）与扫描目录提示；
 *   - 查看（dwfSavedGet）：script 代码块 + mermaid 阶段图（复用 MermaidBlock 渲染）；
 *   - 行内改描述（dwfSavedRename；官方协议无 rename——name 是文件身份）；
 *   - 删除（dwfSavedDelete，二次确认）；全局档「移入项目」（dwfSavedMove，只此一向）。
 */

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import type { DwfSavedWorkflowItem } from '@/types/messages'
import { MermaidBlock } from './MermaidBlock'
import '../styles/dwf-panel.less'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** 更新时间（epoch ms 或 ISO；官方清单不含时间戳——在场才展示）*/
function fmtUpdatedAt(v: string | number | undefined): string | null {
  if (v == null) return null
  const ts = typeof v === 'number' ? v : Date.parse(v)
  if (!Number.isFinite(ts)) return null
  const d = new Date(ts)
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`
}

/** 清单行：名称/描述/更新时间/scope 徽标 + 行内操作（查看/改描述/删除/移入项目）*/
function SavedRow({ item }: { item: DwfSavedWorkflowItem }) {
  const { t } = useTranslation()
  const busy = useStore((s) => s.dwfSavedBusyKey === `${item.name}@${item.scope}`)
  const openDwfSaved = useStore((s) => s.openDwfSaved)
  const renameDwfSaved = useStore((s) => s.renameDwfSaved)
  const deleteDwfSaved = useStore((s) => s.deleteDwfSaved)
  const moveDwfSaved = useStore((s) => s.moveDwfSaved)

  const [editing, setEditing] = useState(false)
  const [descDraft, setDescDraft] = useState(item.description)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  // 行数据（重命名/移动后清单重拉）变化时同步草稿
  useEffect(() => {
    setDescDraft(item.description)
    setEditing(false)
    setConfirmingDelete(false)
  }, [item.description, item.scope])

  const scope = item.scope === 'global' ? 'global' : 'project'

  const submitRename = () => {
    const text = descDraft.trim()
    if (!text || text === item.description) {
      setEditing(false)
      return
    }
    renameDwfSaved(item.name, text, scope)
    setEditing(false)
  }

  return (
    <div className="dwf-saved-row">
      <div className="dwf-saved-row__head">
        <span className="dwf-saved-row__name" title={item.path}>{item.name}</span>
        <span className={cx('dwf-saved-row__scope', scope)}>{t(`settings.dwf.scope.${scope}`)}</span>
        {item.updatedAt != null && fmtUpdatedAt(item.updatedAt) && (
          <span className="dwf-saved-row__time" title={String(item.updatedAt)}>{fmtUpdatedAt(item.updatedAt)}</span>
        )}
      </div>

      {editing ? (
        <div className="dwf-saved-row__actions">
          <input
            className="dwf-saved-row__desc-input"
            type="text"
            value={descDraft}
            spellCheck={false}
            maxLength={500}
            autoFocus
            onChange={(e) => setDescDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitRename()
              if (e.key === 'Escape') setEditing(false)
            }}
            placeholder={t('settings.dwf.descPlaceholder')}
          />
          <button className="dwf-saved-row__btn" disabled={busy} onClick={submitRename}>
            <span className="codicon codicon-check" /> {t('settings.dwf.save')}
          </button>
          <button className="dwf-saved-row__btn" onClick={() => { setEditing(false); setDescDraft(item.description) }}>
            {t('settings.dwf.cancel')}
          </button>
        </div>
      ) : (
        <div className="dwf-saved-row__desc" title={item.description ?? ''}>{item.description}</div>
      )}

      {!editing && (
        <div className="dwf-saved-row__actions">
          <button className="dwf-saved-row__btn" disabled={busy} onClick={() => openDwfSaved(item.name, scope)}>
            <span className="codicon codicon-eye" /> {t('settings.dwf.view')}
          </button>
          <button className="dwf-saved-row__btn" disabled={busy} onClick={() => setEditing(true)}>
            <span className="codicon codicon-edit" /> {t('settings.dwf.editDesc')}
          </button>
          {scope === 'global' && (
            <button
              className="dwf-saved-row__btn"
              disabled={busy}
              title={t('settings.dwf.moveTitle')}
              onClick={() => moveDwfSaved(item.name)}
            >
              <span className="codicon codicon-arrow-small-right" /> {t('settings.dwf.move')}
            </button>
          )}
          {confirmingDelete ? (
            <>
              <button
                className="dwf-saved-row__btn dwf-saved-row__btn--confirm"
                disabled={busy}
                onClick={() => deleteDwfSaved(item.name, scope)}
              >
                <span className="codicon codicon-trash" /> {t('settings.dwf.deleteConfirm')}
              </button>
              <button className="dwf-saved-row__btn" onClick={() => setConfirmingDelete(false)}>
                {t('settings.dwf.cancel')}
              </button>
            </>
          ) : (
            <button
              className="dwf-saved-row__btn dwf-saved-row__btn--danger"
              disabled={busy}
              onClick={() => setConfirmingDelete(true)}
            >
              <span className="codicon codicon-trash" /> {t('settings.dwf.delete')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** 详情视图：script 代码块 + mermaid 图（官方 get 投影；mermaid 在场才渲染）*/
function SavedDetail() {
  const { t } = useTranslation()
  const detail = useStore((s) => s.dwfSavedDetail)
  const loading = useStore((s) => s.dwfSavedDetailLoading)
  const error = useStore((s) => s.dwfSavedDetailError)
  const closeDwfSaved = useStore((s) => s.closeDwfSaved)

  if (loading) {
    return (
      <div className="dwf-saved-detail">
        <div className="dwf-saved-detail__loading">
          <span className="codicon codicon-loading spin" /> {t('settings.dwf.loadingDetail')}
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="dwf-saved-detail">
        <div className="dwf-saved-detail__head">
          <button className="dwf-saved-detail__back" onClick={closeDwfSaved} title={t('settings.dwf.backToList')}>
            <span className="codicon codicon-arrow-left" />
          </button>
        </div>
        <div className="dwf-saved-detail__error">{error}</div>
      </div>
    )
  }

  if (!detail) return null
  const mermaid = typeof detail.mermaid === 'string' ? detail.mermaid.trim() : ''

  return (
    <div className="dwf-saved-detail">
      <div className="dwf-saved-detail__head">
        <button className="dwf-saved-detail__back" onClick={closeDwfSaved} title={t('settings.dwf.backToList')}>
          <span className="codicon codicon-arrow-left" />
        </button>
        <span className="dwf-saved-detail__name">{detail.name}</span>
        <span className={cx('dwf-saved-row__scope', detail.scope === 'global' ? 'global' : 'project')}>
          {t(`settings.dwf.scope.${detail.scope === 'global' ? 'global' : 'project'}`)}
        </span>
      </div>
      <div className="dwf-saved-detail__path" title={detail.path}>{detail.path}</div>

      <div className="dwf-saved-detail__section-title">{t('settings.dwf.description')}</div>
      <div className="dwf-saved-detail__desc">{detail.meta?.description}</div>

      {mermaid && (
        <>
          <div className="dwf-saved-detail__section-title">{t('settings.dwf.mermaid')}</div>
          <div className="dwf-saved-detail__mermaid">
            <MermaidBlock code={mermaid} />
          </div>
        </>
      )}

      <div className="dwf-saved-detail__section-title">{t('settings.dwf.script')}</div>
      <div className="dwf-saved-detail__script">
        <pre><code>{detail.script}</code></pre>
      </div>
    </div>
  )
}

export function SavedWorkflowsPanel() {
  const { t } = useTranslation()
  const list = useStore((s) => s.dwfSavedList)
  const invalid = useStore((s) => s.dwfSavedInvalid)
  const loading = useStore((s) => s.dwfSavedLoading)
  const error = useStore((s) => s.dwfSavedError)
  const notice = useStore((s) => s.dwfSavedNotice)
  const detailOpen = useStore((s) => s.dwfSavedDetail !== null || s.dwfSavedDetailLoading || s.dwfSavedDetailError !== null)
  const loadDwfSaved = useStore((s) => s.loadDwfSaved)

  useEffect(() => {
    if (list === null && !loading) loadDwfSaved()
  }, [list, loading, loadDwfSaved])

  return (
    <div className="dwf-saved">
      <div className="dwf-saved__toolbar">
        <span className="dwf-saved__hint">{t('settings.dwf.hint')}</span>
        <button
          className="dwf-saved__icon-btn"
          onClick={() => loadDwfSaved()}
          disabled={loading}
          title={t('settings.dwf.refresh')}
        >
          <span className={cx('codicon', loading ? 'codicon-loading spin' : 'codicon-refresh')} />
        </button>
      </div>

      {error && <div className="dwf-saved__error">{error}</div>}
      {notice && <div className="dwf-saved__notice">{notice}</div>}

      {detailOpen ? (
        <SavedDetail />
      ) : loading && list === null ? (
        <div className="dwf-saved__loading">
          <span className="codicon codicon-loading spin" /> {t('settings.dwf.loading')}
        </div>
      ) : (list ?? []).length === 0 && (invalid ?? []).length === 0 ? (
        <div className="dwf-saved__empty">
          <span className="codicon codicon-repo-forked" />
          <div>{t('settings.dwf.empty')}</div>
        </div>
      ) : (
        <>
          <div className="dwf-saved__list">
            {(list ?? []).map((it) => <SavedRow key={`${it.name}@${it.scope}`} item={it} />)}
          </div>
          {(invalid ?? []).map((it) => (
            <div key={it.path} className="dwf-saved__invalid" title={`${it.path} — ${it.reason}`}>
              <span className="codicon codicon-warning" /> {it.path}：{it.reason}
            </div>
          ))}
        </>
      )}
    </div>
  )
}
