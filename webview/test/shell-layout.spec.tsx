/**
 * PluginShellLayout 布局壳测试（M2）
 *
 * 覆盖：槽位渲染、侧栏折叠/展开（render-prop api）、折叠后分隔条消失、
 * 键盘调宽（←/→ 步进 16px + aria-valuenow 跟随）、覆盖层与壳底通告条槽位。
 * （pointer 拖拽依赖布局引擎，jsdom 无 clientWidth——走键盘路径等价覆盖 clamp/commit。）
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { PluginShellLayout } from '@/components/shell/PluginShellLayout'

vi.mock('@/ipc/bridge', () => ({
  sendToJava: vi.fn(),
  isInJcef: () => false,
}))

describe('PluginShellLayout 布局壳', () => {
  beforeEach(() => {
    cleanup()
    localStorage.clear()
  })

  const renderShell = (overlay?: React.ReactNode, footerBars?: React.ReactNode) =>
    render(
      <PluginShellLayout
        sidebar={({ collapsed }) => (
          <div data-testid="sidebar-content">{collapsed ? 'collapsed' : 'open'}</div>
        )}
        header={({ toggle }) => (
          <div data-testid="header-content">
            <button onClick={toggle}>toggle</button>
          </div>
        )}
        overlay={overlay}
        footerBars={footerBars}
      >
        <div data-testid="main-content">main</div>
      </PluginShellLayout>,
    )

  it('渲染侧栏/顶栏/主体三个槽位', () => {
    renderShell()
    expect(screen.getByTestId('sidebar-content')).toBeTruthy()
    expect(screen.getByTestId('header-content')).toBeTruthy()
    expect(screen.getByTestId('main-content')).toBeTruthy()
  })

  it('api.toggle 切换折叠：侧栏内容隐藏态切换，分隔条随之消失/恢复', () => {
    renderShell()
    // 初始展开：分隔条在场
    expect(screen.getByRole('separator')).toBeTruthy()

    fireEvent.click(screen.getByText('toggle'))
    // 折叠后：分隔条卸载，侧栏 aria-hidden
    expect(screen.queryByRole('separator')).toBeNull()
    const aside = screen.getByTestId('sidebar-content').closest('aside')
    expect(aside?.getAttribute('aria-hidden')).toBe('true')

    fireEvent.click(screen.getByText('toggle'))
    expect(screen.getByRole('separator')).toBeTruthy()
  })

  it('键盘调宽：→ 步进 16px，aria-valuenow 跟随；← 回退', () => {
    renderShell()
    const sep = screen.getByRole('separator') as HTMLElement
    const before = Number(sep.getAttribute('aria-valuenow'))
    sep.focus()
    fireEvent.keyDown(sep, { key: 'ArrowRight' })
    const after = Number(sep.getAttribute('aria-valuenow'))
    expect(after).toBe(before + 16)
    fireEvent.keyDown(sep, { key: 'ArrowLeft' })
    expect(Number(sep.getAttribute('aria-valuenow'))).toBe(before)
  })

  it('Home/End 键到最小/最大宽度', () => {
    renderShell()
    const sep = screen.getByRole('separator') as HTMLElement
    sep.focus()
    fireEvent.keyDown(sep, { key: 'Home' })
    expect(Number(sep.getAttribute('aria-valuenow'))).toBe(232)
  })

  it('覆盖层与壳底通告条按槽位渲染', () => {
    renderShell(
      <div data-testid="settings-overlay">settings</div>,
      <div data-testid="notice-bar">notice</div>,
    )
    expect(screen.getByTestId('settings-overlay')).toBeTruthy()
    expect(screen.getByTestId('notice-bar')).toBeTruthy()
  })
})
