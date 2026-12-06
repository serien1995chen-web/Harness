import { SessionSeq } from '@deepseek-ai/dsh-session/types'
import { describe, expect, it } from 'vitest'
import { knowledgeBindingProjection } from '../src/binding'
import type { KnowledgeBaseBinding } from '../src/types'

const binding: KnowledgeBaseBinding = {
  spaceIds: ['space-a', 'space-b'],
  revision: 'revision-1',
  updatedAt: 1_760_000_000_000,
}

describe('knowledge binding projection', () => {
  it('projects selections and treats an empty set as unbound', () => {
    const applyBinding = knowledgeBindingProjection.apply
    const selected = applyBinding(null, {
      type: 'knowledge-base/binding-set',
      seq: SessionSeq(1),
      time: 1,
      data: binding,
    } as never)
    expect(selected).toEqual(binding)

    const cleared = applyBinding(selected, {
      type: 'knowledge-base/binding-set',
      seq: SessionSeq(2),
      time: 2,
      data: { ...binding, spaceIds: [], revision: 'revision-2' },
    } as never)
    expect(cleared).toBeNull()
  })

  it('ignores unrelated session events without replacing state', () => {
    expect(knowledgeBindingProjection.apply(binding, {
      type: 'turn/start',
      seq: SessionSeq(1),
      time: 1,
      data: { turn: 1 },
    } as never)).toBe(binding)
  })
})
