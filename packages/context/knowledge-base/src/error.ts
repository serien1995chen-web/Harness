import { HarnessError } from '@deepseek-ai/dsh-error'

/** Stable classes for knowledge integration failures. */
export type KnowledgeBaseErrorCode =
  | 'KNOWLEDGE_BASE_NOT_CONFIGURED'
  | 'KNOWLEDGE_BASE_REQUEST_FAILED'
  | 'KNOWLEDGE_BASE_INVALID_RESPONSE'
  | 'KNOWLEDGE_BASE_BINDING_CONFLICT'
  | 'KNOWLEDGE_BASE_SESSION_UNAVAILABLE'
  | 'KNOWLEDGE_BASE_SPACE_UNAVAILABLE'

/** Typed failure raised by the Host integration. */
export class KnowledgeBaseError extends HarnessError {
  declare readonly code: KnowledgeBaseErrorCode
}
