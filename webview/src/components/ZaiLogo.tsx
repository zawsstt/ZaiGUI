/**
 * ZaiGUI 品牌 Logo（2.2.13：3D 立体 Z，矢量重绘自新版品牌图）
 *
 * 造型：黑色圆角方底上的 3D 立体白色 Z——每块笔画是「白色顶面 + 深灰倒角侧面」的立体块：
 *   1. 上横梁：左端斜切的立体条
 *   2. 中间粗斜笔：从右上到左下的立体斜条
 *   3. 下横梁：与上梁平行的立体条
 * 立体感由三要素构成：①顶面近白、②厚度侧面深灰渐变、③块体下方/右侧的柔和投影。
 * 三块笔画彼此分离（stencil 留缝），沿袭品牌斜率 -0.7（30/42≈0.706）。
 *
 * 用途：
 *   <ZaiLogo size={480} background="none" />                → 纯立体 Z 笔画（欢迎页水印）
 *   <ZaiLogo size={16} background="brand" />                → 品牌黑底 + 立体 Z（模型图标 fallback）
 */

export interface ZaiLogoProps {
  /** 渲染尺寸（正方形边长，px），默认 24；可被 CSS width/height 覆盖（响应式水印用） */
  size?: number
  /** Z 顶面填充色，支持 'currentColor' 或任意 CSS 颜色，默认 'currentColor'（水印场景由外层色控） */
  tint?: string
  /**
   * 底色（黑底参数化）：
   * - 'none'：透明底，只画 Z（水印 / 嵌彩色容器）
   * - 'brand'：品牌深黑圆角方底 #1b1b1a（与 ToolWindow 图标一致）
   * - 其它字符串：任意 CSS 颜色直接作为底色
   */
  background?: 'none' | 'brand' | (string & {})
  /** 额外 className */
  className?: string
  /** 无障碍标签；不传视为装饰性图形（aria-hidden） */
  label?: string
}

/**
 * 立体 Z 的三块笔画（viewBox 0 0 100 100）。
 * 每块由顶面（face）与侧面（side，向下/向右的厚度挤出）两组多边形构成；
 * 厚度方向统一为「左下 → 右上」投影（dx=+2.2, dy=+3.4），与新版品牌图的立体光源一致。
 */

/** 上横梁：顶面 y 24..33.5，右端斜切；侧面 = 顶面下移 3.4 */
const TOP_BAR = {
  face: '17,24 62,24 54.5,33.5 17,33.5',
  side: '17,33.5 54.5,33.5 56.7,36.9 17,36.9',
}

/** 中间粗斜笔：顶边 y24 x62..86，底边 y66 x27..54，斜率 -0.72；侧面同向挤出 */
const DIAGONAL = {
  face: '62,24 86,24 54,66 30,66',
  side: '30,66 54,66 56.2,69.4 30,69.4',
}

/** 下横梁：y66..75.5，左右加长（左端 x=20 右端 x=88），与上梁视觉平衡；侧面同向挤出 */
const BOTTOM_BAR = {
  face: '54,66 88,66 88,75.5 20,75.5',
  side: '20,75.5 88,75.5 88,78.9 20,78.9',
}

/** 顶面渐变（左亮右略暗，模拟斜面受光） */
const GRADIENT_ID = 'zaigui-z-face'
/** 侧面渐变（上浅下深，模拟厚度） */
const SIDE_GRADIENT_ID = 'zaigui-z-side'

export function ZaiLogo({ size = 24, tint = 'currentColor', background = 'none', className, label }: ZaiLogoProps) {
  const decorative = !label
  // 水印/透明底场景：用 currentColor 的透明度做出立体层次（顶面全色、侧面 55%）
  // 品牌底场景：顶面白、侧面深灰（新版品牌图配色）
  const branded = background === 'brand' || background !== 'none'
  const faceFill = branded ? `url(#${GRADIENT_ID})` : tint
  const sideFill = branded ? `url(#${SIDE_GRADIENT_ID})` : tint
  const sideOpacity = branded ? 1 : 0.55
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      xmlns="http://www.w3.org/2000/svg"
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
    >
      <defs>
        <linearGradient id={GRADIENT_ID} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="60%" stopColor="#F2F2F2" />
          <stop offset="100%" stopColor="#DCDCDC" />
        </linearGradient>
        <linearGradient id={SIDE_GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8A8A8A" />
          <stop offset="100%" stopColor="#3A3A3A" />
        </linearGradient>
      </defs>
      {background === 'brand' ? (
        <rect width="100" height="100" rx="15" fill="#1b1b1a" />
      ) : background !== 'none' ? (
        <rect width="100" height="100" rx="15" fill={background} />
      ) : null}
      {/* 立体块：先侧面（厚度，位于下/右），再顶面——顶面覆盖叠合处形成倒角边 */}
      <g fill={sideFill} fillOpacity={sideOpacity}>
        <polygon points={TOP_BAR.side} />
        <polygon points={DIAGONAL.side} />
        <polygon points={BOTTOM_BAR.side} />
      </g>
      <g fill={faceFill}>
        <polygon points={TOP_BAR.face} />
        <polygon points={DIAGONAL.face} />
        <polygon points={BOTTOM_BAR.face} />
      </g>
    </svg>
  )
}
