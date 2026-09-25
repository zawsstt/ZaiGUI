/**
 * 设置视图（对齐 cc-gui SettingsView 结构）
 *
 * 布局：
 *   ┌─────────────────────────────────────┐
 *   │ [←] 设置            （顶部标题栏）    │  ← 返回图标在标题栏左侧
 *   ├──────┬──────────────────────────────┤
 *   │  📊  │                              │  ← 窄边栏（纯图标，hover tooltip 文字）
 *   │      │      内容区（UsageView）      │
 *   └──────┴──────────────────────────────┘
 *
 * 左侧 nav：「用量查询」「记忆」（预留扩展：常规/模型/MCP…）。
 */

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import { BasicSettingsView } from './BasicSettingsView'
import { OtherSettingsView } from './OtherSettingsView'
import { UsageView } from './UsageView'
import { MemoryView } from './MemoryView'
import { SkillListView } from './SkillListView'
import { McpListView } from './McpListView'
import { ModelListView } from './ModelListView'
import { BrowserSettingsView } from './BrowserSettingsView'
import { AgentListViewV2 } from './AgentListViewV2'
import { AdvancedSettingsView } from './AdvancedSettingsView'
import { PluginMarketPanel } from './PluginMarketPanel'
import { HooksPanel } from './HooksPanel'
import { OffPeakPanel } from './OffPeakPanel'
import { SavedWorkflowsPanel } from './SavedWorkflowsPanel'
import { isInJcef } from '@/ipc/bridge'
import '../styles/settings.less'

type SettingsTab = 'basic' | 'models' | 'usage' | 'memory' | 'skills' | 'agents' | 'mcp' | 'market' | 'browser' | 'advanced' | 'hooks' | 'offpeak' | 'workflows' | 'other'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

interface Props {
  onBack: () => void
}

export function SettingsView({ onBack }: Props) {
  const { t } = useTranslation()
  // dev 辅助：浏览器 mock 验收可带 #basic / #skills / #mcp 直达页签（#mcp/<服务器名> 只取首段）；
  // JCEF 内 hash 恒空不影响生产
  const hashTab = window.location.hash.replace('#', '').split('/')[0] as SettingsTab
  const initialTab: SettingsTab =
    !isInJcef() && ['basic', 'models', 'usage', 'memory', 'skills', 'agents', 'mcp', 'market', 'browser', 'advanced', 'hooks', 'offpeak', 'workflows', 'other'].includes(hashTab)
      ? hashTab
      : 'basic'
  const [tab, setTab] = useState<SettingsTab>(initialTab)

  // 跳转意图消费：AgentSelect 下拉「管理」入口（env 由 BasicSettingsView 消费；
  // 挂载时消费一次即清，避免切走再回重复跳转）
  const pendingSection = useStore((s) => s.pendingSettingsSection)
  const setPendingSection = useStore((s) => s.setPendingSettingsSection)
  useEffect(() => {
    if (pendingSection === 'agents' || pendingSection === 'models') {
      setTab(pendingSection)
      setPendingSection(null)
    }
  }, [pendingSection, setPendingSection])

  // 官方 SettingsPage 分区序（常规/模型/浏览器/子智能体/技能/MCP/Hooks/插件/自动化/
  // 工作流/使用统计/记忆/高级/其他）；「命令」分区官方有、插件侧暂无对应面，列路线图
  const navItems: { key: SettingsTab; icon: string }[] = [
    { key: 'basic', icon: 'codicon-paintcan' },
    { key: 'models', icon: 'codicon-server-process' },
    { key: 'browser', icon: 'codicon-globe' },
    { key: 'agents', icon: 'codicon-robot' },
    { key: 'skills', icon: 'codicon-library' },
    { key: 'mcp', icon: 'codicon-plug' },
    { key: 'hooks', icon: 'codicon-zap' },
    { key: 'market', icon: 'codicon-extension' },
    { key: 'offpeak', icon: 'codicon-moon' },
    { key: 'workflows', icon: 'codicon-repo-forked' },
    { key: 'usage', icon: 'codicon-graph' },
    { key: 'memory', icon: 'codicon-notebook' },
    { key: 'advanced', icon: 'codicon-gear' },
    { key: 'other', icon: 'codicon-ellipsis' },
  ]

  return (
    <div className="settings-view">
      {/* 顶部标题栏（对齐 cc-gui SettingsHeader）*/}
      <header className="settings-view__header">
        <div className="settings-view__header-left">
          <button className="settings-view__back" onClick={onBack} data-tooltip={t('settings.backToChat')}>
            <span className="codicon codicon-arrow-left" />
          </button>
          <h2 className="settings-view__title">{t('settings.title')}</h2>
        </div>
      </header>

      <div className="settings-view__main">
        {/* 左侧导航：官方 SettingsPage 命名文本导航形态（M6 前为纯图标窄栏） */}
        <aside className="settings-view__sidebar">
          {navItems.map((it) => (
            <button
              key={it.key}
              className={cx('settings-view__nav-item', tab === it.key && 'active')}
              onClick={() => setTab(it.key)}
              aria-label={t(`settings.tabs.${it.key}`)}
            >
              <span className={cx('codicon', it.icon)} />
              <span className="settings-view__nav-label">{t(`settings.tabs.${it.key}`)}</span>
            </button>
          ))}
        </aside>

        {/* 右侧内容区 */}
        <main className="settings-view__content">
          {tab === 'basic' && <BasicSettingsView />}
          {tab === 'models' && <ModelListView />}
          {tab === 'usage' && <UsageView />}
          {tab === 'memory' && <MemoryView />}
          {tab === 'skills' && <SkillListView />}
          {tab === 'agents' && <AgentListViewV2 />}
          {tab === 'mcp' && <McpListView />}
          {tab === 'market' && <PluginMarketPanel />}
          {tab === 'browser' && <BrowserSettingsView />}
          {tab === 'advanced' && <AdvancedSettingsView />}
          {tab === 'hooks' && <HooksPanel />}
          {tab === 'offpeak' && <OffPeakPanel />}
          {tab === 'workflows' && <SavedWorkflowsPanel />}
          {tab === 'other' && <OtherSettingsView />}
        </main>
      </div>
    </div>
  )
}
