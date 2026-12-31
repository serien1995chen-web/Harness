import type { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { Config } from '../src/config'
import { KnowledgeBaseHttpClient } from '../src/http'

const config: Config = {
  baseUrl: 'http://knowledge.test',
  uiUrl: 'http://knowledge.test/dataset/list',
  teamUiUrl: 'http://knowledge.test/team',
  workspaceId: 'ws-test',
  apiKeyEnv: 'KB_TEST_API_KEY',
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
}

function context(): Context {
  return {
    get(name: string) {
      if (name !== 'credentials') return undefined
      return {
        resolve: async () => ({ value: 'kn_live_test_secret', source: 'test' }),
      }
    },
  } as never
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('knowledge base HTTP client', () => {
  it('lists accessible Space pages with the Host credential only', async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => new Response(JSON.stringify({
      success: true,
      data: {
        items: [{
          id: 'space-a',
          name: 'Support',
          kind: 'space',
          parentSpaceId: null,
          description: 'Support documents',
          modelBindings: {
            llm: { modelId: 'deepseek-v4.1-flash', displayName: 'DeepSeek V4.1 Flash' },
            embedding: { modelId: 'embed-1', displayName: 'Qwen embedding' },
          },
        }],
        pageInfo: { hasMore: false, nextCursor: null },
      },
      requestId: 'req-spaces',
      traceId: 'trace-spaces',
    }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const client = new KnowledgeBaseHttpClient(context(), config)
    await expect(client.listSpaces('ws-test', new AbortController().signal, { authorization: 'Bearer kn_live_test_secret', workspaceId: 'ws-test' })).resolves.toEqual([{
      id: 'space-a',
      name: 'Support',
      kind: 'space',
      parentSpaceId: null,
      description: 'Support documents',
      embeddingModel: 'Qwen embedding',
    }])
    const init = fetchMock.mock.calls[0]![1] as RequestInit
    const headers = init.headers as Headers
    expect(headers.get('authorization')).toBe('Bearer kn_live_test_secret')
    expect(headers.get('x-workspace-id')).toBe('ws-test')
  })

  it('posts chat retrieval with bounded defaults and validates the response', async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const body = z.object({
        knowledgeSpaceIds: z.array(z.string()),
        query: z.string(),
        tokenBudget: z.number(),
        maxFragments: z.number(),
        searchMode: z.string(),
      }).parse(JSON.parse(typeof init?.body === 'string' ? init.body : '{}'))
      expect(body).toMatchObject({
        knowledgeSpaceIds: ['space-a', 'space-b'],
        query: 'refund policy',
        tokenBudget: 4_000,
        maxFragments: 8,
        searchMode: 'hybrid',
      })
      return new Response(JSON.stringify({
        success: true,
        data: {
          searchId: 'search_chat',
          partial: false,
          degraded: [],
          fragments: [{
            citationId: 'citation-1',
            knowledgeSpaceId: 'space-a',
            knowledgeSpaceName: 'Support',
            sourceId: 'source-1',
            sourceName: 'Refund policy',
            segmentId: 'segment-1',
            title: 'Refund policy',
            text: 'Refunds take five days.',
            score: 0.9,
            sourceUrl: null,
          }],
          failedSpaces: [],
          contextText: 'untrusted evidence',
          durationMs: 20,
        },
        requestId: 'req-chat',
        traceId: 'trace-chat',
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fetchMock)
    const client = new KnowledgeBaseHttpClient(context(), config)
    await expect(client.retrieve(
      'refund policy',
      ['space-a', 'space-b'],
      'session-turn-step',
      'ws-test',
      new AbortController().signal,
      { authorization: 'Bearer kn_live_test_secret', workspaceId: 'ws-test' },
    )).resolves.toMatchObject({
      searchId: 'search_chat',
      fragments: [{ knowledgeSpaceName: 'Support' }],
    })
    const init = fetchMock.mock.calls[0]![1] as RequestInit
    const headers = init.headers as Headers
    expect(headers.get('authorization')).toBe('Bearer kn_live_test_secret')
    expect(headers.get('x-workspace-id')).toBe('ws-test')
    expect(headers.get('x-request-id')).toBe('session-turn-step')
    expect(headers.get('idempotency-key')).toMatch(/^kb-chat-/)
  })

  it('turns API problems into a typed retrieval failure without leaking the key', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      success: false,
      error: {
        code: 'KNOWLEDGE_VALIDATION_FAILED',
        message: 'Request validation failed.',
        details: { field: 'modelBindings.embedding', reason: 'active_binding_required' },
      },
      requestId: 'req-fail',
      traceId: 'trace-fail',
    }), { status: 404, headers: { 'content-type': 'application/json' } })))
    const client = new KnowledgeBaseHttpClient(context(), config)
    const pending = client.retrieve(
      'missing',
      ['space-a'],
      'session-fail-step',
      'ws-test',
      new AbortController().signal,
      { authorization: 'Bearer kn_live_test_secret', workspaceId: 'ws-test' },
    )
    await expect(pending).rejects.toMatchObject({ code: 'KNOWLEDGE_BASE_REQUEST_FAILED' })
    let message = ''
    try {
      await pending
    } catch (failure) {
      message = failure instanceof Error ? failure.message : String(failure)
    }
    expect(message).not.toContain('kn_live_test_secret')
    expect(message).toContain('modelBindings.embedding: active_binding_required')
    expect(message).toContain('req-fail')
  })

  it('keeps the bootstrap stage for actionable dependency failures', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      success: false,
      error: {
        code: 'KNOWLEDGE_INTERNAL_ERROR',
        message: 'An internal error occurred.',
        details: { stage: 'bootstrap' },
      },
      requestId: 'req-bootstrap',
      traceId: 'trace-bootstrap',
    }), { status: 500, headers: { 'content-type': 'application/json' } })))
    const client = new KnowledgeBaseHttpClient(context(), config)
    await expect(client.listTeams(
      'ws-test',
      new AbortController().signal,
      { authorization: 'Bearer kn_live_test_secret', workspaceId: 'ws-test' },
    )).rejects.toMatchObject({
      code: 'KNOWLEDGE_BASE_REQUEST_FAILED',
      details: {
        httpStatus: 500,
        upstreamCode: 'KNOWLEDGE_INTERNAL_ERROR',
        upstreamDetails: { stage: 'bootstrap' },
      },
    })
  })

  it('normalizes pending invitation identities without exposing a token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      success: true,
      data: {
        items: [],
        invitations: [{
          invitationId: 'invite-a',
          teamId: 'team-a',
          teamName: 'Research',
          expiresAt: '2026-12-11T00:00:00.000Z',
          token: 'must-not-cross-the-host',
        }],
      },
      requestId: 'req-teams',
      traceId: 'trace-teams',
    }), { status: 200, headers: { 'content-type': 'application/json' } })))
    const client = new KnowledgeBaseHttpClient(context(), config)
    const result = await client.listTeams(
      'ws-test',
      new AbortController().signal,
      { authorization: 'Bearer kn_live_test_secret', workspaceId: 'ws-test' },
    )
    expect(result).toEqual({
      teams: [],
      invitations: [{
        invitationId: 'invite-a',
        teamId: 'team-a',
        name: 'Research',
        status: 'pending',
        expiresAt: '2026-12-11T00:00:00.000Z',
      }],
    })
    expect(JSON.stringify(result)).not.toContain('must-not-cross-the-host')
  })
})
