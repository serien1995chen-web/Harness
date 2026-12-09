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
    const selectedPanels: string[] = []
    let abortNextNavigation = false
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
      layout: {
        beginNavigation() {
          const controller = new AbortController()
          if (abortNextNavigation) controller.abort()
          return controller.signal
        },
        selectPanel(id: string) { selectedPanels.push(id) },
      },
    }
    return {
      ctx,
      commands,
      slots,
      disposers,
      selectedPanels,
      abortNext() { abortNextNavigation = true },
    }
  }

  it('registers the Add command, Session panel section, dialog, main panel, and sidebar entry', async () => {
    const state = setup(async () => ({
      ok: true as const,
      value: { configured: true, uiUrl: 'http://knowledge.test', maxSpaces: 20 },
    }))
    apply(state.ctx as never)
    await vi.waitFor(() => { expect(state.selectedPanels).toEqual(['knowledge-base']) })

    expect(state.commands).toHaveLength(1)
    expect(state.commands[0]).toMatchObject({ name: 'knowledge', ui: { kind: 'action' } })
    expect(state.slots).toEqual([
      expect.objectContaining({ name: 'conversation.input.overlay', id: 'knowledge-base-dialog' }),
      expect.objectContaining({
        name: 'conversation.session.panel.section',
        id: 'knowledge-base',
        order: 10,
      }),
      expect.objectContaining({ name: 'main', key: 'knowledge-base' }),
      expect.objectContaining({ name: 'sidebar.panellist', id: 'knowledge-base' }),
    ])

    for (const dispose of state.disposers.reverse()) dispose()
  })

  it.each([
    ['unconfigured', async () => ({
      ok: true as const,
      value: { configured: false, uiUrl: '', maxSpaces: 20 },
    })],
    ['failed', async () => { throw new Error('knowledge info unavailable') }],
  ])('opens the Knowledge panel when configuration is %s', async (_name, info) => {
    const state = setup(info)
    apply(state.ctx as never)
    await vi.waitFor(() => { expect(state.selectedPanels).toEqual(['knowledge-base']) })

    for (const dispose of state.disposers.reverse()) dispose()
  })

  it('does not commit a cancelled initial navigation', async () => {
    const state = setup(async () => ({
      ok: true as const,
      value: { configured: true, uiUrl: 'http://knowledge.test', maxSpaces: 20 },
    }))
    state.abortNext()
    apply(state.ctx as never)
    await Promise.resolve()
    expect(state.selectedPanels).toEqual([])

    for (const dispose of state.disposers.reverse()) dispose()
  })
})
