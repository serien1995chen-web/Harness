import { useEffect, useId, useState } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './TokenUsageSection.module.css'

type Bucket = 'hour' | 'day' | 'month'
type Period = 'today' | 'yesterday' | 'seven' | 'thirty' | 'month' | 'custom'

interface UsageAmount {
  readonly nanoUsd: number
  readonly nanoCny: number
  readonly ratesMicros: readonly number[]
}

interface SpendPoint extends UsageAmount {
  readonly bucket: string
  readonly label: string
  readonly startAt: string
  readonly endAt: string
}

interface ModelPoint {
  readonly bucket: string
  readonly label: string
  readonly startAt: string
  readonly endAt: string
  readonly cost: UsageAmount
  readonly requests: number
  readonly tokens: number
  readonly inputCacheHitTokens: number | null
  readonly inputCacheMissTokens: number | null
  readonly outputTokens: number
}

interface ModelSeries {
  readonly modelId: string
  readonly requests: number
  readonly tokens: number
  readonly points: readonly ModelPoint[]
}

export interface TokenUsageSnapshot {
  readonly status: 'ready' | 'syncing' | 'sign-in-required' | 'not-configured' | 'stale'
  readonly currency: 'CNY'
  readonly summary: {
    readonly requests: number
    readonly tokens: number
    readonly periodCost: UsageAmount
    readonly cumulativeCost: UsageAmount
  }
  readonly spendSeries: readonly SpendPoint[]
  readonly models: readonly ModelSeries[]
  readonly availableModels: readonly string[]
}

export interface TokenUsageQuery {
  readonly from: string
  readonly to: string
  readonly timezone: 'Asia/Shanghai'
  readonly bucket: Bucket
  readonly modelId?: string
}

export interface TokenUsageInjected {
  readonly load: (query: TokenUsageQuery) => Promise<TokenUsageSnapshot>
}

export type TokenUsageSectionProps =
  & PropsRuntime<'settings.section'>
  & InjectFace<TokenUsageInjected>
  & PropsLocale<'settings.tokenUsage'>

const TIME_ZONE_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

function localShift(now: number): Date {
  return new Date(now + TIME_ZONE_MS)
}

function startOfShanghaiDay(daysAgo: number, now = Date.now()): Date {
  const local = localShift(now)
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - daysAgo) - TIME_ZONE_MS)
}

function shanghaiDate(now = Date.now()): string {
  const local = localShift(now)
  return String(local.getUTCFullYear()) + '-' + String(local.getUTCMonth() + 1).padStart(2, '0') + '-' + String(local.getUTCDate()).padStart(2, '0')
}

function rangeFor(period: Exclude<Period, 'custom'>, now = Date.now()) {
  if (period === 'today') return { from: startOfShanghaiDay(0, now).toISOString(), to: new Date(now).toISOString(), bucket: 'hour' as const }
  if (period === 'yesterday') return { from: startOfShanghaiDay(1, now).toISOString(), to: startOfShanghaiDay(0, now).toISOString(), bucket: 'hour' as const }
  if (period === 'month') {
    const local = localShift(now)
    const from = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - TIME_ZONE_MS).toISOString()
    return { from, to: new Date(now).toISOString(), bucket: 'day' as const }
  }
  const days = period === 'seven' ? 6 : 29
  return { from: startOfShanghaiDay(days, now).toISOString(), to: new Date(now).toISOString(), bucket: 'day' as const }
}

function customRange(fromDate: string, toDate: string) {
  const from = new Date(fromDate + 'T00:00:00+08:00')
  const to = new Date(toDate + 'T23:59:59.999+08:00')
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || to.getTime() <= from.getTime()) return null
  const days = (to.getTime() - from.getTime()) / DAY_MS
  return {
    from: from.toISOString(),
    to: to.toISOString(),
    bucket: days <= 2 ? 'hour' as const : days <= 120 ? 'day' as const : 'month' as const,
  }
}

function decimalMoney(nano: number, currency: 'USD' | 'CNY'): string {
  const value = Math.abs(nano) / 1_000_000_000
  if (value >= 0.01) return new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
  if (value === 0) return '0.00'
  let fixed = value.toFixed(currency === 'CNY' ? 6 : 9).replace(/0+$/u, '')
  if (fixed.endsWith('.')) fixed += '00'
  const decimals = fixed.split('.')[1] ?? ''
  if (decimals.length < 4) fixed = (fixed.split('.')[0] ?? '0') + '.' + decimals.padEnd(4, '0')
  if (Number(fixed) === 0) fixed = '0.000001'
  return fixed
}

/** Format integer nano-CNY for the DeepSeek-style cards. */
export function formatCny(nano: number): string {
  return '¥' + decimalMoney(nano, 'CNY')
}

/** Format integer nano-USD in an amount tooltip. */
export function formatUsd(nano: number): string {
  return '$' + decimalMoney(nano, 'USD')
}

export function formatRate(rateMicros: number): string {
  const whole = Math.floor(rateMicros / 1_000_000)
  const fraction = String(rateMicros % 1_000_000).padStart(6, '0').replace(/0+$/u, '')
  return fraction.length === 0 ? String(whole) : String(whole) + '.' + fraction
}

function moneyTooltip(label: string, value: UsageAmount): string {
  const rates = value.ratesMicros.length === 0 ? '暂无' : value.ratesMicros.map(formatRate).join('、')
  return label + '：网关记录成本 ' + formatUsd(value.nanoUsd) + '；记录时汇率 ' + rates + ' CNY/USD；折算 ' + formatCny(value.nanoCny) + ' CNY'
}

function niceMax(value: number): number {
  if (value <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  const fraction = value / power
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10
  return nice * power
}

function compact(value: number): string {
  return new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

function axisCny(nano: number): string {
  if (nano === 0) return '¥0'
  const yuan = nano / 1_000_000_000
  if (yuan < 0.01) return '¥' + yuan.toFixed(6).replace(/0+$/u, '').replace(/\.$/u, '')
  return '¥' + new Intl.NumberFormat('zh-CN', { maximumFractionDigits: yuan < 10 ? 2 : 1 }).format(yuan)
}

function xAxisLabel(bucket: string): string {
  if (bucket.length === 16) return bucket.slice(11)
  if (bucket.length === 10) return bucket.slice(5)
  return bucket
}

function xIndexes(length: number): number[] {
  if (length <= 1) return [0]
  const count = Math.min(4, length)
  const result: number[] = []
  for (let index = 0; index < count; index += 1) result.push(Math.round(index * (length - 1) / (count - 1)))
  return [...new Set(result)]
}

interface TooltipCopy {
  readonly requestCount: string
  readonly inputCacheHit: string
  readonly inputCacheMiss: string
  readonly outputTokens: string
}

interface TooltipRow {
  readonly label: string
  readonly value: string
  readonly tone: 'spend' | 'cacheHit' | 'cacheMiss' | 'output'
}

function tooltipPlacement(index: number, length: number): string {
  const ratio = length <= 1 ? 0.5 : index / (length - 1)
  if (ratio < 0.3) return css.tooltipStart ?? ''
  if (ratio > 0.7) return css.tooltipEnd ?? ''
  return css.tooltipMiddle ?? ''
}

function TooltipCard({ title, total, rows, index, length }: {
  title: string
  total?: string | undefined
  rows: readonly TooltipRow[]
  index: number
  length: number
}) {
  if (rows.length === 0) return null
  const position = length <= 1 ? 50 : index / (length - 1) * 100
  const placement = tooltipPlacement(index, length)
  const dotClass = (tone: TooltipRow['tone']): string => {
    if (tone === 'spend') return css.spendDot ?? ''
    if (tone === 'cacheHit') return css.cacheHitDot ?? ''
    if (tone === 'cacheMiss') return css.cacheMissDot ?? ''
    return css.outputDot ?? ''
  }
  return <div className={[css.tooltip, placement].join(' ')} role="tooltip" style={{ left: String(position) + '%' }}>
    <div className={css.tooltipHead}><span>{title}</span>{total === undefined ? null : <strong>{total}</strong>}</div>
    {rows.map(row => <div key={row.label} className={css.tooltipRow}>
      <span><i className={[css.tooltipDot, dotClass(row.tone)].join(' ')} />{row.label}</span><strong>{row.value}</strong>
    </div>)}
  </div>
}

function chartPoints(points: readonly ModelPoint[], metric: 'requests' | 'tokens'): number[] {
  return points.map(point => point[metric])
}

function viewBox(width: number, height: number): string {
  return ['0', '0', String(width), String(height)].join(' ')
}

function moveActive(current: number, length: number, direction: 'left' | 'right'): number {
  if (length <= 0) return 0
  if (direction === 'left') return Math.max(0, current - 1)
  return Math.min(length - 1, current + 1)
}

function AreaChart({ points, metric, title, value, copy }: {
  points: readonly ModelPoint[]
  metric: 'requests' | 'tokens'
  title: string
  value: number
  copy: TooltipCopy
}) {
  const gradientId = useId().replace(/:/gu, '-')
  const [active, setActive] = useState<number | null>(null)
  const width = 420
  const height = 190
  const left = 48
  const right = 8
  const top = 10
  const bottom = 26
  const plotWidth = width - left - right
  const plotHeight = height - top - bottom
  const values = chartPoints(points, metric)
  const max = niceMax(Math.max(...values, 0))
  const x = (index: number) => points.length <= 1 ? left + plotWidth / 2 : left + index * plotWidth / (points.length - 1)
  const y = (number: number) => top + plotHeight - number / max * plotHeight
  const line = values.map((number, index) => (index === 0 ? 'M' : 'L') + x(index).toFixed(2) + ' ' + y(number).toFixed(2)).join(' ')
  const area = line + ' L' + x(values.length - 1).toFixed(2) + ' ' + String(top + plotHeight) + ' L' + x(0).toFixed(2) + ' ' + String(top + plotHeight) + ' Z'
  const tone = metric === 'requests' ? css.requestsTone : css.tokensTone
  const areaClass = [css.areaChart, tone].filter((item): item is string => typeof item === 'string').join(' ')
  const activePoint = active === null ? undefined : points[active]
  const rows: TooltipRow[] = activePoint === undefined ? [] : metric === 'requests'
    ? [{ label: copy.requestCount, value: activePoint.requests.toLocaleString(), tone: 'cacheMiss' }]
    : [
      { label: copy.inputCacheHit, value: activePoint.inputCacheHitTokens === null ? '—' : activePoint.inputCacheHitTokens.toLocaleString(), tone: 'cacheHit' },
      { label: copy.inputCacheMiss, value: activePoint.inputCacheMissTokens === null ? '—' : activePoint.inputCacheMissTokens.toLocaleString(), tone: 'cacheMiss' },
      { label: copy.outputTokens, value: activePoint.outputTokens.toLocaleString(), tone: 'output' },
    ]
  const zoneWidth = plotWidth / Math.max(points.length, 1)
  return <div className={areaClass}>
    <div className={css.chartTitle}><span>{title}</span><strong>{value.toLocaleString()}</strong></div>
    <div className={css.chartCanvas}>
      <svg viewBox={viewBox(width, height)} role="img" aria-label={title + ' ' + value.toLocaleString()}>
        <defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity="0.32" /><stop offset="100%" stopColor="currentColor" stopOpacity="0.03" /></linearGradient></defs>
        {[0, 0.5, 1].map(ratio => <g key={ratio}><line x1={left} x2={width - right} y1={y(max * ratio)} y2={y(max * ratio)} className={css.gridLine} /><text x={left - 6} y={y(max * ratio) + 3} textAnchor="end" className={css.axisText}>{compact(max * ratio)}</text></g>)}
        <path d={area} fill={'url(#' + gradientId + ')'} />
        <path d={line} className={css.areaLine} />
        {points.map((point, index) => <circle
          key={point.bucket}
          cx={x(index)}
          cy={y(values[index] ?? 0)}
          r={values[index] === 0 ? 0 : 2.5}
          className={css.areaPoint}
        />)}
        {xIndexes(points.length).map(index => <text key={pointKey(points, index)} x={x(index)} y={height - 6} textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'} className={css.axisText}>{xAxisLabel(pointKey(points, index))}</text>)}
        {activePoint === undefined ? null : <line
          x1={x(active ?? 0)}
          x2={x(active ?? 0)}
          y1={top}
          y2={top + plotHeight}
          className={css.hoverGuide}
        />}
        {points.map((point, index) => <rect key={point.bucket} x={left + zoneWidth * index} y={top} width={zoneWidth} height={plotHeight}
          className={css.hitZone} tabIndex={0} aria-label={point.label + ' ' + title}
          onMouseEnter={() => { setActive(index) }}
          onMouseLeave={() => { setActive(null) }}
          onFocus={() => { setActive(index) }}
          onBlur={() => { setActive(null) }}
          onClick={() => { setActive(index) }}
          onKeyDown={(event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); setActive(moveActive(active ?? 0, points.length, event.key === 'ArrowLeft' ? 'left' : 'right')) } }} />)}
      </svg>
      {activePoint === undefined ? null : <TooltipCard title={activePoint.label} total={metric === 'tokens' ? activePoint.tokens.toLocaleString() : undefined} rows={rows} index={active ?? 0} length={points.length} />}
    </div>
  </div>
}

function pointKey(points: readonly { readonly bucket: string }[], index: number): string {
  return points[index]?.bucket ?? String(index)
}

function SpendChart({ points, models, total }: { points: readonly SpendPoint[]; models: readonly ModelSeries[]; total: UsageAmount }) {
  const [active, setActive] = useState<number | null>(null)
  const width = 900
  const height = 230
  const left = 58
  const right = 12
  const top = 12
  const bottom = 28
  const plotWidth = width - left - right
  const plotHeight = height - top - bottom
  const max = niceMax(Math.max(...points.map(point => point.nanoCny), 0))
  const slot = plotWidth / Math.max(points.length, 1)
  const barWidth = Math.max(3, Math.min(24, slot * 0.58))
  const activePoint = active === null ? undefined : points[active]
  const rows: TooltipRow[] = activePoint === undefined ? [] : models.flatMap((model) => {
    const point = model.points.find(item => item.bucket === activePoint.bucket)
    return point === undefined || point.cost.nanoCny === 0 ? [] : [{ modelId: model.modelId, nanoCny: point.cost.nanoCny }]
  }).sort((leftItem, rightItem) => rightItem.nanoCny - leftItem.nanoCny || leftItem.modelId.localeCompare(rightItem.modelId))
    .map(item => ({ label: item.modelId, value: formatCny(item.nanoCny) + ' CNY', tone: 'spend' as const }))
  return <section className={css.spendCard}>
    <div className={css.spendHead}><h3>消费金额（CNY）</h3><strong title={moneyTooltip('期间消费', total)}>{formatCny(total.nanoCny)}</strong></div>
    <div className={css.chartCanvas}>
      <svg viewBox={viewBox(width, height)} role="img" aria-label={'消费金额表 ' + formatCny(total.nanoCny)}>
        {[0, 0.5, 1].map(ratio => <g key={ratio}><line x1={left} x2={width - right} y1={top + plotHeight - ratio * plotHeight} y2={top + plotHeight - ratio * plotHeight} className={css.gridLine} /><text x={left - 8} y={top + plotHeight - ratio * plotHeight + 3} textAnchor="end" className={css.axisText}>{axisCny(max * ratio)}</text></g>)}
        {points.map((point, index) => {
          const barHeight = point.nanoCny / max * plotHeight
          const barX = left + slot * index + (slot - barWidth) / 2
          return <rect key={point.bucket} x={barX} y={top + plotHeight - barHeight} width={barWidth} height={Math.max(barHeight, 0)} rx="2" className={css.spendBar} />
        })}
        {xIndexes(points.length).map(index => <text key={pointKey(points, index)} x={left + slot * (index + 0.5)} y={height - 7} textAnchor="middle" className={css.axisText}>{xAxisLabel(pointKey(points, index))}</text>)}
        {activePoint === undefined ? null : <line
          x1={left + slot * ((active ?? 0) + 0.5)}
          x2={left + slot * ((active ?? 0) + 0.5)}
          y1={top}
          y2={top + plotHeight}
          className={css.hoverGuide}
        />}
        {points.map((point, index) => <rect key={point.bucket} x={left + slot * index} y={top} width={slot} height={plotHeight}
          className={css.hitZone} tabIndex={0} aria-label={point.label + ' 消费金额'}
          onMouseEnter={() => { setActive(index) }}
          onMouseLeave={() => { setActive(null) }}
          onFocus={() => { setActive(index) }}
          onBlur={() => { setActive(null) }}
          onClick={() => { setActive(index) }}
          onKeyDown={(event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); setActive(moveActive(active ?? 0, points.length, event.key === 'ArrowLeft' ? 'left' : 'right')) } }} />)}
      </svg>
      {activePoint === undefined ? null : <TooltipCard title={activePoint.label} rows={rows} index={active ?? 0} length={points.length} />}
    </div>
  </section>
}

/** Personal LiteLLM usage page registered as a Settings section. */
export function TokenUsageSection({ load, t }: TokenUsageSectionProps) {
  const [period, setPeriod] = useState<Period>('today')
  const [fromDate, setFromDate] = useState(() => shanghaiDate(Date.now() - 6 * DAY_MS))
  const [toDate, setToDate] = useState(() => shanghaiDate())
  const [model, setModel] = useState('')
  const [revision, setRevision] = useState(0)
  const [snapshot, setSnapshot] = useState<TokenUsageSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    const range = period === 'custom' ? customRange(fromDate, toDate) : rangeFor(period)
    if (range === null) {
      setSnapshot(null)
      setFailed(false)
      setLoading(false)
      return
    }
    setLoading(true)
    setFailed(false)
    void load({
      ...range,
      timezone: 'Asia/Shanghai',
      ...(model.length === 0 ? {} : { modelId: model }),
    }).then((value) => {
      if (!active) return
      setSnapshot(value)
      setLoading(false)
    }, () => {
      if (!active) return
      setFailed(true)
      setLoading(false)
    })
    return () => { active = false }
  }, [load, period, fromDate, toDate, model, revision])

  useEffect(() => {
    const timer = globalThis.setInterval(() => {
      if (globalThis.document.visibilityState === 'visible') setRevision(value => value + 1)
    }, 30_000)
    return () => { globalThis.clearInterval(timer) }
  }, [])

  const available = snapshot?.availableModels ?? []
  const canRender = snapshot !== null && (snapshot.status === 'ready' || snapshot.status === 'stale')
  const tooltipCopy: TooltipCopy = {
    requestCount: t('requestCount'), inputCacheHit: t('inputCacheHit'), inputCacheMiss: t('inputCacheMiss'), outputTokens: t('outputTokens'),
  }
  const labels: readonly [Period, string][] = [
    ['today', t('today')], ['yesterday', t('yesterday')], ['seven', t('sevenDays')],
    ['thirty', t('thirtyDays')], ['month', t('thisMonth')], ['custom', t('custom')],
  ]
  return <section className={css.section} data-token-usage>
    <h2 className={css.title}>{t('title')}</h2>
    <div className={css.filters}>
      <label className={css.filter}><span>{t('timeDimension')}</span><select className={css.select} value={period} onChange={(event) => { setPeriod(event.currentTarget.value as Period) }}>
        {labels.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label className={css.filter}><span>{t('model')}</span><select className={css.select} value={model} onChange={(event) => { setModel(event.currentTarget.value) }}>
        <option value="">{t('modelAll')}</option>{available.map(value => <option key={value} value={value}>{value}</option>)}
      </select></label>
      {period === 'custom' && <div className={css.dateRange}>
        <label>{t('fromDate')}<input type="date" value={fromDate} max={toDate} onChange={(event) => { setFromDate(event.currentTarget.value) }} /></label>
        <label>{t('toDate')}<input type="date" value={toDate} min={fromDate} onChange={(event) => { setToDate(event.currentTarget.value) }} /></label>
      </div>}
      <button type="button" className={css.refreshButton} disabled={loading} onClick={() => { setRevision(value => value + 1) }}>{loading ? t('refreshing') : t('refresh')}</button>
    </div>

    {failed && <div className={css.error} role="alert"><span>{t('failedLoad')}</span><button type="button" onClick={() => { setRevision(value => value + 1) }}>{t('retry')}</button></div>}
    {period === 'custom' && customRange(fromDate, toDate) === null && <div className={css.warning} role="status">{t('invalidRange')}</div>}
    {loading && snapshot === null && <div className={css.state}>{t('loading')}</div>}
    {snapshot?.status === 'sign-in-required' && <div className={css.state}>{t('signIn')}</div>}
    {snapshot?.status === 'not-configured' && <div className={css.state}>{t('notConfigured')}</div>}
    {snapshot?.status === 'syncing' && <div className={css.state}>{t('notSynced')}</div>}
    {snapshot?.status === 'stale' && <div className={css.warning} role="status">{t('stale')}</div>}

    {canRender && <>
      <div className={css.cards}>
        <article className={css.card}><span>{t('requests')}</span><strong>{snapshot.summary.requests.toLocaleString()}<small>{t('timesUnit')}</small></strong></article>
        <article className={css.card}><span>{t('tokens')}</span><strong>{snapshot.summary.tokens.toLocaleString()}</strong></article>
        <article className={css.card}><span>{t('spend')}</span><strong title={moneyTooltip(t('spend'), snapshot.summary.periodCost)} aria-label={moneyTooltip(t('spend'), snapshot.summary.periodCost)}>{formatCny(snapshot.summary.periodCost.nanoCny)}<small>CNY</small></strong></article>
        <article className={css.card}><span>{t('cumulative')}</span><strong title={moneyTooltip(t('cumulative'), snapshot.summary.cumulativeCost)} aria-label={moneyTooltip(t('cumulative'), snapshot.summary.cumulativeCost)}>{formatCny(snapshot.summary.cumulativeCost.nanoCny)}<small>CNY</small></strong></article>
      </div>

      <SpendChart points={snapshot.spendSeries} models={snapshot.models} total={snapshot.summary.periodCost} />
      {snapshot.models.length === 0 ? <div className={css.state}>{t('noChart')}</div> : snapshot.models.map(item => <section key={item.modelId} className={css.modelGroup}>
        <h3>{item.modelId}</h3>
        <div className={css.pairCharts}>
          <AreaChart points={item.points} metric="requests" title={t('requestsChart')} value={item.requests} copy={tooltipCopy} />
          <AreaChart points={item.points} metric="tokens" title={t('tokensChart')} value={item.tokens} copy={tooltipCopy} />
        </div>
      </section>)}
    </>}
  </section>
}
