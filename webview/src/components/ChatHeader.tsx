/**
 * ChatHeader — 中列薄顶栏（M2 起随三栏壳重构）
 *
 * - 左侧：侧栏开关 + 会话标题（hover 铅笔可编辑 / 刷新 AI 重生成）
 * - 右侧：icon 按钮组（新会话/新Tab/浏览器/后台任务/DWF/搜索）
 * - 历史/设置入口移出（历史=侧栏任务列表；设置=覆盖层，入口在侧栏底部）
 * - 视图切换职责取消：壳内会话区常驻挂载
 */

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TerminalIcon, SmartphoneIcon } from 'lucide-react'
import { sendToJava } from '@/ipc/bridge'
import { useStore } from '@/store/useStore'
import '../styles/header.less'
import { ConfirmDialog } from './ConfirmDialog'
import { BackgroundTasksHeaderButton } from './BackgroundTasksPanel'
import { DwfRunsHeaderButton } from './DwfRunsPanel'

interface Props {
  sessionTitle: string
  /** 侧栏是否可见（M2 起侧栏开关常驻顶栏，折叠后仍可展开） */
  sidebarVisible: boolean
  onToggleSidebar: () => void
  /** 空会话（无对话历史）时置灰新会话按钮——再建只会堆空会话 */
  newSessionDisabled?: boolean
  onNewSession: () => void
  onNewTab: () => void
  /** 浏览器开关：展开/收起本会话内嵌浏览器分栏（AI browser-use 也用它）*/
  onOpenBrowser: () => void
  onSearch: () => void
  /** 手机远控查看二维码弹窗（官方 Remote Control 的局域网直连替代） */
  onOpenRemoteView: () => void
  /** 设置覆盖层入口（2.0.1 回归顶栏：侧栏底部入口可发现性差，且侧栏可折叠） */
  onOpenSettings: () => void
  onTitleChange: (newTitle: string) => void
  /** AI 重新生成会话标题（有对话内容才可点；确认弹窗在组件内）*/
  onRegenerateTitle: () => void
  /** 当前会话是否具备生成条件（存在真实用户消息）*/
  canRegenerateTitle: boolean
  /** 标题生成进行中（按钮转圈，全局单飞）*/
  regeneratingTitle: boolean
}

export function ChatHeader({
  sessionTitle,
  sidebarVisible,
  onToggleSidebar,
  newSessionDisabled = false,
  onNewSession,
  onNewTab,
  onOpenBrowser,
  onSearch,
  onOpenRemoteView,
  onOpenSettings,
  onTitleChange,
  onRegenerateTitle,
  canRegenerateTitle,
  regeneratingTitle,
}: Props) {
  const { t } = useTranslation()
  // 2.2.4 手机 GUI 桥连接状态：绿勾角标 + 点击弹窗内容切换（RemoteViewDialog 内消费）
  const remoteSessionConnected = useStore((s) => s.remoteSessionConnected)

  return (
    <div className="header">
      <div className="header-left">
        <button
          className="icon-button"
          onClick={onToggleSidebar}
          data-tooltip={sidebarVisible ? t('chat.header.hideSidebar') : t('chat.header.showSidebar')}
        >
          <span className="codicon codicon-layout-sidebar-left" />
        </button>
        <SessionTitle
          title={sessionTitle}
          onTitleChange={onTitleChange}
          onRegenerate={onRegenerateTitle}
          canRegenerate={canRegenerateTitle}
          regenerating={regeneratingTitle}
        />
      </div>
      <div className="header-right">
        <button
          className="icon-button"
          onClick={onNewSession}
          disabled={newSessionDisabled}
          data-tooltip={newSessionDisabled ? t('chat.header.newSessionDisabled') : t('chat.header.newSession')}
        >
          <span className="codicon codicon-plus" />
        </button>
        <button className="icon-button" onClick={onNewTab} data-tooltip={t('chat.header.newTab')}>
          <span className="codicon codicon-split-horizontal" />
        </button>
        <button className="icon-button" onClick={onOpenBrowser} data-tooltip={t('chat.header.browser')}>
          <span className="codicon codicon-browser" />
        </button>
        {/* P1-W2B 后台任务统一面板入口（浮层在 App 挂载，运行数徽标随账本刷新）*/}
        <BackgroundTasksHeaderButton />
        {/* P2 DWF 动态工作流 run 面板入口（紧邻后台任务；当前会话 run 枚举）*/}
        <DwfRunsHeaderButton />
        <button className="icon-button" onClick={onSearch} data-tooltip={t('chat.header.searchSession')}>
          <span className="codicon codicon-search" />
        </button>
        {/* 手机远控查看（官方 Remote Control 的局域网直连替代）。
            2.2.5：手机 GUI 桥连上时按钮正下方悬浮绿点（不遮图标本体，一眼可见）；
            点击弹窗内容随之切换为已连接卡片 */}
        <button
          className={`icon-button ${remoteSessionConnected ? 'remote-connected' : ''}`}
          onClick={onOpenRemoteView}
          data-tooltip={remoteSessionConnected ? t('app.remoteView.connectedTitle') : t('app.remoteView.title')}
        >
          <SmartphoneIcon size={16} />
          {remoteSessionConnected && (
            <span className="remote-connected-float" aria-label={t('app.remoteView.connectedTitle')}>
              <svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true">
                <path d="M1.5 5.2 4 7.6 8.6 2.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          )}
        </button>
        {/* 终端入口（官方底部=终端面板，默认收起；插件形态等价物=唤起 IDE 原生终端） */}
        <button
          className="icon-button"
          onClick={() => sendToJava({ op: 'openTerminal' })}
          data-tooltip={t('app.status.openTerminal')}
        >
          <TerminalIcon size={16} />
        </button>
        <button className="icon-button" onClick={onOpenSettings} data-tooltip={t('chat.header.settings')}>
          <span className="codicon codicon-settings-gear" />
        </button>
      </div>
    </div>
  )
}

/** 会话标题：hover 铅笔（编辑）/ 刷新（AI 重新生成，带二次确认）*/
function SessionTitle({
  title,
  onTitleChange,
  onRegenerate,
  canRegenerate,
  regenerating,
}: {
  title: string
  onTitleChange: (t: string) => void
  onRegenerate: () => void
  canRegenerate: boolean
  regenerating: boolean
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState('')
  const [confirmRegen, setConfirmRegen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // 进入编辑态：填入当前标题并自动聚焦全选
  useEffect(() => {
    if (editing) {
      setEditValue(title)
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [editing, title])

  const startEditing = () => setEditing(true)

  const commitEdit = () => {
    setEditing(false)
    const next = editValue.trim().slice(0, 50)
    if (next && next !== title) onTitleChange(next)
  }

  const cancelEdit = () => setEditing(false)

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      commitEdit()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cancelEdit()
    }
  }

  /** blur 时若焦点移入编辑区内部按钮（保存/取消），交给按钮处理，不重复提交 */
  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    const related = e.relatedTarget as HTMLElement | null
    if (related?.closest('.session-title-edit-mode')) return
    commitEdit()
  }

  if (editing) {
    return (
      <div className="session-title-edit-mode" onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          type="text"
          className="session-title-input"
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          maxLength={50}
          spellCheck={false}
          aria-label={t('chat.header.sessionTitleAria')}
        />
        <button className="session-title-save-btn" onClick={commitEdit} aria-label={t('chat.header.saveTitleAria')}>
          <span className="codicon codicon-check" />
        </button>
        <button className="session-title-cancel-btn" onClick={cancelEdit} aria-label={t('chat.header.cancelEditAria')}>
          <span className="codicon codicon-close" />
        </button>
      </div>
    )
  }

  return (
    <div className="session-title-wrapper">
      <div className="session-title" title={title}>
        {title || t('chat.header.untitled')}
      </div>
      <button
        className={`session-title-edit-btn session-title-regen-btn${regenerating ? ' session-title-regen-btn--active' : ''}`}
        onClick={() => setConfirmRegen(true)}
        disabled={!canRegenerate || regenerating}
        aria-label={t('chat.header.regenTitleAria')}
        data-tooltip={canRegenerate ? t('chat.header.regenTitle') : t('chat.header.regenNoContent')}
      >
        <span className="codicon codicon-refresh" />
      </button>
      <button className="session-title-edit-btn" onClick={startEditing} aria-label={t('chat.header.editTitleAria')}>
        <span className="codicon codicon-edit" />
      </button>
      {/* AI 重新生成标题二次确认（覆盖当前标题属破坏性替换，且消耗一次模型调用）*/}
      {confirmRegen && (
        <ConfirmDialog
          title={t('chat.header.regenConfirmTitle')}
          message={t('chat.header.regenConfirmMessage')}
          confirmText={t('chat.header.regenConfirmOk')}
          onConfirm={() => {
            setConfirmRegen(false)
            onRegenerate()
          }}
          onCancel={() => setConfirmRegen(false)}
        />
      )}
    </div>
  )
}
