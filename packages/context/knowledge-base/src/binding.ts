import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import { bindingSchema } from './schema.ts'
import type { KnowledgeBaseBinding } from './types.ts'

/** Durable binding projection used by the Host and browser. */
export const knowledgeBindingProjection = {
  key: 'knowledgeBaseBinding',
  stateVersion: 1,
  stateSchema: bindingSchema.nullable(),
  init: () => null,
  apply: (state, event) => {
    if (event.type !== 'knowledge-base/binding-set') return state
    const binding = bindingSchema.parse(event.data)
    return binding.spaceIds.length === 0 ? null : binding
  },
  wire: {
    viewSchema: bindingSchema.nullable(),
    view: state => state,
  },
} satisfies ProjectionDefinition<'knowledgeBaseBinding', KnowledgeBaseBinding | null>
