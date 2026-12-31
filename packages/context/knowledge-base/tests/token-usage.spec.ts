import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it } from 'vitest'
import {
  cacheHitTokensFromMetadata,
  convertUsdNanoToCnyNano,
  costNanoUsd,
  formatUsdToCnyRate,
  normalizeTokenUsageStatus,
  parseUsdToCnyRateMicros,
  signTokenUsageAttribution,
  tokenUsageAttributionHeader,
  verifyTokenUsageAttribution,
  type TokenUsageRuntime,
} from '../src/token-usage.ts'
import { TokenUsageLedger } from '../src/token-usage-ledger.ts'

const directories: string[] = []
const rootSecret = '0123456789abcdef0123456789abcdef'
const keyHash = 'a'.repeat(64)
const now = Date.UTC(2026, 11, 29, 12, 0, 0)
const rate = parseUsdToCnyRateMicros('7.2000')

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

function databasePath(): string {
  const directory = mkdtempSync(join(tmpdir(), 'dsh-token-usage-'))
  directories.push(directory)
  return join(directory, 'usage.sqlite')
}

function runtime(path: string, fetch: typeof globalThis.fetch, rateMicros = rate): TokenUsageRuntime {
  return {
    gatewayUrl: 'http://127.0.0.1:4000', allowedKeyHashes: new Set([keyHash]), databasePath: path,
    syncIntervalMs: 15_000, usdToCnyRateMicros: rateMicros,
    readAdminKey: async () => 'read-only-gateway-key', readRootSecret: async () => rootSecret,
    fetch, now: () => now,
  }
}

function row(input: {
  id: string
  accountId: string
  producer?: 'harness' | 'knowledge'
  spend: number
  status?: string | null
  model?: string
  prompt?: number
  completion?: number
  cacheHit?: number | null
  cacheFallback?: number | null
  callType?: string
  calledAt?: number
  tamper?: boolean
}): Record<string, unknown> {
  const claim = signTokenUsageAttribution({
    rootSecret, producer: input.producer ?? 'harness', accountId: input.accountId,
    requestId: input.id, issuedAt: now - 10_000,
  })
  const metadata = tokenUsageAttributionHeader(input.tamper === true ? { ...claim, accountId: 'somebody-else' } : claim)
  const calledAt = input.calledAt ?? now - 5_000
  return {
    request_id: input.id, api_key: keyHash, startTime: new Date(calledAt).toISOString(),
    endTime: new Date(calledAt + 1_000).toISOString(), model_group: input.model ?? 'llm.deepseek-v4-pro',
    prompt_tokens: input.prompt ?? 300, completion_tokens: input.completion ?? 200,
    total_tokens: (input.prompt ?? 300) + (input.completion ?? 200), spend: input.spend,
    status: input.status === undefined ? 'success' : input.status,
    call_type: input.callType ?? 'completion',
    metadata: {
      spend_logs_metadata: JSON.parse(metadata) as unknown,
      ...(input.cacheHit === undefined ? {} : { usage_object: { prompt_tokens_details: { cached_tokens: input.cacheHit } } }),
      ...(input.cacheFallback === undefined ? {} : { additional_usage_values: { cache_read_input_tokens: input.cacheFallback } }),
    },
    updated_at: new Date(now - 2_000).toISOString(),
  }
}

function query(modelId?: string) {
  return {
    from: new Date(now - 60_000).toISOString(), to: new Date(now + 60_000).toISOString(),
    timezone: 'Asia/Shanghai', bucket: 'hour' as const,
    ...(modelId === undefined ? {} : { modelId }),
  }
}

describe('signed LiteLLM usage attribution and fixed-point currency', () => {
  it('accepts each trusted producer and rejects modified or cross-producer claims', () => {
    const claim = signTokenUsageAttribution({ rootSecret, producer: 'knowledge', accountId: 'account-a', requestId: 'request-a', issuedAt: now })
    const metadata = JSON.parse(tokenUsageAttributionHeader(claim)) as unknown
    expect(verifyTokenUsageAttribution(metadata, rootSecret)).toEqual(claim)
    expect(verifyTokenUsageAttribution({ dsh_usage: { ...claim, accountId: 'account-b' } }, rootSecret)).toBeNull()
    expect(verifyTokenUsageAttribution({ dsh_usage: { ...claim, producer: 'harness' } }, rootSecret)).toBeNull()
  })

  it('verifies signed Knowledge v2 task and call bindings with the shared protocol vector', () => {
    const unsigned = {
      version: 2 as const,
      producer: 'knowledge' as const,
      accountId: 'account-a',
      taskId: 'task-a',
      callId: 'call-a',
      issuedAt: 1_700_000_000_000,
    }
    const claim = { ...unsigned, signature: 'DhRRTG3dhZRrQGNxYa372DeA9ZZ9Y9dQUkx-6XcHycY' }
    expect(verifyTokenUsageAttribution({ dsh_usage: claim }, rootSecret)).toEqual(claim)
    expect(verifyTokenUsageAttribution({ dsh_usage: { ...claim, accountId: 'account-b' } }, rootSecret)).toBeNull()
    expect(verifyTokenUsageAttribution({ dsh_usage: { ...claim, taskId: 'task-b' } }, rootSecret)).toBeNull()
    expect(verifyTokenUsageAttribution({ dsh_usage: { ...claim, callId: 'call-b' } }, rootSecret)).toBeNull()
  })

  it('normalizes gateway facts and converts with integer rates', () => {
    expect(normalizeTokenUsageStatus('success')).toBe('success')
    expect(normalizeTokenUsageStatus('failure')).toBe('failed')
    expect(normalizeTokenUsageStatus(null)).toBe('unknown')
    expect(costNanoUsd(0.1)).toBe(100_000_000)
    expect(costNanoUsd(-1)).toBeNull()
    expect(parseUsdToCnyRateMicros('7.2')).toBe(7_200_000)
    expect(formatUsdToCnyRate(7_200_000)).toBe('7.2')
    expect(convertUsdNanoToCnyNano(1_234_567, 7_200_000)).toBe(8_888_882)
    expect(convertUsdNanoToCnyNano(100_000_000, 8_000_000)).toBe(800_000_000)
    expect(() => parseUsdToCnyRateMicros('0')).toThrow(TypeError)
    expect(cacheHitTokensFromMetadata({ usage_object: { prompt_tokens_details: { cached_tokens: 321 } } }, 500)).toBe(321)
    expect(cacheHitTokensFromMetadata({ additional_usage_values: { cache_read_input_tokens: 123 } }, 500)).toBe(123)
    expect(cacheHitTokensFromMetadata({ usage_object: { prompt_tokens_details: { cached_tokens: 501 } } }, 500)).toBeNull()
    expect(cacheHitTokensFromMetadata({}, 500)).toBeNull()
  })
})

describe('durable personal usage ledger', () => {
  it('keeps verified rows in scope, isolates accounts, and returns continuous CNY charts', async () => {
    const path = databasePath()
    const rows = [
      row({ id: 'request-a', accountId: 'account-a', spend: 0.001234567 }),
      row({ id: 'request-b', accountId: 'account-b', producer: 'knowledge', spend: 0.2, status: 'failure' }),
      row({ id: 'tampered', accountId: 'account-a', spend: 100, tamper: true }),
      { ...row({ id: 'other-key', accountId: 'account-a', spend: 100 }), api_key: 'b'.repeat(64) },
    ]
    const fetch: typeof globalThis.fetch = async () => new Response(JSON.stringify({ data: rows }))
    const ledger = new TokenUsageLedger(runtime(path, fetch))
    await ledger.sync()
    const result = ledger.query('account-a', query())
    expect(result.currency).toBe('CNY')
    expect(result.summary).toEqual({
      requests: 1, tokens: 500,
      periodCost: { nanoUsd: 1_234_567, nanoCny: 8_888_882, ratesMicros: [7_200_000] },
      cumulativeCost: { nanoUsd: 1_234_567, nanoCny: 8_888_882, ratesMicros: [7_200_000] },
    })
    expect(result.availableModels).toEqual(['llm.deepseek-v4-pro'])
    expect(result.spendSeries).toHaveLength(2)
    expect(result.spendSeries.find(point => point.nanoCny > 0)).toMatchObject({ nanoCny: 8_888_882 })
    expect(result.models).toEqual([expect.objectContaining({ modelId: 'llm.deepseek-v4-pro', requests: 1, tokens: 500 })])
    expect(result.models[0]?.points).toHaveLength(2)
    expect(ledger.query('account-b', query()).summary).toMatchObject({ requests: 1, tokens: 500 })
    await ledger.close()

    const reopened = new TokenUsageLedger(runtime(path, fetch))
    expect(reopened.query('account-a', query()).summary.requests).toBe(1)
    await reopened.close()
  })

  it('scopes period totals and cumulative totals by model and orders all-model groups by period spend', async () => {
    const path = databasePath()
    const rows = [
      row({ id: 'a-now', accountId: 'account-a', model: 'alpha', spend: 0.1 }),
      row({ id: 'a-old', accountId: 'account-a', model: 'alpha', spend: 0.2, calledAt: now - 2 * 60 * 60_000 }),
      row({ id: 'b-now', accountId: 'account-a', model: 'beta', spend: 0.4 }),
      row({ id: 'c-old', accountId: 'account-a', model: 'gamma', spend: 0.3, calledAt: now - 2 * 60 * 60_000 }),
    ]
    const fetch: typeof globalThis.fetch = async () => new Response(JSON.stringify({ data: rows }))
    const ledger = new TokenUsageLedger(runtime(path, fetch))
    await ledger.sync()
    const all = ledger.query('account-a', query())
    expect(all.availableModels).toEqual(['alpha', 'beta', 'gamma'])
    expect(all.summary.requests).toBe(2)
    expect(all.summary.periodCost.nanoUsd).toBe(500_000_000)
    expect(all.summary.cumulativeCost.nanoUsd).toBe(1_000_000_000)
    expect(all.models.map(item => item.modelId)).toEqual(['beta', 'alpha'])

    const alpha = ledger.query('account-a', query('alpha'))
    expect(alpha.summary.requests).toBe(1)
    expect(alpha.summary.periodCost.nanoUsd).toBe(100_000_000)
    expect(alpha.summary.cumulativeCost.nanoUsd).toBe(300_000_000)
    expect(alpha.models.map(item => item.modelId)).toEqual(['alpha'])

    const gamma = ledger.query('account-a', query('gamma'))
    expect(gamma.summary.requests).toBe(0)
    expect(gamma.summary.periodCost.nanoUsd).toBe(0)
    expect(gamma.summary.cumulativeCost.nanoUsd).toBe(300_000_000)
    expect(gamma.models).toEqual([expect.objectContaining({ modelId: 'gamma', requests: 0, tokens: 0 })])
    await ledger.close()
  })

  it('aggregates per-model cost and cache breakdown, and preserves unknown cache telemetry', async () => {
    const path = databasePath()
    const rows = [
      row({ id: 'known-a', accountId: 'account-a', model: 'alpha', spend: 0.1, prompt: 1000, completion: 20, cacheHit: 800 }),
      row({ id: 'known-b', accountId: 'account-a', model: 'alpha', spend: 0.2, prompt: 500, completion: 10, cacheFallback: 100 }),
      row({ id: 'known-c', accountId: 'account-a', model: 'beta', spend: 0.3, prompt: 200, completion: 5, cacheHit: 0 }),
    ]
    const fetch: typeof globalThis.fetch = async () => new Response(JSON.stringify({ data: rows }))
    const ledger = new TokenUsageLedger(runtime(path, fetch))
    await ledger.sync()
    const result = ledger.query('account-a', query())
    const alpha = result.models.find(item => item.modelId === 'alpha')
    const beta = result.models.find(item => item.modelId === 'beta')
    const alphaPoint = alpha?.points.find(point => point.requests > 0)
    const betaPoint = beta?.points.find(point => point.requests > 0)
    expect(alphaPoint).toMatchObject({
      requests: 2, tokens: 1530, inputCacheHitTokens: 900, inputCacheMissTokens: 600, outputTokens: 30,
    })
    expect(betaPoint).toMatchObject({ requests: 1, tokens: 205, inputCacheHitTokens: 0, inputCacheMissTokens: 200, outputTokens: 5 })
    expect((alphaPoint?.cost.nanoCny ?? 0) + (betaPoint?.cost.nanoCny ?? 0)).toBe(4_320_000_000)
    expect(result.spendSeries.find(point => point.nanoCny > 0)?.nanoCny).toBe(4_320_000_000)
    expect(result.spendSeries.find(point => point.nanoCny > 0)?.label).toMatch(/^\d{2}:00 ~ \d{2}:00$/u)
    await ledger.close()

    const unknownPath = databasePath()
    const mixed = [
      row({ id: 'known', accountId: 'account-a', model: 'alpha', spend: 0.1, cacheHit: 80 }),
      row({ id: 'unknown', accountId: 'account-a', model: 'alpha', spend: 0.1 }),
    ]
    const unknownFetch: typeof globalThis.fetch = async () => new Response(JSON.stringify({ data: mixed }))
    const unknownLedger = new TokenUsageLedger(runtime(unknownPath, unknownFetch))
    await unknownLedger.sync()
    expect(unknownLedger.query('account-a', query()).models[0]?.points.find(point => point.requests > 0)).toMatchObject({
      inputCacheHitTokens: null, inputCacheMissTokens: null, outputTokens: 400,
    })
    await unknownLedger.close()
  })

  it('captures a rate on first import and keeps it through corrections while new rows use the new rate', async () => {
    const path = databasePath()
    let rows = [row({ id: 'stable-id', accountId: 'account-a', spend: 0.1 })]
    const fetch: typeof globalThis.fetch = async () => new Response(JSON.stringify({ data: rows }))
    const first = new TokenUsageLedger(runtime(path, fetch, 7_200_000))
    await first.sync()
    await first.close()

    rows = [
      row({ id: 'stable-id', accountId: 'account-a', spend: 0.3 }),
      row({ id: 'new-row', accountId: 'account-a', spend: 0.1 }),
    ]
    const second = new TokenUsageLedger(runtime(path, fetch, 8_000_000))
    await second.sync()
    const result = second.query('account-a', query())
    expect(result.summary.periodCost).toEqual({
      nanoUsd: 400_000_000, nanoCny: 2_960_000_000, ratesMicros: [7_200_000, 8_000_000],
    })
    expect(result.spendSeries.find(point => point.nanoUsd > 0)?.ratesMicros).toEqual([7_200_000, 8_000_000])
    await second.close()
  })

  it('migrates the pre-currency ledger idempotently using the configured rate', async () => {
    const path = databasePath()
    const legacy = new DatabaseSync(path)
    legacy.exec([
      'CREATE TABLE usage_records (request_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, source TEXT NOT NULL,',
      'key_hash TEXT NOT NULL, called_at INTEGER NOT NULL, ended_at INTEGER NOT NULL, model_id TEXT NOT NULL,',
      'prompt_tokens INTEGER NOT NULL, completion_tokens INTEGER NOT NULL, total_tokens INTEGER NOT NULL,',
      'cost_nano_usd INTEGER NOT NULL, status TEXT NOT NULL, gateway_updated_at INTEGER NOT NULL, imported_at INTEGER NOT NULL) STRICT',
    ].join('\n'))
    legacy.prepare('INSERT INTO usage_records VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      'legacy', 'account-a', 'harness', keyHash, now - 5_000, now - 4_000, 'alpha', 10, 5, 15, 100_000_000, 'success', now - 10_000, now,
    )
    legacy.close()
    const retained = row({ id: 'legacy', accountId: 'account-a', model: 'alpha', spend: 0.1, prompt: 10, completion: 5, cacheHit: 7 })
    retained.updated_at = new Date(now - 1_000).toISOString()
    const fetch: typeof globalThis.fetch = async () => new Response(JSON.stringify({ data: [retained] }))
    const ledger = new TokenUsageLedger(runtime(path, fetch))
    await ledger.sync()
    expect(ledger.query('account-a', query()).summary.cumulativeCost).toEqual({
      nanoUsd: 100_000_000, nanoCny: 720_000_000, ratesMicros: [7_200_000],
    })
    expect(ledger.query('account-a', query()).models[0]?.points.find(point => point.requests > 0)).toMatchObject({
      inputCacheHitTokens: 7, inputCacheMissTokens: 3, outputTokens: 5,
    })
    await ledger.close()
    const reopened = new TokenUsageLedger(runtime(path, fetch, 8_000_000))
    expect(reopened.query('account-a', query()).summary.cumulativeCost.nanoCny).toBe(720_000_000)
    await reopened.close()
  })
})
