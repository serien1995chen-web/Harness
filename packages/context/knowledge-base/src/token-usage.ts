import { createHmac, timingSafeEqual } from 'node:crypto'
import type { TokenUsageStatus } from './types.ts'

/** LiteLLM header whose JSON value is retained on the settled spend row. */
export const TOKEN_USAGE_METADATA_HEADER = 'x-litellm-spend-logs-metadata'

/** The only producers whose claims this Host accepts. */
export type TokenUsageProducer = 'harness' | 'knowledge'

/** Signed attribution embedded in LiteLLM's documented spend metadata header. */
export interface TokenUsageAttributionV1 {
  readonly version: 1
  readonly producer: TokenUsageProducer
  readonly accountId: string
  readonly requestId: string
  readonly issuedAt: number
  readonly signature: string
}

export interface TokenUsageAttributionV2 {
  readonly version: 2
  readonly producer: 'knowledge'
  readonly accountId: string
  readonly taskId: string
  readonly callId: string
  readonly issuedAt: number
  readonly signature: string
}

export type TokenUsageAttribution = TokenUsageAttributionV1 | TokenUsageAttributionV2

function attributionKey(rootSecret: string, producer: TokenUsageProducer, version: 1 | 2 = 1): Buffer {
  return createHmac('sha256', rootSecret).update('dsh-litellm-usage:' + producer + ':v' + version).digest()
}

function attributionText(input: Omit<TokenUsageAttributionV1, 'signature'>): string {
  return [input.version, input.producer, input.accountId, input.requestId, input.issuedAt].join('\n')
}

/** Sign one Host request attribution claim using the producer-specific derived key. */
export function signTokenUsageAttribution(input: {
  rootSecret: string
  producer: TokenUsageProducer
  accountId: string
  requestId: string
  issuedAt?: number
}): TokenUsageAttributionV1 {
  const unsigned = {
    version: 1 as const,
    producer: input.producer,
    accountId: input.accountId,
    requestId: input.requestId,
    issuedAt: input.issuedAt ?? Date.now(),
  }
  const signature = createHmac('sha256', attributionKey(input.rootSecret, input.producer))
    .update(attributionText(unsigned), 'utf8')
    .digest('base64url')
  return { ...unsigned, signature }
}

/** Build LiteLLM's documented metadata header without exposing any secret. */
export function tokenUsageAttributionHeader(claim: TokenUsageAttributionV1): string {
  return JSON.stringify({ dsh_usage: claim })
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function findAttribution(value: unknown, depth: number): unknown {
  if (depth > 5 || !isObject(value)) return undefined
  if (value.dsh_usage !== undefined) return value.dsh_usage
  for (const key of ['spend_logs_metadata', 'metadata']) {
    const nested = value[key]
    if (typeof nested === 'string') {
      try {
        const parsed: unknown = JSON.parse(nested)
        const found = findAttribution(parsed, depth + 1)
        if (found !== undefined) return found
      } catch (_invalidMetadataJson) {
        continue
      }
    } else {
      const found = findAttribution(nested, depth + 1)
      if (found !== undefined) return found
    }
  }
  return undefined
}

/**
 * Verify one attribution found in gateway-retained metadata. Invalid claims
 * are unowned and never assigned to an account.
 * @param metadata - gateway metadata, possibly a JSON string.
 * @param rootSecret - shared bridge root from which writer keys are derived.
 * @returns the verified claim or null.
 */
function boundedIdentifier(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 256
}

function validSignature(input: { signature: unknown; expected: Buffer }): boolean {
  if (typeof input.signature !== 'string' || input.signature.length === 0) return false
  let supplied: Buffer
  try {
    supplied = Buffer.from(input.signature, 'base64url')
  } catch (_invalidSignatureEncoding) {
    return false
  }
  return supplied.byteLength === input.expected.byteLength && timingSafeEqual(supplied, input.expected)
}

/**
 * Verify a supported attribution found in gateway-retained metadata. Version
 * one is retained for existing Harness and Knowledge requests. Version two is
 * signed only by Knowledge and binds the account to task and call identifiers.
 * @param metadata - gateway metadata, possibly a JSON string.
 * @param rootSecret - shared bridge root from which writer keys are derived.
 * @returns the verified claim or null.
 */
export function verifyTokenUsageAttribution(metadata: unknown, rootSecret: string): TokenUsageAttribution | null {
  let value = metadata
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown
    } catch (_invalidGatewayMetadata) {
      return null
    }
  }
  const candidate = findAttribution(value, 0)
  if (!isObject(candidate)) return null
  if (
    !boundedIdentifier(candidate.accountId) ||
    typeof candidate.issuedAt !== 'number' ||
    !Number.isSafeInteger(candidate.issuedAt) ||
    typeof candidate.signature !== 'string' ||
    candidate.signature.length === 0
  ) return null

  if (candidate.version === 1 && (candidate.producer === 'harness' || candidate.producer === 'knowledge')) {
    if (!boundedIdentifier(candidate.requestId)) return null
    const producer: TokenUsageProducer = candidate.producer === 'harness' ? 'harness' : 'knowledge'
    const unsigned = {
      version: 1 as const,
      producer,
      accountId: candidate.accountId,
      requestId: candidate.requestId,
      issuedAt: candidate.issuedAt,
    }
    const expected = createHmac('sha256', attributionKey(rootSecret, producer))
      .update(attributionText(unsigned), 'utf8')
      .digest()
    if (!validSignature({ signature: candidate.signature, expected })) return null
    return { ...unsigned, signature: candidate.signature }
  }

  if (
    candidate.version === 2 &&
    candidate.producer === 'knowledge' &&
    boundedIdentifier(candidate.taskId) &&
    boundedIdentifier(candidate.callId)
  ) {
    const unsigned = {
      version: 2 as const,
      producer: 'knowledge' as const,
      accountId: candidate.accountId,
      taskId: candidate.taskId,
      callId: candidate.callId,
      issuedAt: candidate.issuedAt,
    }
    const expected = createHmac('sha256', attributionKey(rootSecret, 'knowledge', 2))
      .update(JSON.stringify([
        unsigned.version,
        unsigned.producer,
        unsigned.accountId,
        unsigned.taskId,
        unsigned.callId,
        unsigned.issuedAt,
      ]), 'utf8')
      .digest()
    if (!validSignature({ signature: candidate.signature, expected })) return null
    return { ...unsigned, signature: candidate.signature }
  }
  return null
}

/** One normalized settled invocation retained independently of gateway cleanup. */
export interface SettledTokenUsage {
  readonly requestId: string
  readonly accountId: string
  readonly source: TokenUsageProducer
  readonly keyHash: string
  readonly calledAt: number
  readonly endedAt: number
  readonly modelId: string
  readonly promptTokens: number
  readonly completionTokens: number
  readonly totalTokens: number
  /** Provider-reported cached input tokens, or null when gateway telemetry does not establish a valid value. */
  readonly cacheHitTokens: number | null
  /** LiteLLM call type retained to distinguish embeddings from chat usage. */
  readonly callType: string
  readonly costNanoUsd: number
  readonly status: TokenUsageStatus
  readonly gatewayUpdatedAt: number
}

function safeInteger(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback
}

function timestamp(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const parsed = new Date(value).getTime()
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}

/** Convert LiteLLM's numeric USD value into fixed-point nano-dollars. */
export function costNanoUsd(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 9_000_000_000) return null
  return Math.round(parsed * 1_000_000_000)
}

/** Normalize gateway status without treating an absent value as success. */
export function normalizeTokenUsageStatus(value: unknown): TokenUsageStatus {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (['success', 'succeeded', 'ok', 'completed'].includes(normalized)) return 'success'
  if (['failure', 'failed', 'error', 'cancelled', 'canceled'].includes(normalized)) return 'failed'
  return 'unknown'
}

function metadataObject(value: unknown): Record<string, unknown> | null {
  if (isObject(value)) return value
  if (typeof value !== 'string') return null
  try {
    const parsed: unknown = JSON.parse(value)
    return isObject(parsed) ? parsed : null
  } catch (_invalidUsageMetadata) {
    return null
  }
}

function nestedNumber(value: unknown, path: readonly string[]): unknown {
  let current = value
  for (const key of path) {
    if (!isObject(current)) return undefined
    current = current[key]
  }
  return current
}

/** Extract only provider-reported cached input tokens; absent or inconsistent data stays null. */
export function cacheHitTokensFromMetadata(metadata: unknown, promptTokens: number): number | null {
  const parsed = metadataObject(metadata)
  if (parsed === null) return null
  const normalized = nestedNumber(parsed, ['usage_object', 'prompt_tokens_details', 'cached_tokens'])
  const fallback = nestedNumber(parsed, ['additional_usage_values', 'cache_read_input_tokens'])
  const candidate = normalized !== undefined && normalized !== null ? normalized : fallback
  if (candidate === undefined || candidate === null) return null
  const number = typeof candidate === 'number' ? candidate : Number.NaN
  return Number.isSafeInteger(number) && number >= 0 && number <= promptTokens ? number : null
}

export function parseGatewayRow(value: unknown, allowedKeys: ReadonlySet<string>, rootSecret: string): SettledTokenUsage | null {
  if (!isObject(value)) return null
  const requestId = typeof value.request_id === 'string' ? value.request_id : ''
  const keyHash = typeof value.api_key === 'string' ? value.api_key : ''
  if (requestId.length === 0 || !allowedKeys.has(keyHash)) return null
  const claim = verifyTokenUsageAttribution(value.metadata, rootSecret)
  if (claim === null) return null
  const calledAt = timestamp(value.startTime)
  const cost = costNanoUsd(value.spend)
  if (calledAt === null || cost === null) return null
  const endedAt = timestamp(value.endTime) ?? calledAt
  const model = typeof value.model_group === 'string' && value.model_group.length > 0
    ? value.model_group
    : typeof value.model === 'string' ? value.model : ''
  if (model.length === 0) return null
  const promptTokens = safeInteger(value.prompt_tokens)
  const completionTokens = safeInteger(value.completion_tokens)
  const totalTokens = safeInteger(value.total_tokens, promptTokens + completionTokens)
  const callType = typeof value.call_type === 'string' ? value.call_type.trim().toLowerCase() : ''
  return {
    requestId,
    accountId: claim.accountId,
    source: claim.producer,
    keyHash,
    calledAt,
    endedAt,
    modelId: model,
    promptTokens,
    completionTokens,
    totalTokens,
    cacheHitTokens: cacheHitTokensFromMetadata(value.metadata, promptTokens),
    callType,
    costNanoUsd: cost,
    status: normalizeTokenUsageStatus(value.status),
    gatewayUpdatedAt: timestamp(value.updated_at) ?? datedNow(),
  }
}

function datedNow(): number {
  return Date.now()
}

/** Runtime dependencies supplied by the owning Cordis service. */
export interface TokenUsageRuntime {
  readonly gatewayUrl: string
  readonly allowedKeyHashes: ReadonlySet<string>
  readonly databasePath: string
  readonly syncIntervalMs: number
  readonly usdToCnyRateMicros: number
  readonly readAdminKey: () => Promise<string | undefined>
  readonly readRootSecret: () => Promise<string | undefined>
  readonly fetch?: typeof globalThis.fetch
  readonly now?: () => number
}

/** Parse a positive decimal CNY-per-USD rate into integer millionths. */
export function parseUsdToCnyRateMicros(value: string): number {
  const match = /^(\d+)(?:\.(\d{1,6}))?$/u.exec(value.trim())
  if (match === null) throw new TypeError('CNY-per-USD rate must be a positive decimal with at most six fractional digits')
  const whole = Number(match[1])
  const fraction = Number((match[2] ?? '').padEnd(6, '0'))
  const micros = whole * 1_000_000 + fraction
  if (!Number.isSafeInteger(micros) || micros <= 0 || micros > 1_000_000_000_000) {
    throw new TypeError('CNY-per-USD rate is outside the supported range')
  }
  return micros
}

/** Convert integer nano-dollars to integer nano-CNY using a recorded integer rate. */
export function convertUsdNanoToCnyNano(usdNano: number, rateMicros: number): number {
  const converted = (BigInt(usdNano) * BigInt(rateMicros) + 500_000n) / 1_000_000n
  if (converted > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('converted CNY amount exceeds the safe integer range')
  return Number(converted)
}

/** Render an integer micro-rate as a compact decimal for tooltips and diagnostics. */
export function formatUsdToCnyRate(rateMicros: number): string {
  const whole = Math.floor(rateMicros / 1_000_000)
  const fraction = String(rateMicros % 1_000_000).padStart(6, '0').replace(/0+$/u, '')
  return fraction.length === 0 ? String(whole) : `${whole}.${fraction}`
}

export function sqlDate(value: number): string {
  const iso = new Date(value).toISOString()
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)}`
}

export function arrayFromGatewayPage(payload: unknown): readonly unknown[] {
  if (!isObject(payload)) return []
  if (Array.isArray(payload.data)) return payload.data
  if (isObject(payload.data) && Array.isArray(payload.data.data)) return payload.data.data
  return []
}
