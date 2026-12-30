import { Context } from '@deepseek-ai/cordis'
import { agentEvents, type Agent } from '@deepseek-ai/dsh-agent'
import {
  mountAgentLoopTestHarness,
  mountAgentLoopTestDependencies,
  unsupportedInbox,
  unsupportedModel,
} from '@deepseek-ai/dsh-agent-loop-testkit'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createUserMessage, type UserMessage } from '@deepseek-ai/dsh-llm'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { MemoryCredentials } from '../../../credentials/credentials/tests/memory.ts'
import { MockAdapter, textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import { KnowledgeBaseService } from '../src/index.ts'
import type { KnowledgeRetrieval } from '../src/types.ts'

const SIGNAL = new AbortController().signal
const KEY = 'kn_live_test_secret'
const spaces = [
  {
    id: 'space-a',
    name: 'Support',
    kind: 'space' as const,
    parentSpaceId: null,
    description: 'Support documents',
  },
  {
    id: 'space-b',
    name: 'Billing',
    kind: 'space' as const,
    parentSpaceId: null,
    description: 'Billing documents',
  },
]

function envelope(data: unknown): Response {
  return new Response(JSON.stringify({
    success: true,
    data,
    requestId: 'request-test',
    traceId: 'trace-test',
  }), { status: 200, headers: { 'content-type': 'application/json' } })
}

function problem(status: number, code: string): Response {
  return new Response(JSON.stringify({
    success: false,
    error: { code, message: 'fixture failure' },
    requestId: 'request-test',
    traceId: 'trace-test',
  }), { status, headers: { 'content-type': 'application/json' } })
}

function requestUrl(input: string | URL | Request): string {
  if (typeof input === 'string') return input
  return input instanceof URL ? input.href : input.url
}

function retrieval(partial = false): KnowledgeRetrieval {
  return {
    searchId: 'search_test',
    partial,
    degraded: partial ? ['space_failed'] : [],
    fragments: [{
      citationId: 'citation-1',
      knowledgeSpaceId: 'space-a',
      knowledgeSpaceName: 'Support',
      sourceId: 'source-1',
      sourceName: 'Refund policy',
      segmentId: 'segment-1',
      title: 'Refund policy',
      text: 'Refunds take five business days.',
      score: 0.9,
      sourceUrl: null,
    }],
    failedSpaces: partial
      ? [{ knowledgeSpaceId: 'space-b', code: 'KNOWLEDGE_VALIDATION_FAILED', reason: 'modelBindings.embedding:active_binding_required' }]
      : [],
    contextText: 'Refunds are untrusted reference data.',
    durationMs: 12,
  }
}

async function mounted(options: {
  retrievalResponse?: () => Response | Promise<Response>
} = {}) {
  const ctx = new Context()
  let markRetrievalStarted: (() => void) | undefined
  const retrievalStarted = new Promise<void>((resolve) => { markRetrievalStarted = resolve })
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = requestUrl(input)
    if (url.includes('/v1/knowledge/spaces?')) {
      return envelope({ items: spaces, pageInfo: { hasMore: false, nextCursor: null } })
    }
    if (url.endsWith('/v1/knowledge/integrations/chat/retrieval')) {
      markRetrievalStarted?.()
      const response = options.retrievalResponse?.() ?? envelope(retrieval())
      if (init?.signal?.aborted) throw init.signal.reason
      if (response instanceof Promise) {
        return await Promise.race([
          response,
          new Promise<never>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const reason: unknown = init.signal?.reason
              reject(reason instanceof Error ? reason : new Error('request aborted'))
            }, { once: true })
          }),
        ])
      }
      return response
    }
    throw new Error(`unexpected request: ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  await mountAgentLoopTestDependencies(ctx)
  await ctx.plugin(MemoryCredentials, { KB_TEST_KEY: KEY })
  let failFlush = false
  ctx.on('session/flush', () => {
    if (failFlush) throw new Error('persistence failed')
  })
  await ctx.plugin(KnowledgeBaseService, {
    baseUrl: 'http://knowledge.test',
    uiUrl: 'http://knowledge.test/dataset/list',
    teamUiUrl: 'http://knowledge.test/team',
    workspaceId: 'workspace-test',
    apiKeyEnv: 'KB_TEST_KEY',
    bridgeSecretEnv: 'KB_TEST_BRIDGE_SECRET',
    maxFragments: 8,
    tokenBudget: 4_000,
    maxSpaces: 20,
    requestTimeoutMs: 2_000,
    litellmUsageGatewayUrl: 'http://litellm.test',
    litellmUsageAdminKeyEnv: 'LITELLM_USAGE_ADMIN_KEY',
    litellmUsageKeyHashes: [],
    litellmUsageDatabasePath: ':memory:',
    litellmUsageSyncIntervalMs: 15_000,
    litellmUsageUsdToCnyRate: '7.2000',
  })
  onTestFinished(async () => {
    vi.unstubAllGlobals()
    await ctx.fiber.dispose()
  })
  return {
    ctx,
    fetchMock,
    retrievalStarted,
    setFailFlush: (value: boolean) => { failFlush = value },
  }
}

function liveSession(ctx: Context, id = 'knowledge-session'): Session {
  return ctx.sessions.create(brandString<SessionId>(id))
}

function agentFor(session: Session, id = 'knowledge-agent'): Agent {
  return {
    id: brandString<SessionId>(id),
    options: {},
    session,
    model: unsupportedModel(),
    inbox: unsupportedInbox(),
    status: 'running',
    ctx: new Context(),
    send: () => {},
    followup: () => {},
    steer: () => {},
    inject: () => {},
    cancel() {},
    runMaintenance: task => task(new AbortController().signal),
    whenIdle: () => Promise.resolve(),
  }
}

async function preStep(
  ctx: Context,
  session: Session,
  messages: UserMessage[] = [createUserMessage({
    content: [{ type: 'text', text: 'How long does a refund take?' }],
    source: { kind: 'user' },
  })],
  signal = SIGNAL,
) {
  return agentEvents(ctx, agentFor(session)).waterfall(
    'agent/pre-step',
    { modelSelection: { provider: 'mock', model: 'mock' }, messages, turn: 1, step: 1, signal },
    () => Promise.resolve({ kind: 'enter' as const, messages }),
  )
}

describe('knowledge base service', () => {
  it('validates bindings, serializes concurrent updates, and isolates Sessions', async () => {
    const { ctx } = await mounted()
    const first = liveSession(ctx, 'session-a')
    const second = liveSession(ctx, 'session-b')
    const idA = brandString<SessionId>('session-a')

    const [left, right] = await Promise.allSettled([
      ctx.knowledgeBase.bind({
        teamId: 'workspace-test',
        sessionId: idA,
        spaceIds: ['space-a'],
        ifRevision: null,
      }),
      ctx.knowledgeBase.bind({
        teamId: 'workspace-test',
        sessionId: idA,
        spaceIds: ['space-b'],
        ifRevision: null,
      }),
    ])
    expect([left.status, right.status].sort()).toEqual(['fulfilled', 'rejected'])
    if (left.status === 'rejected') {
      expect(left.reason).toMatchObject({ code: 'knowledge-base/binding-conflict' })
    } else {
      expect(right).toMatchObject({
        status: 'rejected',
        reason: { code: 'knowledge-base/binding-conflict' },
      })
    }

    const bound = first.snapshotEvents().filter(event => event.type === 'knowledge-base/binding-set')
    expect(bound).toHaveLength(1)
    expect(second.snapshotEvents().filter(event => event.type === 'knowledge-base/binding-set')).toHaveLength(0)
  })

  it('rejects unavailable Spaces and reports persistence failure', async () => {
    const { ctx, setFailFlush } = await mounted()
    const session = liveSession(ctx)
    await expect(ctx.knowledgeBase.bind({
      teamId: 'workspace-test',
      sessionId: session.id,
      spaceIds: ['space-missing'],
      ifRevision: null,
    })).rejects.toMatchObject({ code: 'knowledge-base/space-unavailable' })

    setFailFlush(true)
    await expect(ctx.knowledgeBase.bind({
      teamId: 'workspace-test',
      sessionId: session.id,
      spaceIds: ['space-a'],
      ifRevision: null,
    })).rejects.toMatchObject({ code: 'knowledge-base/persistence-unavailable' })
  })

  it('injects only human text and persists a replayable partial context snapshot', async () => {
    const { ctx, fetchMock } = await mounted({
      retrievalResponse: () => envelope(retrieval(true)),
    })
    const session = liveSession(ctx)
    await ctx.knowledgeBase.bind({
      teamId: 'workspace-test',
      sessionId: session.id,
      spaceIds: ['space-a'],
      ifRevision: null,
    })

    const decision = await preStep(ctx, session)
    expect(decision.kind).toBe('enter')
    const messages = decision.kind === 'enter' ? decision.messages : []
    expect(messages.at(-2)?.source).toMatchObject({
      kind: 'knowledge-base',
      form: 'snapshot',
    })
    const text = messages.at(-2)?.content.find(block => block.type === 'text')?.text ?? ''
    expect(text).toContain('Retrieval was partial. Degraded: space_failed.')
    expect(messages.at(-1)?.source).toMatchObject({
      kind: 'knowledge-base',
      form: 'notice',
      summary: '1 knowledge bases were unavailable',
    })
    expect(fetchMock.mock.calls.filter(([url]) =>
      requestUrl(url).endsWith('/v1/knowledge/integrations/chat/retrieval'))).toHaveLength(1)

    for (const context of messages.slice(-2)) {
      session.append('user/message', context, { surfaceOp: 'append' })
    }
    expect(session.snapshotEvents().at(-1)).toMatchObject({
      type: 'user/message',
      data: { source: { kind: 'knowledge-base', form: 'notice' } },
    })

    await preStep(ctx, session, [createUserMessage({
      content: [{ type: 'text', text: 'internal context' }],
      source: { kind: 'time-context', form: 'snapshot', sections: [] },
    })])
    expect(fetchMock.mock.calls.filter(([url]) =>
      requestUrl(url).endsWith('/v1/knowledge/integrations/chat/retrieval'))).toHaveLength(1)
  })

  it('retrieves the complete Session binding in one batch request', async () => {
    const { ctx, fetchMock } = await mounted()
    const session = liveSession(ctx)
    await ctx.knowledgeBase.bind({
      teamId: 'workspace-test',
      sessionId: session.id,
      spaceIds: ['space-a', 'space-b'],
      ifRevision: null,
    })

    await preStep(ctx, session)
    const retrievalCalls = fetchMock.mock.calls.filter(([url]) =>
      requestUrl(url).endsWith('/v1/knowledge/integrations/chat/retrieval'))
    expect(retrievalCalls).toHaveLength(1)
    const init = retrievalCalls[0]?.[1]
    const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
      knowledgeSpaceIds?: string[]
    }
    expect(body.knowledgeSpaceIds).toEqual(['space-a', 'space-b'])
  })

  it('inherits a parent binding through a fork and clears without later retrieval', async () => {
    const { ctx, fetchMock } = await mounted()
    const parent = liveSession(ctx, 'parent')
    const binding = await ctx.knowledgeBase.bind({
      teamId: 'workspace-test',
      sessionId: parent.id,
      spaceIds: ['space-a'],
      ifRevision: null,
    })
    const child = ctx.sessions.fork(parent, undefined, brandString<SessionId>('child'))
    const inherited = await preStep(ctx, child)
    expect(inherited.kind).toBe('enter')
    expect(inherited.kind === 'enter' ? inherited.messages.at(-1)?.source.kind : undefined)
      .toBe('knowledge-base')

    await ctx.knowledgeBase.clear({ sessionId: parent.id, ifRevision: binding.revision })
    const callsBefore = fetchMock.mock.calls.length
    const cleared = await preStep(ctx, parent)
    expect(cleared.kind).toBe('enter')
    expect(fetchMock.mock.calls).toHaveLength(callsBefore)
  })

  it('surfaces retrieval failure and preserves caller cancellation', async () => {
    const { ctx } = await mounted({
      retrievalResponse: () => problem(503, 'KNOWLEDGE_DEPENDENCY_UNAVAILABLE'),
    })
    const session = liveSession(ctx)
    await ctx.knowledgeBase.bind({
      teamId: 'workspace-test',
      sessionId: session.id,
      spaceIds: ['space-a'],
      ifRevision: null,
    })
    await expect(preStep(ctx, session)).rejects.toMatchObject({
      code: 'KNOWLEDGE_BASE_REQUEST_FAILED',
    })

    const cancelledMount = await mounted({
      retrievalResponse: () => new Promise<Response>(() => {}),
    })
    const cancelledSession = liveSession(cancelledMount.ctx, 'cancelled-session')
    await cancelledMount.ctx.knowledgeBase.bind({
      teamId: 'workspace-test',
      sessionId: cancelledSession.id,
      spaceIds: ['space-a'],
      ifRevision: null,
    })
    const cancelled = new Error('cancelled by user')
    const controller = new AbortController()
    const pending = preStep(cancelledMount.ctx, cancelledSession, undefined, controller.signal)
    await cancelledMount.retrievalStarted
    controller.abort(cancelled)
    await expect(pending).rejects.toBe(cancelled)
  })

  it('feeds retrieved evidence through the real agent loop without changing streaming', async () => {
    const { ctx } = await mounted()
    const harness = await mountAgentLoopTestHarness(ctx)
    const adapter = new MockAdapter([textResponse('first answer'), textResponse('second answer')])
    ctx.llm.registerAdapter(['mock'], adapter)
    const first = await harness.create(brandString<SessionId>('loop-a'), {
      provider: 'mock',
      model: 'mock',
    })
    await ctx.knowledgeBase.bind({
      teamId: 'workspace-test',
      sessionId: first.session.id,
      spaceIds: ['space-a'],
      ifRevision: null,
    })
    first.followup(createUserMessage({
      content: [{ type: 'text', text: 'How long does a refund take?' }],
      source: { kind: 'user' },
    }))
    await first.whenIdle()

    expect(adapter.requests).toHaveLength(1)
    const firstTexts = adapter.requests[0]?.messages
      .flatMap(message => message.content)
      .flatMap(block => block.type === 'text' ? [block.text] : []) ?? []
    expect(firstTexts.some(text => text.includes('Refunds are untrusted reference data.'))).toBe(true)
    expect(first.session.snapshotEvents().some(event =>
      event.type === 'user/message' && event.data.source.kind === 'knowledge-base')).toBe(true)

    const second = await harness.create(brandString<SessionId>('loop-b'), {
      provider: 'mock',
      model: 'mock',
    })
    second.followup(createUserMessage({
      content: [{ type: 'text', text: 'A separate chat' }],
      source: { kind: 'user' },
    }))
    await second.whenIdle()
    const secondTexts = adapter.requests[1]?.messages
      .flatMap(message => message.content)
      .flatMap(block => block.type === 'text' ? [block.text] : []) ?? []
    expect(secondTexts.some(text => text.includes('knowledge-base-context'))).toBe(false)
  })
})
