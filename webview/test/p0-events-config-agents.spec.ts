/**
 * P0-2 事件消费 store 接线 + P0-3 高级配置 + P0-5 子智能体 V2 的 store 层测试
 *
 * 覆盖：
 *   - 批量事件流（streamBatch）里 hook_run_* / workspace_hook_review / permission_* 进入
 *     timelineNotices 账本；queue_auto_drain_changed 更新 queueAutoDrain + 提示
 *   - 回合结束的全量重拉（messages 响应整包替换）不冲掉提示账本
 *   - zcodeConfigRead/Write：请求载荷与响应落地（values / rejected 键回显 / applied 触发重读）
 *   - agentsScanV2 落地 / agentsSetEnabledV2 乐观翻转与载荷 / agentsWriteV2 载荷形态
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

// ---- mock 桥接层：捕获 sendToJava，手动注入事件/响应 ----
let streamEventHandler: ((sid: string, event: unknown) => void) | null = null
let batchHandler: ((sid: string, events: unknown[]) => void) | null = null
let messageHandler: ((msg: unknown) => void) | null = null
const sentRequests: Array<Record<string, unknown>> = []

vi.mock('@/ipc/bridge', () => ({
  initBridge: () => {},
  isInJcef: () => false,
  getWorkspacePath: () => 'G:\\mock',
  getInitialSessionId: () => '',
  onMessage: (fn: (msg: unknown) => void) => { messageHandler = fn },
  onStreamEvent: (fn: (sid: string, event: unknown) => void) => { streamEventHandler = fn },
  onStreamBatch: (fn: (sid: string, events: unknown[]) => void) => { batchHandler = fn },
  sendToJava: (req: Record<string, unknown>) => { sentRequests.push(req) },
}))

import '@/i18n/config'
import { useStore } from '@/store/useStore'

const SID = 'sess_p0_events'

function ev(type: string, payload: Record<string, unknown> | null, seq: number, timestamp = 1_000): unknown {
  return { type, seq, sessionId: SID, timestamp, payload }
}

beforeEach(() => {
  vi.useFakeTimers()
  sentRequests.length = 0
  useStore.getState().init()
  sentRequests.length = 0
  useStore.setState({
    connectionStatus: 'mock',
    currentSessionId: SID,
    currentWorkspacePath: 'G:\\mock',
    messages: [],
    streaming: false,
    streamingMessageId: null,
    timelineNotices: [],
    queueAutoDrain: null,
    lastNotice: null,
    zcodeConfig: null,
    zcodeConfigLoading: false,
    zcodeConfigRejected: [],
    agentsV2: null,
    agentsV2Loading: false,
  })
})

describe('P0-2 事件流消费（批量通道）', () => {
  it('hook_run / workspace_hook_review / permission_* 一批进入时间线账本', () => {
    batchHandler!(SID, [
      ev('hook_run_started', { hookRunId: 'hr_1', hookEventName: 'PreToolUse', descriptor: { statusMessage: 'lint' } }, 1, 1000),
      ev('hook_run_completed', { hookRunId: 'hr_1', outcome: 'success', durationMs: 120 }, 2, 1200),
      ev('workspace_hook_review_requested', { request: { workspaceLabel: 'foxland', summary: { pendingCount: 2 } } }, 3, 1300),
      ev('permission_resolved', { toolCallId: 'tc_1', decision: 'allow' }, 4, 1400),
      ev('turn.started', { turnNumber: 1 }, 5, 1500),
    ])
    const notices = useStore.getState().timelineNotices
    // hookRunId 归并：两张卡（hook + review + permission）
    expect(notices.map((n) => n.timelineType)).toEqual(['hook_run', 'workspace_hook_review', 'permission'])
    const hook = notices[0].notice as { phase: string; durationMs?: number }
    expect(hook).toMatchObject({ phase: 'completed', durationMs: 120 })
  })

  it('queue_auto_drain_changed：状态镜像 + 提示文案', () => {
    batchHandler!(SID, [ev('queue_auto_drain_changed', { autoDrain: false }, 1, 1000)])
    expect(useStore.getState().queueAutoDrain).toBe(false)
    expect(useStore.getState().lastNotice).toBeTruthy()
    // 重复同值事件不再提示
    useStore.setState({ lastNotice: null })
    batchHandler!(SID, [ev('queue_auto_drain_changed', { autoDrain: false }, 2, 1100)])
    expect(useStore.getState().lastNotice).toBeNull()
    // 开启回来
    batchHandler!(SID, [ev('queue_auto_drain_changed', { autoDrain: true }, 3, 1200)])
    expect(useStore.getState().queueAutoDrain).toBe(true)
  })

  it('单推通道（streamEvent）同样消费', () => {
    streamEventHandler!(SID, ev('hook_run_blocked', { hookRunId: 'hr_2', blockReason: '策略拒绝' }, 9, 5000))
    const notices = useStore.getState().timelineNotices
    expect(notices).toHaveLength(1)
    expect(notices[0].notice).toMatchObject({ kind: 'hook_run', phase: 'blocked' })
  })

  it('回合结束全量重拉（messages 整包替换）不冲掉提示账本', () => {
    batchHandler!(SID, [
      ev('turn.started', { turnNumber: 1, messageId: 'msg_u1' }, 1, 1000),
      ev('hook_run_started', { hookRunId: 'hr_3' }, 2, 1100),
      ev('turn.completed', { response: 'done' }, 3, 1300),
    ])
    expect(useStore.getState().timelineNotices).toHaveLength(1)
    vi.advanceTimersByTime(500)
    messageHandler!({
      op: 'messages',
      sessionId: SID,
      messages: [{
        info: { role: 'user', time: { created: 1000 }, id: 'msg_u1', sessionID: SID },
        parts: [{ type: 'text', text: '跑一下 lint' }],
      }],
    })
    // 账本仍在（渲染层 mergeTimelineNotices 负责插回视图）
    expect(useStore.getState().timelineNotices).toHaveLength(1)
    expect(useStore.getState().messages).toHaveLength(1)
  })

  it('切会话清空账本与队列开关镜像', () => {
    batchHandler!(SID, [ev('hook_run_started', { hookRunId: 'hr_4' }, 1, 1000), ev('queue_auto_drain_changed', { autoDrain: false }, 2, 1100)])
    expect(useStore.getState().timelineNotices).toHaveLength(1)
    useStore.getState().selectSession({
      sessionId: 'sess_other', title: 'other', status: 'idle', mode: 'build',
      workspacePath: 'G:\\mock', createdAt: 1, updatedAt: 1,
    })
    expect(useStore.getState().timelineNotices).toHaveLength(0)
    expect(useStore.getState().queueAutoDrain).toBeNull()
  })
})

describe('P0-3 高级配置（zcodeConfigRead / zcodeConfigWrite）', () => {
  it('读取：请求 op + 值落地', () => {
    useStore.getState().loadZcodeConfig()
    expect(sentRequests.some((r) => r.op === 'zcodeConfigRead')).toBe(true)
    messageHandler!({
      op: 'zcodeConfigRead',
      values: { 'permission.mode': 'build', 'features.mcp': null },
    })
    const st = useStore.getState()
    expect(st.zcodeConfigLoading).toBe(false)
    expect(st.zcodeConfig).toMatchObject({ 'permission.mode': 'build', 'features.mcp': null })
    expect(st.zcodeConfigRejected).toEqual([])
  })

  it('写入：updates 载荷 + rejected 回显 + applied 触发重读', () => {
    useStore.getState().writeZcodeConfig({ 'permission.mode': 'yolo', 'logging.level': 'debug' })
    const req = sentRequests.find((r) => r.op === 'zcodeConfigWrite')
    expect(req).toMatchObject({ updates: { 'permission.mode': 'yolo', 'logging.level': 'debug' } })

    messageHandler!({
      op: 'zcodeConfigWrite',
      ok: false,
      applied: ['logging.level'],
      rejected: ['permission.mode'],
    })
    const st = useStore.getState()
    expect(st.zcodeConfigRejected).toEqual(['permission.mode'])
    // applied 非空 → 自动重读（发起新的 zcodeConfigRead）
    expect(sentRequests.filter((r) => r.op === 'zcodeConfigRead').length).toBe(1)

    // 重读落地后 rejected 清空
    messageHandler!({ op: 'zcodeConfigRead', values: { 'logging.level': 'debug' } })
    expect(useStore.getState().zcodeConfigRejected).toEqual([])
  })

  it('全部被拒：不重读、rejected 保留', () => {
    useStore.getState().writeZcodeConfig({ 'permission.mode': 'bogus' })
    messageHandler!({ op: 'zcodeConfigWrite', ok: false, applied: [], rejected: ['permission.mode'] })
    expect(useStore.getState().zcodeConfigRejected).toEqual(['permission.mode'])
    expect(sentRequests.some((r) => r.op === 'zcodeConfigRead')).toBe(false)
  })
})

describe('P0-5 子智能体 V2', () => {
  const scanAgent = {
    name: 'code-explorer', description: '调研', path: 'C:\\a.md', scope: 'user',
    builtin: false, reservedName: false, enabled: true,
    fields: { systemPrompt: '正文', color: 'cyan', background: true, memory: 'user', permissionMode: 'plan', maxTurns: 12 },
    warnings: [],
  }

  it('扫描：请求 + 清单落地（宽容：warnings 字符串/对象混合）', () => {
    useStore.getState().loadAgentsV2()
    expect(sentRequests.some((r) => r.op === 'agentsScanV2')).toBe(true)
    messageHandler!({
      op: 'agentsScanV2',
      agents: [scanAgent, {
        name: 'Explore', description: '内置', scope: 'user', builtin: true, reservedName: false, enabled: true,
        fields: {},
        warnings: ['字符串告警', { code: 'agent_invalid_memory_scope', message: 'memory 必须是 user/project/local' }],
      }],
      errors: [],
      restartRequired: true,
    })
    const st = useStore.getState()
    expect(st.agentsV2Loading).toBe(false)
    expect(st.agentsV2).toHaveLength(2)
    expect(st.agentsV2?.[0].fields.maxTurns).toBe(12)
    expect(st.agentsV2?.[0].fields.systemPrompt).toBe('正文')
  })

  it('保存：agentsWriteV2 扁平载荷形态（对齐 Kotlin writeResponse）+ originalName', () => {
    useStore.getState().saveAgentV2('user', {
      name: 'reviewer',
      description: '审查',
      systemPrompt: '你是审查员。',
      background: true,
      memory: 'user',
      permissionMode: 'plan',
      maxTurns: 8,
      mcpServers: ['context7'],
    }, 'reviewer-old')
    const req = sentRequests.find((r) => r.op === 'agentsWriteV2')
    expect(req).toMatchObject({
      scope: 'user',
      originalName: 'reviewer-old',
      agent: {
        name: 'reviewer',
        description: '审查',
        systemPrompt: '你是审查员。',
        background: true,
        memory: 'user',
        permissionMode: 'plan',
        maxTurns: 8,
        mcpServers: ['context7'],
      },
    })
  })

  it('保存成功：置信号 + 自动重扫 + 剥除回执提示', () => {
    useStore.getState().saveAgentV2('project', { name: 'a', description: 'd', systemPrompt: 's', permissionMode: 'plan' })
    messageHandler!({
      op: 'agentsWriteV2', ok: true, name: 'a', scope: 'project',
      sanitized: ['permissionMode'],
      warnings: ['project scope 的 permissionMode 已剥除不落盘'],
    })
    expect(useStore.getState().agentV2SavedSignal).toMatchObject({ name: 'a', scope: 'project' })
    expect(useStore.getState().lastNotice).toContain('permissionMode')
    expect(sentRequests.some((r) => r.op === 'agentsScanV2')).toBe(true)
  })

  it('启停：乐观翻转 + 载荷 + 失败回滚重扫', () => {
    useStore.setState({ agentsV2: [{ ...scanAgent, enabled: true }] })
    useStore.getState().setAgentEnabledV2('user', 'code-explorer', false)
    expect(useStore.getState().agentsV2?.[0].enabled).toBe(false)
    expect(sentRequests.some((r) => r.op === 'agentsSetEnabledV2' && r.enabled === false)).toBe(true)

    messageHandler!({ op: 'agentsSetEnabledV2', ok: false, scope: 'user', name: 'code-explorer', enabled: false, code: 'io', message: '写入 agents-state.json 失败' })
    expect(useStore.getState().agentsV2Error).toBe('写入 agents-state.json 失败')
    expect(sentRequests.some((r) => r.op === 'agentsScanV2')).toBe(true)
  })
})
