import { HarnessError } from '@deepseek-ai/dsh-error'

/** Stable classes for knowledge integration failures. */
export type KnowledgeBaseErrorCode =
  | 'KNOWLEDGE_BASE_NOT_CONFIGURED'
  | 'KNOWLEDGE_BASE_ACCOUNT_REQUIRED'
  | 'KNOWLEDGE_BASE_BRIDGE_NOT_CONFIGURED'
  | 'KNOWLEDGE_BASE_TEAM_REQUIRED'
  | 'KNOWLEDGE_BASE_DEPENDENCY_UNAVAILABLE'
  | 'KNOWLEDGE_BASE_REQUEST_FAILED'
  | 'KNOWLEDGE_BASE_INVALID_RESPONSE'
  | 'KNOWLEDGE_BASE_BINDING_CONFLICT'
  | 'KNOWLEDGE_BASE_SESSION_UNAVAILABLE'
  | 'KNOWLEDGE_BASE_SPACE_UNAVAILABLE'

/** Safe upstream diagnostics retained for the browser-facing failure. */
export interface KnowledgeBaseErrorDetails {
  readonly httpStatus?: number
  readonly upstreamCode?: string
  readonly upstreamMessage?: string
  readonly upstreamDetails?: Readonly<Record<string, unknown>>
  readonly requestId?: string
  readonly traceId?: string
}

interface KnowledgeBaseErrorOptions extends ErrorOptions {
  readonly details?: KnowledgeBaseErrorDetails
}

/** Typed failure raised by the Host integration. */
export class KnowledgeBaseError extends HarnessError {
  declare readonly code: KnowledgeBaseErrorCode
  /** Safe upstream diagnostics retained for user-visible details. */
  readonly details: KnowledgeBaseErrorDetails

  constructor(message: string, code: KnowledgeBaseErrorCode, options: KnowledgeBaseErrorOptions = {}) {
    super(message, code, options)
    this.details = options.details ?? {}
  }
}
