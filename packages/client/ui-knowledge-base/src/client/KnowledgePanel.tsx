import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import {
  Button,
  EmbeddedWebFrame,
  IconWarningOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEmbeddedPanelRefresh, useEmbeddedPanelTheme } from './embedded-panel-refresh.ts'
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
export function KnowledgePanel({ usePanel, refresh, t, useTheme }: KnowledgePanelProps) {
  const { panel, preparing, retry, revision } = useEmbeddedPanelRefresh(usePanel, refresh)
  const theme = useEmbeddedPanelTheme(useTheme)
  return (
    <div className={css.page} data-knowledge-panel>
      {(panel.loading || preparing) && (
        <div className={css.state} role="status">{t('panel.loading')}</div>
      )}
      {!panel.loading && !preparing && (panel.error || !panel.configured) && (
        <div className={css.state} role="alert">
          <IconWarningOutlineRegular size={22} />
          <strong>
            {panel.error === 'account'
              ? t('panel.accountRequired')
              : panel.error === 'dependency'
                ? t('panel.dependencyUnavailable')
                : panel.error
                  ? t('panel.failed')
                  : t('panel.notConfigured')}
          </strong>
          <Button onClick={retry}>{t('panel.retry')}</Button>
        </div>
      )}
      {!panel.loading && !preparing && !panel.error && panel.configured && (
        <EmbeddedWebFrame
          key={`${panel.url}:${revision}`}
          url={panel.url}
          title={t('panel.iframeTitle')}
          loadingLabel={t('panel.loading')}
          failureLabel={t('panel.failed')}
          retryLabel={t('panel.retry')}
          {...theme}
          onRetry={retry}
        />
      )}
    </div>
  )
}
