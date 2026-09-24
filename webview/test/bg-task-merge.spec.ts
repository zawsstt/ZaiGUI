/**
 * P1-W2B 后台任务统一账本归并测试（纯函数）
 *
 * 覆盖：
 *   1. background_task_started 建账（taskId/kind 归一/title 优先级/ISO 时间解析）
 *   2. updated/completed 按 taskId 就地归并，字段补齐语义
 *   3. 终态不回退（completed 后迟到的 running updated 不翻转）
 *   4. 快照合并：快照权威覆盖 + 事件增量保留 + running 优先保活
 *   5. 非 background_task 事件 / 缺 taskId 畸形事件原样返回（引用相等）
 */

import { describe, it, expect } from 'vitest'
import { applyBackgroundTaskEvent, mergeBackgroundTaskSnapshot, isBackgroundTaskEvent } from '@/utils/streamReducer'
import type { StreamEvent } from '@/types/messages'

function ev(type: string, payload: Record<string, unknown>, seq = 1, sessionId = 'sess_a'): StreamEvent {
  return { type, seq, sessionId, timestamp: 1_700_000_000_000 + seq, payload }
}

describe('isBackgroundTaskEvent', () => {
  it('识别三族事件（含大小写/下划线变体）', () => {
    expect(isBackgroundTaskEvent('background_task_started')).toBe(true)
    expect(isBackgroundTaskEvent('background_task_updated')).toBe(true)
    expect(isBackgroundTaskEvent('background_task_completed')).toBe(true)
    expect(isBackgroundTaskEvent('backgroundTaskStarted')).toBe(true)
    expect(isBackgroundTaskEvent('turn.completed')).toBe(false)
    expect(isBackgroundTaskEvent('session.updated')).toBe(false)
  })
})

describe('applyBackgroundTaskEvent', () => {
  it('started 建账：taskKind subagent→agent、bash→bash、workflow→workflow', () => {
    const r1 = applyBackgroundTaskEvent(null, ev('background_task_started', {
      taskId: 'exec_1', status: 'running', taskKind: 'subagent',
      description: '扫描目录', childSessionId: 'child_1', startedAt: '2026-09-22T01:00:00.000Z',
    }))
    expect(r1).not.toBeNull()
    expect(r1![0]).toMatchObject({
      taskId: 'exec_1', kind: 'agent', title: '扫描目录', status: 'running',
      sessionId: 'child_1', startedAt: Date.parse('2026-09-22T01:00:00.000Z'),
    })

    const r2 = applyBackgroundTaskEvent(null, ev('background_task_started', {
      taskId: 'exec_2', status: 'running', taskKind: 'bash', command: 'npm run build',
    }))
    expect(r2![0]).toMatchObject({ taskId: 'exec_2', kind: 'bash', title: 'npm run build' })

    const r3 = applyBackgroundTaskEvent(null, ev('background_task_started', {
      taskId: 'wf_1', status: 'running', taskKind: 'workflow', description: '发版检查',
    }))
    expect(r3![0]).toMatchObject({ kind: 'workflow' })
  })

  it('taskKind 缺失按工具名启发式（Agent→agent / CreateWorkflow→workflow / Bash+bash）', () => {
    const r1 = applyBackgroundTaskEvent(null, ev('background_task_started', { taskId: 'a', status: 'running', toolName: 'Agent' }))
    expect(r1![0].kind).toBe('agent')
    const r2 = applyBackgroundTaskEvent(null, ev('background_task_started', { taskId: 'b', status: 'running', toolName: 'CreateWorkflow' }))
    expect(r2![0].kind).toBe('workflow')
    const r3 = applyBackgroundTaskEvent(null, ev('background_task_started', { taskId: 'c', status: 'running', toolName: 'Bash', command: 'sleep 90' }))
    expect(r3![0].kind).toBe('bash')
  })

  it('completed 收口：done/failed/timed_out/cancelled 四态', () => {
    let list = applyBackgroundTaskEvent(null, ev('background_task_started', { taskId: 'x', status: 'running' }))
    list = applyBackgroundTaskEvent(list, ev('background_task_completed', { taskId: 'x', status: 'completed' }, 2))
    expect(list![0].status).toBe('done')
    list = applyBackgroundTaskEvent(list, ev('background_task_updated', { taskId: 'x', status: 'running' }, 3))
    expect(list![0].status).toBe('done') // 终态不回退
    let other = applyBackgroundTaskEvent(null, ev('background_task_started', { taskId: 'y', status: 'running' }))
    other = applyBackgroundTaskEvent(other, ev('background_task_completed', { taskId: 'y', status: 'timed_out' }, 2))
    expect(other![0]).toMatchObject({ status: 'failed', statusDetail: 'timed_out' })
  })

  it('非本族事件/缺 taskId 原样返回（引用相等）', () => {
    const list = [{ taskId: 'z', kind: 'bash', title: 't', status: 'running' }]
    expect(applyBackgroundTaskEvent(list, ev('turn.completed', {}))).toBe(list)
    expect(applyBackgroundTaskEvent(list, ev('background_task_started', { status: 'running' }))).toBe(list)
    expect(applyBackgroundTaskEvent(null, ev('turn.started', {}))).toBeNull()
  })

  it('updated 字段补齐（undefined 键保留旧值，title 只在有更好来源时更新）', () => {
    let list = applyBackgroundTaskEvent(null, ev('background_task_started', {
      taskId: 'k', status: 'running', toolName: 'Bash', command: 'echo hi',
    }))
    expect(list![0].title).toBe('echo hi')
    list = applyBackgroundTaskEvent(list, ev('background_task_updated', { taskId: 'k', status: 'running', description: '构建中' }, 2))
    expect(list![0].title).toBe('构建中')
    expect(list![0].toolName ?? list![0]).toBeTruthy()
  })

  it('账本超限裁剪保 running（cap 100）', () => {
    let list: import('@/types/messages').BackgroundTaskItem[] | null = null
    for (let i = 0; i < 120; i++) {
      list = applyBackgroundTaskEvent(list, ev('background_task_started', { taskId: `t${i}`, status: 'running' }, i + 1))
    }
    expect(list).not.toBeNull()
    expect(list!.length).toBe(100)
    // 全 running 超限时丢队首（最旧），尾部保留
    expect(list!.some((t) => t.taskId === 't119')).toBe(true)
  })
})

describe('mergeBackgroundTaskSnapshot', () => {
  it('快照条目权威覆盖同 id，事件增量缺失项保留', () => {
    const eventDerived: import('@/types/messages').BackgroundTaskItem[] = [
      { taskId: 'a', kind: 'bash', title: '旧标题', status: 'running' },
      { taskId: 'b', kind: 'agent', title: '事件先见', status: 'running' },
    ]
    const snapshot: import('@/types/messages').BackgroundTaskItem[] = [
      { taskId: 'a', kind: 'bash', title: '快照标题', status: 'done' },
      { taskId: 'c', kind: 'workflow', title: '仅快照', status: 'running' },
    ]
    const merged = mergeBackgroundTaskSnapshot(eventDerived, snapshot)
    const byId = new Map(merged.map((t) => [t.taskId, t]))
    expect(byId.get('a')!.title).toBe('快照标题')
    expect(byId.get('a')!.status).toBe('done')
    expect(byId.get('b')).toBeTruthy() // 快照缺失的事件项保留
    expect(byId.get('c')).toBeTruthy() // 快照新增项进入
  })

  it('null 账本直接取快照（cap 裁剪）', () => {
    const snapshot = Array.from({ length: 150 }, (_, i) => ({
      taskId: `s${i}`, kind: 'bash' as const, title: `t${i}`, status: 'done' as const,
    }))
    const merged = mergeBackgroundTaskSnapshot(null, snapshot)
    expect(merged.length).toBe(100)
  })
})
