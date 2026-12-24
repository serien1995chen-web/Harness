import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import { productSkillBindingSchema } from './schema.ts'
import type { ProductSkillBinding } from './types.ts'

/** Durable product skill selection projection. */
export const productSkillBindingProjection = {
  key: 'productSkillsBinding',
  stateVersion: 1,
  stateSchema: productSkillBindingSchema.nullable(),
  init: () => null,
  apply: (state, event) => {
    if (event.type !== 'product-skills/binding-set') return state
    const binding = productSkillBindingSchema.parse(event.data)
    return binding.skills.length === 0 ? null : binding
  },
  wire: {
    viewSchema: productSkillBindingSchema.nullable(),
    view: state => state,
  },
} satisfies ProjectionDefinition<'productSkillsBinding', ProductSkillBinding | null>
