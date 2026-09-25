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
import type { LucideIcon } from 'lucide-react'
import {
  Settings2Icon,
  PackageIcon,
  Globe2Icon,
  BrainIcon,
  BotIcon,
  BlocksIcon,
  CableIcon,
  WandSparklesIcon,
  AlarmClockIcon,
  AnchorIcon,
  BarChart3Icon,
  WorkflowIcon,
  WrenchIcon,
  EllipsisIcon,
} from 'lucide-react'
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
    if (pendingSection === 'agents' || pendingSection === 'models' || pendingSection === 'offpeak' || pendingSection === 'market') {
      setTab(pendingSection)
      setPendingSection(null)
    }
  }, [pendingSection, setPendingSection])

  // 官方 SettingsPage 三组导航（settingsPageConfig.ts，2.0.3 对齐）：
  // 基础设置=常规/模型设置/浏览器控制；Agent 能力=记忆/子智能体/插件/MCP 服务器/
  // 技能/自动化(Beta)/钩子；数据与统计=使用统计。官方「外观/命令/电脑控制/快捷键/
  // 索引库/引导」暂无对应面列路线图；「插件扩展」为插件自有分区（非官方组，明示区分）
  const navGroups: { titleKey: string; items: { key: SettingsTab; icon: LucideIcon; beta?: boolean }[] }[] = [
    {
      titleKey: 'settings.groups.basics',
      items: [
        { key: 'basic', icon: Settings2Icon },
        { key: 'models', icon: PackageIcon },
        { key: 'browser', icon: Globe2Icon },
      ],
    },
    {
      titleKey: 'settings.groups.agentCapabilities',
      items: [
        { key: 'memory', icon: BrainIcon },
        { key: 'agents', icon: BotIcon },
        { key: 'market', icon: BlocksIcon },
        { key: 'mcp', icon: CableIcon },
        { key: 'skills', icon: WandSparklesIcon },
        { key: 'offpeak', icon: AlarmClockIcon, beta: true },
        { key: 'hooks', icon: AnchorIcon },
      ],
    },
    {
      titleKey: 'settings.groups.dataAndStats',
      items: [{ key: 'usage', icon: BarChart3Icon }],
    },
    {
      titleKey: 'settings.groups.pluginExtras',
      items: [
        { key: 'workflows', icon: WorkflowIcon },
        { key: 'advanced', icon: WrenchIcon },
        { key: 'other', icon: EllipsisIcon },
      ],
    },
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
        {/* 左侧导航：官方 SettingsPage 三组命名导航（SettingsSidebarButton 形态：
            h-8 rounded-xl gap-2 px-2.5，选中 bg-surface-hover；组标题 subtlest） */}
        <aside className="settings-view__sidebar">
          {navGroups.map((group) => (
            <div key={group.titleKey} className="settings-view__nav-group">
              <div className="settings-view__nav-group-title">{t(group.titleKey)}</div>
              {group.items.map((it) => (
                <button
                  key={it.key}
                  className={cx('settings-view__nav-item', tab === it.key && 'active')}
                  onClick={() => setTab(it.key)}
                  aria-label={t(`settings.tabs.${it.key}`)}
                >
                  <it.icon className="settings-view__nav-icon" aria-hidden="true" />
                  <span className="settings-view__nav-label">{t(`settings.tabs.${it.key}`)}</span>
                  {it.beta && <span className="settings-view__nav-beta">Beta</span>}
                </button>
              ))}
            </div>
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
