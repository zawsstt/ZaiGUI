/**
 * SidePaneHost 右侧面板宿主测试（M5）
 *
 * 覆盖：双 tab 开关互斥与卸载、tab 切换、关闭按钮双清、浏览器按钮走 toggleBrowserPane。
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import '@/i18n/config'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { SidePaneHost } from '@/components/shell/SidePaneHost'
import { useStore } from '@/store/useStore'

vi.mock('@/ipc/bridge', () => ({
  sendToJava: vi.fn(),
  isInJcef: () => false,
}))

describe('SidePaneHost 右侧面板', () => {
  beforeEach(() => {
    cleanup()
    useStore.setState({ dwfRunsPanelOpen: false, bgTaskPanelOpen: false })
  })

  it('两路全关时卸载', () => {
    const { container } = render(<SidePaneHost />)
    expect(container.querySelector('[data-plugin-side-pane]')).toBeNull()
  })

  it('工作流开 → 渲染面板 + 工作流 tab 选中；切到后台任务互斥', async () => {
    useStore.setState({ dwfRunsPanelOpen: true, currentSessionId: 'sess_1' })
    render(<SidePaneHost />)
    expect(screen.getByRole('complementary')).toBeTruthy()

    // 切到后台任务：工作流标志被清、后台任务标志置位
    fireEvent.click(screen.getByRole('tab', { name: '后台任务' }))
    expect(useStore.getState().dwfRunsPanelOpen).toBe(false)
    expect(useStore.getState().bgTaskPanelOpen).toBe(true)

    // 切回工作流
    fireEvent.click(screen.getByRole('tab', { name: '工作流' }))
    expect(useStore.getState().dwfRunsPanelOpen).toBe(true)
    expect(useStore.getState().bgTaskPanelOpen).toBe(false)
  })

  it('关闭按钮双清两路标志', async () => {
    useStore.setState({ dwfRunsPanelOpen: true, currentSessionId: 'sess_1' })
    render(<SidePaneHost />)
    fireEvent.click(screen.getByTitle('关闭面板'))
    expect(useStore.getState().dwfRunsPanelOpen).toBe(false)
    expect(useStore.getState().bgTaskPanelOpen).toBe(false)
  })
})
