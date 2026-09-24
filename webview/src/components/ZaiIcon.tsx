/**
 * ZaiGUI 品牌图标（新版切角粗 Z，矢量源在 ZaiLogo.tsx，重绘自 logo/zaigui-logo.png）
 *
 * 用途：
 *   - 模型图标 fallback（未知厂商 / ZCode 内置 provider）、欢迎页 logo：variant="block"
 *     品牌深黑圆角方底 #1b1b1a + 白色切角粗 Z（与 ToolWindow 图标 zcgui.svg 同源）
 *   - 嵌彩色容器（如发送按钮）：variant="mark" 透明底纯笔画，颜色跟随 currentColor
 */

import { ZaiLogo } from './ZaiLogo'

interface Props {
  /** 图标尺寸（px） */
  size?: number
  /** 额外 className */
  className?: string
  /**
   * - 'block'（默认）：品牌黑方底 + 白 Z（完整品牌图标）
   * - 'mark'：透明底纯 Z 笔画，颜色跟随 currentColor
   */
  variant?: 'block' | 'mark'
}

export function ZaiIcon({ size = 16, className, variant = 'block' }: Props) {
  return (
    <ZaiLogo
      size={size}
      className={className}
      background={variant === 'mark' ? 'none' : 'brand'}
      tint={variant === 'mark' ? 'currentColor' : '#FFFFFF'}
      label="ZaiGUI"
    />
  )
}
