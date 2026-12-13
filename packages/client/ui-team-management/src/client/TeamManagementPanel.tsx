import { useEffect, useState } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import {
  Button,
  EmbeddedWebFrame,
  IconUsersOutlineRegular,
  IconWarningOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import css from './TeamManagementPanel.module.css'

export interface TeamManagementPanelInjected {
  readonly getUrl: (teamId?: string) => Promise<string>
}

export type TeamManagementPanelProps =
  & PropsRuntime<'main'>
  & InjectFace<TeamManagementPanelInjected>
  & PropsLocale<'teamManagement'>

/** Embedded knowledge-platform team management workspace. */
export function TeamManagementPanel({
  getUrl,
  t,
  useTheme,
}: TeamManagementPanelProps) {
  const [url, setUrl] = useState('')
  const [phase, setPhase] = useState<
    'loading' | 'ready' | 'failed' | 'account' | 'no-team' | 'dependency'
  >('loading')
  const [revision, setRevision] = useState(0)
  const themeRevision = useTheme(snapshot => snapshot.revision)
  const colorScheme = useTheme(snapshot => snapshot.active.colorScheme)
  const fontFamily = useTheme(snapshot => snapshot.fontFamilies.text)
  const fontSize = useTheme(snapshot => snapshot.fontSizes.text)

  useEffect(() => {
    let active = true
    setPhase('loading')
    setUrl('')
    void getUrl().then(
      (next) => {
        if (!active) return
        setUrl(next)
        setPhase('ready')
      },
      (error: unknown) => {
        if (!active) return
        setPhase(
          error instanceof Error && error.message.includes('KNOWLEDGE_BASE_ACCOUNT_REQUIRED')
            ? 'account'
            : error instanceof Error && error.message.includes('KNOWLEDGE_BASE_TEAM_REQUIRED')
              ? 'no-team'
              : error instanceof Error &&
                  error.message.includes('knowledge-base/dependency-unavailable')
                ? 'dependency'
                : 'failed',
        )
      },
    )
    return () => {
      active = false
    }
  }, [getUrl, revision])

  return (
    <div className={css.page} data-team-management-panel>
      {phase === 'loading' && <div className={css.state}>{t('panel.loading')}</div>}
      {(phase === 'failed' || phase === 'account' || phase === 'no-team' || phase === 'dependency') && (
        <div className={css.state} role="alert">
          <IconWarningOutlineRegular size={22} />
          <strong>
            {phase === 'account'
              ? t('panel.accountRequired')
              : phase === 'no-team'
                ? t('panel.noTeam')
                : phase === 'dependency'
                  ? t('panel.dependencyUnavailable')
                  : t('panel.failed')}
          </strong>
          <Button onClick={() => { setRevision(value => value + 1) }}>
            {t('panel.retry')}
          </Button>
        </div>
      )}
      {phase !== 'failed' &&
        phase !== 'account' &&
        phase !== 'no-team' &&
        phase !== 'dependency' &&
        url.length > 0 && (
        <EmbeddedWebFrame
          key={`${url}:${revision}`}
          url={url}
          title={t('panel.iframeTitle')}
          loadingLabel={t('panel.loading')}
          failureLabel={t('panel.failed')}
          retryLabel={t('panel.retry')}
          themeRevision={themeRevision}
          colorScheme={colorScheme}
          fontFamily={fontFamily}
          fontSize={fontSize}
          onRetry={() => { setRevision(value => value + 1) }}
          onTeamSwitch={async (teamId) => {
            const next = await getUrl(teamId)
            setUrl(next)
            setPhase('ready')
          }}
        />
      )}
    </div>
  )
}

export function TeamManagementIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return <IconUsersOutlineRegular size={size} />
}
