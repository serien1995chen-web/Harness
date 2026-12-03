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
  it('registers the Add command, composer dock, dialog, main panel, and sidebar entry', () => {
    const commands: Array<{ name: string; ui: { kind: string } }> = []
    const slots: Array<{ name: string; id?: string; key?: string }> = []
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
          info: vi.fn(async () => ({
            ok: true as const,
            value: { configured: true, uiUrl: 'http://knowledge.test', maxSpaces: 20 },
          })),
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
        register(options: { name: string; id?: string; key?: string }) {
          slots.push(options)
          return () => {}
        },
      },
    }

    apply(ctx as never)

    expect(commands).toHaveLength(1)
    expect(commands[0]).toMatchObject({ name: 'knowledge', ui: { kind: 'action' } })
    expect(slots).toEqual([
      expect.objectContaining({ name: 'conversation.input.overlay', id: 'knowledge-base-dialog' }),
      expect.objectContaining({ name: 'conversation.input.dock', id: 'knowledge-base' }),
      expect.objectContaining({ name: 'main', key: 'knowledge-base' }),
      expect.objectContaining({ name: 'sidebar.panellist', id: 'knowledge-base' }),
    ])

    for (const dispose of disposers.reverse()) dispose()
  })
})
