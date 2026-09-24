/**
 * ZaiGUI 新版品牌 Logo（矢量重绘自 logo/zaigui-logo.png）
 *
 * 造型：纯黑方底上的白色切角粗 Z，由三块独立多边形组成（stencil 风格，笔画间留平行细缝）：
 *   1. 上横梁：右端 45° 风格斜切（斜线斜率 dx/dy = -0.7，沿袭品牌旧版斜率 30/42 ≈ 0.706）
 *   2. 中间粗斜笔：从右上到左下的平行四边形
 *   3. 下横梁：左端斜切，与上梁斜线、斜笔边缘严格平行
 * 坐标基于 200×200 PNG 实测像素（白 Z 位于 x 21..79、y 25..75，100×100 坐标系内水平垂直居中）。
 *
 * 用法：
 *   <ZaiLogo size={480} background="none" />                    → 纯笔画（欢迎页水印，tint 默认 currentColor）
 *   <ZaiLogo size={16} background="brand" tint="#FFFFFF" />     → 品牌深黑圆角方底 + 白 Z（模型图标 fallback）
 */

export interface ZaiLogoProps {
  /** 渲染尺寸（正方形边长，px），默认 24；可被 CSS width/height 覆盖（响应式水印用） */
  size?: number
  /** Z 笔画填充色，支持 'currentColor' 或任意 CSS 颜色，默认 'currentColor' */
  tint?: string
  /**
   * 底色（黑底参数化）：
   * - 'none'：透明底，只画 Z 笔画（水印 / 嵌彩色容器）
   * - 'brand'：品牌深黑圆角方底 #1b1b1a（与 ToolWindow 图标 zcgui.svg 一致）
   * - 其它字符串：任意 CSS 颜色直接作为底色
   */
  background?: 'none' | 'brand' | (string & {})
  /** 额外 className */
  className?: string
  /** 无障碍标签；不传视为装饰性图形（aria-hidden） */
  label?: string
}

/** 三块多边形顶点（viewBox 0 0 100 100）：上梁 / 斜笔 / 下梁 */
const Z_POLYGONS: readonly string[] = [
  // 上横梁：y 25..32.5，左端 x=21，右端从 (50,25) 斜切至 (44.75,32.5)
  '21,25 50,25 44.75,32.5 21,32.5',
  // 中间粗斜笔：顶边 y=25 x 55..79（Z 最右点），底边 y=67.5 x 25.25..49.25，斜率 -0.7
  '55,25 79,25 49.25,67.5 25.25,67.5',
  // 下横梁：y 67.5..75，右端 x=77.5，左端从 (54.25,67.5) 斜切至 (49,75)
  '54.25,67.5 77.5,67.5 77.5,75 49,75',
]

export function ZaiLogo({ size = 24, tint = 'currentColor', background = 'none', className, label }: ZaiLogoProps) {
  const decorative = !label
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
      {background === 'brand' ? (
        <rect width="100" height="100" rx="15" fill="#1b1b1a" />
      ) : background !== 'none' ? (
        <rect width="100" height="100" rx="15" fill={background} />
      ) : null}
      <g fill={tint}>
        {Z_POLYGONS.map((points) => (
          <polygon key={points} points={points} />
        ))}
      </g>
    </svg>
  )
}
