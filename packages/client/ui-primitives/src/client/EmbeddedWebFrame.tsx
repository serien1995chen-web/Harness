import { useEffect, useRef, useState } from 'react'
import { Button } from './Button.tsx'
import { IconWarningOutlineRegular } from './icons/index.tsx'
import css from './EmbeddedWebFrame.module.css'

export interface EmbeddedWebFrameProps {
  readonly url: string
  readonly title: string
  readonly loadingLabel: string
  readonly failureLabel: string
  readonly retryLabel: string
  readonly themeRevision: number
  readonly colorScheme: 'light' | 'dark'
  readonly fontFamily: string
  readonly fontSize: number
  readonly onRetry: () => void
  readonly onTeamSwitch?: (teamId: string) => Promise<void>
}
const READY_MESSAGE = 'dsh:knowledge-console-ready'
const THEME_MESSAGE = 'dsh:knowledge-theme'
const TEAM_SWITCH_REQUEST = 'dsh:knowledge-team-switch-request'
const TEAM_SWITCH_RESULT = 'dsh:knowledge-team-switch-result'

const COLOR_TOKENS = {
  primary: '--dsw-alias-button-primary-fill',
  primaryHover: '--dsw-alias-button-primary-hover',
  onPrimary: '--dsw-alias-label-primary-foreground',
  accent: '--dsw-alias-brand-primary-new-colorprimary-new-color',
  canvas: '--dsw-alias-bg-base',
  page: '--dsw-alias-bg-base',
  surface: '--dsw-alias-bg-layer-1',
  surfaceMuted: '--dsw-alias-bg-layer-2',
  lineSoft: '--dsw-alias-border-l1',
  line: '--dsw-alias-border-l2',
  lineStrong: '--dsw-alias-border-l3',
  ink: '--dsw-alias-label-primary',
  text: '--dsw-alias-label-secondary',
  muted: '--dsw-alias-label-tertiary',
  disabled: '--dsw-alias-label-caption',
  successBg: '--dsw-alias-state-success-tertiary',
  successBorder: '--dsw-alias-state-success-primary',
  success: '--dsw-alias-state-success-primary',
  warningBg: '--dsw-alias-state-warn-tertiary',
  warningBorder: '--dsw-alias-state-warn-primary',
  warning: '--dsw-alias-state-warn-label',
  dangerBg: '--dsw-alias-state-error-secondary',
  dangerBorder: '--dsw-alias-state-error-primary',
  danger: '--dsw-alias-state-error-primary',
  infoBg: '--dsw-alias-state-business-tertiary',
  infoBorder: '--dsw-alias-state-business-primary',
  info: '--dsw-alias-state-business-primary',
  purpleBg: '--dsw-alias-state-done-primary',
  purpleBorder: '--dsw-alias-state-done-primary',
  purple: '--dsw-alias-state-done-primary',
  focusRing: '--dsw-alias-brand-primary-new-colorprimary-new-color',
} as const

function themePayload(props: EmbeddedWebFrameProps): Record<string, unknown> {
  const style = getComputedStyle(document.body)
  return {
    type: THEME_MESSAGE,
    version: 1,
    colorScheme: props.colorScheme,
    colors: Object.fromEntries(
      Object.entries(COLOR_TOKENS).map(([name, variable]) => [
        name,
        style.getPropertyValue(variable).trim(),
      ]),
    ),
    fontFamily: props.fontFamily || style.fontFamily,
    fontSize: props.fontSize,
    fontLineHeight: style.lineHeight,
  }
}

/**
 * Host a cross-origin knowledge workspace and bridge the active Harness theme into it.
 * @param props - launch URL, localized status copy, retry action, and theme signal.
 * @returns the iframe surface after the child announces readiness.
 */
export function EmbeddedWebFrame(props: EmbeddedWebFrameProps) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [loaded, setLoaded] = useState(false)
  const [readySignal, setReadySignal] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const ready = loaded && readySignal

  useEffect(() => {
    setLoaded(false)
    setReadySignal(false)
    setFailed(false)
  }, [props.url, attempt])

  useEffect(() => {
    if (ready || failed) return
    const timer = window.setTimeout(() => { setFailed(true) }, 12_000)
    return () => { window.clearTimeout(timer) }
  }, [failed, props.url, attempt, ready])

  useEffect(() => {
    const origin = new URL(props.url).origin
    const sendTheme = () => {
      const frame = frameRef.current
      if (!frame?.contentWindow || !ready) return
      try {
        frame.contentWindow.postMessage(themePayload(props), origin)
      } catch {
        setFailed(true)
      }
    }
    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.source !== frameRef.current?.contentWindow || event.origin !== origin) return
      if (
        typeof event.data === 'object' &&
        event.data !== null &&
        'type' in event.data &&
        event.data.type === READY_MESSAGE &&
        'version' in event.data &&
        event.data.version === 1
      ) {
        setReadySignal(true)
        setFailed(false)
        return
      }
      if (
        typeof event.data === 'object' &&
        event.data !== null &&
        'type' in event.data &&
        event.data.type === TEAM_SWITCH_REQUEST &&
        'version' in event.data &&
        event.data.version === 1 &&
        'requestId' in event.data &&
        typeof event.data.requestId === 'string' &&
        event.data.requestId.length <= 128 &&
        'teamId' in event.data &&
        typeof event.data.teamId === 'string' &&
        /^[A-Za-z0-9_.:-]{1,128}$/u.test(event.data.teamId)
      ) {
        const contentWindow = frameRef.current.contentWindow
        const requestId = event.data.requestId
        const teamId = event.data.teamId
        const reply = (ok: boolean): void => {
          contentWindow?.postMessage({
            type: TEAM_SWITCH_RESULT,
            version: 1,
            requestId,
            ok,
          }, origin)
        }
        if (props.onTeamSwitch === undefined) {
          reply(false)
        } else {
          void props.onTeamSwitch(teamId).then(
            () => { reply(true) },
            () => { reply(false) },
          )
        }
      }
    }
    window.addEventListener('message', onMessage)
    if (ready) sendTheme()
    return () => { window.removeEventListener('message', onMessage) }
  }, [
    props.url,
    props.colorScheme,
    props.fontFamily,
    props.fontSize,
    props.themeRevision,
    props.onTeamSwitch,
    loaded,
    ready,
  ])

  const retry = () => {
    setAttempt(value => value + 1)
    setLoaded(false)
    setReadySignal(false)
    setFailed(false)
    props.onRetry()
  }

  return (
    <div className={css.frameWrap} data-knowledge-embed-status={failed ? 'failed' : ready ? 'ready' : 'loading'}>
      {!failed && (
        <iframe
          key={`${props.url}:${attempt}`}
          ref={frameRef}
          className={css.frame}
          src={props.url}
          title={props.title}
          onLoad={() => { setLoaded(true) }}
          onError={() => { setFailed(true) }}
        />
      )}
      {!ready && !failed && (
        <div className={css.overlay} role="status">
          <span className={css.spinner} aria-hidden="true" />
          <span>{props.loadingLabel}</span>
        </div>
      )}
      {failed && (
        <div className={css.state} role="alert">
          <IconWarningOutlineRegular size={22} />
          <strong>{props.failureLabel}</strong>
          <Button onClick={retry}>{props.retryLabel}</Button>
        </div>
      )}
    </div>
  )
}
