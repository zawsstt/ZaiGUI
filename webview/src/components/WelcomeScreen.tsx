/**
 * 欢迎页（对齐官方客户端欢迎页布局）
 * 无消息时显示：垂直居中大号问候语 + 问候语背后偏上的超大低透明度品牌 Z 水印 + 版本徽章
 * 动效（见 welcome.less）：水印淡入、问候语上浮 + 逐字打字机 + 光标、徽章滑入/辉光呼吸
 */

import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import { ZaiLogo } from './ZaiLogo'
import { APP_VERSION } from '@/version/version'
import '../styles/welcome.less'

/**
 * 逐字打字机入场：把文本拆成 span，按序号递增 animation-delay
 * 空格换成 \u00A0 防止 inline-block 下折叠丢失
 */
function StaggeredText({ text, startDelay = 0, step = 0.05 }: { text: string; startDelay?: number; step?: number }) {
  return (
    <>
      {Array.from(text).map((ch, i) => (
        <span
          key={i}
          className="welcome__hint-char"
          style={{ animationDelay: `${(startDelay + i * step).toFixed(3)}s` }}
        >
          {ch === ' ' ? '\u00A0' : ch}
        </span>
      ))}
    </>
  )
}

export function WelcomeScreen() {
  const { t } = useTranslation()
  const openChangelog = useStore((s) => s.openChangelog)
  return (
    <div className="welcome">
      {/* 超大品牌水印：问候语背后偏上，5% 透明度只添质感（官方风格）；纯装饰不响应交互 */}
      <ZaiLogo size={480} className="welcome__watermark" background="none" tint="currentColor" />
      <div className="welcome__hero">
        <h1 className="welcome__greeting">
          {/* 无会话（懒创建待命态）与空会话一致：直接输入即开始对话（首条消息触发建会话） */}
          <StaggeredText text={t('chat.welcome.sendMsg')} startDelay={0.45} />
          <span className="welcome__hint-caret" />
        </h1>
        {/* 版本徽章可点击：打开「版本更新」弹窗（What's New，翻看各版本变更） */}
        <button
          type="button"
          className="welcome__version-tag"
          title={t('chat.welcome.version')}
          onClick={openChangelog}
        >
          v{APP_VERSION}
        </button>
      </div>
    </div>
  )
}
