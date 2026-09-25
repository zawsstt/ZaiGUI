/**
 * 欢迎页（2.0.3 起对齐官方 ConversationDraftEmptyState 源码）
 *
 * 官方规格（packages/ui/src/v4/ConversationDraftEmptyState.tsx，Apache-2.0）：
 * - 六档时段问候，hour 边界 [5,9,12,14,18,23]，静态文本（无打字机动效——那是本插件
 *   自创，已移除）、font-medium 居中
 * - 背景品牌水印 absolute 居中、aspect-[5/4]、w-[min(72vw,25rem)]、text-foreground-subtlest
 * - 字号官方为容器测量自适应 20–30px；插件侧用 clamp(20px,4vw,30px) 等效
 * - 版本徽章为插件自有附加（官方无），保留入口价值
 */

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from '@/store/useStore'
import { ZaiLogo } from './ZaiLogo'
import { APP_VERSION } from '@/version/version'
import '../styles/welcome.less'

/** 官方六档时段（边界小时 [5,9,12,14,18,23]）→ 词条 key 尾段 */
const GREETING_KEYS = [
  'lateNight', // 23-5
  'morningEarly', // 5-9
  'morning', // 9-12
  'noon', // 12-14
  'afternoon', // 14-18
  'evening', // 18-23
] as const

function greetingKeyOf(hour: number): (typeof GREETING_KEYS)[number] {
  if (hour >= 5 && hour < 9) return 'morningEarly'
  if (hour >= 9 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 14) return 'noon'
  if (hour >= 14 && hour < 18) return 'afternoon'
  if (hour >= 18 && hour < 23) return 'evening'
  return 'lateNight'
}

export function WelcomeScreen() {
  const { t } = useTranslation()
  const openChangelog = useStore((s) => s.openChangelog)
  // 跨档切换（挂机到整点）：每分钟检查一次当前档位，变了才 setState
  const [key, setKey] = useState(() => greetingKeyOf(new Date().getHours()))
  useEffect(() => {
    const timer = setInterval(() => {
      const next = greetingKeyOf(new Date().getHours())
      setKey((prev) => (prev === next ? prev : next))
    }, 60_000)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="welcome">
      {/* 官方背景水印规格：absolute 居中 + aspect-[5/4] + w-[min(72vw,25rem)] + subtlest */}
      <ZaiLogo size={480} className="welcome__watermark" background="none" tint="currentColor" />
      <div className="welcome__hero">
        <h1 className="welcome__greeting welcome__greeting--static">
          {t(`chat.welcome.greeting.${key}`)}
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
