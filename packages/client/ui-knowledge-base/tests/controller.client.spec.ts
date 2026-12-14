import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  KnowledgeDialogController,
  KnowledgePanelController,
} from '../src/client/controller'

const sessionId = 'session-1' as SessionId
const spaces = [
  {
    id: 'space-a',
    name: 'Support',
    kind: 'space' as const,
    parentSpaceId: null,
    description: 'Support',
    embeddingModel: 'embedding-a',
  },
  {
    id: 'space-b',
    name: 'Billing',
    kind: 'space' as const,
    parentSpaceId: null,
    description: 'Billing',
    embeddingModel: 'embedding-b',
  },
]

function fixture(options: { bindFails?: boolean; loadFails?: boolean } = {}) {
  const bind = vi.fn(async () => options.bindFails
    ? { ok: false as const, error: { code: 'gateway/internal', message: 'save failed', details: {} } }
    : { ok: true as const, value: { teamId: 'team-a', spaceIds: ['space-a'], revision: 'r1', updatedAt: 1 } })
  const clear = vi.fn(async () => ({ ok: true as const, value: undefined }))
  const loadSpaces = vi.fn(async () => options.loadFails
    ? { ok: false as const, error: { code: 'gateway/down', message: 'load failed', details: {} } }
    : { ok: true as const, value: { spaces } })
  const teams = vi.fn(async () => ({ ok: true as const, value: { teams: [{ teamId: 'team-a', name: 'Team A', status: 'active' as const }], invitations: [] } }))
  const remote = {
    teams,
    spaces: loadSpaces,
    info: vi.fn(async () => ({
      ok: true as const,
      value: { configured: true, uiUrl: 'http://knowledge.test', maxSpaces: 20 },
    })),
    bind,
    clear,
  }
  return { bind, clear, loadSpaces, remote }
}

describe('knowledge dialog controller', () => {
  it('opens unbound, loads accessible spaces, and persists a selection', async () => {
    const { remote, bind } = fixture()
    const controller = new KnowledgeDialogController(remote as never, sessionId, () => null)
    controller.open()
    await vi.waitFor(() => { expect(controller.getSnapshot().loading).toBe(false) })
    expect(controller.getSnapshot().spaces).toEqual(spaces)
    controller.toggle('space-a', true, 20)
    await expect(controller.confirm()).resolves.toBe(true)
    expect(bind).toHaveBeenCalledWith({
      sessionId,
      teamId: 'team-a',
      spaceIds: ['space-a'],
      ifRevision: null,
    })
    expect(controller.getSnapshot().open).toBe(false)
  })

  it('keeps the draft open when persistence fails', async () => {
    const { remote } = fixture({ bindFails: true })
    const controller = new KnowledgeDialogController(remote as never, sessionId, () => null)
    controller.open()
    await vi.waitFor(() => { expect(controller.getSnapshot().loading).toBe(false) })
    controller.toggle('space-a', true, 20)
    await expect(controller.confirm()).resolves.toBe(false)
    expect(controller.getSnapshot()).toMatchObject({
      open: true,
      saving: false,
      error: 'save',
      selected: ['space-a'],
    })
    expect(controller.errorText).toContain('save failed')
  })

  it('surfaces a load failure and reloads accessible Spaces on retry', async () => {
    const { remote, loadSpaces } = fixture({ loadFails: true })
    const controller = new KnowledgeDialogController(remote as never, sessionId, () => null)
    controller.open()
    await vi.waitFor(() => { expect(controller.getSnapshot().loading).toBe(false) })
    expect(controller.getSnapshot()).toMatchObject({ error: 'load', open: true })
    expect(controller.errorText).toContain('load failed')

    loadSpaces.mockResolvedValue({ ok: true as const, value: { spaces } })
    await controller.retry()
    expect(controller.getSnapshot()).toMatchObject({
      error: null,
      loading: false,
      spaces,
    })
  })

  it('rejects select-all above the cap without changing the draft', async () => {
    const { remote } = fixture()
    const binding = { teamId: 'team-a', spaceIds: ['space-a'], revision: 'r1', updatedAt: 1 }
    const controller = new KnowledgeDialogController(remote as never, sessionId, () => binding)
    controller.open()
    await vi.waitFor(() => { expect(controller.getSnapshot().loading).toBe(false) })
    controller.selectAll(1)
    expect(controller.getSnapshot()).toMatchObject({
      error: 'save',
      selected: ['space-a'],
    })
    expect(controller.errorText).toContain('selection-limit:1')
  })

  it('keeps drafts isolated across Session controllers and clears through the Remote', async () => {
    const { remote, clear } = fixture()
    const first = new KnowledgeDialogController(remote as never, sessionId, () => null)
    const second = new KnowledgeDialogController(
      remote as never,
      'session-2' as SessionId,
      () => null,
    )
    first.open()
    second.open()
    await Promise.all([
      vi.waitFor(() => { expect(first.getSnapshot().loading).toBe(false) }),
      vi.waitFor(() => { expect(second.getSnapshot().loading).toBe(false) }),
    ])
    first.toggle('space-a', true, 20)
    expect(first.getSnapshot().selected).toEqual(['space-a'])
    expect(second.getSnapshot().selected).toEqual([])

    await first.clearCurrent('revision-1')
    expect(clear).toHaveBeenCalledWith({ sessionId, ifRevision: 'revision-1' })
  })
})

describe('knowledge management panel controller', () => {
  it('classifies a bootstrap dependency failure without losing retryability', async () => {
    const controller = new KnowledgePanelController({
      info: vi.fn(async () => ({
        ok: true as const,
        value: {
          configured: true,
          uiUrl: 'http://knowledge.test/dataset/list',
          teamUiUrl: 'http://knowledge.test/team',
          maxSpaces: 20,
        },
      })),
      teams: vi.fn(async () => ({
        ok: false as const,
        error: {
          code: 'knowledge-base/dependency-unavailable',
          message: 'knowledge API bootstrap failed',
          details: { upstreamCode: 'KNOWLEDGE_INTERNAL_ERROR', httpStatus: 500 },
        },
      })),
      open: vi.fn(),
    } as never)
    await controller.refresh()
    expect(controller.getSnapshot()).toMatchObject({
      loading: false,
      error: 'dependency',
    })
  })
})
