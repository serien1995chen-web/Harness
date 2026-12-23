import { useEffect, useRef, useState } from 'react'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  Button,
  EmbeddedWebFrame,
  IconWarningOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ProductSkillPanelState } from './skill-panel.ts'
import css from './SkillPanel.module.css'

export interface ProductSkillPanelInjected {
  readonly hooks: { readonly panel: HostObservable<ProductSkillPanelState> }
  readonly refresh: () => Promise<void>
  readonly refreshCatalog: () => Promise<void>
  readonly onAction: (action: {
    readonly action: 'use' | 'create'
    readonly name?: string | undefined
  }) => void
}

export type ProductSkillPanelProps =
  & PropsRuntime<'main'>
  & InjectFace<ProductSkillPanelInjected>
  & PropsLocale<'productSkills'>

/** Embedded platform skill market and personal management workspace. */
export function ProductSkillPanel({
  usePanel,
  refresh,
  refreshCatalog,
  onAction,
  t,
  useTheme,
}: ProductSkillPanelProps) {
  const panel = usePanel(value => value)
  const [revision, setRevision] = useState(0)
  const [preparing, setPreparing] = useState(true)
  const mounted = useRef(false)
  const themeRevision = useTheme(snapshot => snapshot.revision)
  const colorScheme = useTheme(snapshot => snapshot.active.colorScheme)
  const fontFamily = useTheme(snapshot => snapshot.fontFamilies.text)
  const fontSize = useTheme(snapshot => snapshot.fontSizes.text)

  useEffect(() => {
    if (mounted.current) return
    mounted.current = true
    void refresh().finally(() => { setPreparing(false) })
  }, [refresh])

  useEffect(() => {
    if (panel.origin.length === 0) return
    const onMessage = (event: MessageEvent<unknown>): void => {
      if (event.origin !== panel.origin) return
      if (event.data === null || typeof event.data !== 'object') return
      const data = event.data as Record<string, unknown>
      if (data.type !== 'dsh:skill-action' || data.version !== 1) return
      if (data.action === 'skillsChanged') {
        void refreshCatalog()
        return
      }
      if (data.action === 'create') {
        onAction({ action: 'create' })
        return
      }
      if (data.action !== 'use') return
      const name = typeof data.runtimeName === 'string' ? data.runtimeName : data.name
      if (typeof name !== 'string') return
      onAction({
        action: 'use',
        name,
      })
    }
    window.addEventListener('message', onMessage)
    return () => { window.removeEventListener('message', onMessage) }
  }, [onAction, panel.origin])

  const retry = (): void => {
    setRevision(value => value + 1)
    setPreparing(true)
    void refresh().finally(() => { setPreparing(false) })
  }

  return (
    <div className={css.page}>
      {(panel.loading || preparing) && <div className={css.state} role="status">{t('panelLoading')}</div>}
      {!panel.loading && !preparing && (panel.error || !panel.configured) && (
        <div className={css.state} role="alert">
          <IconWarningOutlineRegular size={22} />
          <strong>{t('panelFailed')}</strong>
          <Button onClick={retry}>{t('retry')}</Button>
        </div>
      )}
      {!panel.loading && !preparing && panel.configured && !panel.error && (
        <EmbeddedWebFrame
          key={`${panel.url}:${revision}`}
          url={panel.url}
          title={t('panelTitle')}
          loadingLabel={t('panelLoading')}
          failureLabel={t('panelFailed')}
          retryLabel={t('retry')}
          themeRevision={themeRevision}
          colorScheme={colorScheme}
          fontFamily={fontFamily}
          fontSize={fontSize}
          onRetry={retry}
        />
      )}
    </div>
  )
}
