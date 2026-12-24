import { describe, expect, it, vi } from 'vitest'
import { apply } from '../src/client/index.ts'
import { en } from '../src/client/locales.ts'

function translate(key: keyof typeof en, params: Record<string, string | number> = {}): string {
  return Object.entries(params).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    en[key],
  )
}

describe('knowledge client contributions', () => {
  function setup(info: () => Promise<unknown>) {
    const commands: Array<{ name: string; ui: { kind: string } }> = []
    const slots: Array<{ name: string; id?: string; key?: string; order?: number }> = []
    const disposers: Array<() => void> = []
    const ctx = {
      effect(factory: () => (() => void) | undefined) {
        const dispose = factory()
        if (dispose) disposers.push(dispose)
        return dispose ?? (() => {})
      },
      locale: {
        bind: () => translate,
        register: () => () => {},
      },
      sessions: {
        binding: () => undefined,
      },
      remote: {
        knowledgeBase: {
          info: vi.fn(info),
          spaces: vi.fn(),
          bind: vi.fn(),
          clear: vi.fn(),
        },
      },
      commandUi: {
        register(command: { name: string; ui: { kind: string } }) {
          commands.push(command)
          return () => {}
        },
      },
      slots: {
        inject(_name: string, factory: () => void) { factory() },
        register(options: { name: string; id?: string; key?: string; order?: number }) {
          slots.push(options)
          return () => {}
        },
      },
    }
    return {
      ctx,
      commands,
      slots,
      disposers,
    }
  }

  it('registers the Add command, Session panel section, dialog, main panel, and sidebar entry', async () => {
    const state = setup(async () => ({
      ok: true as const,
      value: {
        configured: true,
        uiUrl: 'http://knowledge.test',
        teamUiUrl: 'http://knowledge.test/team',
        skillUiUrl: 'http://knowledge.test/skills',
        maxSpaces: 20,
      },
    }))
    apply(state.ctx as never)

    expect(state.commands).toHaveLength(1)
    expect(state.commands[0]).toMatchObject({ name: 'knowledge', ui: { kind: 'action' } })
    expect(state.slots).toEqual([
      expect.objectContaining({ name: 'conversation.input.overlay', id: 'knowledge-base-dialog' }),
      expect.objectContaining({ name: 'conversation.input.overlay', id: 'product-skills-dialog' }),
      expect.objectContaining({ name: 'conversation.input.left', id: 'product-skills-trigger' }),
      expect.objectContaining({
        name: 'conversation.session.panel.section',
        id: 'knowledge-base',
        order: 10,
      }),
      expect.objectContaining({ name: 'main', key: 'knowledge-base' }),
      expect.objectContaining({ name: 'main', key: 'product-skills' }),
      expect.objectContaining({ name: 'sidebar.panellist', id: 'knowledge-base' }),
      expect.objectContaining({ name: 'sidebar.panellist', id: 'product-skills', order: 15.5 }),
    ])
    expect(state.ctx.remote.knowledgeBase.info).not.toHaveBeenCalled()

    for (const dispose of state.disposers.reverse()) dispose()
  })

  it('does not navigate away from the current main panel during activation', async () => {
    const state = setup(async () => ({
      ok: true as const,
      value: {
        configured: true,
        uiUrl: 'http://knowledge.test',
        teamUiUrl: 'http://knowledge.test/team',
        skillUiUrl: 'http://knowledge.test/skills',
        maxSpaces: 20,
      },
    }))
    apply(state.ctx as never)
    await Promise.resolve()
    expect(state.ctx.remote.knowledgeBase.info).not.toHaveBeenCalled()

    for (const dispose of state.disposers.reverse()) dispose()
  })
})
