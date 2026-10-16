/**
 * 手机远控弹窗（2.1.0：官方 Remote Control 的局域网直连替代）
 *
 * 2.2.4 内容双态切换（用户需求：连接成功后按钮变绿勾，点击展示连接卡片）：
 * - 手机 GUI 桥已连上（remoteSessionConnected）→ 已连接卡片：
 *     展示向：连接状态（已连接，绿点）、已连接时长（1s 心跳走表）
 *     操作向：断开连接（remoteViewStop，双端状态随 remoteViewStopped 复位）
 * - 未连接 → 原二维码面板（打开即请求 remoteViewStart）
 *
 * 官方扫码远控走 z.ai 云端 relay（未开源，不可移植）；插件版为同 WiFi 局域网
 * 直连：Kotlin 侧 ZCodeRemoteViewServer 起 HTTP+SSE 服务（随机端口+一次性
 * token），本弹窗展示「手机扫码或浏览器输入 URL」两种接入方式。
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import QRCode from 'qrcode'
import { SmartphoneIcon, CopyIcon, CheckIcon } from 'lucide-react'
import { sendToJava } from '@/ipc/bridge'
import { useStore } from '@/store/useStore'
import { copyText, useCopyFeedback } from '@/utils/clipboard'

interface Props {
  onClose: () => void
}

/** 连接时长格式化：<1min 显示秒，≥1h 显示 h:mm:ss，其余 mm:ss */
function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

export function RemoteViewDialog({ onClose }: Props) {
  const { t } = useTranslation()
  const url = useStore((s) => s.remoteViewUrl)
  const error = useStore((s) => s.remoteViewError)
  const connected = useStore((s) => s.remoteSessionConnected)
  const connectedAt = useStore((s) => s.remoteSessionConnectedAt)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { state: copyState, showResult } = useCopyFeedback(1200)
  /** 已连接时长走表（1s 心跳；连接时刻来自 Java 广播，双端一致） */
  const [now, setNow] = useState(() => Date.now())

  // 打开即启动服务（应答经 store：remoteViewStarted → remoteViewUrl/Error）
  useEffect(() => {
    sendToJava({ op: 'remoteViewStart' })
  }, [])

  // 已连接卡片：1s 心跳刷新时长
  useEffect(() => {
    if (!connected) return
    setNow(Date.now())
    const iv = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(iv)
  }, [connected])

  // URL 到场 → 画二维码
  useEffect(() => {
    if (!url || !canvasRef.current) return
    void QRCode.toCanvas(canvasRef.current, url, {
      width: 208,
      margin: 2,
      color: { dark: '#171717', light: '#ffffff' },
    })
  }, [url])

  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div className="remote-view-dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t('app.remoteView.title')}>
        <div className="remote-view-dialog__header">
          <SmartphoneIcon size={16} />
          <span className="remote-view-dialog__title">
            {connected ? t('app.remoteView.connectedTitle') : t('app.remoteView.title')}
          </span>
        </div>

        {connected ? (
          /* ===== 已连接卡片（2.2.4）：展示向（状态/时长）+ 操作向（断开） ===== */
          <>
            <div className="remote-view-connected">
              <div className="remote-view-connected__row">
                <span className="remote-view-connected__label">{t('app.remoteView.cardStatus')}</span>
                <span className="remote-view-connected__status">
                  <span className="remote-view-connected__dot" />
                  {t('app.remoteView.cardConnected')}
                </span>
              </div>
              <div className="remote-view-connected__row">
                <span className="remote-view-connected__label">{t('app.remoteView.cardDuration')}</span>
                <span className="remote-view-connected__value">
                  {connectedAt ? formatDuration(now - connectedAt) : '—'}
                </span>
              </div>
            </div>
            <div className="remote-view-connected__hint">{t('app.remoteView.cardHint')}</div>
            <div className="remote-view-dialog__actions">
              <button
                type="button"
                className="remote-view-dialog__stop"
                onClick={() => { sendToJava({ op: 'remoteViewStop' }); onClose() }}
              >
                {t('app.remoteView.cardDisconnect')}
              </button>
              <button type="button" className="remote-view-dialog__close" onClick={onClose}>
                {t('app.remoteView.close')}
              </button>
            </div>
          </>
        ) : (
          /* ===== 未连接：二维码接入面板（原 2.1.0 形态） ===== */
          <>
            {error ? (
              <div className="remote-view-dialog__error">{t('app.remoteView.startFailed', { error })}</div>
            ) : !url ? (
              <div className="remote-view-dialog__loading">{t('app.remoteView.starting')}</div>
            ) : (
              <>
                <div className="remote-view-dialog__qr-wrap">
                  <canvas ref={canvasRef} className="remote-view-dialog__qr" />
                </div>
                <div className="remote-view-dialog__hint">{t('app.remoteView.hint')}</div>
                <div className="remote-view-dialog__url-row">
                  <span className="remote-view-dialog__url" title={url}>{url}</span>
                  <button
                    type="button"
                    className="remote-view-dialog__copy"
                    onClick={() => void showResult(() => copyText(url))}
                    aria-label={t('common.copy')}
                  >
                    {copyState === 'ok' ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                  </button>
                </div>
                <div className="remote-view-dialog__actions">
                  <button type="button" className="remote-view-dialog__stop" onClick={() => { sendToJava({ op: 'remoteViewStop' }); onClose() }}>
                    {t('app.remoteView.stop')}
                  </button>
                  <button type="button" className="remote-view-dialog__close" onClick={onClose}>
                    {t('app.remoteView.close')}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}
