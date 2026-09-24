/**
 * 插件市场面板（设置页「市场」条目，P1-W2B；风格对齐 McpListView）
 *
 * 数据流经 JS 桥 pluginMarket* op 族（Kotlin W2-C 转发官方 plugins/* 方法族）：
 *   - pluginMarketList        → { plugins, marketplaces }（installed 区分已装/远端）
 *   - pluginMarketInstall / Uninstall / Update / SetEnabled → { ok, message? }
 *     操作回包后 store 自动重拉清单；结果进面板内提示条（成功/失败带服务端 message）
 * 卡片：启停开关（已装）/ 安装（远端）/ 更新 / 卸载；市场源在底部清单展示。
 * pluginMarketConfigure op 已在 store 侧备好（无 UI 入口，后续配置弹窗再挂）。
 */

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import type { PluginMarketItem } from '@/types/messages'
import '../styles/plugin-market.less'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** 插件卡片（已装：启停/更新/卸载；远端：安装）*/
function PluginCard({ plugin, busy }: { plugin: PluginMarketItem; busy: boolean }) {
  const { t } = useTranslation()
  const pluginMarketOp = useStore((s) => s.pluginMarketOp)
  const [expanded, setExpanded] = useState(false)

  return (
    <div className={cx('pm-card', !plugin.installed && 'remote', plugin.installed && !plugin.enabled && 'off')}>
      <div className="pm-card__header" onClick={() => setExpanded(!expanded)}>
        <span className={cx('codicon pm-card__chevron', expanded && 'open', 'codicon-chevron-right')} />
        <span className={cx('codicon pm-card__icon', 'codicon-extension')} />
        <span className="pm-card__name">{plugin.name}</span>
        {plugin.version && <span className="pm-card__version" title={t('settings.market.version')}>v{plugin.version}</span>}
        {plugin.category && <span className="pm-card__category">{plugin.category}</span>}
        <span className={cx('pm-card__state', plugin.installed ? (plugin.enabled ? 'enabled' : 'disabled') : 'remote')}>
          {plugin.installed
            ? (plugin.enabled ? t('settings.market.stateEnabled') : t('settings.market.stateDisabled'))
            : t('settings.market.stateRemote')}
        </span>
        {plugin.marketplace && <span className="pm-card__marketplace" title={plugin.marketplace}>{plugin.marketplace}</span>}
        {plugin.installed && (
          <button
            className={cx('pm-card__switch', plugin.enabled && 'on')}
            role="switch"
            aria-checked={plugin.enabled}
            disabled={busy}
            title={plugin.enabled ? t('settings.market.disable') : t('settings.market.enable')}
            onClick={(e) => {
              e.stopPropagation()
              pluginMarketOp('setEnabled', plugin.id, { enabled: !plugin.enabled })
            }}
          >
            <span className="pm-card__switch-knob" />
          </button>
        )}
      </div>
      {(expanded || !plugin.installed) && (
        <div className="pm-card__body">
          {plugin.description && <div className="pm-card__desc">{plugin.description}</div>}
          <div className="pm-card__actions">
            {!plugin.installed && (
              <button
                className="pm-card__btn pm-card__btn--primary"
                disabled={busy}
                onClick={() => pluginMarketOp('install', plugin.id, plugin.marketplace ? { marketplace: plugin.marketplace } : undefined)}
              >
                <span className={cx('codicon', busy ? 'codicon-loading spin' : 'codicon-cloud-download')} />
                {t('settings.market.install')}
              </button>
            )}
            {plugin.installed && (
              <>
                <button
                  className="pm-card__btn"
                  disabled={busy}
                  onClick={() => pluginMarketOp('update', plugin.id)}
                  title={t('settings.market.updateTitle')}
                >
                  <span className={cx('codicon', busy ? 'codicon-loading spin' : 'codicon-arrow-up')} />
                  {t('settings.market.update')}
                </button>
                <button
                  className="pm-card__btn pm-card__btn--danger"
                  disabled={busy}
                  onClick={() => pluginMarketOp('uninstall', plugin.id)}
                  title={t('settings.market.uninstallTitle')}
                >
                  <span className="codicon codicon-trash" />
                  {t('settings.market.uninstall')}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export function PluginMarketPanel() {
  const { t } = useTranslation()
  const market = useStore((s) => s.pluginMarket)
  const loading = useStore((s) => s.pluginMarketLoading)
  const error = useStore((s) => s.pluginMarketError)
  const busyId = useStore((s) => s.pluginMarketBusyId)
  const notice = useStore((s) => s.pluginMarketNotice)
  const loadPluginMarket = useStore((s) => s.loadPluginMarket)

  useEffect(() => {
    if (!market && !loading) loadPluginMarket()
  }, [market, loading, loadPluginMarket])

  const plugins = market?.plugins ?? []
  const marketplaces = market?.marketplaces ?? []
  const installed = plugins.filter((p) => p.installed)
  const remote = plugins.filter((p) => !p.installed)
  const enabledCount = installed.filter((p) => p.enabled).length

  return (
    <div className="plugin-market">
      <div className="plugin-market__toolbar">
        <span className="plugin-market__hint">{t('settings.market.hint')}</span>
        <button
          className="plugin-market__icon-btn"
          onClick={() => loadPluginMarket()}
          disabled={loading}
          title={t('settings.market.refreshTitle')}
        >
          <span className={cx('codicon', loading ? 'codicon-loading spin' : 'codicon-refresh')} />
        </button>
      </div>

      {error && <div className="plugin-market__error">{t('settings.market.loadFailed', { error })}</div>}

      {notice && (
        <div className={cx('plugin-market__notice', notice.ok ? 'ok' : 'fail')}>
          <span className={cx('codicon', notice.ok ? 'codicon-check' : 'codicon-error')} />
          {notice.ok
            ? (notice.message || t('settings.market.opOk'))
            : t('settings.market.opFailed', { message: notice.message || '' })}
        </div>
      )}

      {loading && !market ? (
        <div className="plugin-market__loading">
          <span className="codicon codicon-loading spin" /> {t('settings.market.loading')}
        </div>
      ) : plugins.length === 0 ? (
        <div className="plugin-market__empty">
          <span className="codicon codicon-extension" />
          <div>{t('settings.market.empty')}</div>
        </div>
      ) : (
        <>
          {installed.length > 0 && (
            <>
              <div className="plugin-market__group">
                {t('settings.market.groupInstalled', { count: installed.length })} · {t('settings.market.groupEnabled', { count: enabledCount })}
              </div>
              <div className="plugin-market__list">
                {installed.map((p) => (
                  <PluginCard key={p.id} plugin={p} busy={busyId === p.id} />
                ))}
              </div>
            </>
          )}
          {remote.length > 0 && (
            <>
              <div className="plugin-market__group">{t('settings.market.groupRemote')}</div>
              <div className="plugin-market__list">
                {remote.map((p) => (
                  <PluginCard key={p.id} plugin={p} busy={busyId === p.id} />
                ))}
              </div>
            </>
          )}
        </>
      )}

      {marketplaces.length > 0 && (
        <div className="plugin-market__marketplaces">
          <div className="plugin-market__group">{t('settings.market.marketplaces')}</div>
          {marketplaces.map((m) => (
            <div key={m.name} className="plugin-market__marketplace" title={m.url ?? m.name}>
              <span className="codicon codicon-globe" />
              <span className="plugin-market__marketplace-name">{m.name}</span>
              {m.url && <span className="plugin-market__marketplace-url">{m.url}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
