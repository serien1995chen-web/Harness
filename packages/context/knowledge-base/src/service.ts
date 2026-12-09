import { randomUUID } from 'node:crypto'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { PreStepDecision } from '@deepseek-ai/dsh-agent'
import { credentialRef, credentialRefConfigured } from '@deepseek-ai/dsh-credentials'
import type { Session } from '@deepseek-ai/dsh-session'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { knowledgeBindingProjection } from './binding.ts'
import { Config as ConfigSchema } from './config.ts'
import type { Config } from './config.ts'
import { KnowledgeBaseError, type KnowledgeBaseErrorCode } from './error.ts'
import { KnowledgeBaseHttpClient } from './http.ts'
import { extractKnowledgeQuestion, knowledgeContextMessages } from './prompt.ts'
import {
  bindRequestSchema,
  clearRequestSchema,
  spacesRequestSchema,
} from './schema.ts'
import type {
  KnowledgeBaseBinding,
  KnowledgeBindRequest,
  KnowledgeClearRequest,
  KnowledgeInfoValue,
  KnowledgeSpacesRequest,
  KnowledgeSpacesValue,
} from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    knowledgeBase: KnowledgeBaseService
  }
}

function requestError(error: unknown): RemoteError {
  if (error instanceof KnowledgeBaseError) {
    return new RemoteError('knowledge-base/request-failed', error.message, {
      code: error.code,
      ...error.details,
    })
  }
  return new RemoteError(
    'knowledge-base/request-failed',
    error instanceof Error ? error.message : String(error),
    {},
  )
}

function signalAbortReason(signal: AbortSignal): unknown {
  return signal.aborted ? signal.reason : undefined
}

/** Host owner of knowledge selection, management configuration, and RAG retrieval. */
export class KnowledgeBaseService extends TypertRemoteService {
  static Config = ConfigSchema

  static inject = [
    'agents',
    'credentials',
    'sessionProjections',
    'sessions',
  ]

  private readonly http: KnowledgeBaseHttpClient
  private readonly keyRef
  private readonly bindingTails = new Map<string, Promise<void>>()
  private projection!: ProjectionHandle<KnowledgeBaseBinding | null>

  constructor(
    ctx: Context,
    private readonly config: Config,
  ) {
    super(ctx, 'knowledgeBase', { namespace: 'knowledgeBase' })
    this.http = new KnowledgeBaseHttpClient(ctx, config)
    this.keyRef = credentialRef(config.apiKeyEnv)
  }

  protected async [Service.init](): Promise<void> {
    this.projection = await this.ctx.sessionProjections.register(knowledgeBindingProjection)
    this.ctx.on('agent/pre-step', async ({ agent, turn, step, signal }, next): Promise<PreStepDecision> => {
      const decision = await next()
      if (decision.kind === 'reject' || signal.aborted) return decision
      const binding = this.projection.stateOf(agent.session)
      if (binding === null || binding.spaceIds.length === 0) return decision
      const query = extractKnowledgeQuestion(decision.messages)
      if (query.length === 0) return decision
      let retrieval
      try {
        retrieval = await this.http.retrieve(
          query,
          binding.spaceIds,
          `knowledge-base-${String(agent.id)}-${turn}-${step}`,
          signal,
        )
      } catch (error) {
        const abortReason = signalAbortReason(signal)
        if (abortReason instanceof Error) throw abortReason
        if (abortReason !== undefined) throw new DOMException('Knowledge retrieval was cancelled', 'AbortError')
        const code: KnowledgeBaseErrorCode = error instanceof KnowledgeBaseError
          ? error.code
          : 'KNOWLEDGE_BASE_REQUEST_FAILED'
        throw new KnowledgeBaseError(
          error instanceof Error ? error.message : 'Knowledge retrieval failed',
          code,
          {
            cause: error,
            ...(error instanceof KnowledgeBaseError ? { details: error.details } : {}),
          },
        )
      }
      return {
        ...decision,
        messages: [
          ...decision.messages,
          ...knowledgeContextMessages(retrieval),
        ],
      }
    }, { prepend: true })
  }

  private liveSession(sessionId: SessionId): Session {
    const session = this.ctx.sessions.get(sessionId)
    if (session === undefined) {
      throw new RemoteError(
        'knowledge-base/session-unavailable',
        `Session ${String(sessionId)} is not live`,
        { sessionId },
      )
    }
    return session
  }

  private async serialized<T>(sessionId: SessionId, operation: () => Promise<T>): Promise<T> {
    const previous = this.bindingTails.get(String(sessionId)) ?? Promise.resolve()
    let release!: () => void
    const current = new Promise<void>((resolve) => { release = resolve })
    const tail = previous.then(() => current)
    this.bindingTails.set(String(sessionId), tail)
    await previous
    try {
      return await operation()
    } finally {
      release()
      if (this.bindingTails.get(String(sessionId)) === tail) {
        this.bindingTails.delete(String(sessionId))
      }
    }
  }

  private async flushBinding(session: Session): Promise<void> {
    let flushed: boolean
    try {
      flushed = await this.ctx.sessions.flush(session)
    } catch (error) {
      throw new RemoteError(
        'knowledge-base/persistence-unavailable',
        'Knowledge selection could not be persisted',
        {},
        { cause: error },
      )
    }
    if (!flushed) {
      throw new RemoteError(
        'knowledge-base/persistence-unavailable',
        'Knowledge selection could not be persisted',
        {},
      )
    }
  }

  /**
   * Return deployment-safe knowledge UI settings.
   * @returns management URL, selection cap, and credential presence.
   */
  @Remote('info')
  async info(): Promise<KnowledgeInfoValue> {
    return {
      configured: await credentialRefConfigured(this.ctx, this.keyRef),
      uiUrl: this.config.uiUrl,
      maxSpaces: this.config.maxSpaces,
    }
  }

  /**
   * List accessible knowledge nodes through the Host API Key.
   * @param request - live Session whose browser is asking.
   * @param signal - caller cancellation.
   * @returns accessible spaces and folders.
   */
  @Remote('spaces')
  async spaces(request: KnowledgeSpacesRequest, signal: AbortSignal): Promise<KnowledgeSpacesValue> {
    const parsed = spacesRequestSchema.safeParse(request)
    if (!parsed.success) throw new RemoteError('gateway/bad-request', 'invalid Session request', {})
    this.liveSession(parsed.data.sessionId)
    try {
      return { spaces: await this.http.listSpaces(signal) }
    } catch (error) {
      throw requestError(error)
    }
  }

  /**
   * Replace one Session's selected knowledge Spaces.
   * @param request - selection and exact observed revision.
   * @returns the committed binding.
   */
  @Remote('bind')
  bind(request: KnowledgeBindRequest): Promise<KnowledgeBaseBinding> {
    const parsed = bindRequestSchema.safeParse(request)
    if (!parsed.success) throw new RemoteError('gateway/bad-request', 'invalid knowledge binding', {})
    return this.commitBinding(parsed.data.sessionId, parsed.data.spaceIds, parsed.data.ifRevision)
  }

  /**
   * Clear one Session's knowledge binding.
   * @param request - Session and exact observed revision.
   * @returns after the tombstone binding is durable.
   */
  @Remote('clear')
  clear(request: KnowledgeClearRequest): Promise<void> {
    const parsed = clearRequestSchema.safeParse(request)
    if (!parsed.success) throw new RemoteError('gateway/bad-request', 'invalid knowledge clear request', {})
    return this.serialized(parsed.data.sessionId, async () => {
      const session = this.liveSession(parsed.data.sessionId)
      const current = this.projection.stateOf(session)
      if ((current?.revision ?? null) !== parsed.data.ifRevision) {
        throw new RemoteError(
          'knowledge-base/binding-conflict',
          'Knowledge selection changed elsewhere',
          { current: current ?? null },
        )
      }
      if (current === null) return
      session.append('knowledge-base/binding-set', {
        spaceIds: [],
        revision: randomUUID(),
        updatedAt: Date.now(),
      })
      await this.flushBinding(session)
    })
  }

  private async commitBinding(
    sessionId: SessionId,
    spaceIds: readonly string[],
    ifRevision: string | null,
  ): Promise<KnowledgeBaseBinding> {
    if (spaceIds.length > this.config.maxSpaces) {
      throw new RemoteError('gateway/bad-request', `At most ${this.config.maxSpaces} knowledge Spaces may be selected`, {
        issues: [{ field: 'spaceIds', maxSpaces: this.config.maxSpaces }],
      })
    }
    this.liveSession(sessionId)
    let spaces
    try {
      spaces = await this.http.listSpaces(new AbortController().signal)
    } catch (error) {
      throw requestError(error)
    }
    const available = new Set(spaces.filter(space => space.kind === 'space').map(space => space.id))
    if (spaceIds.some(id => !available.has(id))) {
      throw new RemoteError(
        'knowledge-base/space-unavailable',
        'One or more selected knowledge Spaces are no longer accessible',
        { spaceIds },
      )
    }
    return this.serialized(sessionId, async () => {
      const session = this.liveSession(sessionId)
      const current = this.projection.stateOf(session)
      if ((current?.revision ?? null) !== ifRevision) {
        throw new RemoteError(
          'knowledge-base/binding-conflict',
          'Knowledge selection changed elsewhere',
          { current: current ?? null },
        )
      }
      if (current !== null
        && current.spaceIds.length === spaceIds.length
        && current.spaceIds.every((id, index) => id === spaceIds[index])) {
        return current
      }
      const binding: KnowledgeBaseBinding = {
        spaceIds: [...spaceIds],
        revision: randomUUID(),
        updatedAt: Date.now(),
      }
      session.append('knowledge-base/binding-set', binding)
      await this.flushBinding(session)
      return binding
    })
  }
}
