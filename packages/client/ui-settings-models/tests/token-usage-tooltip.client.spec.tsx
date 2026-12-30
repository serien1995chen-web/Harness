// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TokenUsageSection, type TokenUsageSectionProps, type TokenUsageSnapshot } from '../src/client/TokenUsageSection.tsx'

afterEach(cleanup)

const copy: Record<string, string> = {
  title: '用量消耗', timeDimension: '时间维度', today: '今天', yesterday: '昨天', sevenDays: '近 7 天', thirtyDays: '近 30 天',
  thisMonth: '本月', custom: '自定义', refresh: '刷新', refreshing: '刷新中', model: '模型', modelAll: '全部模型',
  requests: 'API 请求次数', tokens: 'Tokens', spend: '期间消费', cumulative: '累计消费', requestsChart: 'API 请求次数', tokensChart: 'Tokens',
  requestCount: '请求次数', inputCacheHit: '输入（命中缓存）', inputCacheMiss: '输入（未命中缓存）', outputTokens: '输出',
}

const amount = (usd: number) => ({ nanoUsd: usd, nanoCny: usd * 72 / 10, ratesMicros: [7_200_000] })
const buckets = ['20:00 ~ 21:00', '21:00 ~ 22:00']

function requiredElement<T>(items: readonly T[], index: number): T {
  const item = items[index]
  if (item === undefined) throw new Error('Missing expected test element at index ' + String(index))
  return item
}

function snapshot(): TokenUsageSnapshot {
  const models = ['alpha', 'beta', 'unknown-cache'].map((modelId, modelIndex) => ({
    modelId,
    requests: modelIndex === 0 ? 269 : modelIndex === 1 ? 12 : 1,
    tokens: modelIndex === 0 ? 86_547_966 : 10,
    points: buckets.map((label, index) => ({
      bucket: String(index), label, startAt: '', endAt: '',
      cost: amount(modelIndex === 0 ? (index === 0 ? 200_000_000 : 0) : modelIndex === 1 ? (index === 0 ? 400_000_000 : 0) : 0),
      requests: index === 0 ? (modelIndex === 0 ? 269 : modelIndex === 1 ? 12 : 1) : 0,
      tokens: index === 0 ? (modelIndex === 0 ? 86_547_966 : 10) : 0,
      inputCacheHitTokens: index === 0 ? (modelIndex === 2 ? null : modelIndex === 0 ? 86_204_800 : 5) : 0,
      inputCacheMissTokens: index === 0 ? (modelIndex === 2 ? null : modelIndex === 0 ? 213_674 : 2) : 0,
      outputTokens: index === 0 ? (modelIndex === 0 ? 129_492 : 3) : 0,
    })),
  }))
  return {
    status: 'ready', currency: 'CNY', availableModels: models.map(model => model.modelId),
    summary: { requests: 282, tokens: 86_547_976, periodCost: amount(600_000_000), cumulativeCost: amount(600_000_000) },
    spendSeries: buckets.map((label, index) => ({ bucket: String(index), label, startAt: '', endAt: '', ...amount(index === 0 ? 600_000_000 : 0) })),
    models,
  }
}

describe('usage chart tooltips', () => {
  it('shows time, sorted model spend and request counts, then closes on leave', async () => {
    const load = vi.fn(async () => snapshot())
    const props = { load, t: (key: string) => copy[key] ?? key } as TokenUsageSectionProps
    render(<TokenUsageSection {...props} />)
    await screen.findByText('86,547,966')
    const spendZone = screen.getByLabelText('20:00 ~ 21:00 消费金额')
    fireEvent.mouseEnter(spendZone)
    const spendTooltip = screen.getByRole('tooltip')
    expect(spendTooltip.textContent).toContain('20:00 ~ 21:00')
    expect(spendTooltip.textContent?.indexOf('beta')).toBeLessThan(spendTooltip.textContent?.indexOf('alpha') ?? 0)
    expect(spendTooltip.textContent).toContain('¥2.88')
    fireEvent.mouseLeave(spendZone)
    expect(screen.queryByRole('tooltip')).toBeNull()

    const requestZone = requiredElement(screen.getAllByLabelText('20:00 ~ 21:00 API 请求次数'), 0)
    fireEvent.mouseEnter(requestZone)
    expect(screen.getByRole('tooltip').textContent).toContain('请求次数269')
  })

  it('shows cache hit, cache miss and output, preserves unavailable values, and navigates by keyboard', async () => {
    const load = vi.fn(async () => snapshot())
    const props = { load, t: (key: string) => copy[key] ?? key } as TokenUsageSectionProps
    render(<TokenUsageSection {...props} />)
    await waitFor(() => { expect(screen.getAllByLabelText('20:00 ~ 21:00 Tokens').length).toBe(3) })
    const known = requiredElement(screen.getAllByLabelText('20:00 ~ 21:00 Tokens'), 0)
    fireEvent.mouseEnter(known)
    expect(screen.getByRole('tooltip').textContent).toContain('86,547,966')
    expect(screen.getByRole('tooltip').textContent).toContain('输入（命中缓存）86,204,800')
    expect(screen.getByRole('tooltip').textContent).toContain('输入（未命中缓存）213,674')
    expect(screen.getByRole('tooltip').textContent).toContain('输出129,492')
    fireEvent.keyDown(known, { key: 'ArrowRight' })
    expect(screen.getByRole('tooltip').textContent).toContain('21:00 ~ 22:00')
    fireEvent.mouseLeave(known)

    const unavailable = requiredElement(screen.getAllByLabelText('20:00 ~ 21:00 Tokens'), 2)
    fireEvent.mouseEnter(unavailable)
    expect(screen.getByRole('tooltip').textContent).toContain('输入（命中缓存）—')
    expect(screen.getByRole('tooltip').textContent).toContain('输入（未命中缓存）—')
    expect(screen.getByRole('tooltip').textContent).toContain('输出3')
  })
})
