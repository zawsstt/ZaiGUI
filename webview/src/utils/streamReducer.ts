/**
 * 流式事件 → 消息 parts 的归约器（纯函数）
 *
 * 把 session/event 转成对当前 assistant 消息的增量更新。
 * store 负责调用 applyStreamEvent 并 set 新 messages。
 *
 * 基于 2026-08-13 抓包确认的事件结构。
 */

import type { ZCodeMessage, MessagePart, StreamEvent, StreamEventPayload, ToolPart, SubagentActivity, ToolUpdatedPayload, TurnFailedPayload, TimelineNoticeItem, HookRunNoticeData, PermissionNoticeData, WorkspaceHookReviewItem, BackgroundTaskItem } from '@/types/messages'
import { isAgentNotification, parseNotificationText } from './parseNotification'

/**
 * 把一个流式事件应用到消息数组，返回新的消息数组（不可变更新）。
 *
 * @param messages 当前消息列表
 * @param event 流式事件
 * @param streamingMessageId 当前流式中的 assistant 消息 id（turn.started 时创建）
 * @returns { messages, streamingMessageId } 更新后的状态
 */
/** 归约结果附带的模式推断事件（缺陷E修复）：EnterPlanMode 成功 / ExitPlanMode 批准 */
export type ModeEvent = 'enter_plan' | 'exit_plan'

/** turn.failed 提取的展示用错误信息（message 为空 = 服务端未带详情，由 store 兜底文案） */
export interface TurnErrorInfo {
  message: string
  type?: string
  code?: string | number
}

/** turn.failed payload → 错误信息（payload.error 缺失时返回空 message） */
function extractTurnError(payload: StreamEventPayload): TurnErrorInfo {
  const p = (payload || {}) as Partial<TurnFailedPayload>
  const e = p.error
  return {
    message: typeof e?.message === 'string' ? e.message : '',
    ...(e?.type ? { type: e.type } : {}),
    ...(e?.code !== undefined ? { code: e.code } : {}),
  }
}

/** 是否配额类错误（token_quota_exceeded 等）：确定性失败，重试不会成功，配专门文案 */
export function looksLikeQuotaError(code?: string | number, message?: string): boolean {
  const c = code !== undefined ? String(code).toLowerCase() : ''
  const m = (message || '').toLowerCase()
  return c.includes('quota') || m.includes('quota_exceeded') || m.includes('token_quota')
}

export function applyStreamEvent(
  messages: ZCodeMessage[],
  event: StreamEvent,
  streamingMessageId: string | null,
): { messages: ZCodeMessage[]; streamingMessageId: string | null; turnEnded: boolean; modeEvent?: ModeEvent; turnError?: TurnErrorInfo } {
  const { type, payload } = event

  switch (type) {
    case 'turn.started':
      return handleTurnStarted(messages, event, payload)

    case 'turn.userInput': {
      // v4 快照回放的 user 消息（子会话 prompt）：live 流没有本地乐观添加路径，
      // 由快照映射层补发；幂等（messageId 命中即跳过，重订阅/重同步重放安全）
      const p = payload as { messageId?: string; text: string }
      const uid = p.messageId || `snapuser_${event.turnId || event.seq}`
      if (messages.some((m) => m.info.id === uid)) {
        return { messages, streamingMessageId, turnEnded: false }
      }
      return {
        messages: [...messages, {
          info: { role: 'user', time: { created: event.timestamp }, id: uid, sessionID: event.sessionId },
          parts: p.text ? [{ type: 'text', text: p.text }] : [],
        }],
        streamingMessageId,
        turnEnded: false,
      }
    }

    case 'model.streaming':
      return handleModelStreaming(messages, streamingMessageId, event, payload)

    case 'tool.updated':
      return handleToolUpdated(messages, streamingMessageId, event.timestamp, payload)

    case 'turn.completed':
    case 'turn.failed': {
      // turn.failed 读取 payload.error 供 UI 展示（此前错误信息被整体丢弃，
      // 失败只表现为"转圈停了"）；turn.completed 无错误
      const turnError = type === 'turn.failed' ? extractTurnError(payload) : undefined
      // 兜底：turn 结束时把所有还在 pending/running 的工具标记为已完成。
      // 真实场景：ExitPlanMode/AskUserQuestion 等控制流工具不发 tool.updated(kind:result)，
      // 只发 batch（streamReducer 内处理）或 permission.resolved；若 batch 也丢失，
      // turn 结束时这些工具会永远停在 pending/running，表现为"工具卡住"。
      return {
        messages: finalizePendingTools(messages, event.timestamp),
        streamingMessageId,
        turnEnded: true,
        ...(turnError ? { turnError } : {}),
      }
    }

    default:
      // session.updated / session.titleUpdated / streamRecovery.updated 等暂不处理
      return { messages, streamingMessageId, turnEnded: false }
  }
}

// ============ turn.started：创建新的 assistant 消息 ============

function handleTurnStarted(
  messages: ZCodeMessage[],
  event: StreamEvent,
  payload: StreamEvent['payload'],
): { messages: ZCodeMessage[]; streamingMessageId: string | null; turnEnded: boolean } {
  const p = payload as { messageId?: string; input?: string }
  const msgId = p.messageId || `stream_${event.turnId || event.seq}`

  // 乐观用户消息 id 对齐（回合中编辑的前置条件）：turn.started 的 messageId 是
  // 本轮 user 消息的服务端 id，而发送时插入的乐观气泡还是 local_u_ 命名空间——
  // 文本一致即视为真身，就地改名让「最后一轮用户消息」持有服务端 id。回合中
  // 编辑的 v4 editUserQuery target 和 rewind 截断都按服务端 id 定位，不改名就
  // 定位不到刚发出的消息。快照整包替换与该 id 天然对账（内容未动，重拉后同 id
  // 真身顶替）；改名后下方重复创建检查命中 user 消息分支，流式壳换独立命名空间
  if (p.messageId && !messages.some((m) => m.info.id === p.messageId)) {
    const last = messages[messages.length - 1]
    if (last && last.info.role === 'user' && last.info.id.startsWith('local_u_')) {
      const lastText = last.parts
        ?.filter((x) => x.type === 'text')
        .map((x) => (x as { text?: string }).text ?? '')
        .join('\n')
        .trim()
      if (typeof p.input === 'string' && p.input.trim() !== '' && p.input.trim() === lastText) {
        messages = messages.map((m, i) =>
          i === messages.length - 1 ? { ...m, info: { ...m.info, id: p.messageId! } } : m,
        )
      }
    }
  }

  // 避免重复创建（turn.started 可能重发）；命中 user 消息不算重发——
  // 协议的 messageId 是触发 turn 的 user 消息 id，与重拉后的服务端 user 消息
  // 同 id，直接复用会让后续 delta 叠进用户气泡（排队消息过期重拉竞态），
  // 换独立命名空间 id 新建流式消息
  const hit = messages.find((m) => m.info.id === msgId)
  if (hit) {
    if (hit.info.role === 'assistant') {
      return { messages, streamingMessageId: msgId, turnEnded: false }
    }
    return {
      messages: [...messages, createAssistantMessage(event, `stream_${msgId}`)],
      streamingMessageId: `stream_${msgId}`,
      turnEnded: false,
    }
  }

  return {
    messages: [...messages, createAssistantMessage(event, msgId)],
    streamingMessageId: msgId,
    turnEnded: false,
  }
}

function createAssistantMessage(event: StreamEvent, id: string): ZCodeMessage {
  return {
    info: {
      role: 'assistant',
      time: { created: event.timestamp },
      id,
      sessionID: event.sessionId,
    },
    parts: [],
  }
}

// ============ model.streaming：累加 text_delta / reasoning_delta / 工具输入流 ============

/**
 * 思考耗时的收尾点：非思考内容（正文/工具输入/工具调度）出现时，
 * 最后一个未收尾的 reasoning part 在此结束——补上 time.end。
 * 只看末位 part：更早的 reasoning 早在它后续内容到达时就已收尾。
 */
function closeOpenReasoning(parts: MessagePart[], timestamp: number): void {
  const last = parts[parts.length - 1]
  if (last && last.type === 'reasoning' && last.time?.start && !last.time.end) {
    parts[parts.length - 1] = { ...last, time: { start: last.time.start, end: timestamp } }
  }
}

function handleModelStreaming(
  messages: ZCodeMessage[],
  streamingMessageId: string | null,
  event: StreamEvent,
  payload: StreamEvent['payload'],
): { messages: ZCodeMessage[]; streamingMessageId: string | null; turnEnded: boolean; modeEvent?: ModeEvent } {
  const p = payload as { kind: string; delta?: string; assistantMessageId?: string }
  const kind = p.kind
  const delta = p.delta || ''

  if (!streamingMessageId) {
    // turn.started 未建壳而产出型 delta 已到达 = 实际工作轮，就地补建流式壳
    // 恢复流式链（goal 续跑轮实测 turn.started 先于 run_started 到达，上一轮
    // run_finished 置的 verifying 未清，守卫吞壳防校验器空气泡——缺陷AW；
    // delta 全丢即整轮断头，轮末重拉才整段渲染）。壳 id 优先协议
    // assistantMessageId（与落库真身同 id，轮末对账天然去重），缺省回退
    // stream_ 命名空间；校验器回合零 delta 永不进此分支
    const productive =
      kind === 'text_delta' || kind === 'reasoning_delta' ||
      kind === 'tool_input_start' || kind === 'tool_input_delta' ||
      kind === 'tool_input_end' || kind === 'tool_call'
    if (!productive) return { messages, streamingMessageId, turnEnded: false }
    const shellId = p.assistantMessageId || `stream_${event.turnId || event.seq}`
    if (!messages.some((m) => m.info.id === shellId)) {
      messages = [...messages, createAssistantMessage(event, shellId)]
    }
    streamingMessageId = shellId
  }

  // 工具输入流式（zcode 协议：tool_input_start → tool_input_delta → tool_input_end / tool_call）：
  // 模型生成工具参数时实时下发，回合中即可展示"在运行什么命令/读写什么文件"（缺陷F）
  if (kind === 'tool_input_start' || kind === 'tool_input_delta' ||
      kind === 'tool_input_end' || kind === 'tool_call') {
    return handleToolInputStreaming(messages, streamingMessageId, event.timestamp, payload)
  }

  const idx = messages.findIndex((m) => m.info.id === streamingMessageId)
  // role 防护：流式目标必须是 assistant 消息（user 气泡把 text part 直接拼接显示，
  // 一旦叠入 AI delta 即"用户消息里长出 AI 回复"），异常定位宁可丢 delta 也不写错
  if (idx < 0 || messages[idx].info.role !== 'assistant') {
    return { messages, streamingMessageId, turnEnded: false }
  }

  const msg = messages[idx]
  const parts = [...msg.parts]
  const lastPart = parts[parts.length - 1]

  if (kind === 'text_delta') {
    if (lastPart && lastPart.type === 'text') {
      // 累加到最后一个 text part
      parts[parts.length - 1] = { ...lastPart, text: lastPart.text + delta }
    } else {
      // 新建 text part（正文出现 = 前一段思考结束，收尾思考计时）
      closeOpenReasoning(parts, event.timestamp)
      parts.push({ type: 'text', text: delta })
    }
  } else if (kind === 'reasoning_delta') {
    if (lastPart && lastPart.type === 'reasoning') {
      parts[parts.length - 1] = { ...lastPart, text: lastPart.text + delta }
    } else {
      // 新建 reasoning part，记下思考开始时刻（耗时统计用）
      parts.push({ type: 'reasoning', text: delta, time: { start: event.timestamp } })
    }
  } else {
    return { messages, streamingMessageId, turnEnded: false }
  }

  const newMessages = [...messages]
  newMessages[idx] = { ...msg, parts }
  return { messages: newMessages, streamingMessageId, turnEnded: false }
}

// ============ model.streaming 的工具输入流：tool_input_start/delta/end + tool_call ============
// zcode 协议（zcode.cjs qto schema）：模型生成工具参数时按 kind 流式下发，
// 主会话工具的 scheduled 事件省略 input（inputOmitted/inputRef:"model_stream"），
// 这里的流才是回合中工具输入的唯一实时来源（缺陷F）。

function handleToolInputStreaming(
  messages: ZCodeMessage[],
  streamingMessageId: string | null,
  timestamp: number,
  payload: StreamEvent['payload'],
): { messages: ZCodeMessage[]; streamingMessageId: string | null; turnEnded: false } {
  const p = payload as {
    kind: string
    toolCallId?: string
    toolName?: string
    delta?: string
    input?: unknown
    toolCall?: { id?: string; name?: string; input?: unknown }
  }
  // 兼容嵌套 toolCall 形状（内部流结构转 session 事件可能保留嵌套）
  const callId = p.toolCallId || p.toolCall?.id
  if (!callId) return { messages, streamingMessageId, turnEnded: false }

  const idx = messages.findIndex((m) => m.info.id === streamingMessageId)
  // role 防护：同 handleModelStreaming，流式目标必须是 assistant 消息
  if (idx < 0 || messages[idx].info.role !== 'assistant') {
    return { messages, streamingMessageId, turnEnded: false }
  }

  const msg = messages[idx]
  const parts = [...msg.parts]
  const tIdx = parts.findIndex(
    (part): part is ToolPart => part.type === 'tool' && part.callID === callId,
  )
  if (p.kind === 'tool_input_start') {
    if (tIdx >= 0) return { messages, streamingMessageId, turnEnded: false } // 已存在（scheduled 先到）
    // 工具输入出现 = 前一段思考结束，收尾思考计时
    closeOpenReasoning(parts, timestamp)
    parts.push({
      type: 'tool',
      callID: callId,
      tool: p.toolName || 'unknown',
      // start 先用事件到达时刻兜底：started 事件的 startedAt（服务端权威）到场即覆盖
      state: { status: 'pending', title: p.toolName, inputRaw: '', time: { start: timestamp } },
    })
  } else if (p.kind === 'tool_input_delta') {
    if (tIdx < 0) return { messages, streamingMessageId, turnEnded: false }
    const tool = parts[tIdx] as ToolPart
    parts[tIdx] = {
      ...tool,
      state: { ...tool.state, inputRaw: (tool.state.inputRaw || '') + (p.delta || '') },
    }
  } else if (p.kind === 'tool_call') {
    // 完整工具调用：input 已齐，转正为解析后的对象，清掉原始累积
    const rawInput = p.input ?? p.toolCall?.input
    const input = rawInput && typeof rawInput === 'object'
      ? (rawInput as Record<string, unknown>)
      : undefined
    if (tIdx >= 0) {
      const tool = parts[tIdx] as ToolPart
      parts[tIdx] = {
        ...tool,
        state: { ...tool.state, ...(input ? { input } : {}), inputRaw: undefined },
      }
    } else {
      closeOpenReasoning(parts, timestamp)
      parts.push({
        type: 'tool',
        callID: callId,
        tool: p.toolName || p.toolCall?.name || 'unknown',
        // start 兜底同 tool_input_start（started 的 startedAt 到场即覆盖）
        state: { status: 'pending', ...(input ? { input } : {}), time: { start: timestamp } },
      })
    }
  }
  // tool_input_end：无内容，忽略

  const newMessages = [...messages]
  newMessages[idx] = { ...msg, parts }
  return { messages: newMessages, streamingMessageId, turnEnded: false }
}

// ============ tool.updated：更新工具调用状态 ============

function handleToolUpdated(
  messages: ZCodeMessage[],
  streamingMessageId: string | null,
  timestamp: number,
  payload: StreamEvent['payload'],
): { messages: ZCodeMessage[]; streamingMessageId: string | null; turnEnded: boolean; modeEvent?: ModeEvent } {
  // 子代理转发事件不进主聊天（归属 subagentActivities，见文件末尾分流区）
  if (isSubagentToolEvent(payload)) {
    return { messages, streamingMessageId, turnEnded: false }
  }
  const p = payload as {
    kind: string
    toolCallId?: string
    toolCallIds?: string[]
    toolName?: string
    result?: { success?: boolean; content?: string; error?: string }
    startedAt?: number
    endedAt?: number
    successCount?: number
    errorCount?: number
    input?: Record<string, unknown>
  }

  // batch：批量结果汇总，payload 用 toolCallIds（复数）且没有单数 toolCallId，
  // 必须在下面 callId 早退之前处理，否则永远到不了。
  // ExitPlanMode/AskUserQuestion 等控制流工具不发 kind:result，只发 batch 收尾。
  if (p.kind === 'batch') {
    const toolCallIds = p.toolCallIds || []
    if (toolCallIds.length === 0) return { messages, streamingMessageId, turnEnded: false }
    const idx = streamingMessageId
      ? messages.findIndex((m) => m.info.id === streamingMessageId)
      : findLastAssistantIdx(messages)
    // role 防护：同上，streamingMessageId 定位到的必须是 assistant 消息
    if (idx < 0 || messages[idx].info.role !== 'assistant') {
      return { messages, streamingMessageId, turnEnded: false }
    }

    const msg = messages[idx]
    const parts = [...msg.parts]
    const errorCount = p.errorCount ?? 0
    // 后 errorCount 个标记为 error，其余 completed
    const errorIds = new Set(toolCallIds.slice(Math.max(0, toolCallIds.length - errorCount)))
    // 缺陷E推断：ExitPlanMode 成功收尾 = 计划已批准，模式离开 plan（服务端此时刻不推 mode）
    let modeEvent: ModeEvent | undefined
    for (const tcid of toolCallIds) {
      const tIdx = parts.findIndex(
        (part): part is ToolPart => part.type === 'tool' && part.callID === tcid,
      )
      if (tIdx < 0) continue
      const tool = parts[tIdx] as ToolPart
      // 已经有终态（completed/error）的不覆盖
      if (tool.state.status === 'completed' || tool.state.status === 'error') continue
      const isError = errorIds.has(tcid)
      const prevTime = tool.state.time
      parts[tIdx] = {
        ...tool,
        state: {
          ...tool.state,
          status: isError ? 'error' : 'completed',
          time: { start: prevTime?.start ?? Date.now(), end: Date.now() },
        },
      }
      if (!isError && tool.tool === 'ExitPlanMode') modeEvent = 'exit_plan'
    }
    const newMessages = [...messages]
    newMessages[idx] = { ...msg, parts }
    return { messages: newMessages, streamingMessageId, turnEnded: false, modeEvent }
  }

  const callId = p.toolCallId
  if (!callId) return { messages, streamingMessageId, turnEnded: false }

  // 找当前流式消息（或最后一个 assistant 消息）
  const targetId = streamingMessageId
  const idx = targetId
    ? messages.findIndex((m) => m.info.id === targetId)
    : findLastAssistantIdx(messages)
  // role 防护：streamingMessageId 定位到的必须是 assistant 消息（同 handleModelStreaming）
  if (idx < 0 || messages[idx].info.role !== 'assistant') {
    return { messages, streamingMessageId, turnEnded: false }
  }

  const msg = messages[idx]
  const parts = [...msg.parts]
  const existingToolIdx = parts.findIndex(
    (part): part is ToolPart => part.type === 'tool' && part.callID === callId,
  )

  if (p.kind === 'scheduled' || p.kind === 'started') {
    // 新工具调用或状态更新
    const status = p.kind === 'started' ? 'running' : 'pending'
    if (existingToolIdx >= 0) {
      const existing = parts[existingToolIdx] as ToolPart
      parts[existingToolIdx] = {
        ...existing,
        // input 流期间可能只有 toolCallId（tool_input_start 无 toolName），补齐名字
        tool: (existing.tool === 'unknown' && p.toolName) ? p.toolName : existing.tool,
        state: {
          ...existing.state,
          status,
          // 子代理工具的 scheduled 内联携带完整 input（主会话工具 inputOmitted 走 model 流）
          ...(p.input ? { input: p.input } : {}),
          // part 常先由 tool_input_start 建立（无 time）——startedAt 在场即覆盖起点
          // （服务端权威，工具重跑时会更新；本地 timestamp 只是兜底），否则 result
          // 收尾双兜底成同一瞬间，实时耗时恒 0.0 秒（缺陷AN）
          ...(p.startedAt
            ? { time: { ...existing.state.time, start: p.startedAt } }
            : {}),
        },
      }
    } else {
      // 工具调度出现 = 前一段思考结束，收尾思考计时
      closeOpenReasoning(parts, timestamp)
      const newTool: ToolPart = {
        type: 'tool',
        callID: callId,
        tool: p.toolName || 'unknown',
        state: {
          status,
          title: p.toolName,
          ...(p.input ? { input: p.input } : {}),
          ...(p.startedAt ? { time: { start: p.startedAt } } : {}),
        },
      }
      parts.push(newTool)
    }
  } else if (p.kind === 'result') {
    // 工具完成，带输出
    if (existingToolIdx >= 0) {
      const tool = parts[existingToolIdx] as ToolPart
      const output = p.result?.content || ''
      const isError = p.result?.success === false
      const prevTime = tool.state.time
      parts[existingToolIdx] = {
        ...tool,
        state: {
          ...tool.state,
          status: isError ? 'error' : 'completed',
          output,
          ...(p.result?.error ? { error: { message: p.result.error } } : {}),
          // 服务端时间戳权威（v4 行自带 startedAt/endedAt，毫秒）：实时流里 prevTime
          // 可能只是 input_start 的本地兜底，?? 链会把它错当真值短路掉 startedAt；
          // 且订阅快照回放已完成工具时 end=Date.now() 距真实完成可能几小时——本地
          // 时钟只在服务端字段缺失时兜底（缺陷AN）
          time: {
            start: p.startedAt ?? prevTime?.start ?? Date.now(),
            end: p.endedAt ?? Date.now(),
          },
        },
      }
      // 缺陷E推断：EnterPlanMode 成功 = 会话已进入 plan 模式（服务端此时刻不推 mode）
      if (!isError && tool.tool === 'EnterPlanMode') {
        const newMessages = [...messages]
        newMessages[idx] = { ...msg, parts }
        return { messages: newMessages, streamingMessageId, turnEnded: false, modeEvent: 'enter_plan' }
      }
    }
  }
  // progress / error kind 暂不细处理

  const newMessages = [...messages]
  newMessages[idx] = { ...msg, parts }
  return { messages: newMessages, streamingMessageId, turnEnded: false }
}

function findLastAssistantIdx(messages: ZCodeMessage[]): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].info.role === 'assistant') return i
  }
  return -1
}

// ============ 子代理工具事件分流（刷屏修复核心）============
// zcode.cjs ETn：子代理内部工具事件用父会话 sessionId 转发（进度透传），
// payload 带 source:"subagent" + parentToolCallId/childSessionId 等归属字段。
// 这些事件不进主聊天消息 parts（否则每个 Read/Bash 都变工具卡刷屏，
// turn 结束重拉后又消失——持久化归属子会话），改为按 parentToolCallId
// 聚合到独立的 subagentActivities，供底部子代理栏与详情弹窗使用。

/** 判断 tool.updated payload 是否子代理转发事件（source 标记，childSessionId 兜底）*/
export function isSubagentToolEvent(payload: StreamEventPayload): boolean {
  const p = payload as ToolUpdatedPayload
  return p.source === 'subagent' || !!p.childSessionId
}

/**
 * session.updated(subagent.lifecycle)：子代理 spawn/stop 时推给父会话的通知
 * （zcode.cjs 事件类型映射 default → "session.updated"）。spawned 在子会话
 * 第一个事件前到达且携带 childSessionId —— 前端据此注册子会话，后续其原生
 * 事件流（含 AI 文本增量）即可实时归约成完整对话，无需 resume。
 */
export interface SubagentLifecyclePayload {
  kind: 'subagent.lifecycle'
  phase: 'spawned' | 'stopped'
  agentId: string
  agentType?: string
  childSessionId: string
  parentToolCallId?: string
  background?: boolean
  status?: string
}

/** 是 subagent.lifecycle 则返回结构化 payload，否则 null */
export function asSubagentLifecycle(payload: StreamEventPayload): SubagentLifecyclePayload | null {
  const p = payload as Partial<SubagentLifecyclePayload>
  if (p && p.kind === 'subagent.lifecycle'
    && typeof p.childSessionId === 'string' && typeof p.agentId === 'string') {
    return p as SubagentLifecyclePayload
  }
  return null
}

/**
 * session.updated 的目标模式 payload（2026-09 diag-goal.py 实测）：
 * target 变化（set/status_updated/cleared/usage_accounted/run_started/
 * run_finished/summary_updated）经 legacy 事件流以 session.updated 类型推送，
 * payload = {action, source: command|tool|runtime, target, previousTarget?}。
 * 目标清除时 target 为 null（action=cleared）。
 */
export interface GoalTargetPayload {
  action: 'set' | 'status_updated' | 'cleared' | 'usage_accounted' | 'run_started' | 'run_finished' | 'summary_updated' | string
  source?: string
  target: {
    targetID?: string
    sessionId?: string
    objective?: string
    summaryTitle?: string | null
    status?: 'active' | 'paused' | 'budget_limited' | 'complete' | string
    tokenBudget?: number | null
    tokensUsed?: number
    timeUsedSeconds?: number
    [key: string]: unknown
  } | null
  previousTarget?: GoalTargetPayload['target']
}

/** 是目标模式 payload（有 action+target 键）则返回结构化 payload，否则 null */
export function asGoalTargetPayload(payload: StreamEventPayload): GoalTargetPayload | null {
  const p = payload as Partial<GoalTargetPayload>
  if (p && typeof p.action === 'string' && 'target' in p
    && (p.target === null || typeof p.target === 'object')) {
    return p as GoalTargetPayload
  }
  return null
}

/**
 * 把一个子代理 tool.updated 事件累积到 activities（纯函数，不可变更新）。
 * scheduled/started → 建/更新 ToolPart（子代理事件内联完整 input，无 inputOmitted）；
 * result/error → 收尾；任何 kind 都顺带补齐归属元信息与聚合状态。
 */
export function applySubagentToolEvent(
  activities: SubagentActivity[],
  payload: StreamEventPayload,
  timestamp: number,
): SubagentActivity[] {
  // input 显式收窄（索引签名兜底会把 p.input 收成 {}，无法赋给 ToolState.input）
  const p = payload as ToolUpdatedPayload & { input?: Record<string, unknown> }
  const key = p.parentToolCallId || p.agentId || ''
  const callId = p.toolCallId
  if (!key || !callId) return activities

  const idx = activities.findIndex((a) => a.key === key)
  const cur: SubagentActivity = idx >= 0
    ? activities[idx]
    : { key, status: 'running', tools: [], lastUpdate: timestamp, startedAt: timestamp }

  // 补齐归属元信息（任意事件都可能首次携带）
  const merged: SubagentActivity = {
    ...cur,
    ...(p.agentId && !cur.agentId ? { agentId: p.agentId } : {}),
    ...(p.agentType && !cur.agentType ? { agentType: p.agentType } : {}),
    ...(p.description && !cur.description ? { description: p.description } : {}),
    ...(p.childSessionId && !cur.childSessionId ? { childSessionId: p.childSessionId } : {}),
    ...(p.background && !cur.background ? { background: true } : {}),
    lastUpdate: timestamp,
  }

  const tools = [...merged.tools]
  const tIdx = tools.findIndex((t) => t.callID === callId)

  if (p.kind === 'scheduled' || p.kind === 'started') {
    const status = p.kind === 'started' ? 'running' : 'pending'
    if (tIdx >= 0) {
      tools[tIdx] = {
        ...tools[tIdx],
        state: { ...tools[tIdx].state, status, ...(p.input ? { input: p.input } : {}) },
      }
    } else {
      tools.push({
        type: 'tool',
        callID: callId,
        tool: p.toolName || 'unknown',
        state: {
          status,
          title: p.toolName,
          ...(p.input ? { input: p.input } : {}),
          ...(p.startedAt ? { time: { start: p.startedAt } } : {}),
        },
      })
    }
  } else if (p.kind === 'result' || p.kind === 'error') {
    const isError = p.kind === 'error' || p.result?.success === false
    if (tIdx >= 0) {
      const prevTime = tools[tIdx].state.time
      tools[tIdx] = {
        ...tools[tIdx],
        state: {
          ...tools[tIdx].state,
          status: isError ? 'error' : 'completed',
          ...(p.result?.content ? { output: p.result.content } : {}),
          ...(p.result?.error ? { error: { message: p.result.error } } : {}),
          time: { start: prevTime?.start ?? timestamp, end: timestamp },
        },
      }
    }
  }
  // progress：无新信息，忽略

  const next: SubagentActivity = { ...merged, tools }
  if (idx >= 0) {
    const copy = [...activities]
    copy[idx] = next
    return copy
  }
  return [...activities, next]
}

/**
 * 父会话 Agent 工具本身的 result 事件（非 source=subagent）到达时，
 * 对应子代理活动即时收尾——比 session/subagents RPC 刷新更早反映完成状态。
 */
export function markActivityOutcome(
  activities: SubagentActivity[],
  key: string,
  failed: boolean,
  timestamp: number,
): SubagentActivity[] {
  return activities.map((a) => a.key === key && a.status === 'running'
    ? { ...a, status: failed ? 'failed' : 'completed', lastUpdate: timestamp, endedAt: timestamp }
    : a)
}

/**
 * 合成 task-notification 消息 → 收尾对应子代理活动（幂等，仅 running 可翻转）。
 * session/subscribe 事件流实测不带 subagent.lifecycle（2026-08-20 idea.log/zcode.cjs
 * 取证），后台子代理完成在转录里的唯一痕迹是这条通知消息（tool-use-id = 父会话
 * Agent 工具 callID = 活动 key）；子会话流与生命周期钩子都错过的场合（如重启
 * 恢复出 running 活动），消息重拉时在此自愈。后台 Bash 任务的 tool-use-id 不在
 * activities 里，markActivityOutcome 天然不命中，无副作用。
 */
export function finalizeActivitiesFromNotifications(
  activities: SubagentActivity[],
  messages: ZCodeMessage[],
  timestamp: number,
): SubagentActivity[] {
  if (!activities.some((a) => a.status === 'running')) return activities
  let next = activities
  for (const msg of messages) {
    if (msg.info?.role !== 'user' || !isAgentNotification(msg.info)) continue
    const textPart = msg.parts.find((p) => p.type === 'text') as { text?: string } | undefined
    const text = typeof textPart?.text === 'string' ? textPart.text : ''
    if (!text) continue
    const parsed = parseNotificationText(text)
    if (parsed.kind !== 'task' || !parsed.toolUseId) continue
    const failed = parsed.status !== undefined
      && !['completed', 'succeeded', 'success'].includes(parsed.status)
    next = markActivityOutcome(next, parsed.toolUseId, failed, timestamp)
  }
  return next
}

/**
 * turn 结束兜底：把所有还在 pending/running 的 tool part 标记为 completed。
 *
 * 某些控制流工具（ExitPlanMode、AskUserQuestion 等）在异常路径下可能既不发
 * tool.updated(kind:result) 也不发 kind:batch，导致工具永远停在 pending/running。
 * turn 结束是确定性的收尾点——此时未完成的工具必然已经结束（只是事件丢了）。
 */
function finalizePendingTools(messages: ZCodeMessage[], timestamp: number): ZCodeMessage[] {
  let changed = false
  const newMessages = messages.map((msg) => {
    if (msg.info.role !== 'assistant') return msg
    let partsChanged = false
    const parts = msg.parts.map((part) => {
      if (part.type === 'tool') {
        const st = part.state.status
        if (st !== 'pending' && st !== 'running') return part
        partsChanged = true
        const prevTime = part.state.time
        return {
          ...part,
          state: {
            ...part.state,
            status: 'completed' as const,
            time: { start: prevTime?.start ?? Date.now(), end: timestamp },
          },
        }
      }
      // turn 结束 = 思考必然已结束（即使收尾事件丢失），补上思考计时终点
      if (part.type === 'reasoning' && part.time?.start && !part.time.end) {
        partsChanged = true
        return { ...part, time: { start: part.time.start, end: timestamp } }
      }
      return part
    })
    if (!partsChanged) return msg
    changed = true
    return { ...msg, parts }
  })
  return changed ? newMessages : messages
}

// ============ steer 引导式插队（2026-09-07 diag-steer 探针定案）============
// turn.steerQueued 载荷（pendingInputId/input/inputPreview/inputSize/commandKind?/
// delivery/targetTurnId/queueLength/intent?）不解析——queueLength 无 UI 消费，
// 事件走 store 默认忽略；降级检测若将来需要，载荷形状以探针文档为准。

/**
 * turn.steerDrained payload.drainedInputs → 注入消息列表。
 * payload = {pendingInputIds, targetTurnId, injectedMessageIds, drainedInputs?:
 *            [{pendingInputId, messageId, text, delivery?, ...}]}；drainedInputs
 * 是可选字段，缺失时回退 pending 文本由 store 层兜底。
 */
export interface SteerDrainedInput {
  messageId: string
  text: string
}

export function asSteerDrainedInputs(payload: StreamEventPayload): SteerDrainedInput[] {
  const p = payload as Partial<{ drainedInputs: unknown }> | null
  if (!p || !Array.isArray(p.drainedInputs)) return []
  const out: SteerDrainedInput[] = []
  for (const d of p.drainedInputs as Array<Record<string, unknown>>) {
    if (d && typeof d.messageId === 'string' && typeof d.text === 'string') {
      out.push({ messageId: d.messageId, text: d.text })
    }
  }
  return out
}

/**
 * 注入 user 气泡（纯函数，不可变更新）。幂等：id 命中即跳过——steerDrained 与
 * 回合结束的全量重拉可能先后到达，重拉是权威替换，这里只保证流式期间不重复。
 *
 * 位置语义：追加尾部。服务端权威序（diag-steer3 取证）为 [.., u1, assistant(前段),
 * u2注入, assistant(后段)]——调用时机在流式壳封口之后，尾部即 u2 的正确槽位。
 */
export function appendSteerUserMessages(
  messages: ZCodeMessage[],
  entries: SteerDrainedInput[],
  sessionId?: string,
  timestamp?: number,
): ZCodeMessage[] {
  if (entries.length === 0) return messages
  const known = new Set(messages.map((m) => m.info.id))
  const add = entries
    .filter((e) => !known.has(e.messageId))
    .map((e): ZCodeMessage => ({
      info: { role: 'user', time: { created: timestamp ?? Date.now() }, id: e.messageId, sessionID: sessionId ?? '' },
      parts: e.text ? [{ type: 'text', text: e.text }] : [],
    }))
  return add.length > 0 ? [...messages, ...add] : messages
}

// ============ P0-2 官方轻量事件消费（hook_run_* / workspace_hook_review / permission_*）============
// 官方 SessionEventType 里这几族事件经 session/event 到达（legacy 透传保 snake_case 名，
// docs/zcode-appserver-protocol.md §6），此前在前端被默认丢弃。这里归约成本地
// 时间线提示账本（TimelineNoticeItem[]，独立于 messages——回合结束全量重拉不会冲掉），
// 渲染由 mergeTimelineNotices 合成 marker 消息走 TimelineSeparator 轻量卡。
// 解析宽容：未知字段忽略、类型不符不崩（payload 形态以官方 contracts 源码为准）。

/** 事件名归一：大小写 / 下划线 / 点差异收敛（hook_run_started ≡ hookRunStarted）*/
function normalizeEventType(type: string): string {
  return type.toLowerCase().replace(/[_.]/g, '')
}

const HOOK_RUN_PHASES = new Set(['started', 'progress', 'completed', 'failed', 'blocked'])

/** 取安全字符串（undefined/非字符串归 undefined）*/
function safeStr(v: unknown): string | undefined {
  return typeof v === 'string' && v !== '' ? v : undefined
}

function safeNum(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

/** 解析 hook_run_* 载荷（官方 HookRunLifecyclePayload 展示子集，宽容）*/
function parseHookRunData(
  payload: StreamEventPayload,
  phase: HookRunNoticeData['phase'],
  timestamp: number,
): HookRunNoticeData {
  const p = (payload || {}) as Record<string, unknown>
  // descriptor 是官方的 client-safe 元信息（HookExecutionDescriptor），可选在场
  const desc = p.descriptor && typeof p.descriptor === 'object'
    ? p.descriptor as Record<string, unknown>
    : undefined
  const hookName = safeStr(desc?.statusMessage) ?? safeStr(desc?.commandDisplay) ?? safeStr(p.hookSource)
  return {
    kind: 'hook_run',
    phase,
    hookRunId: safeStr(p.hookRunId),
    hookEventName: safeStr(p.hookEventName),
    hookName,
    sourceKind: safeStr(desc?.sourceKind),
    matcher: safeStr(p.matcher),
    toolName: safeStr(p.toolName),
    agentName: safeStr(p.agentName),
    startedAt: safeNum(p.startedAt),
    durationMs: safeNum(p.durationMs),
    outputBytes: safeNum(p.outputBytes),
    outcome: safeStr(p.outcome),
    blockReason: safeStr(p.blockReason),
    errorMessage: safeStr(p.errorMessage),
    errorCode: safeStr(p.errorCode),
    updatedAt: timestamp,
  }
}

/** 提示账本按会话维护的上限（防长会话无界增长，旧的丢弃）*/
const TIMELINE_NOTICE_CAP = 200

function capNotices(items: TimelineNoticeItem[]): TimelineNoticeItem[] {
  return items.length > TIMELINE_NOTICE_CAP ? items.slice(items.length - TIMELINE_NOTICE_CAP) : items
}

/** 事件是否属于 P0-2 轻量提示族（store 两路径共用分流判据）*/
export function isTimelineNoticeEvent(type: string): boolean {
  const n = normalizeEventType(type)
  return n.startsWith('hookrun')
    || n === 'workspacehookreviewrequested'
    || n === 'permissionrequested'
    || n === 'permissionresolved'
    || n === 'permissiondenied'
}

/**
 * 把一个 P0-2 事件归约进时间线提示账本（纯函数，不可变更新）。
 * - hook_run_*：按 hookRunId 归并——started 建卡，progress/终态就地更新同一张卡
 *   （缺 hookRunId 时按事件 seq 独立成卡，兜底不合并）
 * - permission_*：requested 建卡，resolved/denied 按 toolCallId（兜底 requestId）
 *   就地收口同一张卡（缺关联 id 时按事件 seq 幂等独立成卡）
 * - 其余：按事件 seq 幂等追加（v4 快照回放/重订阅重放安全）
 * 非本族事件原样返回入参（引用相等，调用方据此跳过）。
 * 账本按会话维护，上限 200 条防长会话无界增长（旧的丢弃）。
 */
export function applyTimelineNoticeEvent(
  items: TimelineNoticeItem[],
  event: StreamEvent,
): TimelineNoticeItem[] {
  const n = normalizeEventType(event.type)
  const sid = event.sessionId
  const ts = event.timestamp

  if (n.startsWith('hookrun')) {
    const phaseSuffix = n.slice('hookrun'.length)
    if (!HOOK_RUN_PHASES.has(phaseSuffix)) return items
    const phase = phaseSuffix as HookRunNoticeData['phase']
    const data = parseHookRunData(event.payload, phase, ts)
    // hookRunId 在场：同一次运行的所有生命周期事件共用一卡（位置以 started 落点为准）
    const key = data.hookRunId ? `tlnhook_${data.hookRunId}` : `tln_${n}_${event.seq}`
    const idx = items.findIndex((it) => it.id === key)
    if (idx >= 0) {
      const prev = items[idx].notice as HookRunNoticeData
      // 终态不回退：completed/blocked 之后迟到的 progress 事件不覆盖阶段（只刷新时间）
      const terminal = prev.phase === 'completed' || prev.phase === 'failed' || prev.phase === 'blocked'
      // 后到字段补齐语义：undefined 的键保留旧值（只覆盖有值键）
      const overrides = Object.fromEntries(
        Object.entries(data).filter(([k, v]) => v !== undefined && !(terminal && k === 'phase')),
      ) as Partial<HookRunNoticeData>
      const merged: HookRunNoticeData = { ...prev, ...overrides, updatedAt: ts }
      const copy = [...items]
      copy[idx] = { ...items[idx], notice: merged }
      return copy
    }
    return capNotices([...items, {
      id: key,
      sessionID: sid,
      createdAt: ts,
      timelineType: 'hook_run',
      notice: data,
    }])
  }

  if (n === 'workspacehookreviewrequested') {
    const key = `tln_${n}_${event.seq}`
    if (items.some((it) => it.id === key)) return items
    // 官方 WorkspaceHookReviewRequestedPayload = { request: WorkspaceHookReviewRequestPayload }
    // （shared/zcode-protocol-v4 workspace-hook-review.ts：workspaceIdentity/sourceFiles/
    //   summary/items 的完整明细，P1 审核对话数据源）
    const p = (event.payload || {}) as Record<string, unknown>
    const req = p.request && typeof p.request === 'object'
      ? p.request as Record<string, unknown>
      : p
    const summary = req.summary && typeof req.summary === 'object'
      ? req.summary as Record<string, unknown>
      : undefined
    const rawSourceFiles = Array.isArray(req.sourceFiles) ? req.sourceFiles : []
    const sourceFiles = rawSourceFiles
      .map((f) => {
        if (typeof f === 'string') return f
        const o = f as Record<string, unknown>
        return safeStr(o.displayPath) ?? safeStr(o.path)
      })
      .filter((x): x is string => !!x)
    const rawItems = Array.isArray(req.items) ? req.items : []
    const reviewItems: WorkspaceHookReviewItem[] = []
    for (const it of rawItems) {
      if (!it || typeof it !== 'object') continue
      const o = it as Record<string, unknown>
      const reviewItemId = safeStr(o.reviewItemId)
      const displayName = safeStr(o.displayName)
      const displayCommand = safeStr(o.displayCommand)
      if (!reviewItemId || !displayName || !displayCommand) continue
      reviewItems.push({
        reviewItemId,
        event: safeStr(o.event) ?? 'PreToolUse',
        matcher: safeStr(o.matcher),
        type: safeStr(o.type) ?? 'command',
        displayName,
        displayCommand,
        sourcePath: safeStr(o.sourcePath),
        resolvedTimeoutMs: safeNum(o.resolvedTimeoutMs),
        executionMode: safeStr(o.executionMode),
        configuredEnabled: typeof o.configuredEnabled === 'boolean' ? o.configuredEnabled : undefined,
      })
    }
    return capNotices([...items, {
      id: key,
      sessionID: sid,
      createdAt: ts,
      timelineType: 'workspace_hook_review',
      notice: {
        kind: 'workspace_hook_review',
        workspaceLabel: safeStr(req.workspaceLabel),
        workspacePath: safeStr(req.workspaceIdentity),
        pendingCount: safeNum(summary?.pendingCount),
        hookCount: safeNum(summary?.hookCount),
        eventCount: safeNum(summary?.eventCount),
        sourceFileCount: rawSourceFiles.length,
        ...(sourceFiles.length > 0 ? { sourceFiles } : {}),
        ...(reviewItems.length > 0 ? { items: reviewItems } : {}),
        // 完整原始载荷留存（P1 契约：hooksTrustGrant 的 request 字段原样透传）
        rawPayload: event.payload,
      },
    }])
  }

  if (n === 'permissionrequested' || n === 'permissionresolved' || n === 'permissiondenied') {
    // 关联 id 在场：requested 与其后的 resolved/denied 合并一卡（卡位以 requested 落点为准）；
    // 缺关联 id（畸形/老事件）按事件 seq 幂等独立成卡
    const p = (event.payload || {}) as Record<string, unknown>
    const corr = safeStr(p.toolCallId) ?? safeStr(p.requestId)
    const key = corr ? `tlnperm_${corr}` : `tln_${n}_${event.seq}`
    const phase: 'requested' | 'resolved' | 'denied' =
      n === 'permissionrequested' ? 'requested' : n === 'permissiondenied' ? 'denied' : 'resolved'
    const next: PermissionNoticeData = {
      kind: 'permission',
      phase,
      toolCallId: safeStr(p.toolCallId),
      requestId: safeStr(p.requestId),
      decision: safeStr(p.decision),
      denied: n === 'permissiondenied',
      toolName: safeStr(p.toolName),
      reason: safeStr(p.reason),
      updatedAt: ts,
    }
    const idx = items.findIndex((it) => it.id === key)
    if (idx >= 0) {
      const prev = items[idx].notice as PermissionNoticeData
      // 终态不回退：resolved/denied 之后迟到的 requested 事件不重置阶段与决定字段
      const prevTerminal = prev.phase === 'resolved' || prev.phase === 'denied'
      const regression = prevTerminal && phase === 'requested'
      const overrides = Object.fromEntries(
        Object.entries(next).filter(([k, v]) =>
          v !== undefined
          && !(prevTerminal && k === 'phase')
          && !(regression && (k === 'denied' || k === 'decision' || k === 'reason')),
        ),
      ) as Partial<PermissionNoticeData>
      const merged: PermissionNoticeData = { ...prev, ...overrides, updatedAt: ts }
      const copy = [...items]
      copy[idx] = { ...items[idx], notice: merged }
      return copy
    }
    return capNotices([...items, {
      id: key,
      sessionID: sid,
      createdAt: ts,
      timelineType: 'permission',
      notice: next,
    }])
  }

  return items
}

/**
 * queue_auto_drain_changed（官方 QueueAutoDrainChangedPayload = { autoDrain: boolean }）：
 * 会话输入队列自动排流开关镜像。payload.autoDrain 非 boolean（畸形事件）返回 null 不动作。
 */
export function asQueueAutoDrainChange(event: StreamEvent): boolean | null {
  if (normalizeEventType(event.type) !== 'queueautodrainchanged') return null
  const p = (event.payload || {}) as Partial<{ autoDrain: unknown }>
  return typeof p.autoDrain === 'boolean' ? p.autoDrain : null
}

// ============ P1-W2B 后台任务统一账本（background_task_* 事件增量归并）============
// 官方 BackgroundTaskStarted/Updated/CompletedPayload（contracts session.events.ts）：
// { taskId, toolCallId?, toolName?, taskKind?: 'bash'|'subagent'|'workflow', childSessionId?,
//   status: running|completed|failed|timed_out|cancelled|spawn_error|lost, command?, description?,
//   startedAt?, completedAt?, … }。事件用父会话 sessionId 转发——归并必须在 store 的
// 会话过滤之前做（全局账本，面板跨会话可见）；快照（backgroundTasksSnapshot）是权威
// 全量，事件增量只做实时补充，两者按 taskId 同构归并。

/** 事件是否属于 background_task_* 族（store 分流判据）*/
export function isBackgroundTaskEvent(type: string): boolean {
  const n = normalizeEventType(type)
  return n === 'backgroundtaskstarted' || n === 'backgroundtaskupdated' || n === 'backgroundtaskcompleted'
}

/** 面板账本上限（终态任务保底留痕，超限丢最旧的非 running 项）*/
const BG_TASK_CAP = 100

/** 官方 status → 面板三态 */
function bgTaskUiStatus(status: string | undefined, isCompletedEvent: boolean): BackgroundTaskItem['status'] {
  switch (status) {
    case 'completed': return 'done'
    case 'failed':
    case 'timed_out':
    case 'cancelled':
    case 'spawn_error':
    case 'lost':
      return 'failed'
    case 'running':
      return 'running'
    default:
      // completed 事件无 status 视为完成（协议保证有，畸形兜底）
      return isCompletedEvent ? 'done' : 'running'
  }
}

/** taskKind/taskName → 面板 kind（subagent→agent；缺失按工具名启发式）*/
function bgTaskKind(
  taskKind: string | undefined,
  toolName: string | undefined,
  childSessionId: string | undefined,
): BackgroundTaskItem['kind'] {
  if (taskKind === 'subagent' || taskKind === 'agent') return 'agent'
  if (taskKind === 'bash') return 'bash'
  if (taskKind === 'workflow') return 'workflow'
  if (taskKind === 'dynamic_workflow') return 'dynamic_workflow'
  if (taskKind === 'monitor_mcp') return 'monitor_mcp'
  const t = (toolName || '').toLowerCase()
  if (t === 'agent' || t === 'task') return 'agent'
  if (t === 'bash') return 'bash'
  if (t === 'createworkflow') return 'workflow'
  // 无 taskKind 的兜底：有子会话 id 大概率是子代理，其余按后台 bash 处理
  return childSessionId ? 'agent' : 'bash'
}

/** 官方 startedAt（Date 序列化的 ISO 串或 epoch 毫秒）→ epoch 毫秒 */
function bgTaskTime(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v !== '') {
    const p = Date.parse(v)
    return Number.isFinite(p) ? p : undefined
  }
  return undefined
}

/**
 * 把一个 background_task_* 事件归并进统一账本（纯函数，不可变更新）。
 * - 按 taskId 就地更新（后到字段补齐语义：undefined 保留旧值）
 * - 终态不回退：done/failed 之后的 updated(running) 不翻转状态
 * - 非本族事件 / 缺 taskId 的畸形事件原样返回入参（引用相等，调用方据此跳过）
 * - tasks 为 null（面板未初始化）时首事件建账本
 */
export function applyBackgroundTaskEvent(
  tasks: BackgroundTaskItem[] | null,
  event: StreamEvent,
): BackgroundTaskItem[] | null {
  if (!isBackgroundTaskEvent(event.type)) return tasks
  const p = (event.payload || {}) as Record<string, unknown>
  const taskId = typeof p.taskId === 'string' && p.taskId !== '' ? p.taskId : undefined
  if (!taskId) return tasks

  const n = normalizeEventType(event.type)
  const isCompleted = n === 'backgroundtaskcompleted'
  const status = bgTaskUiStatus(
    typeof p.status === 'string' ? p.status : undefined,
    isCompleted,
  )
  const kind = bgTaskKind(
    typeof p.taskKind === 'string' ? p.taskKind : undefined,
    typeof p.toolName === 'string' ? p.toolName : undefined,
    typeof p.childSessionId === 'string' ? p.childSessionId : undefined,
  )
  const toolName = typeof p.toolName === 'string' ? p.toolName : undefined
  const description = typeof p.description === 'string' ? p.description : undefined
  const command = typeof p.command === 'string' ? p.command : undefined
  const title = description || command || toolName || taskId
  const startedAt = bgTaskTime(p.startedAt)
  const sessionId = typeof p.childSessionId === 'string' ? p.childSessionId : undefined
  const statusDetail = typeof p.status === 'string' ? p.status : undefined

  const list = tasks ?? []
  const idx = list.findIndex((t) => t.taskId === taskId)
  if (idx >= 0) {
    const prev = list[idx]
    // 终态不回退：completed/cancelled 等终态后迟到的 updated(running) 只刷新辅助字段
    const prevTerminal = prev.status !== 'running'
    const nextStatus = prevTerminal && status === 'running' ? prev.status : status
    if (
      nextStatus === prev.status
      && title === prev.title
      && kind === prev.kind
      && startedAt === undefined
      && sessionId === undefined
      && statusDetail === undefined
    ) {
      return tasks
    }
    const merged: BackgroundTaskItem = {
      ...prev,
      title: description || command ? title : prev.title,
      kind,
      status: nextStatus,
      ...(startedAt !== undefined && prev.startedAt === undefined ? { startedAt } : {}),
      ...(sessionId && prev.sessionId === undefined ? { sessionId } : {}),
      ...(statusDetail !== undefined ? { statusDetail } : {}),
      updatedAt: event.timestamp,
    }
    const copy = [...list]
    copy[idx] = merged
    return copy
  }

  const next: BackgroundTaskItem = {
    taskId,
    kind,
    title,
    status,
    ...(startedAt !== undefined ? { startedAt } : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(statusDetail !== undefined ? { statusDetail } : {}),
    updatedAt: event.timestamp,
  }
  const appended = [...list, next]
  if (appended.length <= BG_TASK_CAP) return appended
  // 超限：优先丢最旧的非 running 项；全是 running（极端）丢队首
  const dropIdx = appended.findIndex((t) => t.status !== 'running')
  return appended.filter((_, i) => i !== (dropIdx >= 0 ? dropIdx : 0))
}

/**
 * 快照合并（backgroundTasksSnapshot 应答 → 账本）：快照条目权威（覆盖同 id 项）；
 * 事件增量里快照缺失的条目保留（可能尚未被 Kotlin 聚合到），仍按上限裁剪。
 */
export function mergeBackgroundTaskSnapshot(
  tasks: BackgroundTaskItem[] | null,
  snapshot: BackgroundTaskItem[],
): BackgroundTaskItem[] {
  if (tasks === null) return snapshot.slice(0, BG_TASK_CAP)
  const byId = new Map(snapshot.map((t) => [t.taskId, t]))
  const merged = tasks.map((t) => byId.get(t.taskId) ?? t)
  const known = new Set(merged.map((t) => t.taskId))
  for (const s of snapshot) if (!known.has(s.taskId)) merged.push(s)
  if (merged.length <= BG_TASK_CAP) return merged
  // 超限裁剪：先丢非 running 的旧项，保 running
  const running = merged.filter((t) => t.status === 'running')
  const rest = merged.filter((t) => t.status !== 'running').slice(-(BG_TASK_CAP - running.length))
  return [...rest, ...running]
}

/** 提示账本条目 → marker 消息（role=assistant + timeline part，TimelineSeparator 渲染）*/
function noticeToMessage(it: TimelineNoticeItem): ZCodeMessage {
  return {
    info: { role: 'assistant', time: { created: it.createdAt }, id: it.id, sessionID: it.sessionID },
    parts: [{ type: 'timeline', timelineType: it.timelineType, notice: it.notice }],
  }
}

/**
 * 把时间线提示账本按时刻合并进消息列表（渲染视图用，纯函数）。
 * 通知 createdAt 早于（含等于）某消息时刻的插到它前面；晚于全部消息的收尾追加。
 * 通知按 createdAt 稳定排序（事件到达序即时间序，此处兜底重放乱序）。
 */
export function mergeTimelineNotices(
  messages: ZCodeMessage[],
  notices: TimelineNoticeItem[],
): ZCodeMessage[] {
  if (notices.length === 0) return messages
  const sorted = [...notices].sort((a, b) => a.createdAt - b.createdAt)
  const out: ZCodeMessage[] = []
  let i = 0
  for (const m of messages) {
    const created = m.info.time?.created ?? 0
    while (i < sorted.length && sorted[i].createdAt <= created) {
      out.push(noticeToMessage(sorted[i]))
      i++
    }
    out.push(m)
  }
  while (i < sorted.length) {
    out.push(noticeToMessage(sorted[i]))
    i++
  }
  return out
}
