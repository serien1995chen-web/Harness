import { boundContextSummary } from '@deepseek-ai/dsh-llm'
import { createUserMessage, extractTextContent } from '@deepseek-ai/dsh-llm/message'
import type { UserMessage } from '@deepseek-ai/dsh-llm'
import type { KnowledgeRetrieval } from './types.ts'

/**
 * Extract human text admitted into one model step.
 * @param messages - messages accepted by the pre-step decision.
 * @returns joined user-sourced text, or an empty string.
 */
export function extractKnowledgeQuestion(messages: readonly UserMessage[]): string {
  return messages
    .filter(message => message.source.kind === 'user')
    .map(message => extractTextContent(message.content, { separator: '\n' }).trim())
    .filter(value => value.length > 0)
    .join('\n')
}

/**
 * Render evidence inside a stable untrusted-data frame.
 * @param retrieval - API response with evidence and degradation.
 * @returns exact text persisted in Session history.
 */
export function renderKnowledgeContext(retrieval: KnowledgeRetrieval): string {
  const degraded = retrieval.partial
    ? `Retrieval was partial. Degraded: ${retrieval.degraded.join(', ') || 'unspecified'}.`
    : ''
  return [
    '<knowledge-base-context>',
    retrieval.contextText,
    degraded,
    '</knowledge-base-context>',
  ].filter(value => value.length > 0).join('\n')
}

/**
 * Build the durable user-role evidence message.
 * @param retrieval - API response consumed by the step.
 * @returns source-attributed user message.
 */
export function knowledgeContextMessage(retrieval: KnowledgeRetrieval): UserMessage {
  return createUserMessage({
    content: [{ type: 'text', text: renderKnowledgeContext(retrieval) }],
    source: {
      kind: 'knowledge-base',
      form: 'snapshot',
      sections: retrieval.fragments.map((fragment, index) => ({
        name: `knowledge-base:${index + 1}`,
        text: fragment.text,
      })),
    },
  })
}

/**
 * Build the durable evidence snapshot and any user-visible partial-failure notice.
 * @param retrieval - API response consumed by the step.
 * @returns evidence followed by a notice when retrieval was partial.
 */
export function knowledgeContextMessages(retrieval: KnowledgeRetrieval): UserMessage[] {
  const evidence = knowledgeContextMessage(retrieval)
  if (!retrieval.partial) return [evidence]
  const failures = retrieval.failedSpaces.map(failure =>
    `${failure.knowledgeSpaceId} (${failure.code}: ${failure.reason})`)
  const text = failures.length === 0
    ? `Knowledge retrieval was partial. Degraded: ${retrieval.degraded.join(', ') || 'unspecified'}.`
    : [
      'Knowledge retrieval continued with the remaining selected knowledge bases.',
      'Unavailable knowledge bases:',
      ...failures,
    ].join('\n')
  return [
    evidence,
    createUserMessage({
      content: [{ type: 'text', text }],
      source: {
        kind: 'knowledge-base',
        form: 'notice',
        summary: boundContextSummary(
          failures.length === 0
            ? 'Knowledge retrieval was partial'
            : `${failures.length} knowledge bases were unavailable`,
        ),
      },
    }),
  ]
}
