import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { ProductSkillDialogController } from '../src/client/skill-controller'

const sessionId = 'session-skills' as SessionId
const skills = [
  { name: 'skill-creator', description: 'Create reusable skills', modelInvocable: true },
  { name: 'weekly-report', description: 'Summarize verified updates', modelInvocable: false },
]

function fixture() {
  return {
    knowledgeBase: {
      productSkills: vi.fn(async () => ({ ok: true as const, value: { skills: [] } })),
    },
    skills: {
      list: vi.fn(async () => ({ ok: true as const, value: { skills } })),
    },
  }
}

describe('product skill dialog controller', () => {
  it('loads the same Session catalog used by the slash trigger', async () => {
    const remote = fixture()
    const controller = new ProductSkillDialogController(
      remote.knowledgeBase as never,
      remote.skills as never,
      sessionId,
    )
    controller.open()
    await vi.waitFor(() => { expect(controller.getSnapshot().loading).toBe(false) })
    expect(remote.knowledgeBase.productSkills).toHaveBeenCalledWith({ sessionId })
    expect(remote.skills.list).toHaveBeenCalledWith({ sessionId })
    expect(controller.getSnapshot().skills).toEqual(skills)
  })

  it('reports catalog failures and recovers on retry', async () => {
    const remote = fixture()
    remote.skills.list
      .mockResolvedValueOnce({
        ok: false as const,
        error: { code: 'skills/unavailable', message: 'catalog unavailable', details: {} },
      } as never)
    const controller = new ProductSkillDialogController(
      remote.knowledgeBase as never,
      remote.skills as never,
      sessionId,
    )
    controller.open()
    await vi.waitFor(() => { expect(controller.getSnapshot().error).toBe('load') })
    expect(controller.errorDetail).toContain('catalog unavailable')
    await controller.retry()
    expect(controller.getSnapshot()).toMatchObject({ loading: false, error: null, skills })
  })
})
