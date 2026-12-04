import { useEffect, useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, IconWarningOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { KnowledgePanelInjected } from './slots.ts'
import css from './KnowledgePanel.module.css'

export type KnowledgePanelProps =
  & PropsRuntime<'main'>
  & InjectFace<KnowledgePanelInjected>
  & PropsLocale<'knowledgeBase'>

/**
 * Host the independent knowledge management application in the Harness main panel.
 * @param props - management URL source, retry action, and localized copy.
 * @returns the iframe workspace or an actionable failure state.
 */
export function KnowledgePanel({ usePanel, refresh, t }: KnowledgePanelProps) {
  const panel = usePanel(value => value)
  const [revision, setRevision] = useState(0)
  const [frameStatus, setFrameStatus] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle')
  useEffect(() => {
    if (!panel.configured || panel.url.length === 0) {
      setFrameStatus('idle')
      return
    }
    setFrameStatus('loading')
  }, [panel.configured, panel.url, revision])
  useEffect(() => {
    if (frameStatus !== 'loading') return
    const timer = setTimeout(() => { setFrameStatus('failed') }, 12_000)
    return () => { clearTimeout(timer) }
  }, [frameStatus])
  const retry = (): void => {
    setRevision(value => value + 1)
    setFrameStatus('loading')
    void refresh()
  }
  return (
    <div className={css.page} data-knowledge-panel>
      <header className={css.header}>
        <h1>{t('panel.title')}</h1>
        <Button
          size="sm"
          disabled={panel.url.length === 0}
          onClick={() => { window.open(panel.url, '_blank', 'noopener,noreferrer') }}
        >
          {t('panel.openExternal')}
        </Button>
      </header>
      {panel.loading && <div className={css.state}>{t('panel.loading')}</div>}
      {!panel.loading && (panel.error || !panel.configured) && (
        <div className={css.state} role="alert">
          <IconWarningOutlineRegular size={22} />
          <strong>{panel.error ? t('panel.failed') : t('panel.notConfigured')}</strong>
          <Button onClick={retry}>{t('panel.retry')}</Button>
        </div>
      )}
      {!panel.loading && !panel.error && panel.configured && (
        <div className={css.frameWrap}>
          {frameStatus !== 'failed' && (
            <iframe
              key={revision}
              className={css.frame}
              src={panel.url}
              title={t('panel.iframeTitle')}
              onLoad={() => { setFrameStatus('ready') }}
              onError={() => { setFrameStatus('failed') }}
            />
          )}
          {frameStatus === 'loading' && (
            <div className={css.overlay} role="status">{t('panel.loading')}</div>
          )}
          {frameStatus === 'failed' && (
            <div className={css.state} role="alert">
              <IconWarningOutlineRegular size={22} />
              <strong>{t('panel.failed')}</strong>
              <Button onClick={retry}>{t('panel.retry')}</Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
