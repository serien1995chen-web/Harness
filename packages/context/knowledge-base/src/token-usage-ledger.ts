import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  arrayFromGatewayPage,
  convertUsdNanoToCnyNano,
  parseGatewayRow,
  sqlDate,
  type SettledTokenUsage,
  type TokenUsageRuntime,
} from './token-usage.ts'
import type {
  TokenUsageAmount,
  TokenUsageDashboard,
  TokenUsageModelSeries,
  TokenUsageQuery,
  TokenUsageSpendPoint,
} from './types.ts'

function validTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value }).format(0)
    return true
  } catch (_invalidTimeZone) {
    return false
  }
}

interface UsageBucket {
  readonly key: string
  readonly label: string
  readonly startAt: string
  readonly endAt: string
}

function localParts(time: number, timeZone: string): {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(time)
  const value = (type: Intl.DateTimeFormatPartTypes): number => Number(parts.find(part => part.type === type)?.value ?? '0')
  return { year: value('year'), month: value('month'), day: value('day'), hour: value('hour'), minute: value('minute'), second: value('second') }
}

function bucketLabel(time: number, timeZone: string, bucket: TokenUsageQuery['bucket']): string {
  const parts = localParts(time, timeZone)
  const date = String(parts.year) + '-' + String(parts.month).padStart(2, '0') + '-' + String(parts.day).padStart(2, '0')
  return bucket === 'month' ? date.slice(0, 7) : bucket === 'day' ? date : date + ' ' + String(parts.hour).padStart(2, '0') + ':00'
}

function localToUtc(year: number, month: number, day: number, hour: number, timeZone: string): number {
  const target = Date.UTC(year, month - 1, day, hour)
  let guess = target
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const seen = localParts(guess, timeZone)
    const difference = target - Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour, seen.minute, seen.second)
    if (difference === 0) break
    guess += difference
  }
  return guess
}

function describeBucket(key: string, timeZone: string, bucket: TokenUsageQuery['bucket']): UsageBucket {
  if (bucket === 'month') {
    const [year = 1970, month = 1] = key.split('-').map(Number)
    return {
      key,
      label: key,
      startAt: new Date(localToUtc(year, month, 1, 0, timeZone)).toISOString(),
      endAt: new Date(localToUtc(year, month + 1, 1, 0, timeZone)).toISOString(),
    }
  }
  const [date = '1970-01-01', time = '00:00'] = key.split(' ')
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number)
  const hour = Number(time.slice(0, 2))
  if (bucket === 'day') {
    return {
      key,
      label: key,
      startAt: new Date(localToUtc(year, month, day, 0, timeZone)).toISOString(),
      endAt: new Date(localToUtc(year, month, day + 1, 0, timeZone)).toISOString(),
    }
  }
  const nextHour = String((hour + 1) % 24).padStart(2, '0')
  return {
    key,
    label: String(hour).padStart(2, '0') + ':00 ~ ' + nextHour + ':00',
    startAt: new Date(localToUtc(year, month, day, hour, timeZone)).toISOString(),
    endAt: new Date(localToUtc(year, month, day, hour + 1, timeZone)).toISOString(),
  }
}

function continuousBuckets(from: number, to: number, timeZone: string, bucket: TokenUsageQuery['bucket']): UsageBucket[] {
  const step = 60 * 60_000
  const keys: string[] = []
  const seen = new Set<string>()
  for (let time = from; time < to; time += step) {
    const label = bucketLabel(time, timeZone, bucket)
    if (seen.has(label)) continue
    seen.add(label)
    keys.push(label)
    if (keys.length > 100_000) throw new TypeError('Token usage range creates too many time buckets')
  }
  const last = bucketLabel(to - 1, timeZone, bucket)
  if (!seen.has(last)) keys.push(last)
  return keys.map(key => describeBucket(key, timeZone, bucket))
}

function amount(nanoUsd: number, nanoCny: number, rates: ReadonlySet<number>): TokenUsageAmount {
  return {
    nanoUsd,
    nanoCny,
    ratesMicros: [...rates].sort((left, right) => left - right),
  }
}

function integer(value: unknown): number {
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) throw new TypeError('Token usage aggregate exceeds the safe integer range')
  return parsed
}

/** Durable normalized usage passed from LiteLLM into the Harness personal ledger. */
export class TokenUsageLedger {
  private readonly db: DatabaseSync
  private readonly fetch: typeof globalThis.fetch
  private readonly now: () => number
  private timer: ReturnType<typeof setInterval> | undefined
  private syncing: Promise<void> | undefined
  private stopped = false

  constructor(private readonly runtime: TokenUsageRuntime) {
    if (!Number.isSafeInteger(runtime.usdToCnyRateMicros) || runtime.usdToCnyRateMicros <= 0) {
      throw new TypeError('Token usage ledger requires a positive integer micro-rate')
    }
    mkdirSync(dirname(runtime.databasePath), { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(runtime.databasePath)
    this.fetch = runtime.fetch ?? globalThis.fetch
    this.now = runtime.now ?? Date.now
    this.db.exec([
      'CREATE TABLE IF NOT EXISTS usage_records (',
      'request_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, source TEXT NOT NULL, key_hash TEXT NOT NULL,',
      'called_at INTEGER NOT NULL, ended_at INTEGER NOT NULL, model_id TEXT NOT NULL,',
      'prompt_tokens INTEGER NOT NULL, completion_tokens INTEGER NOT NULL, total_tokens INTEGER NOT NULL,',
      'cache_hit_tokens INTEGER, call_type TEXT NOT NULL,',
      'cost_nano_usd INTEGER NOT NULL, cny_rate_micros INTEGER NOT NULL, cost_nano_cny INTEGER NOT NULL,',
      'status TEXT NOT NULL, gateway_updated_at INTEGER NOT NULL, imported_at INTEGER NOT NULL',
      ') STRICT;',
      'CREATE INDEX IF NOT EXISTS usage_records_account_time ON usage_records(account_id, called_at);',
      'CREATE INDEX IF NOT EXISTS usage_records_account_model ON usage_records(account_id, model_id);',
      'CREATE TABLE IF NOT EXISTS usage_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;',
    ].join('\n'))
    this.migrateSchema()
  }

  private migrateSchema(): void {
    const columns = new Set((this.db.prepare('PRAGMA table_info(usage_records)').all() as Array<{ name: string }>)
      .map(column => column.name))
    if (!columns.has('cny_rate_micros')) {
      this.db.exec('ALTER TABLE usage_records ADD COLUMN cny_rate_micros INTEGER NOT NULL DEFAULT 0')
    }
    if (!columns.has('cost_nano_cny')) {
      this.db.exec('ALTER TABLE usage_records ADD COLUMN cost_nano_cny INTEGER NOT NULL DEFAULT 0')
    }
    let detailsAdded = false
    if (!columns.has('cache_hit_tokens')) {
      this.db.exec('ALTER TABLE usage_records ADD COLUMN cache_hit_tokens INTEGER')
      detailsAdded = true
    }
    if (!columns.has('call_type')) {
      this.db.exec("ALTER TABLE usage_records ADD COLUMN call_type TEXT NOT NULL DEFAULT ''")
      detailsAdded = true
    }
    if (detailsAdded) this.setMeta('detail_backfill_required', '1')
    const pending = this.db.prepare('SELECT request_id, cost_nano_usd FROM usage_records WHERE cny_rate_micros = 0 OR cost_nano_cny IS NULL')
      .all() as Array<{ request_id: string; cost_nano_usd: number }>
    if (pending.length === 0) return
    const update = this.db.prepare('UPDATE usage_records SET cny_rate_micros = ?, cost_nano_cny = ? WHERE request_id = ?')
    this.db.exec('BEGIN IMMEDIATE')
    try {
      for (const row of pending) {
        update.run(
          this.runtime.usdToCnyRateMicros,
          convertUsdNanoToCnyNano(integer(row.cost_nano_usd), this.runtime.usdToCnyRateMicros),
          row.request_id,
        )
      }
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  start(): void {
    if (this.timer !== undefined || this.stopped) return
    void this.sync()
    this.timer = setInterval(() => { void this.sync() }, this.runtime.syncIntervalMs)
    this.timer.unref()
  }

  async close(): Promise<void> {
    this.stopped = true
    if (this.timer !== undefined) clearInterval(this.timer)
    this.timer = undefined
    await this.syncing?.catch(() => undefined)
    this.db.close()
  }

  private meta(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM usage_meta WHERE key = ?').get(key) as { value: string } | undefined
    return row?.value ?? null
  }

  private setMeta(key: string, value: string): void {
    this.db.prepare('INSERT INTO usage_meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
  }

  sync(): Promise<void> {
    if (this.syncing !== undefined) return this.syncing
    this.syncing = this.runSync().finally(() => { this.syncing = undefined })
    return this.syncing
  }

  private async fetchRows(adminKey: string, rootSecret: string, from: number, to: number): Promise<SettledTokenUsage[]> {
    const rows: SettledTokenUsage[] = []
    for (const keyHash of this.runtime.allowedKeyHashes) {
      for (let page = 1; page <= 100; page += 1) {
        const url = new URL('/spend/logs/v2', this.runtime.gatewayUrl)
        url.searchParams.set('api_key', keyHash)
        url.searchParams.set('start_date', sqlDate(from))
        url.searchParams.set('end_date', sqlDate(to))
        url.searchParams.set('page', String(page))
        url.searchParams.set('page_size', '1000')
        url.searchParams.set('sort_by', 'startTime')
        url.searchParams.set('sort_order', 'asc')
        const response = await this.fetch(url, {
          headers: { accept: 'application/json', authorization: 'Bearer ' + adminKey },
        })
        if (!response.ok) throw new Error('gateway HTTP ' + String(response.status))
        const raw = arrayFromGatewayPage(await response.json() as unknown)
        for (const row of raw) {
          const parsed = parseGatewayRow(row, this.runtime.allowedKeyHashes, rootSecret)
          if (parsed !== null) rows.push(parsed)
        }
        if (raw.length < 1000) break
      }
    }
    return rows
  }

  private async runSync(): Promise<void> {
    if (this.stopped || this.runtime.allowedKeyHashes.size === 0) return
    const [adminKey, rootSecret] = await Promise.all([this.runtime.readAdminKey(), this.runtime.readRootSecret()])
    if (adminKey === undefined || rootSecret === undefined) {
      this.setMeta('last_error', 'credentials-unavailable')
      return
    }
    try {
      const now = this.now()
      if (this.meta('detail_backfill_required') === '1') {
        const pending = this.db.prepare("SELECT MIN(called_at) AS first FROM usage_records WHERE call_type = ''").get() as { first: number | null }
        if (pending.first !== null) {
          const retained = await this.fetchRows(adminKey, rootSecret, pending.first - 86_400_000, now + 1_000)
          this.commit(retained)
        }
        this.setMeta('detail_backfill_required', '')
      }
      const lastSynced = Number(this.meta('last_synced_at_ms') ?? NaN)
      const coverage = Number(this.meta('coverage_start_ms') ?? NaN)
      const lastReconciled = Number(this.meta('last_reconciled_at_ms') ?? NaN)
      const reconcile = !Number.isFinite(lastReconciled) || now - lastReconciled >= 60 * 60_000
      const startedAt = Number.isFinite(coverage) ? coverage : now - 48 * 60 * 60_000
      const from = reconcile
        ? Math.max(now - 48 * 60 * 60_000, Number.isFinite(coverage) ? coverage : now - 48 * 60 * 60_000)
        : Number.isFinite(lastSynced) ? Math.max(startedAt, lastSynced - 10 * 60_000) : startedAt
      const to = now + 1_000
      this.commit(await this.fetchRows(adminKey, rootSecret, from, to))
      if (!Number.isFinite(coverage)) this.setMeta('coverage_start_ms', String(from))
      if (reconcile) this.setMeta('last_reconciled_at_ms', String(now))
      this.setMeta('last_synced_at_ms', String(to))
      this.setMeta('last_error', '')
    } catch (_gatewaySyncFailure) {
      this.setMeta('last_error', 'sync-failed')
    }
  }

  private commit(rows: readonly SettledTokenUsage[]): void {
    const existingRate = this.db.prepare('SELECT cny_rate_micros FROM usage_records WHERE request_id = ?')
    const upsert = this.db.prepare([
      'INSERT INTO usage_records(',
      'request_id, account_id, source, key_hash, called_at, ended_at, model_id,',
      'prompt_tokens, completion_tokens, total_tokens, cache_hit_tokens, call_type,',
      'cost_nano_usd, cny_rate_micros, cost_nano_cny, status,',
      'gateway_updated_at, imported_at',
      ') VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      'ON CONFLICT(request_id) DO UPDATE SET',
      'account_id = excluded.account_id, source = excluded.source, key_hash = excluded.key_hash,',
      'called_at = excluded.called_at, ended_at = excluded.ended_at, model_id = excluded.model_id,',
      'prompt_tokens = excluded.prompt_tokens, completion_tokens = excluded.completion_tokens,',
      'total_tokens = excluded.total_tokens, cache_hit_tokens = excluded.cache_hit_tokens,',
      'call_type = excluded.call_type, cost_nano_usd = excluded.cost_nano_usd,',
      'cost_nano_cny = excluded.cost_nano_cny, status = excluded.status,',
      'gateway_updated_at = excluded.gateway_updated_at, imported_at = excluded.imported_at',
      'WHERE excluded.gateway_updated_at >= usage_records.gateway_updated_at',
    ].join('\n'))
    const importedAt = this.now()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      for (const row of rows) {
        const stored = existingRate.get(row.requestId) as { cny_rate_micros: number } | undefined
        const rate = stored !== undefined && stored.cny_rate_micros > 0
          ? stored.cny_rate_micros
          : this.runtime.usdToCnyRateMicros
        upsert.run(
          row.requestId, row.accountId, row.source, row.keyHash, row.calledAt, row.endedAt,
          row.modelId, row.promptTokens, row.completionTokens, row.totalTokens, row.cacheHitTokens, row.callType,
          row.costNanoUsd,
          rate, convertUsdNanoToCnyNano(row.costNanoUsd, rate), row.status,
          row.gatewayUpdatedAt, importedAt,
        )
      }
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  /** Return one atomic account-scoped snapshot for cards and all three charts. */
  query(accountId: string, query: TokenUsageQuery): TokenUsageDashboard {
    const from = new Date(query.from).getTime()
    const to = new Date(query.to).getTime()
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || !validTimeZone(query.timezone)) {
      throw new TypeError('invalid Token usage range or timezone')
    }
    const conditions = ['account_id = ?', 'called_at >= ?', 'called_at < ?']
    const params: Array<string | number> = [accountId, from, to]
    const selectedModel = query.modelId === undefined || query.modelId.length === 0 ? undefined : query.modelId
    if (selectedModel !== undefined) {
      conditions.push('model_id = ?')
      params.push(selectedModel)
    }
    const rows = this.db.prepare('SELECT * FROM usage_records WHERE ' + conditions.join(' AND ') + ' ORDER BY called_at ASC, request_id ASC')
      .all(...params) as Array<Record<string, unknown>>
    const buckets = continuousBuckets(from, to, query.timezone, query.bucket)
    const bucketByKey = new Map(buckets.map(bucket => [bucket.key, bucket]))
    const spend = new Map<string, { nanoUsd: number; nanoCny: number; rates: Set<number> }>()
    for (const bucket of buckets) spend.set(bucket.key, { nanoUsd: 0, nanoCny: 0, rates: new Set<number>() })
    const newPoint = () => ({
      requests: 0, tokens: 0, outputTokens: 0, cacheHitTokens: 0 as number | null, cacheMissTokens: 0 as number | null,
      nanoUsd: 0, nanoCny: 0, rates: new Set<number>(),
    })
    const newModel = () => ({
      points: new Map(buckets.map(bucket => [bucket.key, newPoint()])),
      costNanoCny: 0, requests: 0, tokens: 0,
    })
    const modelMaps = new Map<string, ReturnType<typeof newModel>>()
    if (selectedModel !== undefined) modelMaps.set(selectedModel, newModel())
    let requests = 0
    let tokens = 0
    let periodUsd = 0
    let periodCny = 0
    const periodRates = new Set<number>()
    for (const row of rows) {
      const modelId = String(row.model_id)
      const bucket = bucketByKey.get(bucketLabel(Number(row.called_at), query.timezone, query.bucket))
      if (bucket === undefined) continue
      const rowTokens = integer(row.total_tokens)
      const rowOutput = integer(row.completion_tokens)
      const rowUsd = integer(row.cost_nano_usd)
      const rowCny = integer(row.cost_nano_cny)
      const rate = integer(row.cny_rate_micros)
      const spendPoint = spend.get(bucket.key)
      if (spendPoint === undefined) continue
      spendPoint.nanoUsd += rowUsd
      spendPoint.nanoCny += rowCny
      spendPoint.rates.add(rate)
      let model = modelMaps.get(modelId)
      if (model === undefined) {
        model = newModel()
        modelMaps.set(modelId, model)
      }
      const point = model.points.get(bucket.key)
      if (point === undefined) continue
      requests += 1
      tokens += rowTokens
      periodUsd += rowUsd
      periodCny += rowCny
      periodRates.add(rate)
      point.requests += 1
      point.tokens += rowTokens
      point.outputTokens += rowOutput
      point.nanoUsd += rowUsd
      point.nanoCny += rowCny
      point.rates.add(rate)
      const cacheHit = row.cache_hit_tokens === null ? null : integer(row.cache_hit_tokens)
      if (cacheHit === null || cacheHit > integer(row.prompt_tokens)) {
        point.cacheHitTokens = null
        point.cacheMissTokens = null
      } else if (point.cacheHitTokens !== null && point.cacheMissTokens !== null) {
        point.cacheHitTokens += cacheHit
        point.cacheMissTokens += integer(row.prompt_tokens) - cacheHit
      }
      model.costNanoCny += rowCny
      model.requests += 1
      model.tokens += rowTokens
    }
    const spendSeries: TokenUsageSpendPoint[] = buckets.map((bucket) => {
      const point = spend.get(bucket.key) ?? { nanoUsd: 0, nanoCny: 0, rates: new Set<number>() }
      return {
        bucket: bucket.key, label: bucket.label, startAt: bucket.startAt, endAt: bucket.endAt,
        ...amount(point.nanoUsd, point.nanoCny, point.rates),
      }
    })
    const models: TokenUsageModelSeries[] = [...modelMaps.entries()]
      .sort(([leftId, left], [rightId, right]) => right.costNanoCny - left.costNanoCny || leftId.localeCompare(rightId))
      .map(([modelId, model]) => ({
        modelId,
        requests: model.requests,
        tokens: model.tokens,
        points: buckets.map((bucket) => {
          const point = model.points.get(bucket.key) ?? newPoint()
          return {
            bucket: bucket.key, label: bucket.label, startAt: bucket.startAt, endAt: bucket.endAt,
            cost: amount(point.nanoUsd, point.nanoCny, point.rates),
            requests: point.requests, tokens: point.tokens,
            inputCacheHitTokens: point.cacheHitTokens, inputCacheMissTokens: point.cacheMissTokens,
            outputTokens: point.outputTokens,
          }
        }),
      }))
    const cumulativeConditions = ['account_id = ?']
    const cumulativeParams: string[] = [accountId]
    if (selectedModel !== undefined) {
      cumulativeConditions.push('model_id = ?')
      cumulativeParams.push(selectedModel)
    }
    const cumulative = this.db.prepare(
      'SELECT COALESCE(SUM(cost_nano_usd), 0) AS usd, COALESCE(SUM(cost_nano_cny), 0) AS cny FROM usage_records WHERE '
      + cumulativeConditions.join(' AND '),
    ).get(...cumulativeParams) as { usd: number; cny: number }
    const cumulativeRates = new Set((this.db.prepare(
      'SELECT DISTINCT cny_rate_micros FROM usage_records WHERE ' + cumulativeConditions.join(' AND '),
    ).all(...cumulativeParams) as Array<{ cny_rate_micros: number }>).map(row => integer(row.cny_rate_micros)))
    const availableModels = (this.db.prepare('SELECT DISTINCT model_id FROM usage_records WHERE account_id = ? ORDER BY model_id')
      .all(accountId) as Array<{ model_id: string }>).map(row => row.model_id)
    const lastSynced = Number(this.meta('last_synced_at_ms') ?? NaN)
    const lastError = this.meta('last_error') ?? ''
    const stale = Number.isFinite(lastSynced) && this.now() - lastSynced > this.runtime.syncIntervalMs * 4
    const configured = this.runtime.allowedKeyHashes.size > 0
    return {
      status: !configured
        ? 'not-configured'
        : !Number.isFinite(lastSynced) ? 'syncing' : lastError.length > 0 || stale ? 'stale' : 'ready',
      currency: 'CNY',
      summary: {
        requests,
        tokens,
        periodCost: amount(periodUsd, periodCny, periodRates),
        cumulativeCost: amount(integer(cumulative.usd), integer(cumulative.cny), cumulativeRates),
      },
      spendSeries,
      models,
      availableModels,
    }
  }
}
