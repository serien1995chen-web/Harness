import { SessionSeq } from '@deepseek-ai/dsh-session/types'
import { describe, expect, it } from 'vitest'
import { productSkillBindingProjection } from '../src/product-binding'
import type { ProductSkillBinding } from '../src/types'

const binding: ProductSkillBinding = {
  teamId: 'team-a',
  skills: [{ id: 'skill_weekly', kind: 'personal', version: 1, name: 'Weekly report' }],
  revision: 'revision-1',
  updatedAt: 1_760_000_000_000,
}

describe('product skill binding projection', () => {
  it('keeps the selected immutable version and clears on an empty selection', () => {
    const project = productSkillBindingProjection.apply
    const selected = project(null, {
      type: 'product-skills/binding-set',
      seq: SessionSeq(1),
      time: 1,
      data: binding,
    } as never)
    expect(selected).toEqual(binding)
    expect(project(selected, {
      type: 'product-skills/binding-set',
      seq: SessionSeq(2),
      time: 2,
      data: { ...binding, skills: [], revision: 'revision-2' },
    } as never)).toBeNull()
  })
})
