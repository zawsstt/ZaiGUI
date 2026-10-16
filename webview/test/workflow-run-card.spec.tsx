/**
 * WorkflowRunCard 官方结构对齐测试（2.2.10）
 *
 * 覆盖：从真实 journal 事件折叠出站台行/药丸/分数/灯色；官方结构类名与文案
 * （种类词「工作流运行中」、站名、0/4 分数、药丸名与转圈、产物条）。
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import '@/i18n/config'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import { WorkflowRunCard } from '@/components/WorkflowRunCard'
import { useStore } from '@/store/useStore'

vi.mock('@/ipc/bridge', () => ({
  sendToJava: vi.fn(),
  isInJcef: () => false,
  onMessage: () => () => {},
  onStreamEvent: () => () => {},
  onStreamBatch: () => () => {},
  initBridge: vi.fn(),
  getWorkspacePath: () => '',
  getInitialSessionId: () => '',
}))

const RUN_ID = 'dwfrun-test-1'
const CALL_ID = 'call-1'

/** 构造真实引擎词汇的事件流：run-launched(phaseNames) → phase-entered → 4 actor + node */
function seedStore() {
  type Any = Record<string, unknown>
  const events: Any[] = [
    { sequence: 1, type: 'run-launched', payload: { toolCallId: CALL_ID, phaseNames: ['四角度并行深度调研', '交叉核查关键事实', '撰写报告', '读者复审'] } },
    { sequence: 2, type: 'phase-entered', payload: { name: '四角度并行深度调研', ordinal: 1 } },
    { sequence: 3, type: 'actor-created', payload: { actor: { siteId: 'a1', ordinal: 0 }, name: '技术进展调研员', phaseName: '四角度并行深度调研' } },
    { sequence: 4, type: 'actor-created', payload: { actor: { siteId: 'a2', ordinal: 0 }, name: '科学方法论调研员', phaseName: '四角度并行深度调研' } },
    { sequence: 5, type: 'actor-created', payload: { actor: { siteId: 'a3', ordinal: 0 }, name: '商业生态调研员', phaseName: '四角度并行深度调研' } },
    { sequence: 6, type: 'actor-created', payload: { actor: { siteId: 'a4', ordinal: 0 }, name: '竞争格局调研员', phaseName: '四角度并行深度调研' } },
    // 两个节点已派发（running），未 settled → 药丸转圈
    { sequence: 7, type: 'node-queued', payload: { instance: { siteId: 'n1', ordinal: 0 }, kind: 'ask', actor: { siteId: 'a1', ordinal: 0 } } },
    { sequence: 8, type: 'node-queued', payload: { instance: { siteId: 'n2', ordinal: 0 }, kind: 'ask', actor: { siteId: 'a2', ordinal: 0 } } },
    // a1 的节点已完成
    { sequence: 9, type: 'node-settled', payload: { instance: { siteId: 'n1', ordinal: 0 }, outcome: 'ok' } },
  ]
  useStore.setState({
    dwfRuns: [
      {
        runId: RUN_ID,
        toolCallId: CALL_ID,
        label: 'OpenAI NS方程深度调研（麦肯锡HTML报告）',
        status: 'running',
        updatedAt: Date.now(),
      },
    ] as never,
    dwfRunEvents: {
      [RUN_ID]: { events: events as never, hasMore: false, loading: false, error: null },
    },
  })
}

describe('WorkflowRunCard 官方结构（2.2.10）', () => {
  beforeEach(() => {
    cleanup()
    seedStore()
  })

  it('表头：种类词 + 名字 + 细节串（子代理工作中 · d/K 步）', async () => {
    render(<WorkflowRunCard callId={CALL_ID} />)
    // 种类词（i18n 异步初始化 → findBy）
    expect(await screen.findByText('工作流运行中')).toBeTruthy()
    expect(screen.getByText('OpenAI NS方程深度调研（麦肯锡HTML报告）')).toBeTruthy()
    // 细节串：1 个子代理在跑（a2 节点 in-flight）；首站未完成 → 0/4 步（与官方参考截图同式）
    const detail = screen.getByText(/子代理工作中/)
    expect(detail.textContent).toMatch(/1 个子代理工作中/)
    expect(detail.textContent).toMatch(/0\/4 步/)
  })

  it('站台行：4 个站 + 首站分数 1/4 + 当前站灯为 warning', async () => {
    const { container } = render(<WorkflowRunCard callId={CALL_ID} />)
    await screen.findByText('工作流运行中')
    // 站名全部在场
    expect(screen.getByText('四角度并行深度调研')).toBeTruthy()
    expect(screen.getByText('交叉核查关键事实')).toBeTruthy()
    // 首站分数：4 名调研员已出生、a1 已完成 → 1/4（官方 fraction 语义）
    expect(screen.getByText('1/4')).toBeTruthy()
    expect(container.querySelector('[data-station-status="running"]')).toBeTruthy()
    // running 灯挂 wf-lamp-running（心跳光晕）
    const lamp = container.querySelector('[data-lamp="running"]')
    expect(lamp?.className).toContain('wf-lamp-running')
    expect(lamp?.className).toContain('bg-warning')
  })

  it('药丸列：4 枚药丸各带瓦片脸，running 有转圈标记，done 有对勾', async () => {
    const { container } = render(<WorkflowRunCard callId={CALL_ID} />)
    await screen.findByText('工作流运行中')
    const pills = container.querySelectorAll('.wf-agent-pill')
    expect(pills.length).toBe(4)
    // a1 的名下节点已 settled → done（对勾）；a2 节点 in-flight → running（转圈）
    const done = container.querySelector('.wf-agent-pill[data-agent-status="done"]')
    const running = container.querySelector('.wf-agent-pill[data-agent-status="running"]')
    expect(done?.textContent).toContain('技术进展调研员')
    expect(running?.textContent).toContain('科学方法论调研员')
    // 每枚药丸都画了瓦片脸（svg.wf-face）
    expect(container.querySelectorAll('.wf-agent-pill svg.wf-face').length).toBe(4)
  })

  it('卡片外壳用官方类：wf-motion / wf-arrive / bg-card 系', async () => {
    const { container } = render(<WorkflowRunCard callId={CALL_ID} />)
    await screen.findByText('工作流运行中')
    const section = container.querySelector('section')
    expect(section?.className).toContain('wf-motion')
    expect(section?.className).toContain('wf-arrive')
    expect(section?.className).toContain('bg-card/70')
    expect(section?.className).toContain('rounded-xl')
  })
})
