// @vitest-environment jsdom
/**
 * P0-2 时间线轻量卡的渲染测试（ChatView 合并渲染 + 重拉存活）
 *
 * 断言：
 *   1. hook_run_* 事件流到达 → tl-sep 轻量卡实时渲染（Hook 名 / blocked 红标徽标）
 *   2. workspace_hook_review_requested → 审核提示卡渲染
 *   3. permission_denied → 权限拒绝卡渲染（danger 徽标）
 *   4. 回合结束全量重拉（messages 整包替换）后提示卡仍在（本地账本合并渲染）
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, cleanup, act } from '@testing-library/react'

let messageHandler: ((msg: unknown) => void) | null = null
let streamHandler: ((sid: string, event: unknown) => void) | null = null
let batchHandler: ((sid: string, events: unknown[]) => void) | null = null
const sentRequests: Array<Record<string, unknown>> = []

vi.mock('@/ipc/bridge', () => ({
  initBridge: () => {},
  isInJcef: () => false,
  getWorkspacePath: () => 'G:\\mock',
  getInitialSessionId: () => '',
  onMessage: (fn: (msg: unknown) => void) => { messageHandler = fn },
  onStreamEvent: (fn: (sid: string, event: unknown) => void) => { streamHandler = fn },
  onStreamBatch: (fn: (sid: string, events: unknown[]) => void) => { batchHandler = fn },
  sendToJava: (req: Record<string, unknown>) => { sentRequests.push(req) },
}))

import '@/i18n/config'
import { useStore } from '@/store/useStore'
import { ChatView } from '@/components/ChatView'

function StoreBoundChatView() {
  const messages = useStore((s) => s.messages)
  const streamingMessageId = useStore((s) => s.streamingMessageId)
  const streaming = useStore((s) => s.streaming)
  return (
    <ChatView
      messages={messages}
      loading={false}
      waiting={!streaming && messages.length === 0}
      streamingMessageId={streamingMessageId}
      compacting={false}
      searchOpen={false}
    />
  )
}

class IOStub { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } }
;(globalThis as Record<string, unknown>).IntersectionObserver = IOStub
;(globalThis as Record<string, unknown>).ResizeObserver = IOStub

const SID = 'sess_p0_render'

function ev(type: string, payload: Record<string, unknown>, seq: number, timestamp: number) {
  return { type, seq, sessionId: SID, timestamp, payload }
}
function push(type: string, payload: Record<string, unknown>, seq: number, timestamp: number) {
  act(() => { streamHandler?.(SID, ev(type, payload, seq, timestamp)) })
}
function dispatch(msg: Record<string, unknown>) {
  act(() => { messageHandler?.(msg) })
}

const userMsg = {
  info: { role: 'user', id: 'msg_u1', sessionID: SID, time: { created: 1000 } },
  parts: [{ type: 'text', text: '跑一下 lint' }],
}
const assistantMsg = {
  info: { role: 'assistant', id: 'msg_a1', sessionID: SID, time: { created: 2000 } },
  parts: [{ type: 'text', text: 'lint 完成' }],
}

beforeEach(() => {
  cleanup()
  sentRequests.length = 0
  useStore.getState().init()
  sentRequests.length = 0
  useStore.setState({
    currentSessionId: SID,
    currentWorkspacePath: 'G:\\mock',
    streaming: false,
    streamingMessageId: null,
    compacting: false,
    messages: [{ ...userMsg }, { ...assistantMsg }],
    queuedMessages: [],
    timelineNotices: [],
    queueAutoDrain: null,
    editReplay: null,
  })
})

describe('P0-2 时间线轻量卡渲染', () => {
  it('hook_run blocked：卡渲染 Hook 名与「已拦截」红标徽标', () => {
    render(<StoreBoundChatView />)
    push('hook_run_started', {
      hookRunId: 'hr_1', hookEventName: 'PreToolUse',
      descriptor: { statusMessage: 'lint 检查', sourceKind: 'user', commandDisplay: 'echo lint' },
    }, 1, 1500)
    push('hook_run_blocked', {
      hookRunId: 'hr_1', outcome: 'blocked', blockReason: '策略拒绝', durationMs: 42,
    }, 2, 1600)

    const text = document.body.textContent ?? ''
    expect(text).toContain('Hook 运行')
    expect(text).toContain('PreToolUse')
    expect(text).toContain('lint 检查')
    expect(text).toContain('已拦截')
    // blocked 徽标带 danger 类
    const badge = document.querySelector('.tl-sep__badge--danger')
    expect(badge?.textContent).toBe('已拦截')
    // 只有一张卡（hookRunId 归并）
    expect(document.querySelectorAll('.tl-sep').length).toBe(1)
  })

  it('workspace_hook_review_requested：审核提示卡 + 待信任计数', () => {
    render(<StoreBoundChatView />)
    push('workspace_hook_review_requested', {
      request: { workspaceLabel: 'foxland/zcode', summary: { pendingCount: 3, hookCount: 3, eventCount: 2 } },
    }, 3, 1700)
    const text = document.body.textContent ?? ''
    expect(text).toContain('工作区 Hooks 待信任审核')
    expect(text).toContain('foxland/zcode')
    expect(text).toContain('3 个待信任')
    // 提示后续版本提供审核 UI 的说明在场
    expect(text).toContain('后续版本')
  })

  it('permission_denied：权限拒绝卡（danger 徽标）', () => {
    render(<StoreBoundChatView />)
    push('permission_denied', { toolCallId: 'tc_1', toolName: 'Bash', reason: '用户拒绝' }, 4, 1800)
    const text = document.body.textContent ?? ''
    expect(text).toContain('Bash')
    expect(text).toContain('已拒绝')
    expect(document.querySelector('.tl-sep__badge--danger')).toBeTruthy()
  })

  it('permission_requested → resolved：同卡收口（等待审批 → 已允许）', () => {
    render(<StoreBoundChatView />)
    push('permission_requested', { toolCallId: 'tc_5', toolName: 'WebFetch' }, 8, 2400)
    let text = document.body.textContent ?? ''
    expect(text).toContain('WebFetch')
    expect(text).toContain('等待审批')
    expect(document.querySelectorAll('.tl-sep').length).toBe(1)

    push('permission_resolved', { toolCallId: 'tc_5', decision: 'allow' }, 9, 2500)
    text = document.body.textContent ?? ''
    expect(text).toContain('已允许')
    // 同一关联 id：仍是一张卡
    expect(document.querySelectorAll('.tl-sep').length).toBe(1)
  })

  it('回合结束全量重拉后提示卡仍在（本地账本合并渲染）', () => {
    render(<StoreBoundChatView />)
    push('hook_run_started', { hookRunId: 'hr_2', descriptor: { statusMessage: 'format' } }, 5, 1900)
    push('hook_run_completed', { hookRunId: 'hr_2', outcome: 'success', durationMs: 300 }, 6, 2200)
    expect(document.body.textContent).toContain('format')

    // 重拉整包替换 messages（不含任何 timeline 消息）→ 提示卡不丢
    dispatch({ op: 'messages', sessionId: SID, messages: [{ ...userMsg }, { ...assistantMsg }] })
    const text = document.body.textContent ?? ''
    expect(text).toContain('format')
    expect(text).toContain('完成')
  })

  it('提示卡按时刻插进消息流（u1 → hook 卡 → a1）', () => {
    render(<StoreBoundChatView />)
    push('hook_run_started', { hookRunId: 'hr_3', descriptor: { statusMessage: 'audit' } }, 7, 1500)
    const seps = document.querySelectorAll('.tl-sep')
    expect(seps.length).toBe(1)
    // 插槽验证：hook 卡的下一个兄弟消息是 a1（messages-container 内顺序）
    const all = [...document.querySelectorAll('.chat-view__inner > *')]
      .filter((el) => el.className === '' || el.classList.contains('message') || true)
      .map((el) => el.textContent ?? '')
    const idxHook = all.findIndex((t) => t.includes('audit'))
    const idxU1 = all.findIndex((t) => t.includes('跑一下 lint'))
    const idxA1 = all.findIndex((t) => t.includes('lint 完成'))
    expect(idxU1).toBeLessThan(idxHook)
    expect(idxHook).toBeLessThan(idxA1)
  })
})
