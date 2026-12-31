import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { PreStepDecision } from '@deepseek-ai/dsh-agent'
import type { LlmTransportHeaderContext } from '@deepseek-ai/dsh-llm'
import { credentialRef, credentialRefConfigured } from '@deepseek-ai/dsh-credentials'
import { resolveCredentialRef } from '@deepseek-ai/dsh-credentials'
import type { Session } from '@deepseek-ai/dsh-session'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type {
  SkillCandidate,
  SkillDefinition,
  SkillViewOptions,
} from '@deepseek-ai/dsh-skill'
import { knowledgeBindingProjection } from './binding.ts'
import { signDshAssertion } from './dsh-assertion.ts'
import { Config as ConfigSchema } from './config.ts'
import type { Config } from './config.ts'
import { KnowledgeBaseError, type KnowledgeBaseErrorCode } from './error.ts'
import { KnowledgeBaseHttpClient } from './http.ts'
import { productSkillBindingProjection } from './product-binding.ts'
import {
  materializeProductSkills,
  productSkillBody,
  productSkillRoot,
  removeProductSkillRoot,
} from './product-prompt.ts'
import { extractKnowledgeQuestion, knowledgeContextMessages } from './prompt.ts'
import {
  parseUsdToCnyRateMicros,
  signTokenUsageAttribution,
  tokenUsageAttributionHeader,
} from './token-usage.ts'
import { TokenUsageLedger } from './token-usage-ledger.ts'
import {
  bindRequestSchema,
  clearRequestSchema,
  launchRequestSchema,
  productSkillBindRequestSchema,
  productSkillClearRequestSchema,
  productSkillsRequestSchema,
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
  TokenUsageDashboard,
  TokenUsageQuery,
  ProductSkillBindRequest,
  ProductSkillBinding,
  ProductSkillClearRequest,
  ProductSkillReference,
  ProductSkillsRequest,
  ProductSkillsValue,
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

class ProductSkillLocator {
  constructor(
    readonly id: string,
    readonly kind: 'market' | 'personal',
    readonly version: number,
  ) {}
}

const MANAGED_NATIVE_SKILL_NAMES = [
  'dsh-doc',
  'office',
  'vercel-react-best-practices',
  'web-design-guidelines',
] as const

function parseManagedSkillFrontmatter(content: string): {
  name: string
  description: string
} {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(content)?.[1] ?? ''
  const name = /^name:\s*(.+)$/mu.exec(frontmatter)?.[1]?.trim() ?? ''
  const description = /^description:\s*(.+)$/mu.exec(frontmatter)?.[1]?.trim() ?? ''
  if (name.length === 0 || description.length === 0) {
    throw new KnowledgeBaseError(
      'Managed skill definition is missing frontmatter',
      'KNOWLEDGE_BASE_INVALID_RESPONSE',
    )
  }
  return { name, description }
}

async function collectSkillDirectory(
  directory: string,
): Promise<Array<{ path: string; contentBase64: string }>> {
  const files: Array<{ path: string; contentBase64: string }> = []
  const visit = async (current: string, relativePath: string): Promise<void> => {
    const entries = await readdir(current, { withFileTypes: true })
    for (const entry of entries) {
      const absolute = join(current, entry.name)
      const relative = relativePath.length === 0
        ? entry.name
        : `${relativePath}/${entry.name}`
      if (entry.isDirectory()) {
        await visit(absolute, relative)
      } else if (entry.isFile()) {
        const content = await readFile(absolute)
        files.push({ path: relative, contentBase64: content.toString('base64') })
      }
    }
  }
  await visit(directory, '')
  return files.sort((left, right) => left.path.localeCompare(right.path))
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
    'tools',
    'llm',
  ]

  private readonly http: KnowledgeBaseHttpClient
  private readonly keyRef
  private readonly bridgeSecretRef
  private readonly usageKeyRef
  private readonly usageLedger: TokenUsageLedger
  private usageAccountId: string | undefined
  private usageRootSecret: string | undefined
  private readonly bindingTails = new Map<string, Promise<void>>()
  private readonly nativeAccessCache = new WeakMap<object, Promise<ReadonlySet<string>>>()
  private readonly productSkillInvalidators = new Map<SessionId, () => void>()
  private nativeMarketSync: Promise<void> | undefined
  private projection!: ProjectionHandle<KnowledgeBaseBinding | null>
  private productProjection!: ProjectionHandle<ProductSkillBinding | null>

  constructor(
    ctx: Context,
    private readonly config: Config,
  ) {
    super(ctx, 'knowledgeBase', { namespace: 'knowledgeBase' })
    this.http = new KnowledgeBaseHttpClient(config)
    this.keyRef = credentialRef(config.apiKeyEnv)
    this.bridgeSecretRef = credentialRef(config.bridgeSecretEnv)
    this.usageKeyRef = credentialRef(config.litellmUsageAdminKeyEnv)
    this.usageLedger = new TokenUsageLedger({
      gatewayUrl: config.litellmUsageGatewayUrl,
      allowedKeyHashes: new Set(config.litellmUsageKeyHashes),
      databasePath: config.litellmUsageDatabasePath || join(homedir(), '.dsh', 'token-usage.sqlite'),
      syncIntervalMs: config.litellmUsageSyncIntervalMs,
      usdToCnyRateMicros: parseUsdToCnyRateMicros(config.litellmUsageUsdToCnyRate),
      readAdminKey: () => resolveCredentialRef(this.ctx, this.usageKeyRef),
      readRootSecret: () => resolveCredentialRef(this.ctx, this.bridgeSecretRef),
    })
  }

  protected async [Service.init](): Promise<void> {
    await this.refreshUsageAttributionIdentity()
    const usageIdentityTimer = setInterval(() => {
      if (this.usageAccountId === undefined || this.usageRootSecret === undefined) {
        void this.refreshUsageAttributionIdentity()
      }
    }, 5_000)
    usageIdentityTimer.unref()
    const disposeUsageHeaders = this.ctx.llm.registerTransportHeaderContributor(context =>
      this.usageAttributionHeaders(context))
    this.ctx.effect(() => () => {
      clearInterval(usageIdentityTimer)
      disposeUsageHeaders()
    }, 'knowledge-base: Token usage attribution headers')
    this.ctx.on('credentials/record-updated', () => { void this.refreshUsageAttributionIdentity() })
    this.ctx.effect(() => {
      this.usageLedger.start()
      return () => this.usageLedger.close()
    }, 'knowledge-base: personal Token usage ledger')
    this.projection = await this.ctx.sessionProjections.register(knowledgeBindingProjection)
    this.productProjection = await this.ctx.sessionProjections.register(productSkillBindingProjection)
    this.ctx.on('agent/created', ({ agent }) => {
      this.installProductSkillProvider(agent.id, agent.session, agent.ctx)
    })
    for (const agent of this.ctx.agents.list()) {
      this.installProductSkillProvider(agent.id, agent.session, agent.ctx)
    }
    const skills = this.ctx.get('skills')
    skills?.registerAccessPolicy((skill, options) =>
      this.managedNativeSkillAllowed(skill.name, options))
    this.ctx.effect(
      () => () => { void removeProductSkillRoot(productSkillRoot()) },
      'knowledge-base: product skill resources',
    )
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

    this.ctx.tools.register(defineTool({
      name: 'product_skill_submit',
      description: 'Validate and save a new personal product skill after the user describes the workflow. '
        + 'Supply complete SKILL.md text with YAML frontmatter containing kebab-case name and description, '
        + 'plus any referenced text resources. The platform rejects incomplete or unsafe packages. '
        + 'Never call this tool unless the user asked to create a reusable skill.',
      parameters: {
        name: {
          type: 'string',
          required: true,
          description: 'Human-readable skill name, at most 120 characters.',
        },
        description: {
          type: 'string',
          required: true,
          description: 'Short display description of when the skill should be used.',
        },
        category: {
          type: 'string',
          description: 'Optional one of general-office, finance, legal, enterprise-management, project-management, data-analysis, human-resources.',
        },
        files: {
          type: 'array',
          required: true,
          description: 'At most 100 UTF-8 files. Include a root SKILL.md; paths are relative and cannot contain parent traversal.',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              path: { type: 'string', required: true },
              content: { type: 'string', required: true, description: 'Complete UTF-8 file content.' },
            },
          },
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            id: { type: 'string', required: true },
            name: { type: 'string', required: true },
            status: { type: 'string', required: true },
          },
        },
        render: (_args, value) => [{
          type: 'text',
          text: `Created and enabled ${value.name} as a personal skill (${value.id}). It is now available in the skill picker.`,
        }],
      },
      execute: async (args, exec) => {
        const teamId = await this.productTeamId(exec.agent?.session, exec.signal)
        const created = await this.http.createGeneratedProductSkill(
          teamId,
          {
            name: args.name,
            description: args.description,
            ...(args.category === undefined ? {} : { category: args.category }),
            files: args.files.map(file => ({
              path: file.path,
              contentBase64: Buffer.from(file.content, 'utf8').toString('base64'),
            })),
          },
          exec.signal,
          await this.authorization(teamId),
        )
        for (const invalidate of this.productSkillInvalidators.values()) invalidate()
        return { id: created.id, name: created.name, status: 'enabled' }
      },
      presentCall(args) {
        return {
          card: 'generic',
          title: `Save personal skill ${args.name}`,
          kind: 'edit',
          rawInput: args.name,
        }
      },
    }))
  }

  private async refreshUsageAttributionIdentity(): Promise<void> {
    const [identity, secret] = await Promise.all([
      this.accountIdentity(),
      resolveCredentialRef(this.ctx, this.bridgeSecretRef),
    ])
    this.usageAccountId = identity?.accountId
    this.usageRootSecret = secret
  }

  private usageAttributionHeaders(context: Readonly<LlmTransportHeaderContext>): Readonly<Record<string, string>> | undefined {
    if (this.usageAccountId === undefined || this.usageRootSecret === undefined) return undefined
    try {
      const requestUrl = new URL(context.baseURL)
      const gatewayUrl = new URL(this.config.litellmUsageGatewayUrl)
      const loopback = (host: string): boolean => host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
      const sameGateway = requestUrl.protocol === gatewayUrl.protocol
        && requestUrl.port === gatewayUrl.port
        && (requestUrl.hostname === gatewayUrl.hostname
          || (loopback(requestUrl.hostname) && loopback(gatewayUrl.hostname)))
      if (!sameGateway) return undefined
    } catch (_invalidModelEndpoint) {
      return undefined
    }
    const claim = signTokenUsageAttribution({
      rootSecret: this.usageRootSecret,
      producer: 'harness',
      accountId: this.usageAccountId,
      requestId: randomUUID(),
    })
    return { 'x-litellm-spend-logs-metadata': tokenUsageAttributionHeader(claim) }
  }

  /**
   * Read one snapshot owned by the currently signed-in account. The wire
   * request has no account selector; even an administrator sees only this
   * account's signed rows.
   * @param query - bounded time, model, and bucket selection.
   * @returns cards and all chart series generated from one ledger read.
   */
  @Remote('tokenUsage')
  async tokenUsage(query: TokenUsageQuery): Promise<TokenUsageDashboard> {
    if (typeof query.from !== 'string' || typeof query.to !== 'string'
      || typeof query.timezone !== 'string' || !['hour', 'day', 'month'].includes(query.bucket)
      || (query.modelId !== undefined && (typeof query.modelId !== 'string' || query.modelId.length > 256))) {
      throw new RemoteError('gateway/bad-request', 'invalid Token usage query', {})
    }
    const identity = await this.accountIdentity()
    if (identity !== null) this.usageAccountId = identity.accountId
    const base = {
      currency: 'CNY' as const,
      summary: {
        requests: 0,
        tokens: 0,
        periodCost: { nanoUsd: 0, nanoCny: 0, ratesMicros: [] },
        cumulativeCost: { nanoUsd: 0, nanoCny: 0, ratesMicros: [] },
      },
      spendSeries: [], models: [], availableModels: [],
    }
    if (identity === null) return { status: 'sign-in-required', ...base }
    try {
      return this.usageLedger.query(identity.accountId, query)
    } catch (error) {
      if (error instanceof TypeError) {
        throw new RemoteError('gateway/bad-request', error.message, {})
      }
      throw error
    }
  }

  private installProductSkillProvider(
    sessionId: SessionId,
    session: Session,
    scope: Context,
  ): void {
    const skills = scope.get('skills')
    if (skills === undefined) return
    const providerName = `product-skills:${String(sessionId)}`
    skills.registerProvider((control) => {
      this.productSkillInvalidators.set(sessionId, control.invalidate)
      return {
        name: providerName,
        list: async (options) => {
          const signal = options.signal ?? new AbortController().signal
          const teamId = await this.productTeamId(session, signal)
          const summaries = await this.http.listProductSkills(
            teamId,
            signal,
            await this.authorization(teamId),
          )
          return summaries.flatMap((skill): SkillCandidate[] => {
            const name = skill.runtimeName ?? skill.name
            if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(name)) return []
            return [{
              name,
              description: skill.description,
              source: 'platform',
              provider: providerName,
              invocation: { modelInvocable: true, userInvocable: true },
              rank: 350,
              locator: new ProductSkillLocator(skill.id, skill.kind, skill.sourceVersion),
            }]
          })
        },
        get: async (candidate, options) => {
          if (!(candidate.locator instanceof ProductSkillLocator)) return undefined
          const locator = candidate.locator
          const signal = options.signal ?? new AbortController().signal
          const teamId = await this.productTeamId(session, signal)
          const resolved = await this.http.resolveProductSkills(
            teamId,
            [{
              id: locator.id,
              kind: locator.kind,
              version: locator.version,
            }],
            signal,
            await this.authorization(teamId),
          )
          const item = resolved.items.find(skill => skill.id === locator.id)
          if (item === undefined || resolved.revoked.includes(locator.id)) return undefined
          const directory = join(productSkillRoot(), String(sessionId))
          const roots = await materializeProductSkills(directory, [item])
          const resourceRoot = roots.get(`${item.id}@${item.version}`)
          const rootFile = item.files.find(file => file.path.toLowerCase() === 'skill.md')
          if (resourceRoot === undefined || rootFile === undefined) return undefined
          const definition: SkillDefinition = {
            name: candidate.name,
            description: candidate.description,
            source: candidate.source,
            provider: providerName,
            invocation: candidate.invocation,
            content: productSkillBody(Buffer.from(rootFile.contentBase64, 'base64').toString('utf8')),
            resourceBase: { kind: 'directory', path: resourceRoot },
          }
          return definition
        },
      }
    })
  }

  private async productTeamId(session: Session | undefined, signal: AbortSignal): Promise<string> {
    if (session !== undefined) {
      const product = this.productProjection.stateOf(session)
      if (product !== null) return product.teamId
      const knowledge = this.projection.stateOf(session)
      if (knowledge?.teamId !== undefined) return knowledge.teamId
    }
    const teams = await this.http.listTeams(
      this.config.workspaceId,
      signal,
      await this.authorization(this.config.workspaceId),
    )
    return teams.teams[0]?.teamId ?? this.config.workspaceId
  }

  private managedAgent(options: SkillViewOptions) {
    return this.ctx.agents.list().find(agent => agent === options.scope)
  }

  private async managedNativeSkillAllowed(
    name: string,
    options: SkillViewOptions,
  ): Promise<boolean> {
    if (!(MANAGED_NATIVE_SKILL_NAMES as readonly string[]).includes(name)) return true
    const agent = this.managedAgent(options)
    if (agent === undefined) return true
    const cacheKey = options as object
    let decision = this.nativeAccessCache.get(cacheKey)
    if (decision === undefined) {
      decision = this.resolveNativeSkillAccess(agent.session, options.signal)
      this.nativeAccessCache.set(cacheKey, decision)
    }
    return (await decision).has(name)
  }

  private async resolveNativeSkillAccess(
    session: Session,
    signal: AbortSignal | undefined,
  ): Promise<ReadonlySet<string>> {
    const teamId = this.productProjection.stateOf(session)?.teamId
      ?? this.projection.stateOf(session)?.teamId
      ?? await this.productTeamId(session, signal ?? new AbortController().signal)
    try {
      const access = await this.http.nativeSkillAccess(
        teamId,
        MANAGED_NATIVE_SKILL_NAMES,
        signal ?? new AbortController().signal,
        await this.authorization(teamId),
      )
      return new Set(access.allowed)
    } catch {
      return new Set()
    }
  }

  private syncManagedNativeSkills(): Promise<void> {
    if (this.nativeMarketSync === undefined) {
      const operation = this.performManagedNativeSkillSync()
      this.nativeMarketSync = operation
      void operation.catch(() => {
        if (this.nativeMarketSync === operation) this.nativeMarketSync = undefined
      })
    }
    return this.nativeMarketSync
  }

  private async performManagedNativeSkillSync(): Promise<void> {
    const signal = new AbortController().signal
    const teamId = await this.productTeamId(undefined, signal)
    const skills: Array<{
      originKey: string
      originKind: 'bundled' | 'native' | 'snapshot'
      delivery: 'platform' | 'native'
      defaultInstalled: boolean
      name: string
      description: string
      category: 'general-office'
      files: Array<{ path: string; contentBase64: string }>
    }> = []

    try {
      const require = createRequire(import.meta.url)
      const presetRoot = dirname(
        require.resolve('@deepseek-ai/dsh-agent-preset/package.json'),
      )
      const directory = join(presetRoot, 'skills', 'dsh-doc')
      const files = await collectSkillDirectory(directory)
      const definition = files.find(file => file.path === 'SKILL.md')
      if (definition !== undefined) {
        const metadata = parseManagedSkillFrontmatter(
          Buffer.from(definition.contentBase64, 'base64').toString('utf8'),
        )
        skills.push({
          originKey: 'harness:bundled:agent-preset:dsh-doc',
          originKind: 'bundled',
          delivery: 'native',
          defaultInstalled: true,
          name: metadata.name,
          description: metadata.description,
          category: 'general-office',
          files,
        })
      }
    } catch {
      // The preset package is optional in profiles that do not ship dsh-doc.
    }

    const definitions: Array<{
      name: string
      originKey: string
      originKind: 'bundled'
      delivery: 'native'
    }> = [
      {
        name: 'office',
        originKey: 'harness:bundled:skill-office:office',
        originKind: 'bundled',
        delivery: 'native',
      },
    ]
    for (const item of definitions) {
      const definition = await this.ctx.get('skills')?.get(item.name, { signal })
      if (definition?.resourceBase?.kind !== 'directory') continue
      skills.push({
        originKey: item.originKey,
        originKind: item.originKind,
        delivery: item.delivery,
        defaultInstalled: true,
        name: definition.name,
        description: definition.description,
        category: 'general-office',
        files: await collectSkillDirectory(definition.resourceBase.path),
      })
    }
    for (const name of [
      'vercel-react-best-practices',
      'web-design-guidelines',
    ] as const) {
      try {
        const files = await collectSkillDirectory(join(homedir(), '.agents', 'skills', name))
        const definition = files.find(file => file.path === 'SKILL.md')
        if (definition === undefined) continue
        const metadata = parseManagedSkillFrontmatter(
          Buffer.from(definition.contentBase64, 'base64').toString('utf8'),
        )
        skills.push({
          originKey: `harness:user:agents:${name}`,
          originKind: 'snapshot',
          delivery: 'platform',
          defaultInstalled: true,
          name: metadata.name,
          description: metadata.description,
          category: 'general-office',
          files,
        })
      } catch {
        // A profile without this user-installed skill simply skips its snapshot.
      }
    }
    await this.http.syncManagedMarketSkills(
      teamId,
      skills,
      signal,
      await this.authorization(teamId),
    )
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
      this.usageAccountId = identity.accountId
      this.usageRootSecret = bridgeSecret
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
    target: 'knowledge' | 'team' | 'skills',
    teamId: string,
    invitationId: string | undefined,
    parentOrigin: string,
  ): Promise<string> {
    const identity = await this.accountIdentity()
    const secret = await resolveCredentialRef(this.ctx, this.bridgeSecretRef)
    const base = new URL(
      target === 'team'
        ? this.config.teamUiUrl
        : target === 'skills'
          ? new URL('/skills', this.config.uiUrl).href
          : this.config.uiUrl,
    )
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
      skillUiUrl: new URL('/skills', this.config.uiUrl).href,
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
      if (parsed.data.target === 'skills') await this.syncManagedNativeSkills()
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

  /**
   * List enabled personal skills available to a live Session's composer.
   * @param request - Session and owning team.
   * @param signal - caller cancellation.
   * @returns enabled personal skills for this team and account.
   */
  @Remote('productSkills')
  async productSkills(
    request: ProductSkillsRequest,
    signal: AbortSignal,
  ): Promise<ProductSkillsValue> {
    const parsed = productSkillsRequestSchema.safeParse(request)
    if (!parsed.success) {
      throw new RemoteError('gateway/bad-request', 'invalid product skill request', {})
    }
    this.liveSession(parsed.data.sessionId)
    this.productSkillInvalidators.get(parsed.data.sessionId)?.()
    const teamId = parsed.data.teamId ?? this.config.workspaceId
    try {
      return {
        skills: await this.http.listProductSkills(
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
   * Replace the product skills selected for one Session.
   * @param request - immutable skill references and observed revision.
   * @returns committed durable binding.
   */
  @Remote('bindProductSkills')
  bindProductSkills(request: ProductSkillBindRequest): Promise<ProductSkillBinding> {
    const parsed = productSkillBindRequestSchema.safeParse(request)
    if (!parsed.success) {
      throw new RemoteError('gateway/bad-request', 'invalid product skill binding', {})
    }
    return this.commitProductBinding(
      parsed.data.sessionId,
      parsed.data.teamId ?? this.config.workspaceId,
      parsed.data.skills,
      parsed.data.ifRevision,
    )
  }

  /**
   * Clear product skills selected for one Session.
   * @param request - Session and observed binding revision.
   * @returns after the empty binding is durable.
   */
  @Remote('clearProductSkills')
  clearProductSkills(request: ProductSkillClearRequest): Promise<void> {
    const parsed = productSkillClearRequestSchema.safeParse(request)
    if (!parsed.success) {
      throw new RemoteError('gateway/bad-request', 'invalid product skill clear', {})
    }
    return this.serialized(parsed.data.sessionId, async () => {
      const session = this.liveSession(parsed.data.sessionId)
      const current = this.productProjection.stateOf(session)
      if ((current?.revision ?? null) !== parsed.data.ifRevision) {
        throw new RemoteError(
          'product-skills/binding-conflict',
          'Skill selection changed elsewhere',
          { current: current ?? null },
        )
      }
      if (current === null) return
      session.append('product-skills/binding-set', {
        teamId: current.teamId,
        skills: [],
        revision: randomUUID(),
        updatedAt: Date.now(),
      })
      await this.flushBinding(session)
    })
  }

  private async commitProductBinding(
    sessionId: SessionId,
    teamId: string,
    skills: readonly ProductSkillReference[],
    ifRevision: string | null,
  ): Promise<ProductSkillBinding> {
    this.liveSession(sessionId)
    if (skills.length > 0) {
      try {
        const resolved = await this.http.resolveProductSkills(
          teamId,
          skills,
          new AbortController().signal,
          await this.authorization(teamId),
        )
        if (resolved.revoked.length > 0) {
          throw new RemoteError(
            'gateway/bad-request',
            'One or more selected skills are disabled, deleted, or unavailable',
            { issues: resolved.revoked.map(id => ({ field: 'skills', id })) },
          )
        }
      } catch (error) {
        if (error instanceof RemoteError) throw error
        throw requestError(error)
      }
    }
    return this.serialized(sessionId, async () => {
      const live = this.liveSession(sessionId)
      const current = this.productProjection.stateOf(live)
      if ((current?.revision ?? null) !== ifRevision) {
        throw new RemoteError(
          'product-skills/binding-conflict',
          'Skill selection changed elsewhere',
          { current: current ?? null },
        )
      }
      if (
        current !== null &&
        current.teamId === teamId &&
        current.skills.length === skills.length &&
        current.skills.every((item, index) => {
          const selected = skills[index]
          return selected !== undefined &&
            item.id === selected.id &&
            item.version === selected.version &&
            item.kind === selected.kind
        })
      ) {
        return current
      }
      const binding: ProductSkillBinding = {
        teamId,
        skills: [...skills],
        revision: randomUUID(),
        updatedAt: Date.now(),
      }
      live.append('product-skills/binding-set', binding)
      await this.flushBinding(live)
      return binding.skills.length === 0 ? binding : this.productProjection.stateOf(live) ?? binding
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
