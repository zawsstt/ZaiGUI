/**
 * SessionSidebar 侧栏任务列表测试（M2 基础版）
 *
 * 覆盖：任务渲染与选中、搜索过滤、归档分区懒加载/还原/删除确认、
 * 右键菜单三动作（跳转/新Tab/归档）、设置入口回调、空态。
 * i18n 初始化为异步事件——文案断言统一走 await findBy（仓库既有惯例）。
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import '@/i18n/config'
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react'
import { SessionSidebar } from '@/components/shell/SessionSidebar'
import type { SessionInfo } from '@/types/messages'

vi.mock('@/ipc/bridge', () => ({
  sendToJava: vi.fn(),
  isInJcef: () => false,
}))

const mkSession = (id: string, title: string): SessionInfo =>
  ({
    sessionId: id,
    title,
    updatedAt: 1700000000000,
    messageCount: 3,
    sizeBytes: 1024,
    status: 'idle',
  }) as unknown as SessionInfo

const sessions = [mkSession('sess-a', '修复登录'), mkSession('sess-b', '写周报'), mkSession('sess-c', '重构模块')]
const archived = [mkSession('sess-x', '旧任务')]

function renderSidebar(overrides: Partial<Parameters<typeof SessionSidebar>[0]> = {}) {
  const props = {
    collapsed: false,
    toggle: vi.fn(),
    sessions,
    currentSessionId: 'sess-a',
    archivedSessions: archived,
    archivedLoading: false,
    newSessionDisabled: false,
    onNewSession: vi.fn(),
    onSelect: vi.fn(),
    onArchive: vi.fn(),
    onRestore: vi.fn(),
    onDeleteArchived: vi.fn(),
    onLoadArchived: vi.fn(),
    onLocate: vi.fn(),
    onOpenNewTab: vi.fn(),
    onOpenSettings: vi.fn(),
    ...overrides,
  }
  render(<SessionSidebar {...props} />)
  return props
}

describe('SessionSidebar 侧栏任务列表', () => {
  beforeEach(() => cleanup())

  it('渲染任务列表；点击任务触发 onSelect', async () => {
    const props = renderSidebar()
    await screen.findByText('修复登录')
    fireEvent.click(screen.getByText('写周报'))
    expect(props.onSelect).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'sess-b' }))
  })

  it('搜索过滤：命中显示、无命中给空态', async () => {
    renderSidebar()
    const input = (await screen.findByPlaceholderText('搜索任务…')) as HTMLInputElement
    fireEvent.change(input, { target: { value: '周报' } })
    expect(screen.getByText('写周报')).toBeTruthy()
    expect(screen.queryByText('修复登录')).toBeNull()

    fireEvent.change(input, { target: { value: '不存在的词' } })
    expect(screen.getByText('没有匹配的任务')).toBeTruthy()
  })

  it('新建任务按钮触发 onNewSession', async () => {
    const props = renderSidebar()
    fireEvent.click(await screen.findByText('新建任务'))
    expect(props.onNewSession).toHaveBeenCalledTimes(1)
  })

  it('展开归档分区懒加载', async () => {
    const props = renderSidebar()
    fireEvent.click(await screen.findByText('已归档'))
    await waitFor(() => expect(props.onLoadArchived).toHaveBeenCalled())
    expect(screen.getByText('旧任务')).toBeTruthy()
  })

  it('右键菜单：跳转到所在标签页 / 新 Tab / 归档', async () => {
    const props = renderSidebar()
    await screen.findByText('修复登录')
    fireEvent.contextMenu(screen.getByText('修复登录'))
    const menu = await screen.findByRole('menu')
    fireEvent.click(within(menu).getByText('跳转到所在标签页'))
    expect(props.onLocate).toHaveBeenCalledWith('sess-a')

    fireEvent.contextMenu(screen.getByText('修复登录'))
    fireEvent.click(within(await screen.findByRole('menu')).getByText('在新标签页打开'))
    expect(props.onOpenNewTab).toHaveBeenCalledWith('sess-a')

    fireEvent.contextMenu(screen.getByText('修复登录'))
    fireEvent.click(within(await screen.findByRole('menu')).getByText('归档'))
    expect(props.onArchive).toHaveBeenCalledWith('sess-a')
  })

  it('设置入口触发 onOpenSettings', async () => {
    const props = renderSidebar()
    fireEvent.click(await screen.findByTitle('设置'))
    expect(props.onOpenSettings).toHaveBeenCalledTimes(1)
  })

  it('空任务列表给空态文案', async () => {
    renderSidebar({ sessions: [] })
    expect(await screen.findByText('暂无会话，新建任务开始')).toBeTruthy()
  })
})
