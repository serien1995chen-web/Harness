import { describe, expect, it } from 'vitest'
import { formatCny, formatRate, formatUsd } from '../src/client/TokenUsageSection.tsx'

describe('usage currency formatting', () => {
  it('matches ordinary CNY display while preserving very small nonzero costs', () => {
    expect(formatCny(0)).toBe('¥0.00')
    expect(formatCny(2_820_000_000)).toBe('¥2.82')
    expect(formatCny(1_371_990_000_000)).toBe('¥1,371.99')
    expect(formatCny(2_142_000)).toBe('¥0.002142')
    expect(formatCny(5_000_000)).toBe('¥0.0050')
    expect(formatCny(1)).toBe('¥0.000001')
  })

  it('retains gateway USD precision and renders recorded rates in tooltips', () => {
    expect(formatUsd(297_816)).toBe('$0.000297816')
    expect(formatRate(7_200_000)).toBe('7.2')
    expect(formatRate(7_200_500)).toBe('7.2005')
  })
})
