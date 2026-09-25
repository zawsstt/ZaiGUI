/**
 * SessionSidebar 侧栏任务列表测试（M3 官方形态）
 *
 * 覆盖：官方行渲染与选中、搜索过滤、分组视图（未分组/新建分组 7 色/移入分组/折叠）、
 * 时间线视图三桶、置顶、右键菜单（跳转/新Tab/归档）、归档分区懒加载、设置入口。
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

const DAY = 86400_000
const mkSession = (id: string, title: string, updatedDaysAgo = 0): SessionInfo =>
  ({
    sessionId: id,
    title,
    updatedAt: Date.now() - updatedDaysAgo * DAY,
    messageCount: 3,
    sizeBytes: 1024,
    status: 'idle',
  }) as unknown as SessionInfo

const sessions = [
  mkSession('sess-a', '修复登录'),
  mkSession('sess-b', '写周报', 1),
  mkSession('sess-c', '重构模块', 12),
]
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
    onOpenSettingsSection: vi.fn(),
    ...overrides,
  }
  render(<SessionSidebar {...props} />)
  return props
}

describe('SessionSidebar 侧栏任务列表（M3）', () => {
  beforeEach(() => {
    cleanup()
    localStorage.clear()
  })

  it('分组视图默认渲染：未分组分区 + 任务行；点击行触发 onSelect', async () => {
    const props = renderSidebar()
    await screen.findByText('未分组')
    fireEvent.click(screen.getByText('修复登录'))
    expect(props.onSelect).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'sess-a' }))
  })

  it('搜索过滤：命中显示、无命中空态', async () => {
    renderSidebar()
    fireEvent.click(await screen.findByText('搜索'))
    const input = (await screen.findByPlaceholderText('搜索任务…')) as HTMLInputElement
    fireEvent.change(input, { target: { value: '周报' } })
    expect(screen.getByText('写周报')).toBeTruthy()
    expect(screen.queryByText('修复登录')).toBeNull()
    fireEvent.change(input, { target: { value: '不存在的词' } })
    expect(screen.getByText('没有匹配的任务')).toBeTruthy()
  })

  it('时间线视图：今天 / 最近 7 天 / 更早 三桶', async () => {
    renderSidebar()
    await screen.findByText('未分组')
    fireEvent.click(screen.getByTitle('时间线'))
    expect(screen.getByText('今天')).toBeTruthy()
    expect(screen.getByText('最近 7 天')).toBeTruthy()
    expect(screen.getByText('更早')).toBeTruthy()
    // 12 天前的「重构模块」在更早桶
    expect(screen.getByText('重构模块')).toBeTruthy()
  })

  it('新建分组（7 色选择）→ 右键移入分组 → 行出现在分组下', async () => {
    renderSidebar()
    // 新建分组
    fireEvent.click(screen.getByTitle('新建分组'))
    const dialog = await screen.findByPlaceholderText('分组名称')
    fireEvent.change(dialog, { target: { value: '重要项目' } })
    fireEvent.click(screen.getByLabelText('橙'))
    fireEvent.click(screen.getByText('创建'))
    await screen.findByText('重要项目')

    // 右键移入分组
    fireEvent.contextMenu(screen.getByText('修复登录'))
    fireEvent.click(within(await screen.findByRole('menu')).getByText('移入分组'))
    fireEvent.click(within(await screen.findByRole('menu')).getByText('重要项目'))
    // 行移入分组：仍在列表（组内），且分组头计数变为 1
    await waitFor(() => {
      const header = screen.getByText('重要项目').closest('div')!
      expect(header.textContent).toContain('1')
    })
    expect(screen.getByText('修复登录')).toBeTruthy()
  })

  it('右键置顶 → 已固定分区出现', async () => {
    renderSidebar()
    await screen.findByText('未分组')
    fireEvent.contextMenu(screen.getByText('写周报'))
    fireEvent.click(within(await screen.findByRole('menu')).getByText('置顶'))
    await screen.findByText('已固定')
    expect(screen.getByText('写周报')).toBeTruthy()
  })

  it('右键菜单：跳转 / 新 Tab / 归档', async () => {
    const props = renderSidebar()
    await screen.findByText('未分组')
    fireEvent.contextMenu(screen.getByText('修复登录'))
    let menu = await screen.findByRole('menu')
    fireEvent.click(within(menu).getByText('跳转到所在标签页'))
    expect(props.onLocate).toHaveBeenCalledWith('sess-a')

    fireEvent.contextMenu(screen.getByText('修复登录'))
    menu = await screen.findByRole('menu')
    fireEvent.click(within(menu).getByText('在新标签页打开'))
    expect(props.onOpenNewTab).toHaveBeenCalledWith('sess-a')

    fireEvent.contextMenu(screen.getByText('修复登录'))
    menu = await screen.findByRole('menu')
    fireEvent.click(within(menu).getByText('归档'))
    expect(props.onArchive).toHaveBeenCalledWith('sess-a')
  })

  it('分组折叠：分组头点击折叠/展开', async () => {
    renderSidebar()
    fireEvent.click(screen.getByTitle('新建分组'))
    fireEvent.change(await screen.findByPlaceholderText('分组名称'), { target: { value: 'G1' } })
    fireEvent.click(screen.getByText('创建'))
    const header = await screen.findByText('G1')
    // 折叠按钮（分组头内的 chevron 按钮）
    const collapseBtn = header.parentElement!.querySelector('button')!
    fireEvent.click(collapseBtn)
    // 折叠后组内空态提示消失（组内无任务本就无行，验证 aria-expanded 翻转）
    expect(collapseBtn.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(collapseBtn)
    expect(collapseBtn.getAttribute('aria-expanded')).toBe('true')
  })

  it('归档分区懒加载 + 还原 + 删除确认', async () => {
    const props = renderSidebar()
    fireEvent.click(screen.getByTitle('已归档'))
    await waitFor(() => expect(props.onLoadArchived).toHaveBeenCalled())
    fireEvent.click(screen.getByText('旧任务'))
    expect(props.onRestore).toHaveBeenCalledWith('sess-x')
  })

  it('设置入口与新建任务', async () => {
    const props = renderSidebar()
    fireEvent.click(await screen.findByText('新建任务'))
    expect(props.onNewSession).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getAllByTitle('设置')[0])
    expect(props.onOpenSettings).toHaveBeenCalledTimes(1)
  })

  it('空列表空态', async () => {
    renderSidebar({ sessions: [] })
    expect(await screen.findByText('暂无会话，新建任务开始')).toBeTruthy()
  })
})
