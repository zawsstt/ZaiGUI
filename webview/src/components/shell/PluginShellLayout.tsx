/**
 * PluginShellLayout — 官方三栏布局壳的插件适配版（M2）
 *
 * 参照 ZCode 官方开源 packages/ui/src/app-shell/WorkspaceShellLayout.tsx（Apache-2.0）：
 * - 左侧栏默认/最小 264px、容器宽 50% 上限；宽度与折叠态走 persist kv
 *   （JCEF 生产模式随机 origin，localStorage 跨重启不可靠，IDE 侧才是权威源）
 * - pointer 拖拽直写 CSS 变量（不逐帧 setState，避免整壳重渲染）；拖拽中经
 *   data-resizing 标记关掉 width 过渡，官方同款手法
 * - 分隔条可聚焦：←/→ 步进 16px，Home/End 到最小/最大
 * - 中列过窄（<360px）自动折叠侧栏（官方 CONVERSATION_AUTO_COLLAPSE 同语义；
 *   只单向自动收起，展开由用户显式操作）
 * - sidePane 槽位预留给 M5（右侧面板体系）；底部状态条 M4 迁入中列
 *
 * 与官方的差异：无 DesktopWindowFrame（tool window 自带边框）、无平台 variant、
 * 折叠后暂无 icon rail（M3 随任务列表官方形态化补）。
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { getPersisted, setPersisted } from '@/utils/persist'

const SIDEBAR_DEFAULT_WIDTH_PX = 264
const SIDEBAR_MIN_WIDTH_PX = 232
const SIDEBAR_MAX_WIDTH_RATIO = 0.5
const SIDEBAR_WIDTH_KV_KEY = 'pluginShell.sidebarWidthPx'
const SIDEBAR_COLLAPSED_KV_KEY = 'pluginShell.sidebarCollapsed'
/** 窄屏（手机完整 GUI 远控）阈值：≤此宽度的视口侧栏走 overlay 抽屉模式。
 *  桌面排布下 侧栏最小 232 + 主区下限 240 = 472px > 手机视口（~390-436px），
 *  ResizeObserver「空间不足自动折叠」在手机上成为数学死锁——侧栏展开即被折回，
 *  历史会话永远点不到（2026-10-15 真机实锤）。窄屏改浮层抽屉：侧栏 absolute
 *  铺在主区上、不挤占宽度，自动折叠逻辑随之停用 */
export const NARROW_VIEWPORT_PX = 640
const RESIZE_KEYBOARD_STEP_PX = 16
/** 中列可用空间下限（低于此值自动收起侧栏；官方对话列下限 320，插件工具窗更窄取 240） */
const CONTENT_FLOOR_PX = 240

const PANEL_WIDTH_VAR = '--plugin-sidebar-panel-width'

export interface SidebarApi {
  collapsed: boolean
  toggle: () => void
}

interface DragSession {
  startX: number
  startWidth: number
}

interface Props {
  /** 侧栏内容（render-prop：拿 collapsed/toggle 渲染官方形态的收起按钮） */
  sidebar: (api: SidebarApi) => ReactNode
  /** 中列薄顶栏（render-prop：顶栏常驻侧栏开关，折叠后仍可展开） */
  header: (api: SidebarApi) => ReactNode
  /** 中列主体（会话区；常驻挂载） */
  children: ReactNode
  /** 右侧面板槽（M5 填充） */
  sidePane?: ReactNode
  /** 全屏覆盖层（设置页等；官方 WorkspaceSettingsLayer 同形态） */
  overlay?: ReactNode
  /** 壳底通告条槽（notice/error 通栏；在壳行之下、app 列内） */
  footerBars?: ReactNode
}

function clampWidth(widthPx: number, containerWidthPx?: number): number {
  // 容器宽 0/缺失（jsdom、未布局）时不设上限，只保底最小值
  const maxWidthPx =
    containerWidthPx != null && containerWidthPx > 0
      ? containerWidthPx * SIDEBAR_MAX_WIDTH_RATIO
      : undefined
  const upper = maxWidthPx != null ? Math.max(SIDEBAR_MIN_WIDTH_PX, maxWidthPx) : widthPx
  return Math.round(Math.max(SIDEBAR_MIN_WIDTH_PX, Math.min(widthPx, upper)))
}

function readStoredWidth(): number {
  const raw = getPersisted(SIDEBAR_WIDTH_KV_KEY)
  const parsed = raw != null ? Number(raw) : NaN
  return Number.isFinite(parsed) && parsed > 0 ? clampWidth(parsed) : SIDEBAR_DEFAULT_WIDTH_PX
}

export function PluginShellLayout({ sidebar, header, children, sidePane, overlay, footerBars }: Props) {
  const shellRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragSession | null>(null)

  const [widthPx, setWidthPx] = useState(readStoredWidth)
  const [collapsed, setCollapsed] = useState(() => getPersisted(SIDEBAR_COLLAPSED_KV_KEY) === '1')
  /** 窄屏检测（手机远控）：媒体查询驱动，抽屉模式总开关 */
  const [narrow, setNarrow] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia(`(max-width: ${NARROW_VIEWPORT_PX}px)`).matches
      : false,
  )
  /** 拖拽中直写的最新宽度（pointerup 时一次性 commit 进 state） */
  const liveWidthRef = useRef(widthPx)

  // 窄屏跟随视口实时切换（手机横竖屏旋转 / 桌面拖窄窗口）
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia(`(max-width: ${NARROW_VIEWPORT_PX}px)`)
    const onChange = (e: MediaQueryListEvent) => setNarrow(e.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  // 宽度/折叠 → CSS 变量 + 持久化（拖拽期间不经过这里，见 handleResizeMove）
  useEffect(() => {
    const shell = shellRef.current
    if (shell) shell.style.setProperty(PANEL_WIDTH_VAR, collapsed ? '0px' : `${widthPx}px`)
  }, [widthPx, collapsed])

  useEffect(() => {
    setPersisted(SIDEBAR_WIDTH_KV_KEY, String(widthPx))
  }, [widthPx])

  useEffect(() => {
    setPersisted(SIDEBAR_COLLAPSED_KV_KEY, collapsed ? '1' : '0')
  }, [collapsed])

  const toggleSidebar = useCallback(() => setCollapsed((c) => !c), [])

  // 空间不足自动折叠（2.0.1 修正）：观察器挂【壳根】而非中列——壳宽只随工具窗宽度
  // 变化，开侧栏不会自触发（2.0.0 挂中列导致"打开即被折叠"的自我打架，窄窗口下
  // 侧栏永远无法保持展开）；判定改为 壳宽-侧栏宽<中列下限 才收起，且用户手动
  // 展开后的窗口拉伸不再自动收（只在新一次窗口收缩越界时收）。
  // 窄屏（手机抽屉模式）停用：侧栏 overlay 不挤占主区宽度，判定恒假即误折
  // （232+240 > 手机视口 → 死锁折叠，历史会话点不开的根因）。
  useEffect(() => {
    if (narrow) return
    const shell = shellRef.current
    if (!shell || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      const available = shell.clientWidth - (collapsed ? 0 : liveWidthRef.current) - 1
      if (collapsed) return
      if (available < CONTENT_FLOOR_PX) setCollapsed(true)
    })
    ro.observe(shell)
    return () => ro.disconnect()
  }, [collapsed, narrow])

  const handleResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    dragRef.current = { startX: e.clientX, startWidth: liveWidthRef.current }
    e.currentTarget.setPointerCapture(e.pointerId)
    shellRef.current?.setAttribute('data-resizing', 'true')
  }

  const handleResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragRef.current
    const shell = shellRef.current
    if (!session || !shell) return
    const next = clampWidth(session.startWidth + e.clientX - session.startX, shell.clientWidth)
    liveWidthRef.current = next
    // 直写 CSS 变量：拖拽每帧只触发布局，不触发 React 渲染（官方同款）
    shell.style.setProperty(PANEL_WIDTH_VAR, `${next}px`)
  }

  const finishResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    dragRef.current = null
    shellRef.current?.removeAttribute('data-resizing')
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    setWidthPx(liveWidthRef.current)
  }

  const handleResizeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const shell = shellRef.current
    const containerWidth = shell?.clientWidth
    let next: number | null = null
    if (e.key === 'ArrowLeft') next = liveWidthRef.current - RESIZE_KEYBOARD_STEP_PX
    else if (e.key === 'ArrowRight') next = liveWidthRef.current + RESIZE_KEYBOARD_STEP_PX
    else if (e.key === 'Home') next = SIDEBAR_MIN_WIDTH_PX
    else if (e.key === 'End') {
      next = containerWidth != null
        ? clampWidth(containerWidth * SIDEBAR_MAX_WIDTH_RATIO, containerWidth)
        : liveWidthRef.current
    }
    if (next == null) return
    e.preventDefault()
    const clamped = clampWidth(next, containerWidth)
    liveWidthRef.current = clamped
    setWidthPx(clamped)
  }

  return (
    <div className="app">
      <div
        ref={shellRef}
        data-plugin-shell="true"
        style={{ [PANEL_WIDTH_VAR]: `${collapsed ? 0 : widthPx}px` } as React.CSSProperties}
        className="relative flex h-full min-h-0 w-full overflow-hidden bg-background text-foreground"
      >
        {/* 左侧栏：宽度由 CSS 变量驱动；折叠时内容仍挂载但不可交互（保持滚动位置）。
            窄屏（手机）改 overlay 抽屉：absolute 浮在主区上 + 半透明遮罩，点击遮罩关闭；
            宽度取侧栏原生宽（未折叠时），折叠则不渲染抽屉 */}
        {narrow ? (
          collapsed ? null : (
            <>
              <div
                className="absolute inset-0 z-30 bg-black/50"
                onClick={() => setCollapsed(true)}
                aria-hidden="true"
              />
              <div
                data-panel=""
                id="plugin-sidebar"
                className="absolute inset-y-0 left-0 z-40 shadow-xl"
                style={{ width: `${Math.max(widthPx, SIDEBAR_MIN_WIDTH_PX)}px`, maxWidth: '85%' }}
              >
                <aside className="h-full overflow-hidden select-none" aria-hidden={false}>
                  {sidebar({ collapsed, toggle: toggleSidebar })}
                </aside>
              </div>
            </>
          )
        ) : (
          <div
            data-panel=""
            id="plugin-sidebar"
            className={`w-[var(--plugin-sidebar-panel-width)] max-w-[50%] flex-none overflow-hidden ${
              collapsed
                ? 'pointer-events-none opacity-0 transition-[width,opacity] duration-200 ease-out'
                : 'opacity-100 transition-[width,opacity] duration-200 ease-out'
            } data-[resizing=true]:transition-none`}
          >
            <aside className="h-full overflow-hidden select-none" aria-hidden={collapsed}>
              {sidebar({ collapsed, toggle: toggleSidebar })}
            </aside>
          </div>
        )}

        {!collapsed && !narrow && (
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-controls="plugin-sidebar"
            aria-label="调整侧栏宽度"
            aria-valuemin={SIDEBAR_MIN_WIDTH_PX}
            aria-valuemax={Math.round((shellRef.current?.clientWidth ?? 528) * SIDEBAR_MAX_WIDTH_RATIO)}
            aria-valuenow={widthPx}
            onPointerDown={handleResizeStart}
            onPointerMove={handleResizeMove}
            onPointerUp={finishResize}
            onPointerCancel={finishResize}
            onKeyDown={handleResizeKeyDown}
            className="group/handle relative z-10 flex h-full w-1 shrink-0 touch-none cursor-ew-resize items-center justify-center bg-transparent outline-none after:pointer-events-none after:absolute after:inset-y-2 after:w-0.5 after:rounded-full after:bg-foreground-subtlest/50 after:opacity-0 after:transition-opacity after:content-[''] hover:after:opacity-100 focus-visible:after:opacity-100"
          />
        )}

        {/* 右侧主区：薄顶栏 + 会话列（+ M5 sidePane 同排） */}
        <div
          ref={contentRef}
          data-panel=""
          id="plugin-content"
          className="flex min-w-[240px] flex-1 flex-col overflow-hidden"
        >
          {header({ collapsed, toggle: toggleSidebar })}
          <div className="flex min-h-0 flex-1 flex-row overflow-hidden">
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">{children}</div>
            {sidePane}
          </div>
        </div>

        {/* 设置覆盖层（官方 WorkspaceSettingsLayer 同形态：绝对定位铺满 + 底色） */}
        {overlay}
      </div>
      {/* 壳底通告条（notice/error/驻留提醒通栏；仍在 .app 列内、壳行之下） */}
      {footerBars}
    </div>
  )
}
