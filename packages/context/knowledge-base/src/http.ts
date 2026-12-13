import { createHash } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import { z } from 'zod'
import type { Config } from './config.ts'
import { KnowledgeBaseError } from './error.ts'
import { retrievalSchema, spaceSummarySchema } from './schema.ts'
import type { KnowledgeRetrieval, KnowledgeSpaceSummary } from './types.ts'
import type { KnowledgeTeamSummary } from './types.ts'

const pageInfoSchema = z.object({
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
}).strict()

const spacePageSchema = z.looseObject({
  success: z.literal(true),
  data: z.object({
    items: z.array(z.looseObject({
      id: z.string().min(1),
      name: z.string().min(1),
      kind: z.enum(['space', 'folder']),
      parentSpaceId: z.string().nullable().optional(),
      description: z.string().optional(),
      modelBindings: z.unknown().optional(),
    })),
    pageInfo: pageInfoSchema,
  }).strict(),
  traceId: z.string(),
  requestId: z.string(),
})

const retrievalEnvelopeSchema = z.looseObject({
  success: z.literal(true),
  data: retrievalSchema,
  traceId: z.string(),
  requestId: z.string(),
})

const problemSchema = z.looseObject({
  success: z.literal(false),
  error: z.looseObject({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
  traceId: z.string().optional(),
  requestId: z.string().optional(),
})

interface ModelBinding {
  readonly modelType?: unknown
  readonly modelId?: unknown
  readonly displayName?: unknown
}

function embeddingModelOf(value: unknown): string | undefined {
  const entries: Array<readonly [string, unknown]> = Array.isArray(value)
    ? value.map((entry, index) => [String(index), entry] as const)
    : value !== null && typeof value === 'object'
      ? Object.entries(value)
      : []
  for (const [key, entry] of entries) {
    if (entry === null || typeof entry !== 'object') continue
    const binding = entry as ModelBinding
    const modelType = typeof binding.modelType === 'string' ? binding.modelType : key
    if (modelType !== 'embedding') continue
    if (typeof binding.displayName === 'string' && binding.displayName.length > 0) {
      return binding.displayName
    }
    if (typeof binding.modelId === 'string' && binding.modelId.length > 0) return binding.modelId
  }
  return undefined
}

function normalizeBaseUrl(value: string): string {
  const url = new URL(value)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('knowledge-base baseUrl must use http or https')
  }
  return value.replace(/\/+$/u, '')
}

function upstreamHint(
  details: Readonly<Record<string, unknown>> | undefined,
  requestId: string | undefined,
): string | undefined {
  const field = typeof details?.field === 'string' ? details.field : undefined
  const reason = typeof details?.reason === 'string' ? details.reason : undefined
  const stage = typeof details?.stage === 'string' ? details.stage : undefined
  const bindingHint = field === undefined
    ? reason
    : reason === undefined
      ? field
      : `${field}: ${reason}`
  const failures = Array.isArray(details?.failures) ? details.failures : []
  const failureHint = failures
    .flatMap((entry) => {
      if (entry === null || typeof entry !== 'object') return []
      const row = entry as Readonly<Record<string, unknown>>
      return typeof row.knowledgeSpaceId === 'string' && typeof row.reason === 'string'
        ? [`${row.knowledgeSpaceId}:${row.reason}`]
        : []
    })
    .join(', ')
  return [
    stage === undefined ? undefined : `stage: ${stage}`,
    bindingHint,
    failures.length === 0 ? undefined : `${failures.length} failed space(s): ${failureHint}`,
    requestId === undefined ? undefined : `request ${requestId}`,
  ].filter((value): value is string => value !== undefined).join('; ')
}

/** Internal HTTP client; the API Key never crosses the browser boundary. */
export class KnowledgeBaseHttpClient {
  private readonly baseUrl: string

  constructor(config: Config)
  constructor(ctx: Context, config: Config)
  constructor(first: Context | Config, second?: Config) {
    this.config = second ?? first as Config
    this.baseUrl = normalizeBaseUrl(this.config.baseUrl)
  }

  private readonly config: Config

  private async request(
    path: string,
    init: RequestInit,
    signal: AbortSignal,
    auth: { readonly authorization: string; readonly workspaceId: string },
    idempotencyKey?: string,
  ): Promise<unknown> {
    const controller = new AbortController()
    const abort = (): void => { controller.abort(signal.reason) }
    if (signal.aborted) abort()
    else signal.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(() => {
      controller.abort(new DOMException('knowledge request timed out', 'TimeoutError'))
    }, this.config.requestTimeoutMs)
    try {
      const headers = new Headers(init.headers)
      headers.set('accept', 'application/json')
      headers.set('authorization', auth.authorization)
      headers.set('x-workspace-id', auth.workspaceId)
      if (idempotencyKey !== undefined) headers.set('idempotency-key', idempotencyKey)
      const response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        signal: controller.signal,
        headers,
      })
      const text = await response.text()
      let payload: unknown
      try {
        payload = text.length === 0 ? undefined : JSON.parse(text)
      } catch (error) {
        throw new KnowledgeBaseError(
          `Knowledge API returned non-JSON HTTP ${response.status}`,
          'KNOWLEDGE_BASE_INVALID_RESPONSE',
          { cause: error },
        )
      }
      if (!response.ok) {
        const problem = problemSchema.safeParse(payload)
        const upstreamDetails = problem.success ? problem.data.error.details : undefined
        const hint = problem.success
          ? upstreamHint(
            upstreamDetails,
            problem.data.requestId,
          )
          : undefined
        const detail = problem.success
          ? `${problem.data.error.code}: ${problem.data.error.message}${hint === undefined ? '' : ` [${hint}]`}`
          : `HTTP ${response.status}`
        throw new KnowledgeBaseError(
          `Knowledge API request failed (${detail})`,
          'KNOWLEDGE_BASE_REQUEST_FAILED',
          {
            details: {
              httpStatus: response.status,
              ...(problem.success
                ? {
                  upstreamCode: problem.data.error.code,
                  upstreamMessage: problem.data.error.message,
                  ...(upstreamDetails === undefined ? {} : { upstreamDetails }),
                }
                : {}),
              ...(problem.success && problem.data.requestId !== undefined
                ? { requestId: problem.data.requestId }
                : {}),
              ...(problem.success && problem.data.traceId !== undefined
                ? { traceId: problem.data.traceId }
                : {}),
            },
          },
        )
      }
      return payload
    } catch (error) {
      if (error instanceof KnowledgeBaseError) throw error
      if (controller.signal.aborted && !signal.aborted) {
        throw new KnowledgeBaseError(
          `Knowledge API request timed out after ${this.config.requestTimeoutMs} ms`,
          'KNOWLEDGE_BASE_REQUEST_FAILED',
          { cause: error },
        )
      }
      throw new KnowledgeBaseError(
        'Knowledge API request failed',
        'KNOWLEDGE_BASE_REQUEST_FAILED',
        { cause: error },
      )
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
    }
  }

  /**
   * Read every page of accessible Space and folder nodes.
   * @param signal - caller cancellation for the complete pagination pass.
   * @returns normalized accessible folders and Spaces.
   */
  async listSpaces(
    teamId: string,
    signal: AbortSignal,
    auth: { readonly authorization: string; readonly workspaceId: string },
  ): Promise<KnowledgeSpaceSummary[]> {
    const spaces: KnowledgeSpaceSummary[] = []
    let cursor: string | undefined
    for (let page = 0; page < 100; page += 1) {
      const query = new URLSearchParams({ limit: '200' })
      if (cursor !== undefined) query.set('cursor', cursor)
      const raw = await this.request(`/v1/knowledge/spaces?${query.toString()}`, {
        method: 'GET',
      }, signal, { ...auth, workspaceId: teamId })
      const parsed = spacePageSchema.safeParse(raw)
      if (!parsed.success) {
        throw new KnowledgeBaseError(
          'Knowledge API returned an invalid Space list',
          'KNOWLEDGE_BASE_INVALID_RESPONSE',
          { cause: parsed.error },
        )
      }
      for (const item of parsed.data.data.items) {
        const embeddingModel = embeddingModelOf(item.modelBindings)
        spaces.push(spaceSummarySchema.parse({
          id: item.id,
          name: item.name,
          kind: item.kind,
          parentSpaceId: item.parentSpaceId ?? null,
          description: item.description ?? '',
          ...(embeddingModel === undefined ? {} : { embeddingModel }),
        }))
      }
      if (!parsed.data.data.pageInfo.hasMore) return spaces
      cursor = parsed.data.data.pageInfo.nextCursor ?? undefined
      if (cursor === undefined) {
        throw new KnowledgeBaseError(
          'Knowledge API Space pagination omitted its next cursor',
          'KNOWLEDGE_BASE_INVALID_RESPONSE',
        )
      }
    }
    throw new KnowledgeBaseError(
      'Knowledge API Space pagination exceeded 100 pages',
      'KNOWLEDGE_BASE_INVALID_RESPONSE',
    )
  }

  /**
   * Retrieve prompt-ready context for one user step.
   * @param query - human question extracted from the admitted user message.
   * @param spaceIds - selected knowledge Spaces.
   * @param requestId - stable step request identity used for idempotency.
   * @param teamId - owning team for the selected Spaces.
   * @param signal - caller cancellation for the retrieval request.
   * @returns validated fragments and prompt-ready untrusted context.
   */
  async retrieve(
    query: string,
    spaceIds: readonly string[],
    requestId: string,
    teamId: string,
    signal: AbortSignal,
    auth: { readonly authorization: string; readonly workspaceId: string },
  ): Promise<KnowledgeRetrieval> {
    const idempotencyKey = `kb-chat-${createHash('sha256')
      .update(`${requestId}\0${spaceIds.join(',')}\0${query}`)
      .digest('hex')}`
    const raw = await this.request('/v1/knowledge/integrations/chat/retrieval', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-request-id': requestId,
      },
      body: JSON.stringify({
        knowledgeSpaceIds: spaceIds,
        query,
        tokenBudget: this.config.tokenBudget,
        maxFragments: this.config.maxFragments,
        searchMode: 'hybrid',
        similarity: 0.2,
        usingRerank: false,
      }),
    }, signal, { ...auth, workspaceId: teamId }, idempotencyKey)
    const parsed = retrievalEnvelopeSchema.safeParse(raw)
    if (!parsed.success) {
      throw new KnowledgeBaseError(
        'Knowledge API returned an invalid chat retrieval payload',
        'KNOWLEDGE_BASE_INVALID_RESPONSE',
        { cause: parsed.error },
      )
    }
    return parsed.data.data
  }

  /**
   * List the current account's active teams and pending invitations.
   * @param teamId - configured team used only as the assertion workspace header.
   * @param signal - caller cancellation.
   * @param auth - Host-owned authorization header.
   * @returns normalized memberships and invitations.
   */
  async listTeams(
    teamId: string,
    signal: AbortSignal,
    auth: { readonly authorization: string; readonly workspaceId: string },
  ): Promise<{ teams: readonly KnowledgeTeamSummary[]; invitations: readonly KnowledgeTeamSummary[] }> {
    const raw = await this.request('/v1/knowledge/teams', {
      method: 'GET',
    }, signal, { ...auth, workspaceId: teamId })
    const parsed = z.looseObject({
      success: z.literal(true),
      data: z.object({
        items: z.array(z.looseObject({
          teamId: z.string().min(1),
          name: z.string().min(1),
          ownerMemberId: z.string().optional(),
          memberId: z.string().optional(),
          status: z.string().optional(),
        })),
        invitations: z.array(z.looseObject({
          invitationId: z.string().min(1),
          teamId: z.string().min(1),
          teamName: z.string().min(1),
          expiresAt: z.string().min(1),
        })),
      }).strict(),
    }).safeParse(raw)
    if (!parsed.success) {
      throw new KnowledgeBaseError(
        'Knowledge API returned an invalid team list',
        'KNOWLEDGE_BASE_INVALID_RESPONSE',
        { cause: parsed.error },
      )
    }
    return {
      teams: parsed.data.data.items.map(team => ({
        teamId: team.teamId,
        name: team.name,
        ...(team.ownerMemberId === undefined ? {} : { ownerMemberId: team.ownerMemberId }),
        ...(team.memberId === undefined ? {} : { memberId: team.memberId }),
        status: 'active',
      })),
      invitations: parsed.data.data.invitations.map(invitation => ({
        invitationId: invitation.invitationId,
        teamId: invitation.teamId,
        name: invitation.teamName,
        status: 'pending',
        expiresAt: invitation.expiresAt,
      })),
    }
  }
}
