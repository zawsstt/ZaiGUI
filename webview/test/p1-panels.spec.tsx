/**
 * P1-W2B 面板冒烟 + 交互测试（jsdom）
 *
 * 覆盖：
 *   1. PluginMarketPanel：页头分段计数/hash 跳转 + 搜索过滤 + 清单渲染 + 展开后安装/启停 op 发送
 *   2. HooksPanel：事件分组展示 + JSON 校验拦截 + 合法保存发送 hooksConfigWrite
 *   3. OffPeakPanel：新建 offPeakCreate 发送（含 schedule 透传、空 prompt 拦截）
 *   4. BackgroundTasksPanel：五类徽标渲染 + 取消 op；HookTrustReviewDialog 允许/拒绝 op
 *   5. PermissionApprovalDialog：scope 选择进 payload、denyReason 进 payload、
 *      默认 once 兼容旧断言（answer=optionId 主键不变）
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { act } from 'react-dom/test-utils'

const sent: Array<Record<string, unknown>> = []
vi.mock('@/ipc/bridge', () => ({
  sendToJava: (req: Record<string, unknown>) => { sent.push(req) },
  isInJcef: () => false,
}))

import '@/i18n/config'
import { PluginMarketPanel } from '@/components/PluginMarketPanel'
import { HooksPanel, validateHooksConfigJson } from '@/components/HooksPanel'
import { OffPeakPanel } from '@/components/OffPeakPanel'
import { BackgroundTasksContent } from '@/components/BackgroundTasksPanel'
import { HookTrustReviewDialog } from '@/components/HookTrustReviewDialog'
import { PermissionApprovalDialog } from '@/components/PermissionApprovalDialog'
import { useStore, handleResponse } from '@/store/useStore'
import type { PermissionOption, PluginMarketItem, HooksConfigData, BackgroundTaskItem, WorkspaceHookReviewNoticeData, McpServerInfo, SkillInfo } from '@/types/messages'

const OPTIONS: PermissionOption[] = [
  { kind: 'allow_once', name: 'Allow once', optionId: 'allow_once' },
  { kind: 'allow_always', name: 'Always allow in this project', optionId: 'allow_project' },
  { kind: 'deny', name: 'Deny', optionId: 'deny' },
]

const dispatch = (msg: Parameters<typeof handleResponse>[0]) =>
  act(() => { handleResponse(msg, useStore.setState, useStore.getState) })

beforeEach(() => {
  sent.length = 0
  window.location.hash = ''
})

afterEach(() => {
  cleanup()
  act(() => {
    useStore.setState({
      pluginMarket: null, pluginMarketLoading: false, pluginMarketError: null,
      pluginMarketBusyId: null, pluginMarketNotice: null,
      mcpServers: null, skills: null,
      hooksConfig: null, hooksConfigLoading: false, hooksConfigError: null, hooksConfigSavedAt: null,
      hookTrustReview: null,
      bgTaskList: null, bgTaskListLoading: false, bgTaskListError: null,
      bgTaskCancellingId: null, bgTaskPanelOpen: false,
      offPeakItems: null, offPeakLoading: false, offPeakError: null,
      offPeakCreating: false, offPeakNotice: null,
      permissionRequest: null, askUserPendingActive: false,
    })
  })
})

// ============ 插件市场 ============

describe('PluginMarketPanel', () => {
  const PLUGINS: PluginMarketItem[] = [
    { id: 'browser-use', name: 'browser-use', description: '浏览器自动化', version: '0.5.1', enabled: true, installed: true, marketplace: 'official' },
    { id: 'docs-sync', name: 'docs-sync', description: '文档同步', enabled: false, installed: false, marketplace: 'community' },
  ]
  const MCP_SERVERS: McpServerInfo[] = [
    { name: 'context7', scope: 'user', transport: 'stdio', command: 'npx', enabled: true, configPath: 'c.json' },
    { name: 'web-reader', scope: 'user', transport: 'http', url: 'https://x', enabled: true, configPath: 'c.json' },
  ]
  const SKILLS: SkillInfo[] = [
    { name: 's1', path: 'p1', directory: 'd', scope: 'user', source: 'zcode', enabled: true },
    { name: 's2', path: 'p2', directory: 'd', scope: 'project', source: 'zcode', enabled: true },
    { name: 's3', path: 'p3', directory: 'd', scope: 'plugin', source: 'plugin', enabled: false },
  ]

  it('渲染清单：页头分段计数 + 已装/远端分组 + 市场源', () => {
    act(() => {
      useStore.setState({
        pluginMarket: { plugins: PLUGINS, marketplaces: [{ name: 'official', url: 'https://x' }] },
        mcpServers: MCP_SERVERS,
        skills: SKILLS,
      })
    })
    const { container } = render(<PluginMarketPanel />)
    expect(screen.getByText('browser-use')).toBeTruthy()
    expect(screen.getByText('docs-sync')).toBeTruthy()
    expect(screen.getByText('已安装')).toBeTruthy()
    expect(screen.getByText('市场可安装')).toBeTruthy()
    // 'official' 同时出现在插件卡（来源 pill）与市场源清单
    expect(screen.getAllByText('official').length).toBeGreaterThanOrEqual(2)
    // 页头分段：插件=本面板条数；MCP/技能=对应 store 清单计数
    expect(container.querySelector('.plugin-market__seg')!.textContent).toBe('插件2MCP2技能3')
  })

  it('分段计数兜底：MCP/技能 store 无清单时显示无数字纯文字', () => {
    act(() => {
      useStore.setState({ pluginMarket: { plugins: PLUGINS, marketplaces: [] }, mcpServers: null, skills: null })
    })
    const { container } = render(<PluginMarketPanel />)
    expect(container.querySelector('.plugin-market__seg')!.textContent).toBe('插件2MCP技能')
  })

  it('点 MCP/技能分段走现有 hash 路由跳对应设置页签', () => {
    act(() => {
      useStore.setState({ pluginMarket: { plugins: PLUGINS, marketplaces: [] } })
    })
    render(<PluginMarketPanel />)
    fireEvent.click(screen.getByText('MCP'))
    expect(window.location.hash).toBe('#mcp')
    fireEvent.click(screen.getByText('技能'))
    expect(window.location.hash).toBe('#skills')
  })

  it('搜索框客户端过滤名称+描述（忽略大小写）；无匹配显示空态', () => {
    act(() => {
      useStore.setState({ pluginMarket: { plugins: PLUGINS, marketplaces: [] } })
    })
    render(<PluginMarketPanel />)
    const input = screen.getByPlaceholderText('搜索插件...')
    fireEvent.change(input, { target: { value: 'DOCS' } }) // 名称 contains，忽略大小写
    expect(screen.getByText('docs-sync')).toBeTruthy()
    expect(screen.queryByText('browser-use')).toBeNull()
    fireEvent.change(input, { target: { value: '浏览器' } }) // 描述 contains
    expect(screen.getByText('browser-use')).toBeTruthy()
    expect(screen.queryByText('docs-sync')).toBeNull()
    fireEvent.change(input, { target: { value: 'zzz不匹配' } })
    expect(screen.getByText('无匹配插件')).toBeTruthy()
  })

  it('远端插件行卡展开后安装按钮发送 pluginMarketInstall', () => {
    act(() => {
      useStore.setState({ pluginMarket: { plugins: PLUGINS, marketplaces: [] } })
    })
    render(<PluginMarketPanel />)
    fireEvent.click(screen.getByText('docs-sync')) // 展开行卡
    fireEvent.click(screen.getByText('安装'))
    expect(sent.some((m) => m.op === 'pluginMarketInstall' && m.pluginId === 'docs-sync' && m.marketplace === 'community')).toBe(true)
  })

  it('已装插件启停开关发送 pluginMarketSetEnabled；操作回包清 busy + 重拉', () => {
    act(() => {
      useStore.setState({ pluginMarket: { plugins: PLUGINS, marketplaces: [] } })
    })
    render(<PluginMarketPanel />)
    const sw = screen.getByRole('switch')
    fireEvent.click(sw)
    expect(sent.some((m) => m.op === 'pluginMarketSetEnabled' && m.pluginId === 'browser-use' && m.enabled === false)).toBe(true)
    // 模拟操作在途（回包前 busy 防重复点击），回包：busy 清除 + 提示条 + 重拉清单
    act(() => {
      useStore.setState({ pluginMarketBusyId: 'browser-use' })
    })
    dispatch({ op: 'pluginMarketSetEnabled', ok: true, pluginId: 'browser-use', enabled: false, message: '已停用' })
    expect(useStore.getState().pluginMarketBusyId).toBeNull()
    expect(useStore.getState().pluginMarketNotice?.ok).toBe(true)
    expect(sent.some((m) => m.op === 'pluginMarketList')).toBe(true)
  })
})

// ============ Hooks 面板 ============

describe('HooksPanel', () => {
  const CFG: HooksConfigData = {
    enabled: true,
    events: {
      SessionStart: [{ hooks: [{ type: 'command', command: 'echo start', timeoutMs: 10000 }] }],
      PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'process', command: 'node', args: ['g.js'], enabled: false }] }],
    },
    maxOutputBytes: 32768,
    timeoutMs: 60000,
  }

  it('读侧按事件分组完整展示（type/命令/matcher）', () => {
    act(() => {
      useStore.setState({ hooksConfig: CFG })
    })
    const { container } = render(<HooksPanel />)
    expect(container.textContent).toContain('SessionStart')
    expect(container.textContent).toContain('PreToolUse')
    expect(container.textContent).toContain('PostToolUse') // 空组也在固定 7 事件序列里
    expect(container.textContent).toContain('echo start')
    expect(container.textContent).toContain('node g.js')
    expect(container.textContent).toContain('Bash')
  })

  it('非法 JSON 拦截保存（不发送 op）', () => {
    act(() => {
      useStore.setState({ hooksConfig: CFG })
    })
    const { container } = render(<HooksPanel />)
    const ta = container.querySelector('textarea')!
    fireEvent.change(ta, { target: { value: '{ not json' } })
    fireEvent.click(screen.getByText('保存'))
    expect(container.textContent).toContain('JSON 无效')
    expect(sent.some((m) => m.op === 'hooksConfigWrite')).toBe(false)
  })

  it('结构非法（未知事件/缺 command）拦截；合法修改发送 hooksConfigWrite', () => {
    expect(validateHooksConfigJson('{"enabled":true,"events":{"Foo":[]},"timeoutMs":60000,"maxOutputBytes":1}').error).toContain('unknown event')
    expect(validateHooksConfigJson('{"enabled":true,"events":{"Stop":[{"hooks":[{"type":"command","command":""}]}]},"timeoutMs":60000,"maxOutputBytes":1}').error).toBeTruthy()

    act(() => {
      useStore.setState({ hooksConfig: CFG })
    })
    const { container } = render(<HooksPanel />)
    const ta = container.querySelector('textarea')!
    const next = JSON.stringify({ ...CFG, timeoutMs: 30000 }, null, 2)
    fireEvent.change(ta, { target: { value: next } })
    fireEvent.click(screen.getByText('保存'))
    const req = sent.find((m) => m.op === 'hooksConfigWrite')
    expect(req).toBeTruthy()
    expect((req!.hooks as HooksConfigData).timeoutMs).toBe(30000)
  })
})

// ============ Off-Peak ============

describe('OffPeakPanel', () => {
  it('新建发送 offPeakCreate（schedule 透传）；空 prompt 拦截', () => {
    act(() => {
      useStore.setState({ offPeakItems: [] })
    })
    const { container } = render(<OffPeakPanel />)
    const ta = container.querySelector('textarea')!
    const scheduleInput = container.querySelector('input')!
    fireEvent.change(ta, { target: { value: '重构 utils' } })
    fireEvent.change(scheduleInput, { target: { value: '夜间 02:00' } })
    fireEvent.click(screen.getByText('新建任务'))
    expect(sent.some((m) => m.op === 'offPeakCreate' && m.prompt === '重构 utils' && m.schedule === '夜间 02:00')).toBe(true)
  })

  it('清单渲染状态徽标与下次运行', () => {
    act(() => {
      useStore.setState({
        offPeakItems: [
          { id: '1', prompt: '整理文档', schedule: '夜间 02:00', nextRunAt: Date.now() + 3600_000, status: 'queued' },
          { id: '2', prompt: '跑测试', status: 'completed' },
        ],
      })
    })
    render(<OffPeakPanel />)
    expect(screen.getByText('排队中')).toBeTruthy()
    expect(screen.getByText('已完成')).toBeTruthy()
    expect(screen.getByText(/下次运行/)).toBeTruthy()
  })
})

// ============ 后台任务面板 + 信任审核 ============

describe("BackgroundTasksContent", () => {
  const TASKS: BackgroundTaskItem[] = [
    { taskId: 't1', kind: 'bash', title: 'npm run build', status: 'running', startedAt: Date.now() - 90_000, sessionId: 'sess_12345678' },
    { taskId: 't2', kind: 'dynamic_workflow', title: '动态重构', status: 'failed' },
  ]

  it('运行/结束分组渲染 + 取消按钮发送 backgroundTaskCancel', () => {
    act(() => {
      useStore.setState({ bgTaskList: TASKS, bgTaskPanelOpen: true })
    })
    render(<BackgroundTasksContent />)
    expect(screen.getByText('npm run build')).toBeTruthy()
    expect(screen.getByText('动态工作流')).toBeTruthy()
    expect(screen.getByText('失败')).toBeTruthy()
    fireEvent.click(screen.getByTitle('取消任务'))
    expect(sent.some((m) => m.op === 'backgroundTaskCancel' && m.taskId === 't1' && m.sessionId === 'sess_12345678')).toBe(true)
  })

  it('打开即拉快照；快照应答与事件增量归并同账本', () => {
    act(() => {
      useStore.setState({ bgTaskPanelOpen: true, bgTaskList: null })
    })
    render(<BackgroundTasksContent />)
    expect(sent.some((m) => m.op === 'backgroundTasksSnapshot')).toBe(true)
    dispatch({ op: 'backgroundTasksSnapshot', tasks: [{ taskId: 't9', kind: 'monitor_mcp', title: '监控', status: 'running' }] })
    expect(useStore.getState().bgTaskList?.some((t) => t.taskId === 't9' && t.kind === 'monitor_mcp')).toBe(true)
  })
})

describe('HookTrustReviewDialog', () => {
  const RAW = {
    request: {
      kind: 'workspaceHookReview',
      workspaceIdentity: 'D:\\work\\zcode-jetbrains-plugin',
      workspaceLabel: 'foxland/zcode-jetbrains-plugin',
      bundleDigest: 'a'.repeat(64),
      summary: { eventCount: 1, hookCount: 1, pendingCount: 1 },
      items: [{
        reviewItemId: 'r1', event: 'PreToolUse', matcher: 'Bash', type: 'command',
        displayName: '构建前检查', displayCommand: 'npm run lint', resolvedTimeoutMs: 30000,
        executionMode: 'foreground', sourcePath: 'D:\\work\\.zcode\\config.json',
      }],
    },
  }
  const NOTICE: WorkspaceHookReviewNoticeData = {
    kind: 'workspace_hook_review',
    workspaceLabel: 'foxland/zcode-jetbrains-plugin',
    workspacePath: 'D:\\work\\zcode-jetbrains-plugin',
    pendingCount: 1,
    hookCount: 1,
    eventCount: 1,
    items: [{
      reviewItemId: 'r1', event: 'PreToolUse', matcher: 'Bash', type: 'command',
      displayName: '构建前检查', displayCommand: 'npm run lint', resolvedTimeoutMs: 30000, executionMode: 'foreground',
    }],
    rawPayload: RAW,
  }

  it('展示工作区与命令明细；允许发送 grant=true 且 request=事件完整载荷透传', () => {
    act(() => {
      useStore.setState({ hookTrustReview: { notice: NOTICE, grantBusy: false } })
    })
    render(<HookTrustReviewDialog />)
    expect(screen.getByText(/zcode-jetbrains-plugin/)).toBeTruthy()
    expect(screen.getByText('npm run lint')).toBeTruthy()
    fireEvent.click(screen.getByText('信任并允许'))
    expect(sent.some((m) => m.op === 'hooksTrustGrant' && m.request === RAW && m.grant === true)).toBe(true)
  })

  it('rawPayload 缺失（旧版事件）fail-closed：允许按钮置灰不发 op', () => {
    act(() => {
      const legacy: WorkspaceHookReviewNoticeData = { ...NOTICE, rawPayload: undefined }
      useStore.setState({ hookTrustReview: { notice: legacy, grantBusy: false } })
    })
    render(<HookTrustReviewDialog />)
    const allow = screen.getByText('信任并允许').closest('button')!
    expect((allow as HTMLButtonElement).disabled).toBe(true)
  })

  it('应答 ok 后关闭对话并把时间线卡标记 resolved', () => {
    act(() => {
      useStore.setState({
        hookTrustReview: { notice: NOTICE, grantBusy: true, pendingGrant: false },
        timelineNotices: [{
          id: 'tln_x', sessionID: 's', createdAt: 1, timelineType: 'workspace_hook_review',
          notice: { ...NOTICE },
        }],
      })
    })
    dispatch({ op: 'hooksTrustGrant', ok: true })
    expect(useStore.getState().hookTrustReview).toBeNull()
    const marked = useStore.getState().timelineNotices[0].notice as WorkspaceHookReviewNoticeData
    expect(marked.resolved).toBe('denied')
  })
})

// ============ 权限审批 scope / denyReason ============

describe('PermissionApprovalDialog P1 增强', () => {
  function renderDialog() {
    return render(
      <PermissionApprovalDialog
        requestId="req-p1"
        toolName="Bash"
        reason=""
        options={OPTIONS}
        input={{ command: 'rm -rf build' }}
        onClose={() => {}}
      />,
    )
  }

  it('默认 scope=once：允许决策携带显式 once（answer 主键不变，兼容旧链路）', () => {
    renderDialog()
    fireEvent.click(screen.getByText('允许一次'))
    expect(sent[0]).toMatchObject({ op: 'askUserResponse', requestId: 'req-p1', action: 'accept', answer: 'allow_once', scope: 'once' })
  })

  it('切到 session 后允许决策携带 scope=session', () => {
    renderDialog()
    fireEvent.click(screen.getByText('本会话'))
    fireEvent.click(screen.getByText('允许一次'))
    expect(sent[0]).toMatchObject({ answer: 'allow_once', scope: 'session' })
  })

  it('project scope + allow_project 选项组合透传', () => {
    renderDialog()
    fireEvent.click(screen.getByText('本项目'))
    fireEvent.click(screen.getByText('本项目总是允许'))
    expect(sent[0]).toMatchObject({ answer: 'allow_project', scope: 'project' })
  })

  it('拒绝时 denyReason 进 payload；未填则不带该字段', () => {
    renderDialog()
    // 未填理由：不带 denyReason
    fireEvent.click(screen.getByText('拒绝'))
    expect(sent[0]).toMatchObject({ answer: 'deny' })
    expect('denyReason' in sent[0]).toBe(false)
    expect('scope' in sent[0]).toBe(false) // 拒绝不带 scope
  })

  it('拒绝带理由透传 denyReason', () => {
    renderDialog()
    fireEvent.change(screen.getByPlaceholderText(/拒绝原因/), { target: { value: ' 请改用 gradle 清理 ' } })
    fireEvent.click(screen.getByText('拒绝'))
    expect(sent[0]).toMatchObject({ answer: 'deny', denyReason: '请改用 gradle 清理' })
  })
})
