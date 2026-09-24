/**
 * 工作区 hooks 信任审核对话（P1-W2B）
 *
 * 消费 Wave1 的时间线 workspace_hook_review 卡：卡上「去审核」打开本对话
 * （store.hookTrustReview 驱动，App 挂载）。展示工作区路径、来源文件与待审核
 * hooks 清单（事件/类型/命令/超时/执行模式），决定经 hooksTrustGrant op：
 *   允许 = { grant: true }（信任持久化）；拒绝 = { grant: false }（fail-closed，
 *   工作区 hooks 保持 blocked_untrusted，不做任何默认放行）。
 * 应答 ok 后 store 把对应时间线卡标记 resolved（trusted/denied）并关闭本对话。
 */

import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import type { WorkspaceHookReviewItem } from '@/types/messages'
import '../styles/hook-trust-review.less'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** 单条待审核 hook（命令等敏感信息完整展示——审核就是要看清要放行什么）*/
function ReviewItemRow({ item }: { item: WorkspaceHookReviewItem }) {
  const { t } = useTranslation()
  const timeout = item.resolvedTimeoutMs != null ? `${Math.round(item.resolvedTimeoutMs / 1000)}s` : null
  return (
    <div className={cx('htr-item', item.configuredEnabled === false && 'off')}>
      <div className="htr-item__head">
        <span className={cx('codicon htr-item__icon', item.type === 'process' ? 'codicon-terminal' : 'codicon-terminal-cmd')} />
        <span className="htr-item__name" title={item.displayName}>{item.displayName}</span>
        <span className="htr-item__event">{t(`settings.hooks.events.${item.event}`, { defaultValue: item.event })}</span>
        {item.matcher && <span className="htr-item__matcher" title={t('chat.hookTrust.matcher')}>/{item.matcher}/</span>}
        <span className="htr-item__type">{item.type === 'process' ? t('settings.hooks.typeProcess') : t('settings.hooks.typeCommand')}</span>
        {timeout && <span className="htr-item__timeout" title={t('settings.hooks.timeoutTitle')}>{timeout}</span>}
        {item.executionMode && <span className="htr-item__mode">{item.executionMode}</span>}
      </div>
      <code className="htr-item__command" title={item.displayCommand}>{item.displayCommand}</code>
      {item.sourcePath && <div className="htr-item__source" title={item.sourcePath}>{item.sourcePath}</div>}
      {item.configuredEnabled === false && (
        <div className="htr-item__off-note">{t('chat.hookTrust.entryDisabled')}</div>
      )}
    </div>
  )
}

export function HookTrustReviewDialog() {
  const { t } = useTranslation()
  const review = useStore((s) => s.hookTrustReview)
  const grantHookTrust = useStore((s) => s.grantHookTrust)
  const closeHookTrustReview = useStore((s) => s.closeHookTrustReview)

  if (!review) return null
  const n = review.notice
  const items = n.items ?? []

  return (
    <div className="htr-overlay">
      <div className="htr-dialog" role="dialog" aria-label={t('chat.hookTrust.title')}>
        <div className="htr-dialog__header">
          <span className="codicon codicon-shield" />
          <span className="htr-dialog__title">{t('chat.hookTrust.title')}</span>
          <button className="htr-dialog__close" onClick={closeHookTrustReview} aria-label={t('chat.hookTrust.close')}>
            <span className="codicon codicon-close" />
          </button>
        </div>

        <div className="htr-dialog__body">
          <div className="htr-dialog__warn">{t('chat.hookTrust.warn')}</div>

          <div className="htr-dialog__meta-row">
            <span className="htr-dialog__meta-label">{t('chat.hookTrust.workspace')}</span>
            <code className="htr-dialog__workspace" title={n.workspacePath}>{n.workspacePath || n.workspaceLabel || '-'}</code>
          </div>
          <div className="htr-dialog__meta-row">
            <span className="htr-dialog__meta-label">{t('chat.hookTrust.summary')}</span>
            <span className="htr-dialog__meta-value">
              {t('chat.hookTrust.summaryValue', {
                hooks: n.hookCount ?? items.length,
                events: n.eventCount ?? new Set(items.map((i) => i.event)).size,
                pending: n.pendingCount ?? items.length,
              })}
            </span>
          </div>
          {n.sourceFiles && n.sourceFiles.length > 0 && (
            <div className="htr-dialog__meta-row">
              <span className="htr-dialog__meta-label">{t('chat.hookTrust.sourceFiles')}</span>
              <span className="htr-dialog__meta-value htr-dialog__sources" title={n.sourceFiles.join('\n')}>
                {n.sourceFiles.join(' · ')}
              </span>
            </div>
          )}

          <div className="htr-dialog__section-label">{t('chat.hookTrust.hooksSection', { count: items.length })}</div>
          {items.length === 0 ? (
            <div className="htr-dialog__empty">{t('chat.hookTrust.noItems')}</div>
          ) : (
            <div className="htr-dialog__items">
              {items.map((it) => <ReviewItemRow key={it.reviewItemId} item={it} />)}
            </div>
          )}

          {review.error && <div className="htr-dialog__error">{review.error}</div>}
        </div>

        <div className="htr-dialog__footer">
          <div className="htr-dialog__footer-hints">
            <span className="htr-dialog__hint">{t('chat.hookTrust.allowHint')}</span>
            <span className="htr-dialog__hint htr-dialog__hint--danger">{t('chat.hookTrust.denyHint')}</span>
          </div>
          <button
            className="htr-dialog__btn htr-dialog__btn--danger"
            disabled={review.grantBusy}
            onClick={() => grantHookTrust(false)}
          >
            <span className="codicon codicon-block" /> {t('chat.hookTrust.deny')}
          </button>
          <button
            className="htr-dialog__btn htr-dialog__btn--primary"
            disabled={review.grantBusy || n.rawPayload === undefined}
            onClick={() => grantHookTrust(true)}
          >
            <span className={cx('codicon', review.grantBusy ? 'codicon-loading spin' : 'codicon-shield-check')} />
            {t('chat.hookTrust.allow')}
          </button>
        </div>
      </div>
    </div>
  )
}
