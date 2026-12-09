/**
 * Browser half: Session knowledge selection, the Session panel summary, and the
 * embedded knowledge management workspace.
 * @module @deepseek-ai/dsh-knowledge-base/client
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { createElement } from 'react'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-knowledge-base/remote'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-commands/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-session-panel/client'
import { IconDatabaseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { KnowledgeBaseBinding } from '@deepseek-ai/dsh-knowledge-base/types'
import { KnowledgeDialog } from './KnowledgeDialog.tsx'
import { KnowledgePanel } from './KnowledgePanel.tsx'
import { KnowledgeSessionSection } from './KnowledgeSessionSection.tsx'
import {
  KnowledgeDialogController,
  KnowledgePanelController,
} from './controller.ts'
import { de, en, es, fr, ja, pt, ru, zh, type KnowledgeBaseKey } from './locales.ts'
import type {
  KnowledgeDialogInjected,
  KnowledgePanelInjected,
  KnowledgeSessionSectionInjected,
} from './slots.ts'

export type { KnowledgeBaseKey } from './locales.ts'
export type {
  KnowledgeDialogInjected,
  KnowledgePanelInjected,
  KnowledgeSessionSectionInjected,
} from './slots.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Knowledge picker, Session panel summary, and management panel copy. */
    knowledgeBase: KnowledgeBaseKey
  }
}

const NS = 'knowledgeBase'
const PANEL_ID = 'knowledge-base' as MainPanelId

function KnowledgeIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return createElement(IconDatabaseOutlineRegular, { size })
}

/** Required browser services. */
export const inject = [
  'slots',
  'sessions',
  'remote',
  'remote.knowledgeBase',
  'locale',
  'commandUi',
  'uiSession',
  'layout',
]

/**
 * Register the knowledge picker, Session panel section, and management panel.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  const t = ctx.locale.bind(NS)
  ctx.effect(
    () => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }),
    'knowledge-base: dictionaries',
  )

  const bindingSource = (sessionId: SessionId): HostObservable<KnowledgeBaseBinding | null> => {
    const face = ctx.sessions.binding(sessionId)?.session.projections.faceOf('knowledgeBaseBinding')
    return {
      getSnapshot: () => (face?.getSnapshot() as KnowledgeBaseBinding | null | undefined) ?? null,
      subscribe: listener => face?.subscribe(listener) ?? (() => {}),
    }
  }
  const bindingOf = (sessionId: SessionId): KnowledgeBaseBinding | null =>
    bindingSource(sessionId).getSnapshot()
  const activeSessionId = (fallback: SessionId): SessionId => {
    const current = ctx.uiSession.adapter.current.getSnapshot().key
    return current === undefined ? fallback : current as SessionId
  }

  const dialogs = new Map<SessionId, KnowledgeDialogController>()
  const dialogFor = (sessionId: SessionId): KnowledgeDialogController => {
    let dialog = dialogs.get(sessionId)
    if (dialog === undefined) {
      dialog = new KnowledgeDialogController(
        ctx.remote.knowledgeBase,
        sessionId,
        () => bindingOf(sessionId),
      )
      dialogs.set(sessionId, dialog)
    }
    return dialog
  }
  const panel = new KnowledgePanelController(ctx.remote.knowledgeBase)

  ctx.effect(() => () => {
    panel.dispose()
    for (const dialog of dialogs.values()) dialog.dispose()
    dialogs.clear()
  }, 'knowledge-base: browser surfaces')

  ctx.effect(() => ctx.commandUi.register({
    name: 'knowledge',
    label: () => t('menu.label'),
    description: () => t('menu.description'),
    icon: IconDatabaseOutlineRegular,
    available: () => true,
    ui: {
      kind: 'action',
      run: (session) => {
        const fallback = session.sessionId
        setTimeout(() => { dialogFor(activeSessionId(fallback)).open() }, 0)
      },
    },
  }), 'knowledge-base: composer command')

  ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
    name: 'conversation.input.overlay',
    id: 'knowledge-base-dialog',
    order: 3,
    locale: NS,
    inject: (sessionId): KnowledgeDialogInjected => {
      const dialog = dialogFor(sessionId)
      return {
        hooks: { dialog },
        open: () => { dialog.open() },
        dismiss: () => { dialog.dismiss() },
        toggle: (spaceId, selected, maxSpaces) => { dialog.toggle(spaceId, selected, maxSpaces) },
        selectAll: (maxSpaces) => { dialog.selectAll(maxSpaces) },
        confirm: () => dialog.confirm(),
        retry: () => dialog.retry(),
        maxSpaces: panel.getSnapshot().maxSpaces,
        errorText: () => dialog.errorText,
        spaces: dialog.getSnapshot().spaces,
      }
    },
  }, KnowledgeDialog))

  ctx.slots.inject('conversation.session.panel.section', () => ctx.slots.register({
    name: 'conversation.session.panel.section',
    id: PANEL_ID,
    order: 10,
    label: () => t('panel.title'),
    locale: NS,
    inject: (sessionId): KnowledgeSessionSectionInjected => {
      const dialog = dialogFor(sessionId)
      return {
        hooks: { binding: bindingSource(sessionId) },
        open: () => { dialog.open() },
      }
    },
  }, KnowledgeSessionSection))

  ctx.slots.inject('main', () => {
    const dispose = ctx.slots.register({
      name: 'main',
      key: PANEL_ID,
      locale: NS,
      inject: (): KnowledgePanelInjected => {
        void panel.refresh()
        return {
          hooks: { panel },
          refresh: () => panel.refresh(),
        }
      },
    }, KnowledgePanel)
    const navigation = ctx.layout.beginNavigation()
    void panel.refresh()
    queueMicrotask(() => {
      if (!navigation.aborted) ctx.layout.selectPanel(PANEL_ID)
    })
    return () => {
      ctx.layout.beginNavigation()
      dispose()
    }
  })

  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 15,
    locale: NS,
    label: () => t('panel.title'),
  }, KnowledgeIcon))
}
