/**
 * 手机远控查看二维码弹窗（2.1.0：官方 Remote Control 的局域网直连替代）
 *
 * 官方扫码远控走 z.ai 云端 relay（未开源，不可移植）；插件版为同 WiFi 局域网
 * 直连：Kotlin 侧 ZCodeRemoteViewServer 起 HTTP+SSE 服务（随机端口+一次性
 * token），本弹窗展示「手机扫码或浏览器输入 URL」两种接入方式。
 * - 打开即请求 remoteViewStart，应答带 URL → qrcode 生成二维码
 * - 关闭弹窗不关服务（服务常驻，会话中可反复扫码）；「停止服务」显式 remoteViewStop
 * - 同一 WiFi 是硬前提；URL 含 token 即凭证，勿外发
 */

import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import QRCode from 'qrcode'
import { SmartphoneIcon, CopyIcon, CheckIcon } from 'lucide-react'
import { sendToJava } from '@/ipc/bridge'
import { useStore } from '@/store/useStore'
import { copyText, useCopyFeedback } from '@/utils/clipboard'

interface Props {
  onClose: () => void
}

export function RemoteViewDialog({ onClose }: Props) {
  const { t } = useTranslation()
  const url = useStore((s) => s.remoteViewUrl)
  const error = useStore((s) => s.remoteViewError)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { state: copyState, showResult } = useCopyFeedback(1200)

  // 打开即启动服务（应答经 store：remoteViewStarted → remoteViewUrl/Error）
  useEffect(() => {
    sendToJava({ op: 'remoteViewStart' })
  }, [])

  // URL 到场 → 画二维码
  useEffect(() => {
    if (!url || !canvasRef.current) return
    void QRCode.toCanvas(canvasRef.current, url, {
      width: 208,
      margin: 2,
      color: { dark: '#171717', light: '#ffffff' },
    })
  }, [url])

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="remote-view-dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t('remoteView.title')}>
        <div className="remote-view-dialog__header">
          <SmartphoneIcon size={16} />
          <span className="remote-view-dialog__title">{t('remoteView.title')}</span>
        </div>

        {error ? (
          <div className="remote-view-dialog__error">{t('remoteView.startFailed', { error })}</div>
        ) : !url ? (
          <div className="remote-view-dialog__loading">{t('remoteView.starting')}</div>
        ) : (
          <>
            <div className="remote-view-dialog__qr-wrap">
              <canvas ref={canvasRef} className="remote-view-dialog__qr" />
            </div>
            <div className="remote-view-dialog__hint">{t('remoteView.hint')}</div>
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
                {t('remoteView.stop')}
              </button>
              <button type="button" className="remote-view-dialog__close" onClick={onClose}>
                {t('common.close')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
