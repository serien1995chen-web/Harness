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
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-session-panel/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import {
  IconDatabaseOutlineRegular,
  IconSkillOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { KnowledgeBaseBinding } from '@deepseek-ai/dsh-knowledge-base/types'
import { KnowledgeDialog } from './KnowledgeDialog.tsx'
import { KnowledgePanel } from './KnowledgePanel.tsx'
import { KnowledgeSessionSection } from './KnowledgeSessionSection.tsx'
import { ProductSkillDialog } from './SkillDialog.tsx'
import { ProductSkillPanel, type ProductSkillPanelInjected } from './SkillPanel.tsx'
import { ProductSkillButton } from './ProductSkillButton.tsx'
import { ProductSkillPanelController } from './skill-panel.ts'
import { ProductSkillDialogController } from './skill-controller.ts'
import { en as productSkillEn, zh as productSkillZh } from './skill-locales.ts'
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
export type {
  ProductSkillButtonInjected,
  ProductSkillDialogInjected,
} from './skill-slots.ts'
export type { ProductSkillPanelInjected } from './SkillPanel.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Knowledge picker, Session panel summary, and management panel copy. */
    knowledgeBase: KnowledgeBaseKey
    /** Product skill picker and management panel copy. */
    productSkills: keyof typeof productSkillZh
  }
}

const NS = 'knowledgeBase'
const PANEL_ID = 'knowledge-base' as MainPanelId
const SKILL_PANEL_ID = 'product-skills' as MainPanelId

function KnowledgeIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return createElement(IconDatabaseOutlineRegular, { size })
}

function ProductSkillIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return createElement(IconSkillOutlineRegular, { size })
}

/** Required browser services. */
export const inject = [
  'slots',
  'sessions',
  'remote',
  'remote.knowledgeBase',
  'remote.skills',
  'conversation',
  'locale',
  'commandUi',
  'uiSession',
  'theme',
  'uiWorkspace',
]

/**
 * Register the knowledge picker, Session panel section, and management panel.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  const t = ctx.locale.bind(NS)
  const localeDictionaries = { zh, en, ja, es, fr, de, ru, pt }
  ctx.effect(() => ctx.locale.register(NS, localeDictionaries), 'knowledge-base: dictionaries')
  const skillT = ctx.locale.bind('productSkills')
  ctx.effect(() => ctx.locale.register('productSkills', {
    zh: productSkillZh,
    en: productSkillEn,
  }), 'product-skills: dictionaries')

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
  const skillPanel = new ProductSkillPanelController(ctx.remote.knowledgeBase)
  const skillDialogs = new Map<SessionId, ProductSkillDialogController>()
  const skillDialogFor = (sessionId: SessionId): ProductSkillDialogController => {
    let dialog = skillDialogs.get(sessionId)
    if (dialog === undefined) {
      dialog = new ProductSkillDialogController(
        ctx.remote.knowledgeBase,
        ctx.remote.skills,
        sessionId,
      )
      skillDialogs.set(sessionId, dialog)
    }
    return dialog
  }

  const waitForActiveSession = async (): Promise<SessionId | undefined> => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const active = ctx.uiSession.adapter.current.getSnapshot().key as SessionId | undefined
      if (active !== undefined && ctx.sessions.binding(active) !== undefined) return active
      await new Promise<void>((resolve) => { setTimeout(resolve, 50) })
    }
    return undefined
  }

  const handleProductSkillAction = (action: {
    readonly action: 'use' | 'create'
    readonly name?: string | undefined
  }): void => {
    const name = action.action === 'create' ? 'skill-creator' : action.name
    if (name === undefined || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(name)) return
    const token = `/${name}`
    const clipboardText = `${token} `
    const prompt = action.action === 'create' ? skillT('createPrompt') : ''
    ctx.uiWorkspace.startSession(undefined, {
      draft: {
        text: `${clipboardText}${prompt}`,
        references: [{
          source: 'skill',
          ref: token,
          offset: 0,
          length: clipboardText.length,
          label: token,
          appearance: 'skill',
          clipboardText,
        }],
      },
      clearPreviousDraft: true,
    })
    if (action.action === 'create') {
      void (async () => {
        const sessionId = await waitForActiveSession()
        const scope = sessionId === undefined ? undefined : ctx.sessions.scope(sessionId)
        if (sessionId === undefined || scope === undefined) return
        const result = await ctx.remote.skills.list({ sessionId })
        if (result.ok && result.value.skills.some(skill => skill.name === 'skill-creator')) return
        ctx.conversation.input.for(scope).notify('error', skillT('createUnavailable'))
      })()
    }
  }

  ctx.effect(() => {
    if (typeof globalThis.location === 'undefined') return () => {}
    const params = new URLSearchParams(globalThis.location.search)
    const action = params.get('skillAction')
    if (action === 'create') {
      handleProductSkillAction({ action })
    } else if (action === 'use') {
      const name = params.get('skillRuntimeName') ?? params.get('skillName')
      if (name !== null) handleProductSkillAction({ action: 'use', name })
    }
    if (action === 'create' || action === 'use') {
      params.delete('skillAction')
      params.delete('skillId')
      params.delete('skillKind')
      params.delete('skillVersion')
      params.delete('skillName')
      params.delete('skillRuntimeName')
      const query = params.toString()
      globalThis.history.replaceState({}, '', `${globalThis.location.pathname}${query.length > 0 ? `?${query}` : ''}`)
    }
    return () => {}
  }, 'product-skills: cross-origin launch action')

  ctx.effect(() => () => {
    panel.dispose()
    for (const dialog of skillDialogs.values()) dialog.dispose()
    skillDialogs.clear()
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
        selectTeam: teamId => dialog.selectTeam(teamId),
        selectAll: (maxSpaces) => { dialog.selectAll(maxSpaces) },
        confirm: () => dialog.confirm(),
        retry: () => dialog.retry(),
        maxSpaces: panel.getSnapshot().maxSpaces,
        errorText: () => dialog.errorText,
        spaces: dialog.getSnapshot().spaces,
      }
    },
  }, KnowledgeDialog))

  ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
    name: 'conversation.input.overlay',
    id: 'product-skills-dialog',
    order: 4,
    locale: 'productSkills',
    inject: (sessionId) => {
      const dialog = skillDialogFor(sessionId)
      return {
        hooks: { dialog },
        dismiss: () => { dialog.dismiss() },
        choose: (name) => {
          const scope = ctx.sessions.scope(sessionId)
          if (scope === undefined) return
          const token = `/${name}`
          const added = ctx.conversation.input.for(scope).addReferences([{
            source: 'skill',
            ref: token,
            label: token,
            appearance: 'skill',
            clipboardText: `${token} `,
          }])
          if (added) dialog.dismiss()
        },
        retry: () => dialog.retry(),
        errorDetail: () => dialog.errorDetail,
      }
    },
  }, ProductSkillDialog))

  ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
    name: 'conversation.input.left',
    id: 'product-skills-trigger',
    order: 5,
    locale: 'productSkills',
    inject: (sessionId) => {
      const dialog = skillDialogFor(sessionId)
      const scope = ctx.sessions.scope(sessionId)
      if (scope === undefined) throw new Error('product skill trigger requires a live Session scope')
      const input = ctx.conversation.input.for(scope)
      return {
        hooks: {
          dialog,
          input: input.state,
        },
        toggle: () => {
          if (dialog.getSnapshot().open) dialog.dismiss()
          else dialog.open()
        },
      }
    },
  }, ProductSkillButton))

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

  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: (): KnowledgePanelInjected => {
      return {
        hooks: { panel },
        refresh: () => panel.refresh(),
      }
    },
  }, KnowledgePanel))

  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: SKILL_PANEL_ID,
    locale: 'productSkills',
    inject: (): ProductSkillPanelInjected => ({
      hooks: { panel: skillPanel },
      refresh: () => skillPanel.refresh(),
      refreshCatalog: async () => {
        const sessionId = ctx.uiSession.adapter.current.getSnapshot().key as SessionId | undefined
        if (sessionId !== undefined) {
          await ctx.remote.knowledgeBase.productSkills({ sessionId })
        }
      },
      onAction: handleProductSkillAction,
    }),
  }, ProductSkillPanel))

  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 15,
    locale: NS,
    label: () => t('panel.title'),
  }, KnowledgeIcon))

  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: SKILL_PANEL_ID,
    order: 15.5,
    locale: 'productSkills',
    label: () => skillT('panelTitle'),
  }, ProductSkillIcon))
}
