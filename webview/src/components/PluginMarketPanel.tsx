/**
 * 插件市场面板（设置页「市场」条目；元素级对齐官方客户端，规格 docs/style-spec-official.md §2）
 *
 * 数据流经 JS 桥 pluginMarket* op 族（Kotlin W2-C 转发官方 plugins/* 方法族）：
 *   - pluginMarketList        → { plugins, marketplaces }（installed 区分已装/远端）
 *   - pluginMarketInstall / Uninstall / Update / SetEnabled → { ok, message? }
 *     操作回包后 store 自动重拉清单；结果进面板内提示条（成功/失败带服务端 message）
 *
 * 官方布局（§2 自上而下）：
 *   页头 = 分段切换 `插件 n｜MCP n｜技能 n`（选中亮底；MCP/技能计数读对应 store 清单，
 *          取不到显示无数字纯文字；点按走现有 hash 路由 #mcp/#skills 跳对应设置页签）
 *          + 右侧搜索框（客户端过滤名称+描述，忽略大小写，两组即时过滤）
 *   「已安装 n」分组（组头右侧刷新钮）+「市场可安装」分组（行卡展开后安装按钮）
 *   行卡 = 40×40 圆角 10 彩色图标方（名称 hash → 柔和色板底 + 白 codicon 20px）
 *          + 名称(13/600)/描述(12 次级色，超长省略) + 来源徽章（描边 pill）+ iOS 式启停开关
 *   市场源清单弱化为次级行式
 * pluginMarketConfigure op 已在 store 侧备好（无 UI 入口，后续配置弹窗再挂）。
 */

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import type { PluginMarketItem } from '@/types/messages'
import '../styles/plugin-market.less'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** 行卡图标柔和色板（8 色低饱和系，与官方暗色主题取色同族；白 codicon 压底可读）*/
const ICON_PALETTE = ['#5b8def', '#45b881', '#ec8b33', '#9b8cf0', '#e5695e', '#45aebf', '#c473ae', '#6f9e64']

/** 插件名 hash → 色板取色（稳定映射：同名恒同色）*/
function nameColor(name: string): string {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0
  return ICON_PALETTE[Math.abs(h) % ICON_PALETTE.length]
}

/**
 * 页头分段切换项（规格 §2.1：计数徽章式 segmented control，选中项亮底）。
 * 插件=本页（active）；MCP/技能=跳转对应设置页签——走现有 hash 路由（App/SettingsView
 * 挂载时消费的 #mcp/#skills 直达键，此处只读复用，不改路由实现）。
 */
function SegItem({ label, count, active, jumpTab }: { label: string; count?: number; active?: boolean; jumpTab?: 'mcp' | 'skills' }) {
  return (
    <button
      type="button"
      className={cx('plugin-market__seg-item', active && 'active')}
      onClick={jumpTab ? () => { window.location.hash = `#${jumpTab}` } : undefined}
    >
      {label}
      {typeof count === 'number' && <span className="plugin-market__seg-count">{count}</span>}
    </button>
  )
}

/** 插件行卡（已装：启停开关 + 展开后更新/卸载；远端：展开后安装）*/
function PluginCard({ plugin, busy }: { plugin: PluginMarketItem; busy: boolean }) {
  const { t } = useTranslation()
  const pluginMarketOp = useStore((s) => s.pluginMarketOp)
  const [expanded, setExpanded] = useState(false)

  return (
    <div className={cx('pm-card', plugin.installed && !plugin.enabled && 'off')}>
      <div className="pm-card__header" onClick={() => setExpanded(!expanded)}>
        <span className="pm-card__avatar" style={{ background: nameColor(plugin.name) }} aria-hidden>
          <span className="codicon codicon-extension" />
        </span>
        <span className="pm-card__meta">
          <span className="pm-card__name-row">
            <span className="pm-card__name">{plugin.name}</span>
            {plugin.version && <span className="pm-card__version" title={t('settings.market.version')}>v{plugin.version}</span>}
          </span>
          {plugin.description && <span className="pm-card__desc">{plugin.description}</span>}
        </span>
        {plugin.marketplace && <span className="pm-card__badge">{plugin.marketplace}</span>}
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
        <span className={cx('codicon pm-card__chevron', expanded && 'open', 'codicon-chevron-right')} />
      </div>
      {expanded && (
        <div className="pm-card__body">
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
  // 分段计数（规格 §2.1）：插件=本面板条数；MCP/技能=对应 store 清单计数
  // （对应设置页签访问过才有数据；null 时 SegItem 不渲染数字、显示纯文字）
  const mcpCount = useStore((s) => s.mcpServers?.length)
  const skillCount = useStore((s) => s.skills?.length)
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (!market && !loading) loadPluginMarket()
  }, [market, loading, loadPluginMarket])

  const plugins = market?.plugins ?? []
  const marketplaces = market?.marketplaces ?? []
  // 搜索为客户端过滤（规格 §2.6）：名称+描述 contains，忽略大小写，输入即过滤两组
  const q = query.trim().toLowerCase()
  const match = (p: PluginMarketItem) =>
    !q || p.name.toLowerCase().includes(q) || (p.description ?? '').toLowerCase().includes(q)
  const installed = plugins.filter((p) => p.installed && match(p))
  const remote = plugins.filter((p) => !p.installed && match(p))
  const searchNoMatch = q.length > 0 && installed.length === 0 && remote.length === 0

  return (
    <div className="plugin-market">
      {/* 页头（规格 §2.1）：左分段切换 + 右搜索框 */}
      <div className="plugin-market__head">
        <div className="plugin-market__seg">
          <SegItem label={t('settings.market.segPlugins')} count={plugins.length} active />
          <SegItem label={t('settings.market.segMcp')} count={mcpCount} jumpTab="mcp" />
          <SegItem label={t('settings.market.segSkills')} count={skillCount} jumpTab="skills" />
        </div>
        <div className="plugin-market__search">
          <span className="codicon codicon-search" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('settings.market.searchPlaceholder')}
            aria-label={t('settings.market.searchPlaceholder')}
          />
        </div>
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
      ) : searchNoMatch ? (
        <div className="plugin-market__empty plugin-market__empty--search">
          <span className="codicon codicon-search" />
          <div>{t('settings.market.noResults')}</div>
        </div>
      ) : (
        <>
          {/* 已安装组（规格 §2.2）：组头 `已安装 n` 粗体 + 右侧刷新钮 */}
          <div className="plugin-market__group-head">
            <span className="plugin-market__group">{t('settings.market.groupInstalled')}</span>
            <span className="plugin-market__group-count">{installed.length}</span>
            <button
              className="plugin-market__icon-btn"
              onClick={() => loadPluginMarket()}
              disabled={loading}
              title={t('settings.market.refreshTitle')}
            >
              <span className={cx('codicon', loading ? 'codicon-loading spin' : 'codicon-refresh')} />
            </button>
          </div>
          {installed.length > 0 && (
            <div className="plugin-market__list">
              {installed.map((p) => (
                <PluginCard key={p.id} plugin={p} busy={busyId === p.id} />
              ))}
            </div>
          )}
          {/* 市场可安装组（规格 §2.4）：同款行卡 + 展开后安装按钮 */}
          {remote.length > 0 && (
            <>
              <div className="plugin-market__group-head">
                <span className="plugin-market__group">{t('settings.market.groupRemote')}</span>
                <span className="plugin-market__group-count">{remote.length}</span>
              </div>
              <div className="plugin-market__list">
                {remote.map((p) => (
                  <PluginCard key={p.id} plugin={p} busy={busyId === p.id} />
                ))}
              </div>
            </>
          )}
        </>
      )}

      {/* 市场源清单（规格 §2.5）：弱化为次级行式 */}
      {marketplaces.length > 0 && (
        <div className="plugin-market__marketplaces">
          <div className="plugin-market__marketplaces-title">{t('settings.market.marketplaces')}</div>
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
