/**
 * P0-2 官方轻量事件归约测试（纯函数层，utils/streamReducer 新增能力）
 *
 * 覆盖：
 *   - hook_run_* 生命周期：started→progress→completed 按 hookRunId 合并成一卡，
 *     durationMs/outcome 就地更新；blocked/failed 终态不被迟到的 progress 回退
 *   - 宽容解析：payload 非对象 / 字段类型不符不崩，畸形值被安全丢弃
 *   - workspace_hook_review_requested：payload.request.summary 计数提取
 *   - permission_* 生命周期：requested 建卡（等待审批），resolved/denied 按 toolCallId
 *     （兜底 requestId）就地收口同一张卡；decision/denied 归位；终态不被迟到事件回退
 *   - 幂等：同 seq 事件重放（v4 快照回放）不产生重复条目
 *   - mergeTimelineNotices：按 createdAt 插入正确槽位、晚于全部消息的收尾追加
 *   - asQueueAutoDrainChange：bool 透传 / 非本事件与畸形 payload 返回 null
 */

import { describe, it, expect } from 'vitest'
import {
  applyTimelineNoticeEvent,
  mergeTimelineNotices,
  asQueueAutoDrainChange,
  isTimelineNoticeEvent,
} from '@/utils/streamReducer'
import type { StreamEvent, ZCodeMessage } from '@/types/messages'

function ev(type: string, payload: unknown, seq: number, timestamp = 1_000, sessionId = 'sess_p0'): StreamEvent {
  return { type, seq, sessionId, timestamp, payload: payload as Record<string, unknown> }
}

describe('hook_run_* 生命周期归并', () => {
  const startedPayload = {
    hookRunId: 'hr_1',
    hookEventName: 'PreToolUse',
    hookIndex: 0,
    descriptor: {
      clientVisible: true,
      sourceKind: 'user',
      executionType: 'command',
      executionMode: 'foreground',
      commandDisplay: 'echo lint',
      statusMessage: 'lint 检查',
      timeoutMs: 60000,
    },
    startedAt: 900,
  }

  it('started→progress→completed 合并为一卡，duration/outcome 更新', () => {
    let items = applyTimelineNoticeEvent([], ev('hook_run_started', startedPayload, 1, 1000))
    expect(items).toHaveLength(1)
    expect(items[0].notice).toMatchObject({ kind: 'hook_run', phase: 'started', hookName: 'lint 检查' })

    items = applyTimelineNoticeEvent(items, ev('hook_run_progress', { hookRunId: 'hr_1', outputBytes: 128 }, 2, 1200))
    expect(items).toHaveLength(1)
    expect(items[0].notice).toMatchObject({ kind: 'hook_run', phase: 'progress', outputBytes: 128 })

    items = applyTimelineNoticeEvent(items, ev('hook_run_completed', {
      hookRunId: 'hr_1', outcome: 'success', durationMs: 350,
    }, 3, 1500))
    expect(items).toHaveLength(1)
    expect(items[0].notice).toMatchObject({ kind: 'hook_run', phase: 'completed', durationMs: 350, outcome: 'success' })
    // 卡位保持 started 落点
    expect(items[0].createdAt).toBe(1000)
  })

  it('blocked 终态：红标字段就位，迟到的 progress 不回退阶段', () => {
    let items = applyTimelineNoticeEvent([], ev('hook_run_started', startedPayload, 1, 1000))
    items = applyTimelineNoticeEvent(items, ev('hook_run_blocked', {
      hookRunId: 'hr_1', outcome: 'blocked', blockReason: '策略拒绝', durationMs: 50,
    }, 2, 1100))
    expect(items[0].notice).toMatchObject({ kind: 'hook_run', phase: 'blocked', blockReason: '策略拒绝' })

    items = applyTimelineNoticeEvent(items, ev('hook_run_progress', { hookRunId: 'hr_1' }, 3, 1200))
    expect(items[0].notice).toMatchObject({ kind: 'hook_run', phase: 'blocked' })
  })

  it('failed 终态：errorMessage 保留', () => {
    let items = applyTimelineNoticeEvent([], ev('hook_run_started', startedPayload, 1, 1000))
    items = applyTimelineNoticeEvent(items, ev('hook_run_failed', {
      hookRunId: 'hr_1', outcome: 'failed', errorCode: 'EXIT_1', errorMessage: 'exit 1', durationMs: 20,
    }, 2, 1100))
    expect(items[0].notice).toMatchObject({ kind: 'hook_run', phase: 'failed', errorMessage: 'exit 1' })
  })

  it('缺 hookRunId：按 seq 独立成卡（兜底不合并）', () => {
    let items = applyTimelineNoticeEvent([], ev('hook_run_started', { hookEventName: 'Stop' }, 1, 1000))
    items = applyTimelineNoticeEvent(items, ev('hook_run_completed', { durationMs: 5 }, 2, 1100))
    expect(items).toHaveLength(2)
  })

  it('宽容解析：payload 非对象 / 字段类型不符不崩且丢弃畸形值', () => {
    let items = applyTimelineNoticeEvent([], ev('hook_run_started', null, 1, 1000))
    expect(items).toHaveLength(1)
    expect(items[0].notice).toMatchObject({ kind: 'hook_run', phase: 'started' })

    items = applyTimelineNoticeEvent(items, ev('hook_run_completed', {
      hookRunId: 123, durationMs: 'fast', descriptor: 'not-an-object',
    }, 2, 1100))
    // hookRunId/durationMs 类型不符被丢弃，无 hookRunId 合并 → 新卡
    expect(items).toHaveLength(2)
    const last = items[1].notice as { durationMs?: unknown; hookRunId?: unknown; descriptor?: unknown }
    expect(last.durationMs).toBeUndefined()
    expect(last.hookRunId).toBeUndefined()
  })

  it('dot 变体事件名（hookRunStarted 等归一形态）同样命中', () => {
    const items = applyTimelineNoticeEvent([], ev('hookRunBlocked', { hookRunId: 'hr_9' }, 1, 1000))
    expect(items).toHaveLength(1)
    expect(items[0].notice).toMatchObject({ kind: 'hook_run', phase: 'blocked' })
  })
})

describe('workspace_hook_review_requested / permission_*', () => {
  it('review：payload.request.summary 计数与 workspaceLabel 提取', () => {
    const items = applyTimelineNoticeEvent([], ev('workspace_hook_review_requested', {
      request: {
        kind: 'workspaceHookReview',
        workspaceLabel: 'foxland/zcode-jetbrains-plugin',
        summary: { eventCount: 2, hookCount: 3, pendingCount: 3 },
        sourceFiles: [{ path: '/a', displayPath: 'a', editable: false }, { path: '/b', displayPath: 'b', editable: true }],
        items: [],
      },
    }, 7, 2000))
    expect(items).toHaveLength(1)
    expect(items[0].timelineType).toBe('workspace_hook_review')
    expect(items[0].notice).toMatchObject({
      kind: 'workspace_hook_review',
      workspaceLabel: 'foxland/zcode-jetbrains-plugin',
      pendingCount: 3,
      hookCount: 3,
      sourceFileCount: 2,
    })
  })

  it('permission_denied：denied 置位', () => {
    const items = applyTimelineNoticeEvent([], ev('permission_denied', {
      toolCallId: 'tc_1', toolName: 'Bash', reason: '用户拒绝',
    }, 8, 2100))
    expect(items[0].notice).toMatchObject({ kind: 'permission', denied: true, toolName: 'Bash' })
  })

  it('permission_resolved：decision 映射（allow/deny/escalate/modify）', () => {
    const a = applyTimelineNoticeEvent([], ev('permission_resolved', {
      requestId: 'r1', toolCallId: 'tc_2', decision: 'allow',
    }, 9, 2200))
    expect(a[0].notice).toMatchObject({ kind: 'permission', denied: false, decision: 'allow' })

    const d = applyTimelineNoticeEvent([], ev('permission.resolved', {
      toolCallId: 'tc_3', decision: 'deny', reason: 'hook 否决',
    }, 10, 2300))
    // denied 标记的是 permission_denied 事件；resolved+deny 由渲染层按 decision 归类
    expect(d[0].notice).toMatchObject({ kind: 'permission', denied: false, decision: 'deny' })
  })

  it('幂等：同 seq 重放不重复', () => {
    let items = applyTimelineNoticeEvent([], ev('permission_denied', { toolName: 'Bash' }, 8, 2100))
    items = applyTimelineNoticeEvent(items, ev('permission_denied', { toolName: 'Bash' }, 8, 2100))
    expect(items).toHaveLength(1)
  })

  it('permission_requested → resolved 按 toolCallId 合并一卡（阶段就地收口）', () => {
    let items = applyTimelineNoticeEvent([], ev('permission_requested', {
      toolCallId: 'tc_9', toolName: 'Bash',
    }, 11, 3000))
    expect(items).toHaveLength(1)
    expect(items[0].notice).toMatchObject({ kind: 'permission', phase: 'requested', denied: false, toolName: 'Bash' })
    expect(items[0].createdAt).toBe(3000)

    items = applyTimelineNoticeEvent(items, ev('permission_resolved', {
      toolCallId: 'tc_9', decision: 'allow',
    }, 12, 3200))
    expect(items).toHaveLength(1)
    expect(items[0].notice).toMatchObject({ kind: 'permission', phase: 'resolved', denied: false, decision: 'allow' })
    // 卡位保持 requested 落点
    expect(items[0].createdAt).toBe(3000)
  })

  it('permission_requested → denied 按 requestId 兜底合并；终态不被迟到的 requested 回退', () => {
    let items = applyTimelineNoticeEvent([], ev('permission_requested', {
      requestId: 'r7', toolName: 'WebFetch',
    }, 13, 3300))
    items = applyTimelineNoticeEvent(items, ev('permission_denied', {
      requestId: 'r7', reason: '用户拒绝',
    }, 14, 3400))
    expect(items).toHaveLength(1)
    expect(items[0].notice).toMatchObject({ kind: 'permission', phase: 'denied', denied: true, reason: '用户拒绝' })

    // 迟到的 requested 重放（v4 快照乱序兜底）：阶段不回退
    items = applyTimelineNoticeEvent(items, ev('permission_requested', { requestId: 'r7' }, 15, 3500))
    expect(items[0].notice).toMatchObject({ kind: 'permission', phase: 'denied', denied: true })
  })

  it('缺关联 id 的 requested 独立成卡（不与后续 resolved 合并）', () => {
    let items = applyTimelineNoticeEvent([], ev('permission_requested', { toolName: 'Bash' }, 16, 3600))
    items = applyTimelineNoticeEvent(items, ev('permission_resolved', { toolName: 'Bash', decision: 'allow' }, 17, 3700))
    expect(items).toHaveLength(2)
    expect(items[0].notice).toMatchObject({ kind: 'permission', phase: 'requested' })
    expect(items[1].notice).toMatchObject({ kind: 'permission', phase: 'resolved' })
  })

  it('非本族事件原样返回（引用相等）', () => {
    const items = applyTimelineNoticeEvent([{ id: 'x', sessionID: 's', createdAt: 1, timelineType: 'permission', notice: { kind: 'permission', denied: true } }], ev('turn.started', {}, 1))
    expect(items).toHaveLength(1)
  })
})

describe('mergeTimelineNotices 渲染合并', () => {
  const m = (id: string, created: number): ZCodeMessage => ({
    info: { role: 'user', time: { created }, id, sessionID: 's' },
    parts: [{ type: 'text', text: id }],
  })

  it('按 createdAt 插入槽位，晚于全部消息的收尾追加', () => {
    const messages = [m('u1', 1000), m('u2', 3000)]
    const notices = [
      { id: 'n2', sessionID: 's', createdAt: 3500, timelineType: 'permission' as const, notice: { kind: 'permission' as const, denied: true } },
      { id: 'n1', sessionID: 's', createdAt: 1500, timelineType: 'hook_run' as const, notice: { kind: 'hook_run' as const, phase: 'completed' as const, updatedAt: 1 } },
    ]
    const merged = mergeTimelineNotices(messages, notices)
    expect(merged.map((x) => x.info.id)).toEqual(['u1', 'n1', 'u2', 'n2'])
    // 通知合成 marker：assistant + timeline part
    const n = merged[1]
    expect(n.info.role).toBe('assistant')
    expect(n.parts[0]).toMatchObject({ type: 'timeline', timelineType: 'hook_run' })
  })

  it('空账本返回原引用', () => {
    const messages = [m('u1', 1000)]
    expect(mergeTimelineNotices(messages, [])).toBe(messages)
  })
})

describe('asQueueAutoDrainChange', () => {
  it('bool 透传（snake_case 与 dot 变体）', () => {
    expect(asQueueAutoDrainChange(ev('queue_auto_drain_changed', { autoDrain: false }, 1))).toBe(false)
    expect(asQueueAutoDrainChange(ev('queueAutoDrainChanged', { autoDrain: true }, 2))).toBe(true)
  })

  it('非本事件 / 畸形 payload 返回 null', () => {
    expect(asQueueAutoDrainChange(ev('turn.started', {}, 3))).toBeNull()
    expect(asQueueAutoDrainChange(ev('queue_auto_drain_changed', { autoDrain: 'yes' }, 4))).toBeNull()
    expect(asQueueAutoDrainChange(ev('queue_auto_drain_changed', null, 5))).toBeNull()
  })
})

describe('isTimelineNoticeEvent 分流判据', () => {
  it('五族事件命中，其余不命中', () => {
    for (const t of ['hook_run_started', 'hook_run_progress', 'hook_run_completed', 'hook_run_failed', 'hook_run_blocked',
      'workspace_hook_review_requested', 'permission_requested', 'permission_resolved', 'permission_denied']) {
      expect(isTimelineNoticeEvent(t)).toBe(true)
    }
    for (const t of ['turn.started', 'model.streaming', 'session.updated', 'queue_auto_drain_changed']) {
      expect(isTimelineNoticeEvent(t)).toBe(false)
    }
  })
})
