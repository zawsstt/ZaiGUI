/**
 * 输入区元素级对齐官方客户端（style-spec-official §1）回归：
 * 1. 发送钮：submit-button 内 codicon-arrow-up（非纸飞机）；底栏顺序 左[模式] 右[模型][思考档][发送]
 * 2. 模型触发器用量环：store quota 剩余% 三档取色（>50 绿 / 20-50 橙 / <20 红），无数据灰
 * 3. 模型下拉结构：标题行「选择模型」+ 渠道徽章；当前渠道平铺（激活项左侧 ✓ + meta 徽章）；
 *    其它渠道子菜单行（hover/点击展开）；底部「管理模型」带 settings-gear 图标、走现有路由回调
 * 4. 模型项次级描述行（官方截图两行结构）：rpm 数据存在渲染「每分钟对话数: N」，缺失不渲染
 * 5. 思考档触发器 ◉ SVG 见 model-info-tip.spec.tsx
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'

vi.mock('@/ipc/bridge', () => ({
  initBridge: () => {},
  isInJcef: () => false,
  getWorkspacePath: () => 'G:\\mock',
  getInitialSessionId: () => '',
  onMessage: () => {},
  onStreamEvent: () => {},
  onStreamBatch: () => {},
  sendToJava: () => {},
}))

import '@/i18n/config'
import { ModelSelect, quotaRingColor } from '@/components/ModelSelect'
import { InputBox } from '@/components/InputBox'
import { useStore } from '@/store/useStore'
import type { ModelOption } from '@/types/messages'

const MODELS: ModelOption[] = [
  {
    providerId: 'p1',
    providerName: 'BigModel - Coding Plan',
    plan: 'personal',
    modelId: 'GLM-5.3',
    modelName: 'GLM-5.3',
    contextWindow: 1000000,
    maxOutput: 128000,
    supportsImages: true,
  },
  { providerId: 'p1', providerName: 'BigModel - Coding Plan', plan: 'personal', modelId: 'GLM-5-Turbo', modelName: 'GLM-5-Turbo' },
  { providerId: 'p2', providerName: 'DeepSeek', modelId: 'deepseek-v4-flash', modelName: 'deepseek-v4-flash' },
]

beforeEach(() => {
  // jsdom 不实现 innerText（InputBox 幽灵补全读取），polyfill 成 textContent
  if (!('innerText' in HTMLDivElement.prototype)) {
    Object.defineProperty(HTMLDivElement.prototype, 'innerText', {
      configurable: true,
      get(this: HTMLDivElement) { return this.textContent ?? '' },
      set(this: HTMLDivElement, v: string) { this.textContent = v },
    })
  }
  useStore.getState().init()
  useStore.setState({
    currentSessionId: 'sess_e1',
    currentModel: { modelId: 'GLM-5.3', providerId: 'p1' },
    messages: [],
    models: MODELS,
    quota: null,
    streaming: false,
    selectedAgent: null,
    queuedMessages: [],
  })
})
afterEach(cleanup)

describe('用量环取色（quotaRingColor）', () => {
  it('无 quota 数据 → 灰', () => {
    expect(quotaRingColor(null)).toBe('#6b6b68')
    expect(quotaRingColor({ limits: [] })).toBe('#6b6b68')
    expect(quotaRingColor({ limits: [{ nextResetTime: 1 }] })).toBe('#6b6b68')
  })

  it('按剩余百分比三档取色；多档取最小（最紧一档）', () => {
    expect(quotaRingColor({ limits: [{ percentage: 80 }] })).toBe('#45b881')
    expect(quotaRingColor({ limits: [{ percentage: 50 }, { percentage: 70 }] })).toBe('#ec8b33')
    expect(quotaRingColor({ limits: [{ percentage: 19 }] })).toBe('#e5695e')
  })
})

describe('模型触发器用量环', () => {
  it('环色跟随 store quota 剩余%', () => {
    useStore.setState({ quota: { limits: [{ percentage: 80 }] } })
    const { container } = render(<ModelSelect currentModel={{ modelId: 'GLM-5.3', providerId: 'p1' }} onSelect={() => {}} />)
    const circle = container.querySelector('.model-quota-ring circle') as SVGCircleElement
    expect(circle).toBeTruthy()
    expect(circle.getAttribute('stroke')).toBe('#45b881')
    expect(circle.getAttribute('stroke-width')).toBe('2')
    expect(circle.getAttribute('r')).toBe('5.5')
  })

  it('无 quota 数据 → 灰环', () => {
    const { container } = render(<ModelSelect currentModel={{ modelId: 'GLM-5.3', providerId: 'p1' }} onSelect={() => {}} />)
    const circle = container.querySelector('.model-quota-ring circle') as SVGCircleElement
    expect(circle.getAttribute('stroke')).toBe('#6b6b68')
  })
})

describe('模型下拉官方结构', () => {
  function openDropdown(onSelect = () => {}, onManageModels?: () => void) {
    const { container } = render(
      <ModelSelect
        currentModel={{ modelId: 'GLM-5.3', providerId: 'p1' }}
        onSelect={onSelect}
        onManageModels={onManageModels}
      />,
    )
    fireEvent.click(screen.getByRole('button'))
    return container
  }

  it('标题行「选择模型」+ 当前渠道徽章（个人套餐）', () => {
    const container = openDropdown()
    const header = container.querySelector('.selector-dropdown-header') as HTMLElement
    expect(header.textContent).toContain('选择模型')
    expect(header.querySelector('.plan-badge')!.textContent).toBe('个人套餐')
  })

  it('当前渠道模型平铺：激活项左侧 ✓ + meta 徽章（视觉/上下文）', () => {
    const container = openDropdown()
    // 平铺项直接挂在下拉根下（不在子菜单容器内）
    const flat = container.querySelectorAll('.selector-dropdown > .selector-dropdown-item')
    expect(flat.length).toBe(2)
    const current = flat[0]
    expect(current.className).toContain('is-selected')
    // ✓ 在最左（首个子元素）
    expect(current.firstElementChild!.className).toContain('selector-dropdown-item-check--lead')
    expect(current.textContent).toContain('GLM-5.3')
    expect(current.querySelector('.vision-badge')).toBeTruthy()
    expect(current.querySelector('.selector-dropdown-item-ctx')!.textContent).toMatch(/100万|1M/)
    // 非激活项无 ✓，无 meta 数据的模型（GLM-5-Turbo）不显徽章
    expect(flat[1].querySelector('.selector-dropdown-item-check--lead')).toBeNull()
    expect(flat[1].querySelector('.vision-badge')).toBeNull()
    expect(flat[1].querySelector('.selector-dropdown-item-ctx')).toBeNull()
  })

  it('其它渠道子菜单行：右箭头，hover 展开、点击固定展开、点模型选中并关闭', () => {
    const onSelect = vi.fn()
    const container = openDropdown(onSelect)
    const submenu = container.querySelector('.selector-dropdown-submenu') as HTMLElement
    expect(submenu.querySelector('.selector-dropdown-submenu-row')!.textContent).toContain('DeepSeek')
    expect(submenu.querySelector('.selector-dropdown-submenu-arrow')).toBeTruthy()
    expect(submenu.querySelectorAll('.selector-dropdown-item').length).toBe(0)

    // hover 临时展开
    fireEvent.mouseEnter(submenu)
    expect(submenu.querySelectorAll('.selector-dropdown-item--nested').length).toBe(1)
    fireEvent.mouseLeave(submenu)
    expect(submenu.querySelectorAll('.selector-dropdown-item').length).toBe(0)

    // 点击固定展开 → 点模型项选中并关下拉
    fireEvent.click(submenu.querySelector('.selector-dropdown-submenu-row')!)
    const nested = submenu.querySelectorAll('.selector-dropdown-item--nested')
    expect(nested.length).toBe(1)
    fireEvent.click(nested[0])
    expect(onSelect).toHaveBeenCalledWith('deepseek-v4-flash', 'p2')
    expect(container.querySelector('.selector-dropdown')).toBeNull()
  })

  it('无当前模型且多渠道：全部按子菜单展示（不猜当前渠道）', () => {
    useStore.setState({ currentModel: null })
    const { container } = render(<ModelSelect currentModel={null} onSelect={() => {}} />)
    fireEvent.click(screen.getByRole('button'))
    expect(container.querySelectorAll('.selector-dropdown > .selector-dropdown-item').length).toBe(0)
    expect(container.querySelectorAll('.selector-dropdown-submenu').length).toBe(2)
  })

  it('唯一渠道无会话：兜底平铺', () => {
    useStore.setState({
      currentModel: null,
      messages: [],
      models: [MODELS[0], MODELS[1]],
    })
    const { container } = render(<ModelSelect currentModel={null} onSelect={() => {}} />)
    fireEvent.click(screen.getByRole('button'))
    expect(container.querySelectorAll('.selector-dropdown > .selector-dropdown-item').length).toBe(2)
    expect(container.querySelectorAll('.selector-dropdown-submenu').length).toBe(0)
  })

  it('底部入口：刷新保留 + 「管理模型」走现有路由回调', () => {
    const onManageModels = vi.fn()
    const container = openDropdown(() => {}, onManageModels)
    expect(container.querySelector('.selector-dropdown-refresh')).toBeTruthy()
    const manage = container.querySelector('.selector-dropdown-manage') as HTMLElement
    expect(manage.textContent).toContain('管理模型')
    fireEvent.click(manage)
    expect(onManageModels).toHaveBeenCalledTimes(1)
    expect(container.querySelector('.selector-dropdown')).toBeNull()
  })

  it('「管理模型」行带 codicon-settings-gear 前缀图标（官方截图对齐）', () => {
    const container = openDropdown(() => {}, () => {})
    const manage = container.querySelector('.selector-dropdown-manage') as HTMLElement
    expect(manage.querySelector('.codicon-settings-gear')).toBeTruthy()
  })
})

describe('模型项次级描述行（每分钟对话数）', () => {
  /** 带 rpm 的模型（协议 ModelOption 现无该字段，后端将来下发即渲染；宽松扩展模拟）*/
  type ModelOptionWithRpm = ModelOption & { rpm?: number }
  const withRpm: ModelOptionWithRpm[] = [
    { ...MODELS[0], rpm: 40 },
    MODELS[1],
  ]

  function openDropdown(models: ModelOption[]) {
    useStore.setState({ models })
    const { container } = render(
      <ModelSelect currentModel={{ modelId: 'GLM-5.3', providerId: 'p1' }} onSelect={() => {}} />,
    )
    fireEvent.click(screen.getByRole('button'))
    return container
  }

  it('rpm 数据存在 → 名称行下方渲染「每分钟对话数: N」', () => {
    const container = openDropdown(withRpm)
    const flat = container.querySelectorAll('.selector-dropdown > .selector-dropdown-item')
    const desc0 = flat[0].querySelector('.selector-dropdown-item-desc') as HTMLElement
    expect(desc0).toBeTruthy()
    expect(desc0.textContent).toBe('每分钟对话数: 40')
    // 名称行与描述行同列（两行结构，描述在名称行之后）
    expect(flat[0].querySelector('.selector-dropdown-item-text')!.contains(desc0)).toBe(true)
  })

  it('rpm 数据缺失 → 整行不渲染（不造假）', () => {
    const container = openDropdown(MODELS)
    const flat = container.querySelectorAll('.selector-dropdown > .selector-dropdown-item')
    expect(flat.length).toBeGreaterThan(0)
    flat.forEach((item) => expect(item.querySelector('.selector-dropdown-item-desc')).toBeNull())
  })

  it('非正数 rpm 视为无数据', () => {
    const container = openDropdown([{ ...MODELS[0], rpm: 0 }, { ...MODELS[1], rpm: -3 }])
    const flat = container.querySelectorAll('.selector-dropdown > .selector-dropdown-item')
    flat.forEach((item) => expect(item.querySelector('.selector-dropdown-item-desc')).toBeNull())
  })
})

describe('发送钮与底栏顺序', () => {
  function setupInputBox(extra?: { isStreaming?: boolean }) {
    useStore.setState({
      thoughtLevel: {
        enabled: true,
        current: 'high',
        defaultLevel: 'high',
        available: [{ label: 'high', value: 'high' }],
      } as never,
    })
    const onSend = vi.fn()
    return render(
      <InputBox
        onSend={onSend}
        isStreaming={extra?.isStreaming ?? false}
        onStop={vi.fn()}
        currentModel={{ modelId: 'GLM-5.3', providerId: 'p1' }}
        onModelSelect={() => {}}
      />,
    )
  }

  it('发送钮 codicon-arrow-up；右区 [模型][思考档][发送]，左区仅模式', () => {
    const { container } = setupInputBox()
    const left = container.querySelector('.button-area-left') as HTMLElement
    // 左区只剩模式选择（ModeSelect 同用 selector-button-wrap，不含用量环/思考档图标）
    expect(left.querySelectorAll('.selector-button-wrap').length).toBe(1)
    expect(left.querySelector('.model-quota-ring')).toBeNull()
    expect(left.querySelector('.thought-level-trigger-icon')).toBeNull()
    const right = container.querySelector('.button-area-right') as HTMLElement
    const wraps = right.querySelectorAll('.selector-button-wrap')
    expect(wraps.length).toBe(2) // 模型 + 思考档
    const send = right.querySelector('.submit-button:not(.stop-button)') as HTMLElement
    expect(send.querySelector('.codicon-arrow-up')).toBeTruthy()
    expect(send.querySelector('.codicon-send')).toBeNull()
  })

  it('streaming 停止态：stop-button 保留 debug-stop 图标', () => {
    const { container } = setupInputBox({ isStreaming: true })
    const stop = container.querySelector('.submit-button.stop-button') as HTMLElement
    expect(stop.querySelector('.codicon-debug-stop')).toBeTruthy()
  })
})
