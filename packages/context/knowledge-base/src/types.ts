import type { ContextFormed } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-typert-protocol'

/** One knowledge Space or folder that the configured integration Key can read. */
export interface KnowledgeSpaceSummary {
  readonly id: string
  readonly name: string
  readonly kind: 'space' | 'folder'
  readonly parentSpaceId: string | null
  readonly description: string
  readonly embeddingModel?: string | undefined
}

/** Current per-Session knowledge binding. */
export interface KnowledgeBaseBinding {
  /** Team that owns every selected Space. */
  readonly teamId?: string | undefined
  /** Selected searchable Space ids in selection order. */
  readonly spaceIds: readonly string[]
  /** Opaque compare-and-set revision. */
  readonly revision: string
  /** Host timestamp of the durable binding event. */
  readonly updatedAt: number
}

/** List accessible knowledge nodes for one live Session. */
export interface KnowledgeSpacesRequest {
  readonly sessionId: SessionId
  readonly teamId?: string | undefined
}

/** Accessible nodes for the picker. */
export interface KnowledgeSpacesValue {
  readonly spaces: readonly KnowledgeSpaceSummary[]
}

/** Replace the selected Space set after comparing the observed revision. */
export interface KnowledgeBindRequest {
  readonly sessionId: SessionId
  readonly teamId?: string | undefined
  readonly spaceIds: readonly string[]
  readonly ifRevision: string | null
}

/** Clear one Session binding after comparing the observed revision. */
export interface KnowledgeClearRequest {
  readonly sessionId: SessionId
  readonly ifRevision: string | null
}

/** Deployment-facing information safe to expose to the browser. */
export interface KnowledgeInfoValue {
  readonly configured: boolean
  readonly uiUrl: string
  readonly teamUiUrl: string
  readonly skillUiUrl: string
  readonly maxSpaces: number
}

/** Open a one-use knowledge workspace for the currently signed-in account. */
export interface KnowledgeLaunchRequest {
  readonly target: 'knowledge' | 'team' | 'skills'
  readonly teamId: string
  readonly invitationId?: string
  readonly parentOrigin: string
}

/** A team membership or pending invitation visible to the current account. */
export interface KnowledgeTeamSummary {
  readonly teamId: string
  readonly invitationId?: string
  readonly name: string
  readonly ownerMemberId?: string
  readonly memberId?: string
  readonly status?: 'active' | 'archived' | 'pending'
  readonly expiresAt?: string
}

export interface KnowledgeTeamsValue {
  readonly teams: readonly KnowledgeTeamSummary[]
  readonly invitations: readonly KnowledgeTeamSummary[]
}

export interface KnowledgeLaunchValue {
  readonly url: string
}

/** Time bucket used by the personal Token usage chart. */
export type TokenUsageBucket = 'hour' | 'day' | 'month'

/** Normalized LiteLLM outcome shown in personal usage. */
export type TokenUsageStatus = 'success' | 'failed' | 'unknown'

/** Read-only query for the signed-in account's LiteLLM usage. */
export interface TokenUsageQuery {
  /** Inclusive UTC ISO timestamp. */
  readonly from: string
  /** Exclusive UTC ISO timestamp. */
  readonly to: string
  /** IANA zone used only to label time buckets. */
  readonly timezone: string
  /** Bucket width selected by the caller for this range. */
  readonly bucket: TokenUsageBucket
  /** Exact LiteLLM public model alias, when filtered. */
  readonly modelId?: string | undefined
}

/** Integer money totals retaining both the gateway source and recorded-rate display conversion. */
export interface TokenUsageAmount {
  readonly nanoUsd: number
  readonly nanoCny: number
  /** Distinct CNY-per-USD rates, in micros, recorded on the included rows. */
  readonly ratesMicros: readonly number[]
}

/** One continuous timestamp bucket in the overall consumption chart. */
export interface TokenUsageSpendPoint extends TokenUsageAmount {
  readonly bucket: string
  readonly label: string
  readonly startAt: string
  readonly endAt: string
}

/** One continuous timestamp bucket for model-level request and Token charts. */
export interface TokenUsageModelPoint {
  readonly bucket: string
  readonly label: string
  readonly startAt: string
  readonly endAt: string
  readonly cost: TokenUsageAmount
  readonly requests: number
  readonly tokens: number
  /** Null when any included invocation lacked valid cache telemetry. */
  readonly inputCacheHitTokens: number | null
  /** prompt tokens minus cache-hit tokens; null when cache telemetry is unavailable. */
  readonly inputCacheMissTokens: number | null
  readonly outputTokens: number
}

/** Request and Token series for one public LiteLLM model alias. */
export interface TokenUsageModelSeries {
  readonly modelId: string
  readonly requests: number
  readonly tokens: number
  readonly points: readonly TokenUsageModelPoint[]
}

/** Atomic snapshot powering cards and all three charts together. */
export interface TokenUsageDashboard {
  readonly status: 'ready' | 'syncing' | 'sign-in-required' | 'not-configured' | 'stale'
  readonly currency: 'CNY'
  readonly summary: {
    readonly requests: number
    readonly tokens: number
    readonly periodCost: TokenUsageAmount
    /** Current account and model-scope lifetime total; independent of the selected time range. */
    readonly cumulativeCost: TokenUsageAmount
  }
  readonly spendSeries: readonly TokenUsageSpendPoint[]
  readonly models: readonly TokenUsageModelSeries[]
  /** Public model aliases present anywhere in the current account's attributable history. */
  readonly availableModels: readonly string[]
}

/** One immutable product skill selected by a Session. */
export interface ProductSkillReference {
  readonly id: string
  readonly kind: 'market' | 'personal'
  readonly version: number
  readonly name: string
}

/** Current per-Session product skill binding. */
export interface ProductSkillBinding {
  readonly teamId: string
  readonly skills: readonly ProductSkillReference[]
  readonly revision: string
  readonly updatedAt: number
}

/** Enabled personal skills available to the composer picker. */
export interface ProductSkillSummary {
  readonly id: string
  readonly kind: 'market' | 'personal'
  readonly source: 'market' | 'upload' | 'generated'
  readonly name: string
  readonly runtimeName?: string | undefined
  readonly description: string
  readonly version: number
  readonly sourceVersion: number
  readonly enabled: boolean
  readonly installed: boolean
}

export interface ProductSkillsRequest {
  readonly sessionId: SessionId
  readonly teamId?: string | undefined
}

export interface ProductSkillsValue {
  readonly skills: readonly ProductSkillSummary[]
}

export interface ProductSkillBindRequest {
  readonly sessionId: SessionId
  readonly teamId?: string | undefined
  readonly skills: readonly ProductSkillReference[]
  readonly ifRevision: string | null
}

export interface ProductSkillClearRequest {
  readonly sessionId: SessionId
  readonly ifRevision: string | null
}

export interface ProductSkillLaunchRequest {
  readonly sessionId: SessionId
  readonly teamId?: string | undefined
  readonly skillId: string
}

/** One fixed skill version returned for a selected Session binding. */
export interface ResolvedProductSkill {
  readonly id: string
  readonly kind: 'market' | 'personal'
  readonly name: string
  readonly description: string
  readonly version: number
  readonly files: readonly {
    readonly path: string
    readonly contentBase64: string
  }[]
}

/** One stable untrusted reference fragment returned by the knowledge API. */
export interface KnowledgeFragment {
  readonly citationId: string
  readonly knowledgeSpaceId: string
  readonly knowledgeSpaceName: string
  readonly sourceId: string
  readonly sourceName: string
  readonly segmentId: string
  readonly title: string
  readonly text: string
  readonly score: number
  readonly sourceUrl: string | null
}

/** One selected Space that could not contribute to a partial retrieval. */
export interface KnowledgeRetrievalFailure {
  readonly knowledgeSpaceId: string
  readonly code: string
  readonly reason: string
}

/** Aggregated retrieval payload consumed by the Host prompt injector. */
export interface KnowledgeRetrieval {
  readonly searchId: string
  readonly partial: boolean
  readonly degraded: readonly string[]
  readonly fragments: readonly KnowledgeFragment[]
  readonly failedSpaces: readonly KnowledgeRetrievalFailure[]
  readonly contextText: string
  readonly durationMs: number
}

declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /** Log-only current knowledge-base selection; an empty set means unbound. */
    'knowledge-base/binding-set': KnowledgeBaseBinding
    /** Log-only product skill selection; an empty set means unbound. */
    'product-skills/binding-set': ProductSkillBinding
  }
}

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    /** Current knowledge binding, or null before selection and after clearing. */
    knowledgeBaseBinding: KnowledgeBaseBinding | null
    /** Current product skill binding, or null before selection and after clearing. */
    productSkillsBinding: ProductSkillBinding | null
  }
}

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'knowledge-base': { kind: 'knowledge-base' } & ContextFormed
    'product-skills': { kind: 'product-skills' } & ContextFormed
  }
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    'knowledge-base/request-failed': {
      readonly code?: string
      readonly httpStatus?: number
      readonly upstreamCode?: string
      readonly upstreamMessage?: string
      readonly upstreamDetails?: Readonly<Record<string, unknown>>
      readonly requestId?: string
      readonly traceId?: string
    }
    'knowledge-base/session-unavailable': { readonly sessionId: SessionId }
    'knowledge-base/binding-conflict': { readonly current: KnowledgeBaseBinding | null }
    'knowledge-base/persistence-unavailable': {}
    'knowledge-base/space-unavailable': { readonly spaceIds: readonly string[] }
    'knowledge-base/account-required': {}
    'knowledge-base/bridge-not-configured': {}
    'knowledge-base/dependency-unavailable': {
      readonly upstreamCode?: string
      readonly httpStatus?: number
      readonly requestId?: string
    }
    'product-skills/session-unavailable': { readonly sessionId: SessionId }
    'product-skills/binding-conflict': { readonly current: ProductSkillBinding | null }
    'product-skills/persistence-unavailable': {}
    'product-skills/not-configured': {}
  }
}
