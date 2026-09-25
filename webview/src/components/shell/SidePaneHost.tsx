/**
 * SidePaneHost — 右侧面板宿主（M5，官方 AnimatedSidePanePanel 的插件适配版）
 *
 * 官方参照（packages/ui/src/app-shell/AnimatedSidePanePanel.tsx + SidePaneTabTrigger.tsx，
 * Apache-2.0）：会话列右侧多功能面板，tab 切换 + 关闭。插件首发两 tab：
 *   - 工作流：DwfRunsContent（run 列表/时间线/恢复）
 *   - 后台任务：BackgroundTasksContent（五类任务聚合/取消）
 * 浏览器为 IDE 原生分栏（Kotlin JBCefBrowser，非本 React 树可承载）——tab 位放
 * 「打开浏览器」按钮走 toggleBrowserPane op（混合决策）。
 *
 * 开关互斥：切 tab 时关另一路；顶栏入口按钮（各自 store 标志）继续生效。
 * 计划审批/子代理详情维持弹窗形态（审批是阻塞交互，官方 Plan 面板为只读详情，
 * 迁移列入 2.1 路线图）。
 */

import { useTranslation } from 'react-i18next'
import { XIcon, WorkflowIcon, LayersIcon, GlobeIcon } from 'lucide-react'
import { useStore } from '@/store/useStore'
import { sendToJava } from '@/ipc/bridge'
import { DwfRunsContent } from '@/components/DwfRunsPanel'
import { BackgroundTasksContent } from '@/components/BackgroundTasksPanel'

export function SidePaneHost() {
  const { t } = useTranslation()
  const dwfOpen = useStore((s) => s.dwfRunsPanelOpen)
  const bgtOpen = useStore((s) => s.bgTaskPanelOpen)
  const setDwfRunsPanelOpen = useStore((s) => s.setDwfRunsPanelOpen)
  const setBgTaskPanelOpen = useStore((s) => s.setBgTaskPanelOpen)

  // 互斥：工作流优先展示；两路都关时整块卸载
  const active: 'workflows' | 'tasks' | null = dwfOpen ? 'workflows' : bgtOpen ? 'tasks' : null
  if (active == null) return null

  const close = () => {
    setDwfRunsPanelOpen(false)
    setBgTaskPanelOpen(false)
  }

  const tabBtn = (label: string, Icon: typeof WorkflowIcon, on: boolean, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      aria-selected={on}
      role="tab"
      className={`flex h-7 items-center gap-1.5 rounded-md px-2 text-ui-caption transition-colors ${
        on ? 'bg-selected text-foreground' : 'text-foreground-subtle hover:bg-surface-hover hover:text-foreground'
      }`}
    >
      <Icon className="size-3.5" />
      {label}
    </button>
  )

  return (
    <div
      data-plugin-side-pane="true"
      className="flex h-full w-[360px] max-w-[50%] flex-none flex-col overflow-hidden border-l border-border bg-panel"
      role="complementary"
      aria-label={t('shell.sidePane.title')}
    >
      {/* tab 条（官方 SidePaneTabTrigger 形态） */}
      <div className="flex h-10 flex-none items-center gap-1 border-b border-border px-2">
        {tabBtn(t('shell.sidePane.workflows'), WorkflowIcon, active === 'workflows', () => {
          setBgTaskPanelOpen(false)
          setDwfRunsPanelOpen(true)
        })}
        {tabBtn(t('shell.sidePane.tasks'), LayersIcon, active === 'tasks', () => {
          setDwfRunsPanelOpen(false)
          setBgTaskPanelOpen(true)
        })}
        <div className="flex-1" />
        {/* 浏览器：IDE 原生分栏（非本树可承载），入口按钮形态保留在 tab 位 */}
        <button
          type="button"
          onClick={() => sendToJava({ op: 'toggleBrowserPane' })}
          className="flex size-6 items-center justify-center rounded-md text-foreground-subtle transition-colors hover:bg-hover hover:text-foreground"
          title={t('chat.header.browser')}
        >
          <GlobeIcon className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={close}
          className="flex size-6 items-center justify-center rounded-md text-foreground-subtle transition-colors hover:bg-hover hover:text-foreground"
          aria-label={t('shell.sidePane.close')}
          title={t('shell.sidePane.close')}
        >
          <XIcon className="size-3.5" />
        </button>
      </div>

      {/* 内容区 */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {active === 'workflows' ? <DwfRunsContent /> : <BackgroundTasksContent />}
      </div>
    </div>
  )
}
