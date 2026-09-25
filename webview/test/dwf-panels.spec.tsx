/**
 * P2 DWF 动态工作流 UI 测试（W3-B）
 *
 * 覆盖：
 *   1. DwfRunsPanel：run 列表（状态徽标/resumable 标记/恢复按钮仅 resumable）、
 *      展开拉事件时间线、afterSequence 增量「加载更多」、恢复 op 发送
 *   2. store DWF 响应 case：dwfRunsQuery（成功/失败保旧值）、dwfRunEvents 按
 *      loading 桶归并去重、dwfResume 清 busy + 重拉列表
 *   3. SavedWorkflowsPanel：清单（scope 徽标/invalid 条目）、查看详情（script +
 *      mermaid）、行内改描述、删除二次确认
 *   4. PermissionApprovalDialog：CreateWorkflow workflow 预览区块 + noAlwaysAllow
 *      隐藏 scope 选择器；普通权限请求零影响（scope 照旧，空壳 workflow 不渲染）
 *   5. AskUserDialog：workflowQuestion 徽标与说明；缺省无徽标
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { act } from 'react-dom/test-utils'

const sent: Array<Record<string, unknown>> = []
vi.mock('@/ipc/bridge', () => ({
  sendToJava: (req: Record<string, unknown>) => { sent.push(req) },
  isInJcef: () => false,
}))

// mermaid mock（jsdom 无布局，与 mermaid-block.spec 同款 stub）
vi.mock('mermaid', () => ({
  default: {
    initialize: vi.fn(),
    parse: vi.fn(async () => true),
    render: vi.fn(async () => ({ svg: '<svg viewBox="0 0 120 60"><rect/></svg>' })),
  },
}))

import '@/i18n/config'
import { DwfRunsContent } from '@/components/DwfRunsPanel'
import { SavedWorkflowsPanel } from '@/components/SavedWorkflowsPanel'
import { PermissionApprovalDialog } from '@/components/PermissionApprovalDialog'
import { AskUserDialog } from '@/components/AskUserDialog'
import { useStore, handleResponse } from '@/store/useStore'
import type { PermissionOption, DwfRunItem, DwfSavedWorkflowItem, DwfSavedInvalidEntry } from '@/types/messages'

const dispatch = (msg: Parameters<typeof handleResponse>[0]) =>
  act(() => { handleResponse(msg, useStore.setState, useStore.getState) })

const OPTIONS: PermissionOption[] = [
  { kind: 'allow_once', name: 'Allow once', optionId: 'allow_once' },
  { kind: 'deny', name: 'Deny', optionId: 'deny' },
]

const RUNS: DwfRunItem[] = [
  { runId: 'dwf-run-alpha', label: '发版检查', status: 'running', updatedAt: Date.now(), resumable: false },
  { runId: 'dwf-run-beta', label: '依赖巡检', status: 'stopped', stopReason: 'provider', resumable: true },
  { runId: 'dwf-run-gamma', label: '文档生成', status: 'completed', resumable: false },
]

const SAVED: DwfSavedWorkflowItem[] = [
  { name: 'pr-review', description: '并行评审 PR 改动', scope: 'project', path: 'G:/w/.zcode/workflows/pr-review.workflow.ts' },
  { name: 'dep-audit', description: '依赖巡检（全局档）', scope: 'global', path: 'C:/Users/dev/.zcode/workflows/dep-audit.workflow.ts' },
]
const INVALID: DwfSavedInvalidEntry[] = [
  { path: 'G:/w/.zcode/workflows/legacy.workflow.ts', reason: 'frontmatter 解析失败' },
]

beforeEach(() => {
  sent.length = 0
})

afterEach(() => {
  cleanup()
  act(() => {
    useStore.setState({
      currentSessionId: null,
      dwfRuns: null, dwfRunsLoading: false, dwfRunsError: null,
      dwfRunsPanelOpen: false, dwfResumeBusyRunId: null, dwfResumeNotice: null,
      dwfExpandedRunId: null, dwfRunEvents: {},
      dwfSavedList: null, dwfSavedInvalid: [], dwfSavedLoading: false,
      dwfSavedError: null, dwfSavedNotice: null, dwfSavedBusyKey: null,
      dwfSavedDetail: null, dwfSavedDetailLoading: false, dwfSavedDetailError: null,
      permissionRequest: null, askUserPendingActive: false, askUser: null,
    })
  })
})

// ============ DwfRunsPanel ============

describe("DwfRunsContent", () => {
  function openPanel() {
    act(() => {
      useStore.setState({ currentSessionId: 'sess-dwf-1', dwfRunsPanelOpen: true, dwfRuns: RUNS })
    })
    render(<DwfRunsContent />)
  }

  it('渲染 run 列表：状态徽标 + 可恢复标记；恢复按钮仅 resumable run 有', () => {
    openPanel()
    // runId 短号（尾 8 位）与状态徽标
    expect(screen.getByText('un-alpha')).toBeTruthy()
    expect(screen.getByText('运行中')).toBeTruthy()
    expect(screen.getByText('已完成')).toBeTruthy()
    expect(screen.getByText('已停止')).toBeTruthy()
    // resumable 标记徽标
    expect(screen.getByText('可恢复')).toBeTruthy()
    // 恢复按钮只有 beta（stopped+resumable）有
    const resumeBtns = screen.getAllByText('恢复')
    expect(resumeBtns).toHaveLength(1)
  })

  it('点击 run 展开拉事件时间线（dwfRunEvents op），应答后渲染事件行', () => {
    openPanel()
    fireEvent.click(screen.getByText('un-alpha'))
    const evReq = sent.find((m) => m.op === 'dwfRunEvents')
    expect(evReq).toMatchObject({ sessionId: 'sess-dwf-1', runId: 'dwf-run-alpha' })
    expect(evReq && 'afterSequence' in evReq).toBe(false) // 首页无游标

    dispatch({
      op: 'dwfRunEvents', ok: true,
      events: [
        { sequence: 1, type: 'run-started', payload: { label: '发版检查' } },
        { sequence: 2, type: 'log', payload: { message: '首份评审完成' } },
      ],
      hasMore: true,
    })
    // type 列与摘要列都可能展示种类名（payload 无可读字段时摘要回落 type）→ 用 getAllByText
    expect(screen.getAllByText('run-started').length).toBeGreaterThan(0)
    expect(screen.getByText('首份评审完成')).toBeTruthy()
    expect(screen.getByText('#1')).toBeTruthy()
  })

  it('hasMore 时「加载更多」带 afterSequence 游标增量翻页', () => {
    openPanel()
    fireEvent.click(screen.getByText('un-alpha'))
    dispatch({
      op: 'dwfRunEvents', ok: true,
      events: [
        { sequence: 1, type: 'run-started', payload: {} },
        { sequence: 2, type: 'log', payload: { message: '事件二' } },
      ],
      hasMore: true,
    })
    fireEvent.click(screen.getByText('加载更多'))
    const reqs = sent.filter((m) => m.op === 'dwfRunEvents')
    expect(reqs).toHaveLength(2)
    expect(reqs[1]).toMatchObject({ runId: 'dwf-run-alpha', afterSequence: 2 })
  })

  it('恢复按钮发送 dwfResume op（sessionId + runId）', () => {
    openPanel()
    fireEvent.click(screen.getByText('恢复'))
    expect(sent[0]).toMatchObject({ op: 'dwfResume', sessionId: 'sess-dwf-1', runId: 'dwf-run-beta' })
  })

  it('无会话（待命态）不渲染面板', () => {
    act(() => {
      useStore.setState({ currentSessionId: null, dwfRunsPanelOpen: true, dwfRuns: RUNS })
    })
    const { container } = render(<DwfRunsContent />)
    expect(container.querySelector('.dwf-panel')).toBeNull()
  })
})

// ============ store DWF 响应 case ============

describe('store DWF 响应', () => {
  it('dwfRunsQuery 应答置列表；失败分支保旧值 + 错误置位', () => {
    dispatch({ op: 'dwfRunsQuery', ok: true, runs: RUNS })
    expect(useStore.getState().dwfRuns).toEqual(RUNS)
    expect(useStore.getState().dwfRunsError).toBeNull()

    dispatch({ op: 'dwfRunsQuery', ok: false, message: 'CLI 错误' })
    expect(useStore.getState().dwfRuns).toEqual(RUNS) // 旧值保留
    expect(useStore.getState().dwfRunsError).toBe('CLI 错误')
  })

  it('dwfRunEvents 应答按 loading 桶归并（去重 + sequence 排序 + hasMore）', () => {
    act(() => {
      useStore.setState({
        currentSessionId: 'sess-dwf-1',
        dwfRunEvents: {
          'dwf-run-x': {
            events: [{ sequence: 2, type: 'log', payload: {} }, { sequence: 5, type: 'log', payload: {} }],
            hasMore: true, loading: true, error: null,
          },
        },
      })
    })
    dispatch({
      op: 'dwfRunEvents', ok: true,
      // sequence 2 重发（去重）+ sequence 8 新页 + 乱序
      events: [{ sequence: 8, type: 'run-settled', payload: {} }, { sequence: 2, type: 'log', payload: {} }],
      hasMore: false,
    })
    const bucket = useStore.getState().dwfRunEvents['dwf-run-x']!
    expect(bucket.loading).toBe(false)
    expect(bucket.hasMore).toBe(false)
    expect(bucket.events.map((e) => e.sequence)).toEqual([2, 5, 8])
  })

  it('dwfResume 应答清 busy + 提示 + 重拉 run 列表（dwfRunsQuery 重发）', () => {
    act(() => {
      useStore.setState({ currentSessionId: 'sess-dwf-1', dwfResumeBusyRunId: 'dwf-run-beta' })
    })
    sent.length = 0
    dispatch({ op: 'dwfResume', ok: true, message: '已提交恢复' })
    const st = useStore.getState()
    expect(st.dwfResumeBusyRunId).toBeNull()
    expect(st.dwfResumeNotice).toBe('已提交恢复')
    expect(sent.some((m) => m.op === 'dwfRunsQuery' && m.sessionId === 'sess-dwf-1')).toBe(true)
  })
})

// ============ SavedWorkflowsPanel ============

describe('SavedWorkflowsPanel', () => {
  function openPanel() {
    act(() => {
      useStore.setState({ dwfSavedList: SAVED, dwfSavedInvalid: INVALID, dwfSavedLoading: false })
    })
    render(<SavedWorkflowsPanel />)
  }

  it('清单渲染：名称/scope 徽标/invalid 条目', () => {
    openPanel()
    expect(screen.getByText('pr-review')).toBeTruthy()
    expect(screen.getByText('dep-audit')).toBeTruthy()
    expect(screen.getByText('项目')).toBeTruthy()
    expect(screen.getByText('全局')).toBeTruthy()
    expect(screen.getByText(/frontmatter 解析失败/)).toBeTruthy()
  })

  it('查看详情：dwfSavedGet op → script 代码块 + mermaid 图渲染', async () => {
    openPanel()
    fireEvent.click(screen.getAllByText('查看')[0])
    expect(sent[0]).toMatchObject({ op: 'dwfSavedGet', id: 'pr-review', scope: 'project' })

    dispatch({
      op: 'dwfSavedGet', ok: true,
      workflow: {
        ok: true, name: 'pr-review', path: 'G:/w/.zcode/workflows/pr-review.workflow.ts',
        scope: 'project',
        meta: { description: '并行评审 PR 改动并复核' },
        script: 'phase("并行评审")\nreturn { files: 3 }',
        mermaid: 'flowchart LR\n  A --> B',
      },
    })
    // script 正文与描述
    expect(screen.getByText(/phase\("并行评审"\)/)).toBeTruthy()
    expect(screen.getByText('并行评审 PR 改动并复核')).toBeTruthy()
    // mermaid 渲染成功（mock 返回 svg → .mermaid-block 容器在场；异步渲染用 waitFor）
    await waitFor(() => {
      expect(document.querySelector('.dwf-saved-detail__mermaid .mermaid-block')).toBeTruthy()
    })
  })

  it('行内改描述：进入编辑 → 提交发送 dwfSavedRename（仅 description）', () => {
    openPanel()
    fireEvent.click(screen.getAllByText('改描述')[0])
    const input = screen.getByPlaceholderText('工作流描述（必填）') as HTMLInputElement
    fireEvent.change(input, { target: { value: '新的描述' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(sent[0]).toMatchObject({ op: 'dwfSavedRename', id: 'pr-review', description: '新的描述', scope: 'project' })
  })

  it('删除走二次确认：先弹确认按钮，确认后才发 op', () => {
    openPanel()
    fireEvent.click(screen.getAllByText('删除')[0])
    // 第一次点击不发送，进入确认态
    expect(sent.filter((m) => m.op === 'dwfSavedDelete')).toHaveLength(0)
    fireEvent.click(screen.getByText('确认删除'))
    expect(sent[0]).toMatchObject({ op: 'dwfSavedDelete', id: 'pr-review', scope: 'project' })
  })

  it('全局档给「移入项目」（dwfSavedMove），项目档不给', () => {
    openPanel()
    expect(screen.getAllByText('移入项目')).toHaveLength(1) // 仅 dep-audit（global）
    fireEvent.click(screen.getByText('移入项目'))
    expect(sent[0]).toMatchObject({ op: 'dwfSavedMove', id: 'dep-audit' })
  })
})

// ============ PermissionApprovalDialog：CreateWorkflow 特殊视图 ============

describe('PermissionApprovalDialog DWF 视图', () => {
  const WF = { title: '并行评审工作流', description: '评审改动文件并复核', mermaid: 'flowchart LR\n  A --> B', script: 'phase("评审")\nreturn 1' }

  function renderWfDialog(overrides: Partial<Parameters<typeof PermissionApprovalDialog>[0]> = {}) {
    return render(
      <PermissionApprovalDialog
        requestId="req-dwf-1"
        toolName="CreateWorkflow"
        reason="Tool CreateWorkflow requires approval"
        options={OPTIONS}
        input={{ name: '并行评审工作流', script: 'phase("评审")' }}
        deadlineMs={Date.now() + 60_000}
        workflow={WF}
        noAlwaysAllow
        onClose={() => {}}
        {...overrides}
      />,
    )
  }

  it('workflow 预览：徽标/标题/说明 + script 折叠展开 + mermaid 渲染', async () => {
    renderWfDialog()
    expect(screen.getByText('工作流审批')).toBeTruthy()
    // 标题会与输入摘要行的 name 字段重字 → 按预览区块节点断言
    expect(document.querySelector('.dwf-approval__title')?.textContent).toBe('并行评审工作流')
    expect(screen.getByText('评审改动文件并复核')).toBeTruthy()
    // mermaid（mock 渲染成功 → .mermaid-block；异步渲染用 waitFor）
    await waitFor(() => {
      expect(document.querySelector('.dwf-approval .mermaid-block')).toBeTruthy()
    })
    // script 折叠：默认不渲染代码块（输入摘要行另有原文，按节点断言），展开后渲染
    expect(document.querySelector('.dwf-approval__script')).toBeNull()
    fireEvent.click(screen.getByText(/脚本/))
    expect(document.querySelector('.dwf-approval__script pre')?.textContent).toContain('phase("评审")')
  })

  it('noAlwaysAllow=true 隐藏 scope 记忆选择器；应答不带记忆语义', () => {
    renderWfDialog()
    expect(screen.queryByText('记住范围')).toBeNull()
    // 允许一次照常应答（answer=optionId 主键不变）
    fireEvent.click(screen.getByText('允许一次'))
    expect(sent[0]).toMatchObject({ op: 'askUserResponse', requestId: 'req-dwf-1', action: 'accept', answer: 'allow_once' })
  })

  it('普通权限请求零影响：无 workflow 区块、scope 选择器照旧（回归）', () => {
    render(
      <PermissionApprovalDialog
        requestId="req-plain"
        toolName="Write"
        reason="Tool Write requires approval"
        options={[
          { kind: 'allow_once', name: 'Allow once', optionId: 'allow_once' },
          { kind: 'allow_always', name: 'Always', optionId: 'allow_project' },
          { kind: 'deny', name: 'Deny', optionId: 'deny' },
        ]}
        input={{ file_path: '/tmp/a.ts' }}
        deadlineMs={Date.now() + 60_000}
        onClose={() => {}}
      />,
    )
    expect(screen.queryByText('工作流审批')).toBeNull()
    expect(screen.getByText('记住范围')).toBeTruthy()
  })

  it('空壳 workflow 对象（宽容提取失败）不渲染预览区块', () => {
    renderWfDialog({ workflow: {} })
    expect(screen.queryByText('工作流审批')).toBeNull()
    expect(screen.queryByText('记住范围')).toBeNull() // noAlwaysAllow 仍隐藏（官方形态裁剪与预览无关）
  })
})

// ============ AskUserDialog：workflowQuestion 徽标 ============

describe('AskUserDialog workflowQuestion', () => {
  const QUESTIONS = [{
    question: '评审不通过时怎么处理？',
    header: '工作流',
    options: [{ label: '继续修', description: '回到评审循环' }, { label: '直接失败' }],
  }]

  it('workflowQuestion=true：徽标 + 说明在场；应答协议不变', () => {
    render(
      <AskUserDialog
        requestId="req-wfq-1"
        toolName="AskUserQuestion"
        questions={QUESTIONS}
        deadlineMs={Date.now() + 60_000}
        workflowQuestion
        onClose={() => {}}
      />,
    )
    expect(screen.getByText('工作流提问')).toBeTruthy()
    expect(screen.getByText(/转人工的提问/)).toBeTruthy()
    // 答题照常（answer = 选中 label，协议不变）
    fireEvent.click(screen.getByText('继续修'))
    fireEvent.click(screen.getByText('确认'))
    expect(sent[0]).toMatchObject({ op: 'askUserResponse', requestId: 'req-wfq-1', action: 'accept', answer: '继续修' })
  })

  it('缺省无徽标（普通提问零影响）', () => {
    render(
      <AskUserDialog
        requestId="req-plain-2"
        toolName="AskUserQuestion"
        questions={QUESTIONS}
        deadlineMs={Date.now() + 60_000}
        onClose={() => {}}
      />,
    )
    expect(screen.queryByText('工作流提问')).toBeNull()
    expect(screen.queryByText(/转人工的提问/)).toBeNull()
  })
})
