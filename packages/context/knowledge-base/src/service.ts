import { randomUUID } from 'node:crypto'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { PreStepDecision } from '@deepseek-ai/dsh-agent'
import { credentialRef, credentialRefConfigured } from '@deepseek-ai/dsh-credentials'
import { resolveCredentialRef } from '@deepseek-ai/dsh-credentials'
import type { Session } from '@deepseek-ai/dsh-session'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { knowledgeBindingProjection } from './binding.ts'
import { signDshAssertion } from './dsh-assertion.ts'
import { Config as ConfigSchema } from './config.ts'
import type { Config } from './config.ts'
import { KnowledgeBaseError, type KnowledgeBaseErrorCode } from './error.ts'
import { KnowledgeBaseHttpClient } from './http.ts'
import { extractKnowledgeQuestion, knowledgeContextMessages } from './prompt.ts'
import {
  bindRequestSchema,
  clearRequestSchema,
  launchRequestSchema,
  spacesRequestSchema,
} from './schema.ts'
import type {
  KnowledgeBaseBinding,
  KnowledgeBindRequest,
  KnowledgeClearRequest,
  KnowledgeInfoValue,
  KnowledgeLaunchRequest,
  KnowledgeLaunchValue,
  KnowledgeSpacesRequest,
  KnowledgeSpacesValue,
  KnowledgeTeamsValue,
} from './types.ts'

interface AccountService {
  getProfile(client: {
    readonly version: string
    readonly locale: string
    readonly timezoneOffsetSeconds: number
  }): Promise<
    | {
      readonly status: 'ready'
      readonly value: {
        readonly id: string | null
        readonly name: string | null
        readonly avatarUrl?: string | null
      }
    }
    | { readonly status: 'failed' }
    | null
  >
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    knowledgeBase: KnowledgeBaseService
  }
}

function requestError(error: unknown): RemoteError {
  if (error instanceof KnowledgeBaseError) {
    const upstreamStage = error.details.upstreamDetails?.stage
    const unavailable =
      error.code === 'KNOWLEDGE_BASE_DEPENDENCY_UNAVAILABLE' ||
      (error.code === 'KNOWLEDGE_BASE_REQUEST_FAILED' &&
        (error.details.httpStatus === undefined ||
          error.details.httpStatus >= 500 ||
          upstreamStage === 'bootstrap'))
    if (unavailable) {
      return new RemoteError(
        'knowledge-base/dependency-unavailable',
        error.message,
        {
          ...(error.details.upstreamCode === undefined
            ? {}
            : { upstreamCode: error.details.upstreamCode }),
          ...(error.details.httpStatus === undefined
            ? {}
            : { httpStatus: error.details.httpStatus }),
          ...(error.details.requestId === undefined
            ? {}
            : { requestId: error.details.requestId }),
        },
      )
    }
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
  private readonly bridgeSecretRef
  private readonly bindingTails = new Map<string, Promise<void>>()
  private projection!: ProjectionHandle<KnowledgeBaseBinding | null>

  constructor(
    ctx: Context,
    private readonly config: Config,
  ) {
    super(ctx, 'knowledgeBase', { namespace: 'knowledgeBase' })
    this.http = new KnowledgeBaseHttpClient(config)
    this.keyRef = credentialRef(config.apiKeyEnv)
    this.bridgeSecretRef = credentialRef(config.bridgeSecretEnv)
  }

  protected async [Service.init](): Promise<void> {
    this.projection = await this.ctx.sessionProjections.register(knowledgeBindingProjection)
    this.ctx.on('agent/pre-step', async ({ agent, turn, step, signal }, next): Promise<PreStepDecision> => {
      const decision = await next()
      if (decision.kind === 'reject' || signal.aborted) return decision
      const binding = this.projection.stateOf(agent.session)
      if (binding === null || binding.spaceIds.length === 0) return decision
      if (binding.teamId === undefined) {
        throw new KnowledgeBaseError(
          'The knowledge selection predates team-scoped permissions; reselect a knowledge base',
          'KNOWLEDGE_BASE_TEAM_REQUIRED',
        )
      }
      const query = extractKnowledgeQuestion(decision.messages)
      if (query.length === 0) return decision
      let retrieval
      try {
        const auth = await this.authorization(binding.teamId)
        retrieval = await this.http.retrieve(
          query,
          binding.spaceIds,
          `knowledge-base-${String(agent.id)}-${turn}-${step}`,
          binding.teamId,
          signal,
          auth,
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

  private async accountIdentity(): Promise<{
    accountId: string
    name: string
    avatarUrl?: string | null
  } | null> {
    const account = this.ctx.get('deepseekAccount') as AccountService | undefined
    if (account === undefined) return null
    const profile = await account.getProfile({
      version: '0.2.3',
      locale: 'en',
      timezoneOffsetSeconds: 0,
    })
    if (profile?.status !== 'ready' || profile.value.id === null) return null
    return {
      accountId: profile.value.id,
      name: profile.value.name?.trim() || 'DSH 用户',
      avatarUrl: profile.value.avatarUrl ?? null,
    }
  }

  private async authorization(teamId: string): Promise<{
    authorization: string
    workspaceId: string
  }> {
    const bridgeSecret = await resolveCredentialRef(this.ctx, this.bridgeSecretRef)
    const identity = await this.accountIdentity()
    if (bridgeSecret !== undefined) {
      if (identity === null) {
        throw new KnowledgeBaseError(
          'Sign in with a DeepSeek account before using team permissions',
          'KNOWLEDGE_BASE_ACCOUNT_REQUIRED',
        )
      }
      return {
        authorization: `Bearer ${signDshAssertion({
          accountId: identity.accountId,
          name: identity.name,
          avatarUrl: identity.avatarUrl ?? null,
          teamId,
        }, bridgeSecret)}`,
        workspaceId: teamId,
      }
    }
    const key = await resolveCredentialRef(this.ctx, this.keyRef)
    if (key === undefined) {
      throw new KnowledgeBaseError(
        `Knowledge integration credential ${this.config.apiKeyEnv} is not configured`,
        'KNOWLEDGE_BASE_NOT_CONFIGURED',
      )
    }
    return {
      authorization: `Bearer ${key}`,
      workspaceId: teamId,
    }
  }

  private async launchUrl(
    target: 'knowledge' | 'team',
    teamId: string,
    invitationId: string | undefined,
    parentOrigin: string,
  ): Promise<string> {
    const identity = await this.accountIdentity()
    const secret = await resolveCredentialRef(this.ctx, this.bridgeSecretRef)
    const base = new URL(target === 'team' ? this.config.teamUiUrl : this.config.uiUrl)
    if (secret === undefined) {
      const key = await resolveCredentialRef(this.ctx, this.keyRef)
      if (key === undefined) {
        throw new KnowledgeBaseError(
          `Knowledge credential ${this.config.apiKeyEnv} is not configured`,
          'KNOWLEDGE_BASE_NOT_CONFIGURED',
        )
      }
      if (target === 'team') base.searchParams.set('teamId', teamId)
      return base.href
    }
    if (identity === null) {
      throw new KnowledgeBaseError(
        'Sign in with a DeepSeek account before opening this workspace',
        'KNOWLEDGE_BASE_ACCOUNT_REQUIRED',
      )
    }
    const url = new URL('/api/auth/dsh/launch', base)
    url.searchParams.set('target', target)
    url.searchParams.set('ticket', signDshAssertion({
      accountId: identity.accountId,
      name: identity.name,
      avatarUrl: identity.avatarUrl ?? null,
      teamId,
      target,
      ...(invitationId === undefined ? {} : { invitationId }),
      parentOrigin,
    }, secret))
    return url.href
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
      configured:
        (await credentialRefConfigured(this.ctx, this.bridgeSecretRef)) ||
        (await credentialRefConfigured(this.ctx, this.keyRef)),
      uiUrl: this.config.uiUrl,
      teamUiUrl: this.config.teamUiUrl,
      maxSpaces: this.config.maxSpaces,
    }
  }

  /**
   * Create a one-use browser URL for the knowledge or team workspace.
   * @param request - target and owning team.
   * @returns launch URL containing a short-lived signed ticket.
   */
  @Remote('open')
  async open(request: KnowledgeLaunchRequest): Promise<KnowledgeLaunchValue> {
    const parsed = launchRequestSchema.safeParse(request)
    if (!parsed.success) {
      throw new RemoteError('gateway/bad-request', 'invalid knowledge launch request', {})
    }
    try {
      return {
        url: await this.launchUrl(
          parsed.data.target,
          parsed.data.teamId,
          parsed.data.invitationId,
          parsed.data.parentOrigin,
        ),
      }
    } catch (error) {
      throw requestError(error)
    }
  }

  /**
   * List the current DSH account's teams and pending invitations.
   * @param signal - caller cancellation.
   * @returns team memberships and invitations.
   */
  @Remote('teams')
  async teams(signal: AbortSignal): Promise<KnowledgeTeamsValue> {
    try {
      return await this.http.listTeams(
        this.config.workspaceId,
        signal,
        await this.authorization(this.config.workspaceId),
      )
    } catch (error) {
      throw requestError(error)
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
    const teamId = parsed.data.teamId ?? this.config.workspaceId
    try {
      return {
        spaces: await this.http.listSpaces(
          teamId,
          signal,
          await this.authorization(teamId),
        ),
      }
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
    return this.commitBinding(
      parsed.data.sessionId,
      parsed.data.teamId ?? this.config.workspaceId,
      parsed.data.spaceIds,
      parsed.data.ifRevision,
    )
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
    teamId: string,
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
      spaces = await this.http.listSpaces(
        teamId,
        new AbortController().signal,
        await this.authorization(teamId),
      )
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
        teamId,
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
