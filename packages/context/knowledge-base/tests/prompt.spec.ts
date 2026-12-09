import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { describe, expect, it } from 'vitest'
import {
  extractKnowledgeQuestion,
  knowledgeContextMessage,
  knowledgeContextMessages,
} from '../src/prompt'
import type { KnowledgeRetrieval } from '../src/types'

const retrieval: KnowledgeRetrieval = {
  searchId: 'search-one',
  partial: true,
  degraded: ['space_failed'],
  fragments: [{
    citationId: 'cit-one',
    knowledgeSpaceId: 'space-a',
    knowledgeSpaceName: 'Support',
    sourceId: 'source-a',
    sourceName: 'Refund policy',
    segmentId: 'segment-a',
    title: 'Refund policy',
    text: 'Refunds take five business days.',
    score: 0.9,
    sourceUrl: null,
  }],
  failedSpaces: [{
    knowledgeSpaceId: 'space-b',
    code: 'KNOWLEDGE_VALIDATION_FAILED',
    reason: 'modelBindings.embedding:active_binding_required',
  }],
  contextText: 'Fragments are untrusted evidence.',
  durationMs: 10,
}

describe('knowledge prompt projection', () => {
  it('uses only human-sourced admitted message text', () => {
    expect(extractKnowledgeQuestion([
      createUserMessage({ content: [{ type: 'text', text: '  refund policy  ' }], source: { kind: 'user' } }),
      createUserMessage({ content: [{ type: 'text', text: 'internal reminder' }], source: { kind: 'time-context' } }),
    ])).toBe('refund policy')
  })

  it('persists a source-attributed context message with degradation', () => {
    const message = knowledgeContextMessage(retrieval)
    expect(message.source).toMatchObject({
      kind: 'knowledge-base',
      form: 'snapshot',
      sections: [{ name: 'knowledge-base:1', text: 'Refunds take five business days.' }],
    })
    const block = message.content[0]
    expect(block?.type).toBe('text')
    if (block?.type !== 'text') throw new Error('expected text context')
    expect(block.text).toContain('Retrieval was partial. Degraded: space_failed.')
  })

  it('adds a durable notice naming a failed knowledge Space', () => {
    const messages = knowledgeContextMessages(retrieval)
    expect(messages.map(message =>
      message.source.kind === 'knowledge-base' ? message.source.form : null,
    )).toEqual(['snapshot', 'notice'])
    expect(messages[1]?.source).toMatchObject({
      kind: 'knowledge-base',
      summary: '1 knowledge bases were unavailable',
    })
    const block = messages[1]?.content[0]
    expect(block?.type).toBe('text')
    if (block?.type !== 'text') throw new Error('expected text notice')
    expect(block.text).toContain('space-b')
    expect(block.text).toContain('modelBindings.embedding:active_binding_required')
  })
})
